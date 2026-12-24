import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import {
  addDirectMessage,
  addDirectMessageFast,
  addGlobalChatMessage,
  addGlobalChatMessageFast,
  getDirectMessages,
  getRecentGlobalChat,
  getStorageMode,
  getUserById,
  listFriendData,
  loginUser,
  pruneExpiredChatMessages,
  registerUser,
  removeFriend,
  respondFriendRequest,
  searchPlayers,
  sendFriendRequest,
  signToken,
  updateUserSave,
  verifyToken,
  warmServerCaches,
  type ChatMessageRecord,
} from './store.js';
import {
  cancelBattleRoom,
  createBattleRoom,
  getRoomByCode,
  joinBattleRoom,
  kickRoomPlayer,
  leaveBattleRoom,
  listOpenRooms,
  moveRoomSlot,
  recordArenaDuelResult,
  returnRoomToLobby,
  startBattleRoom,
  switchRoomTeam,
  toggleRoomReady,
} from './battleRooms.js';
import {
  addServerChatMessage,
  getSocketServerInfo,
  getWorldServerPlayers,
  joinWorldServer,
  leaveWorldServer,
  listWorldServers,
  MAX_PLAYERS_PER_WORLD_SERVER,
  updateWorldPlayer,
} from './worldServers.js';
import {
  createLivePvpMatch,
  forfeitUserPvpOnDisconnect,
  isUserInPvp,
  submitPvpAction,
  type PvpActionInput,
} from './pvpManager.js';

const PORT = Number(process.env.PORT ?? 4000);
const RAW_ORIGINS = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const allowedOrigins = new Set([...RAW_ORIGINS, 'http://localhost:5173']);

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const clean = origin.replace(/\/+$/, '');
  if (allowedOrigins.has('*') || allowedOrigins.has(clean)) return true;
  // Allow Vercel preview deployments if any *.vercel.app origin is configured
  if (clean.endsWith('.vercel.app') && Array.from(allowedOrigins).some((o) => o.endsWith('.vercel.app'))) {
    return true;
  }
  return false;
}

const corsOriginHandler = (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
  cb(null, isOriginAllowed(origin));
};

const app = express();
app.use(cors({ origin: corsOriginHandler, credentials: true }));
app.use(express.json({ limit: '512kb' }));

function extractUserId(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7));
}

// Run 1-week (7-day) expired chat cleanup + warm RAM caches on boot!
warmServerCaches();
void pruneExpiredChatMessages();
setInterval(() => {
  void pruneExpiredChatMessages();
}, 6 * 60 * 60 * 1000);

app.get('/', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'ritmon-server',
    storage: getStorageMode(),
    health: '/api/health',
  });
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'ritmon-server',
    storage: getStorageMode(),
    onlinePlayers: new Set(onlineSockets.values()).size,
    openRooms: listOpenRooms().length,
    worldServers: listWorldServers(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/world/servers', (_req: Request, res: Response) => {
  res.json({ servers: listWorldServers(), maxPlayersPerServer: MAX_PLAYERS_PER_WORLD_SERVER });
});

// ==================== AUTH & PROFILE ====================
app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const { username = '', password = '' } = req.body ?? {};
    const result = await registerUser(String(username), String(password));
    if (result.error || !result.user) {
      res.status(400).json({ error: result.error ?? 'Registration failed.' });
      return;
    }
    const token = signToken(result.user.id);
    res.status(201).json({
      token,
      user: {
        id: result.user.id,
        username: result.user.username,
        playerCode: result.user.playerCode,
      },
      save: result.user.save,
    });
  } catch {
    res.status(500).json({ error: 'Server error during registration.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { username = '', password = '' } = req.body ?? {};
    const result = await loginUser(String(username), String(password));
    if (result.error || !result.user) {
      res.status(401).json({ error: result.error ?? 'Login failed.' });
      return;
    }
    const token = signToken(result.user.id);
    res.json({
      token,
      user: {
        id: result.user.id,
        username: result.user.username,
        playerCode: result.user.playerCode,
      },
      save: result.user.save,
    });
  } catch {
    res.status(500).json({ error: 'Server error during login.' });
  }
});

app.get('/api/auth/me', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const user = await getUserById(uid);
  if (!user) {
    res.status(401).json({ error: 'Session expired.' });
    return;
  }
  res.json({
    user: { id: user.id, username: user.username, playerCode: user.playerCode },
    save: user.save,
  });
});

app.put('/api/profile/save', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const patch = req.body?.save;
  if (!patch || typeof patch !== 'object') {
    res.status(400).json({ error: 'Missing save payload.' });
    return;
  }
  const updated = await updateUserSave(uid, patch as Record<string, unknown>);
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ ok: true, save: updated.save });
});

app.get('/api/players/search', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const q = String(req.query.q ?? '');
  const onlineSet = new Set(onlineSockets.values());
  const players = (await searchPlayers(q, uid)).map((p) => ({
    ...p,
    online: onlineSet.has(p.id),
  }));
  res.json({ players });
});

// ==================== REAL FRIEND REQUESTS & ONLINE STATUS ====================
app.get('/api/friends', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const onlineSet = new Set(onlineSockets.values());
  const data = await listFriendData(uid);
  res.json({
    friends: data.friends.map((f) => ({ ...f, online: onlineSet.has(f.userId) })),
    incomingRequests: data.incomingRequests.map((f) => ({ ...f, online: onlineSet.has(f.userId) })),
    outgoingRequests: data.outgoingRequests.map((f) => ({ ...f, online: onlineSet.has(f.userId) })),
  });
});

app.post('/api/friends/request', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const targetUserId = String(req.body?.targetUserId ?? '').trim();
  const result = await sendFriendRequest(uid, targetUserId);
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }
  const me = await getUserById(uid);
  const myName = String((me?.save as Record<string, unknown>)?.displayName || me?.username || 'Trainer');
  if (result.autoAccepted) {
    io.to(`user:${targetUserId}`).emit('notify:friend_accepted', {
      fromUserId: uid,
      fromName: myName,
      fromCode: me?.playerCode || '',
    });
  } else {
    io.to(`user:${targetUserId}`).emit('notify:friend_request', {
      requestId: result.requestId,
      fromUserId: uid,
      fromName: myName,
      fromCode: me?.playerCode || '',
      level: Number((me?.save as Record<string, unknown>)?.level || 1),
    });
  }
  res.status(201).json({ ok: true, requestId: result.requestId, autoAccepted: Boolean(result.autoAccepted) });
});

app.post('/api/friends/respond', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const requestId = String(req.body?.requestId ?? '').trim();
  const accept = req.body?.action === 'accept' || req.body?.accept === true;
  const result = await respondFriendRequest(requestId, uid, accept);
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }
  if (result.accepted && result.requesterId) {
    const me = await getUserById(uid);
    const myName = String((me?.save as Record<string, unknown>)?.displayName || me?.username || 'Trainer');
    io.to(`user:${result.requesterId}`).emit('notify:friend_accepted', {
      fromUserId: uid,
      fromName: myName,
      fromCode: me?.playerCode || '',
    });
  }
  res.json({ ok: true, accepted: Boolean(result.accepted) });
});

app.delete('/api/friends/:friendId', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  await removeFriend(uid, String(req.params.friendId));
  res.json({ ok: true });
});

// ==================== 7-DAY GLOBAL CHAT & DIRECT PRIVATE CHAT ====================
app.get('/api/chat/global', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const messages = await getRecentGlobalChat(200);
  res.json({ messages, onlineCount: Math.max(1, new Set(onlineSockets.values()).size) });
});

app.post('/api/chat/global', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const user = await getUserById(uid);
  if (!user) {
    res.status(401).json({ error: 'Session expired.' });
    return;
  }
  const body = String(req.body?.body ?? '').trim().slice(0, 240);
  if (!body) {
    res.status(400).json({ error: 'Empty message.' });
    return;
  }
  const sharedLocation = req.body?.sharedLocation as ChatMessageRecord['sharedLocation'] | undefined;
  const displayName = String((user.save as Record<string, unknown>)?.displayName || user.username);
  const msg = await addGlobalChatMessage({
    senderId: user.id,
    senderName: displayName,
    senderCode: user.playerCode,
    body,
    sharedLocation: sharedLocation ?? null,
  });
  io.to('global').emit('chat:message', msg);
  res.status(201).json({ message: msg });
});

app.get('/api/chat/dm/:partnerId', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const partnerId = String(req.params.partnerId || '').trim();
  if (!partnerId) {
    res.status(400).json({ error: 'Missing partner ID.' });
    return;
  }
  const messages = await getDirectMessages(uid, partnerId, 120);
  res.json({ messages });
});

app.post('/api/chat/dm/:partnerId', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const user = await getUserById(uid);
  if (!user) {
    res.status(401).json({ error: 'Session expired.' });
    return;
  }
  const partnerId = String(req.params.partnerId || '').trim();
  const partner = await getUserById(partnerId);
  if (!partner) {
    res.status(404).json({ error: 'Target player not found.' });
    return;
  }
  const body = String(req.body?.body ?? '').trim().slice(0, 240);
  if (!body) {
    res.status(400).json({ error: 'Empty message.' });
    return;
  }
  const displayName = String((user.save as Record<string, unknown>)?.displayName || user.username);
  const msg = await addDirectMessage({
    senderId: user.id,
    senderName: displayName,
    senderCode: user.playerCode,
    targetUserId: partner.id,
    body,
    sharedLocation: (req.body?.sharedLocation as ChatMessageRecord['sharedLocation']) ?? null,
  });
  io.to(`user:${user.id}`).to(`user:${partner.id}`).emit('dm:message', msg);
  res.status(201).json({ message: msg });
});

// ==================== FREE FIRE-STYLE CUSTOM BATTLE ROOMS (1v1 / 2v2 / 4v4 / 20P) ====================
app.get('/api/rooms', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  res.json({ rooms: listOpenRooms() });
});

app.post('/api/rooms', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const user = await getUserById(uid);
  if (!user) {
    res.status(401).json({ error: 'Session expired.' });
    return;
  }
  const save = (user.save as Record<string, unknown>) ?? {};
  const room = await createBattleRoom(
    {
      userId: user.id,
      username: user.username,
      displayName: String(save.displayName || user.username),
      playerCode: user.playerCode,
      outfitId: String(save.outfitId || 'dlicom_blue'),
      level: Number(save.level || 1),
    },
    req.body ?? {}
  );
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
  res.status(201).json({ room });
});

app.post('/api/rooms/:code/join', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const user = await getUserById(uid);
  if (!user) {
    res.status(401).json({ error: 'Session expired.' });
    return;
  }
  const save = (user.save as Record<string, unknown>) ?? {};
  const result = await joinBattleRoom(String(req.params.code), {
    userId: user.id,
    username: user.username,
    displayName: String(save.displayName || user.username),
    playerCode: user.playerCode,
    outfitId: String(save.outfitId || 'dlicom_blue'),
    level: Number(save.level || 1),
  });
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error ?? 'Could not join room.' });
    return;
  }
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
  io.to(`room:${result.room.code}`).emit('room:state', { room: result.room });
  res.json({ room: result.room });
});

app.post('/api/rooms/:code/slot', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const team = req.body?.team === 'B' ? 'B' : 'A';
  const slot = Number(req.body?.slot ?? 1);
  const result = await moveRoomSlot(String(req.params.code), uid, team, slot);
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error ?? 'Cannot move to that slot.' });
    return;
  }
  io.to(`room:${result.room.code}`).emit('room:state', { room: result.room });
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
  res.json({ room: result.room });
});

app.post('/api/rooms/:code/team', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const team = req.body?.team === 'B' ? 'B' : 'A';
  const result = await switchRoomTeam(String(req.params.code), uid, team);
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error ?? 'Cannot switch team.' });
    return;
  }
  io.to(`room:${result.room.code}`).emit('room:state', { room: result.room });
  res.json({ room: result.room });
});

app.post('/api/rooms/:code/ready', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const result = await toggleRoomReady(String(req.params.code), uid);
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error ?? 'Cannot toggle ready.' });
    return;
  }
  io.to(`room:${result.room.code}`).emit('room:state', { room: result.room });
  res.json({ room: result.room });
});

app.post('/api/rooms/:code/kick', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const targetUserId = String(req.body?.userId ?? '');
  const result = await kickRoomPlayer(String(req.params.code), uid, targetUserId);
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error ?? 'Cannot kick player.' });
    return;
  }
  io.to(`room:${result.room.code}`).emit('room:state', { room: result.room });
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
  res.json({ room: result.room });
});

app.post('/api/rooms/:code/leave', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const code = String(req.params.code).toUpperCase();
  const result = await leaveBattleRoom(code, uid);
  if (!result.closed && result.room) {
    io.to(`room:${code}`).emit('room:state', { room: result.room });
  }
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
  res.json({ ok: true, closed: result.closed });
});

app.post('/api/rooms/:code/start', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const result = await startBattleRoom(String(req.params.code), uid);
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error ?? 'Cannot start match.' });
    return;
  }
  io.to(`room:${result.room.code}`).emit('room:started', { room: result.room });
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
  res.json({ room: result.room });
});

app.post('/api/rooms/:code/cancel', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const code = String(req.params.code).trim().toUpperCase();
  const result = await cancelBattleRoom(code, uid);
  if (result.error) {
    res.status(400).json({ error: result.error });
    return;
  }
  io.to(`room:${code}`).emit('room:cancelled', { code });
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
  res.json({ ok: true, cancelled: true });
});

app.post('/api/rooms/:code/reset', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const result = await returnRoomToLobby(String(req.params.code), uid);
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error ?? 'Cannot return to room.' });
    return;
  }
  io.to(`room:${result.room.code}`).emit('room:state', { room: result.room });
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
  res.json({ room: result.room });
});

app.get('/api/rooms/:code', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const room = getRoomByCode(String(req.params.code));
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  res.json({ room });
});

// ==================== SOCKET.IO REAL-TIME ENGINE ====================
const httpServer = createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: { origin: corsOriginHandler, credentials: true },
});

const onlineSockets = new Map<string, string>(); // socketId -> userId
const lastChatSentAt = new Map<string, number>();

function broadcastOnlineCount(): void {
  const uniqueUsers = new Set(onlineSockets.values()).size;
  io.to('global').emit('chat:online', { count: Math.max(1, uniqueUsers) });
}

io.on('connection', async (socket) => {
  const rawToken = String(socket.handshake.auth?.token ?? '');
  const uid = verifyToken(rawToken);
  if (!uid) {
    socket.emit('server:welcome', { service: 'ritmon-server', authenticated: false });
    return;
  }

  const user = await getUserById(uid);
  if (!user) {
    socket.disconnect(true);
    return;
  }

  onlineSockets.set(socket.id, user.id);
  socket.join('global');
  socket.join(`user:${user.id}`);
  broadcastOnlineCount();

  // Send ALL last-7-days Global Chat messages immediately on connect!
  const history = await getRecentGlobalChat(200);
  socket.emit('chat:history', {
    messages: history,
    onlineCount: Math.max(1, new Set(onlineSockets.values()).size),
    storage: getStorageMode(),
  });

  socket.on('room:subscribe', (code: string) => {
    const clean = String(code || '').trim().toUpperCase();
    if (clean) socket.join(`room:${clean}`);
  });

  // ==================== 12-PLAYER OPEN-WORLD LIVE SERVER CHANNELS ====================
  socket.on(
    'world:join',
    async (payload?: {
      mapKey?: string;
      x?: number;
      y?: number;
      facing?: 'up' | 'down' | 'left' | 'right';
      outfitId?: string;
      level?: number;
      displayName?: string;
      starterChosen?: boolean;
      preferredServerId?: string;
      arenaRoomCode?: string;
      team?: 'A' | 'B' | null;
      activeTeam?: { speciesId: string; level: number }[];
    }) => {
      const latestUser = (await getUserById(user.id)) ?? user;
      const save = (latestUser.save as Record<string, unknown>) ?? {};

      for (const rm of socket.rooms) {
        if (rm.startsWith('world:')) socket.leave(rm);
      }

      const joined = joinWorldServer(socket.id, {
        userId: latestUser.id,
        displayName: String(payload?.displayName || save.displayName || latestUser.username),
        playerCode: latestUser.playerCode,
        outfitId: String(payload?.outfitId || save.outfitId || 'dlicom_blue'),
        level: Number(payload?.level || save.level || 1),
        team: payload?.team ?? null,
        activeTeam: payload?.activeTeam,
        mapKey: payload?.mapKey,
        x: payload?.x,
        y: payload?.y,
        facing: payload?.facing,
        starterChosen: payload?.starterChosen ?? Boolean(save.starterChosen),
        preferredServerId: payload?.preferredServerId,
        arenaRoomCode: payload?.arenaRoomCode,
      });

      socket.join(`world:${joined.serverId}`);
      socket.emit('world:joined', joined);
      io.to(`world:${joined.serverId}`).emit('world:players', {
        serverId: joined.serverId,
        serverName: joined.serverName,
        count: joined.count,
        maxPlayers: joined.maxPlayers,
        players: joined.players,
      });
    }
  );

  socket.on(
    'world:move',
    (payload: {
      mapKey?: string;
      x?: number;
      y?: number;
      facing?: 'up' | 'down' | 'left' | 'right';
      moving?: boolean;
      running?: boolean;
      outfitId?: string;
      level?: number;
      displayName?: string;
      team?: 'A' | 'B' | null;
      activeTeam?: { speciesId: string; level: number }[];
    }) => {
      let res = updateWorldPlayer(socket.id, payload ?? {});
      if (!res) {
        // Auto-recover if world:move arrived before world:join finished (e.g. mobile 4G reconnect)!
        const save = (user.save as Record<string, unknown>) ?? {};
        const joined = joinWorldServer(socket.id, {
          userId: user.id,
          displayName: String(payload?.displayName || save.displayName || user.username),
          playerCode: user.playerCode,
          outfitId: String(payload?.outfitId || save.outfitId || 'dlicom_blue'),
          level: Number(payload?.level || save.level || 1),
          team: payload?.team ?? null,
          activeTeam: payload?.activeTeam,
          mapKey: payload?.mapKey || 'pehla',
          x: payload?.x,
          y: payload?.y,
          facing: payload?.facing,
          starterChosen: Boolean(save.starterChosen),
        });
        socket.join(`world:${joined.serverId}`);
        socket.emit('world:joined', joined);
        io.to(`world:${joined.serverId}`).emit('world:players', {
          serverId: joined.serverId,
          serverName: joined.serverName,
          count: joined.count,
          maxPlayers: joined.maxPlayers,
          players: joined.players,
        });
        return;
      }
      if (res.mapChanged) {
        io.to(`world:${res.serverId}`).emit('world:players', {
          serverId: res.serverId,
          count: getWorldServerPlayers(res.serverId).length,
          maxPlayers: res.maxPlayers,
          players: getWorldServerPlayers(res.serverId),
        });
      } else {
        socket.to(`world:${res.serverId}`).emit('world:player_moved', res.player);
      }
    }
  );

  // ==================== SERVER CHAT (ONLY PLAYERS IN THIS 12P SERVER CHANNEL) ====================
  socket.on(
    'server_chat:send',
    (payload: { body?: string; sharedLocation?: ChatMessageRecord['sharedLocation'] }) => {
      const body = String(payload?.body ?? '').trim().slice(0, 240);
      if (!body) return;
      const displayName = String((user.save as Record<string, unknown>)?.displayName || user.username);
      const msg = addServerChatMessage(socket.id, {
        senderId: user.id,
        senderName: displayName,
        senderCode: user.playerCode,
        body,
        sharedLocation: payload?.sharedLocation ?? null,
      });
      if (!msg) {
        socket.emit('chat:error', { error: 'Enter the world first to use Server Chat!' });
        return;
      }
      io.to(`world:${msg.serverId}`).emit('server_chat:message', msg);
    }
  );

  // ==================== IN-GAME MAP INVITE (SENDS LIVE NOTIFICATION -> ONE-CLICK JOIN MAP!) ====================
  socket.on(
    'world:invite',
    async (payload: { targetUserId?: string; mapKey?: string; areaName?: string; x?: number; y?: number }) => {
      const targetUserId = String(payload?.targetUserId ?? '').trim();
      if (!targetUserId || targetUserId === user.id) return;
      const srv = getSocketServerInfo(socket.id);
      const latestUser = (await getUserById(user.id)) ?? user;
      const displayName = String((latestUser.save as Record<string, unknown>)?.displayName || latestUser.username);
      io.to(`user:${targetUserId}`).emit('notify:map_invite', {
        inviteId: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fromUserId: latestUser.id,
        fromName: displayName,
        fromCode: latestUser.playerCode,
        serverId: srv?.serverId || 'srv-1',
        serverName: srv?.serverName || 'Server #1',
        mapKey: String(payload?.mapKey || 'pehla'),
        areaName: String(payload?.areaName || 'Green Valley'),
        x: Number(payload?.x || 32 * 32 + 16),
        y: Number(payload?.y || 21 * 32 + 16),
      });
    }
  );

  // ==================== LIVE SYNCHRONIZED 2-PLAYER PVP (ARENA AUTO-FIGHT & MAIN-MAP DUELS) ====================
  function extractRealTeamFromSave(save: Record<string, unknown>) {
    const col = Array.isArray(save.collection)
      ? (save.collection as {
          instanceId: string;
          speciesId: string;
          level: number;
          learnedMoves?: string[];
          isUpgraded?: boolean;
        }[])
      : [];
    const ids = Array.isArray(save.activeTeamIds) ? (save.activeTeamIds as string[]) : [];
    const active = ids
      .map((id) => col.find((c) => c.instanceId === id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const list = active.length ? active : col.slice(0, 1);
    return list.length
      ? list
      : [{ instanceId: 'default_0', speciesId: 'lilbloom', level: Math.max(5, Number(save.level || 5)) }];
  }

  socket.on(
    'pvp:challenge',
    async (payload: {
      targetUserId?: string;
      mode?: 'overworld' | 'arena';
      mapKey?: string;
      enemies?: { speciesId: string; level: number }[];
    }) => {
      const targetUserId = String(payload?.targetUserId ?? '').trim();
      if (!targetUserId || targetUserId === user.id) return;
      if (isUserInPvp(user.id) || isUserInPvp(targetUserId)) return;

      const latestUser = (await getUserById(user.id)) ?? user;
      const save = (latestUser.save as Record<string, unknown>) ?? {};
      const displayName = String(save.displayName || latestUser.username);
      const myRealTeam = extractRealTeamFromSave(save);

      if (payload?.mode === 'arena') {
        const targetUser = await getUserById(targetUserId);
        if (!targetUser) return;
        const tSave = (targetUser.save as Record<string, unknown>) ?? {};
        const tName = String(tSave.displayName || targetUser.username || 'Opponent');
        const targetRealTeam = extractRealTeamFromSave(tSave);

        const created = createLivePvpMatch({
          mode: 'arena',
          mapKey: payload?.mapKey || 'arena_1v1',
          p1: { userId: latestUser.id, displayName, team: myRealTeam },
          p2: { userId: targetUser.id, displayName: tName, team: targetRealTeam },
        });
        if (!created) return;

        io.to(`user:${latestUser.id}`).emit('pvp:start', created.p1View);
        io.to(`user:${targetUser.id}`).emit('pvp:start', created.p2View);
        return;
      }

      io.to(`user:${targetUserId}`).emit('notify:pvp_challenge', {
        challengeId: `pvp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fromUserId: latestUser.id,
        fromName: displayName,
        fromCode: latestUser.playerCode,
        level: Number(save.level || 1),
        mapKey: String(payload?.mapKey || 'pehla'),
        enemies: myRealTeam.map((m) => ({ speciesId: m.speciesId, level: m.level })),
      });
    }
  );

  socket.on(
    'pvp:respond',
    async (payload: {
      challengerId?: string;
      mapKey?: string;
      accept?: boolean;
    }) => {
      const challengerId = String(payload?.challengerId ?? '').trim();
      if (!challengerId) return;
      const latestUser = (await getUserById(user.id)) ?? user;
      const save = (latestUser.save as Record<string, unknown>) ?? {};
      const myName = String(save.displayName || latestUser.username);

      if (!payload?.accept) {
        io.to(`user:${challengerId}`).emit('notify:info', {
          text: `${myName} declined your PvP challenge.`,
        });
        return;
      }

      const challenger = await getUserById(challengerId);
      if (!challenger) return;
      const cSave = (challenger.save as Record<string, unknown>) ?? {};
      const cName = String(cSave.displayName || challenger.username || 'Challenger');

      const created = createLivePvpMatch({
        mode: 'overworld',
        mapKey: payload?.mapKey || 'pehla',
        p1: { userId: challenger.id, displayName: cName, team: extractRealTeamFromSave(cSave) },
        p2: { userId: latestUser.id, displayName: myName, team: extractRealTeamFromSave(save) },
      });
      if (!created) {
        io.to(`user:${latestUser.id}`).emit('notify:info', { text: 'Player is already in another battle!' });
        return;
      }

      io.to(`user:${challenger.id}`).emit('pvp:start', created.p1View);
      io.to(`user:${latestUser.id}`).emit('pvp:start', created.p2View);
    }
  );

  socket.on('pvp:action', async (payload: { duelId?: string; action?: PvpActionInput }) => {
    const duelId = String(payload?.duelId ?? '').trim();
    if (!duelId || !payload?.action) return;
    const res = submitPvpAction(duelId, user.id, payload.action);
    if (res.kind === 'error') {
      socket.emit('notify:info', { text: res.error });
      return;
    }
    if (res.kind === 'waiting') {
      io.to(`user:${res.p1UserId}`).emit('pvp:state', res.p1View);
      io.to(`user:${res.p2UserId}`).emit('pvp:state', res.p2View);
      return;
    }
    io.to(`user:${res.p1UserId}`).emit('pvp:turn_resolved', { state: res.p1View, events: res.events });
    io.to(`user:${res.p2UserId}`).emit('pvp:turn_resolved', { state: res.p2View, events: res.events });

    // If an Arena PvP duel just ended, update Room Rounds, Team Score, Swapped Spawns & Leaderboard!
    if (res.p1View.status === 'ended' && res.p1View.mode === 'arena' && res.p1View.winnerUserId) {
      const winnerId = res.p1View.winnerUserId;
      const loserId = winnerId === res.p1UserId ? res.p2UserId : res.p1UserId;
      const scored = await recordArenaDuelResult(winnerId, loserId);
      if (scored) {
        for (const p of scored.room.participants) {
          io.to(`user:${p.userId}`).emit('room:round_update', {
            room: scored.room,
            roundAdvanced: scored.roundAdvanced,
            matchCompleted: scored.matchCompleted,
            roundWinnerName: scored.roundWinnerName,
            roundWinnerTeam: scored.roundWinnerTeam,
          });
        }
      }
    }
  });

  socket.on('world:leave', () => {
    const left = leaveWorldServer(socket.id);
    if (left) {
      socket.leave(`world:${left.serverId}`);
      io.to(`world:${left.serverId}`).emit('world:players', {
        serverId: left.serverId,
        count: left.count,
        maxPlayers: left.maxPlayers,
        players: left.players,
      });
    }
  });

  socket.on(
    'chat:send',
    (payload: { body?: string; sharedLocation?: ChatMessageRecord['sharedLocation'] }) => {
      const now = Date.now();
      const prev = lastChatSentAt.get(user.id) ?? 0;
      if (now - prev < 280) {
        socket.emit('chat:error', { error: 'Slow down! Wait a moment before sending again.' });
        return;
      }

      const body = String(payload?.body ?? '').trim().slice(0, 240);
      if (!body) return;
      lastChatSentAt.set(user.id, now);

      const displayName = String((user.save as Record<string, unknown>)?.displayName || user.username);
      const msg = addGlobalChatMessageFast({
        senderId: user.id,
        senderName: displayName,
        senderCode: user.playerCode,
        body,
        sharedLocation: payload?.sharedLocation ?? null,
      });

      io.to('global').emit('chat:message', msg);
    }
  );

  socket.on(
    'dm:send',
    (payload: { targetUserId?: string; body?: string; sharedLocation?: ChatMessageRecord['sharedLocation'] }) => {
      const targetUserId = String(payload?.targetUserId ?? '').trim();
      const body = String(payload?.body ?? '').trim().slice(0, 240);
      if (!targetUserId || !body) return;

      const displayName = String((user.save as Record<string, unknown>)?.displayName || user.username);
      const msg = addDirectMessageFast({
        senderId: user.id,
        senderName: displayName,
        senderCode: user.playerCode,
        targetUserId,
        body,
        sharedLocation: payload?.sharedLocation ?? null,
      });

      io.to(`user:${user.id}`).to(`user:${targetUserId}`).emit('dm:message', msg);
    }
  );

  socket.on('disconnect', async () => {
    const pvpForfeit = forfeitUserPvpOnDisconnect(user.id);
    if (pvpForfeit) {
      io.to(`user:${pvpForfeit.opponentUserId}`).emit('pvp:turn_resolved', {
        state: pvpForfeit.opponentView,
        events: pvpForfeit.events,
      });
      if (pvpForfeit.opponentView.mode === 'arena') {
        const scored = await recordArenaDuelResult(pvpForfeit.opponentUserId, user.id);
        if (scored) {
          for (const p of scored.room.participants) {
            io.to(`user:${p.userId}`).emit('room:round_update', {
              room: scored.room,
              roundAdvanced: scored.roundAdvanced,
              matchCompleted: scored.matchCompleted,
              roundWinnerName: scored.roundWinnerName,
              roundWinnerTeam: scored.roundWinnerTeam,
            });
          }
        }
      }
    }
    const left = leaveWorldServer(socket.id);
    if (left) {
      io.to(`world:${left.serverId}`).emit('world:players', {
        serverId: left.serverId,
        count: left.count,
        maxPlayers: MAX_PLAYERS_PER_WORLD_SERVER,
        players: left.players,
      });
    }
    onlineSockets.delete(socket.id);
    broadcastOnlineCount();
  });
});

httpServer.listen(PORT, () => {
  console.log(`[ritmon-server] listening on http://localhost:${PORT} (storage: ${getStorageMode()})`);
});
