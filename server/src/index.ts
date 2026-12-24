import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import {
  addDirectMessage,
  addGlobalChatMessage,
  getDirectMessages,
  getRecentGlobalChat,
  getStorageMode,
  getUserById,
  loginUser,
  pruneExpiredChatMessages,
  registerUser,
  searchPlayers,
  signToken,
  updateUserSave,
  verifyToken,
  type ChatMessageRecord,
} from './store.js';
import {
  createBattleRoom,
  getRoomByCode,
  joinBattleRoom,
  kickRoomPlayer,
  leaveBattleRoom,
  listOpenRooms,
  moveRoomSlot,
  startBattleRoom,
  switchRoomTeam,
  toggleRoomReady,
} from './battleRooms.js';
import {
  getWorldServerPlayers,
  joinWorldServer,
  leaveWorldServer,
  listWorldServers,
  MAX_PLAYERS_PER_WORLD_SERVER,
  updateWorldPlayer,
} from './worldServers.js';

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

// Run 1-week (7-day) expired chat cleanup on boot and every 6 hours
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
  const players = await searchPlayers(q, uid);
  res.json({ players });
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
    }) => {
      const latestUser = (await getUserById(user.id)) ?? user;
      const save = (latestUser.save as Record<string, unknown>) ?? {};

      // Leave any old world channel socket room
      for (const rm of socket.rooms) {
        if (rm.startsWith('world:')) socket.leave(rm);
      }

      const joined = joinWorldServer(socket.id, {
        userId: latestUser.id,
        displayName: String(payload?.displayName || save.displayName || latestUser.username),
        playerCode: latestUser.playerCode,
        outfitId: String(payload?.outfitId || save.outfitId || 'dlicom_blue'),
        level: Number(payload?.level || save.level || 1),
        mapKey: payload?.mapKey,
        x: payload?.x,
        y: payload?.y,
        facing: payload?.facing,
        starterChosen: payload?.starterChosen ?? Boolean(save.starterChosen),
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
    }) => {
      const res = updateWorldPlayer(socket.id, payload ?? {});
      if (!res) return;
      if (res.mapChanged) {
        io.to(`world:${res.serverId}`).emit('world:players', {
          serverId: res.serverId,
          count: getWorldServerPlayers(res.serverId).length,
          maxPlayers: MAX_PLAYERS_PER_WORLD_SERVER,
          players: getWorldServerPlayers(res.serverId),
        });
      } else {
        socket.to(`world:${res.serverId}`).emit('world:player_moved', res.player);
      }
    }
  );

  socket.on('world:leave', () => {
    const left = leaveWorldServer(socket.id);
    if (left) {
      socket.leave(`world:${left.serverId}`);
      io.to(`world:${left.serverId}`).emit('world:players', {
        serverId: left.serverId,
        count: left.count,
        maxPlayers: MAX_PLAYERS_PER_WORLD_SERVER,
        players: left.players,
      });
    }
  });

  socket.on(
    'chat:send',
    async (payload: { body?: string; sharedLocation?: ChatMessageRecord['sharedLocation'] }) => {
      const now = Date.now();
      const prev = lastChatSentAt.get(user.id) ?? 0;
      if (now - prev < 650) {
        socket.emit('chat:error', { error: 'Slow down! Wait a moment before sending again.' });
        return;
      }

      const body = String(payload?.body ?? '').trim().slice(0, 240);
      if (!body) return;
      lastChatSentAt.set(user.id, now);

      const latestUser = (await getUserById(user.id)) ?? user;
      const displayName = String((latestUser.save as Record<string, unknown>)?.displayName || latestUser.username);
      const msg = await addGlobalChatMessage({
        senderId: latestUser.id,
        senderName: displayName,
        senderCode: latestUser.playerCode,
        body,
        sharedLocation: payload?.sharedLocation ?? null,
      });

      io.to('global').emit('chat:message', msg);
    }
  );

  socket.on(
    'dm:send',
    async (payload: { targetUserId?: string; body?: string; sharedLocation?: ChatMessageRecord['sharedLocation'] }) => {
      const targetUserId = String(payload?.targetUserId ?? '').trim();
      const body = String(payload?.body ?? '').trim().slice(0, 240);
      if (!targetUserId || !body) return;

      const latestUser = (await getUserById(user.id)) ?? user;
      const displayName = String((latestUser.save as Record<string, unknown>)?.displayName || latestUser.username);
      const msg = await addDirectMessage({
        senderId: latestUser.id,
        senderName: displayName,
        senderCode: latestUser.playerCode,
        targetUserId,
        body,
        sharedLocation: payload?.sharedLocation ?? null,
      });

      io.to(`user:${latestUser.id}`).to(`user:${targetUserId}`).emit('dm:message', msg);
    }
  );

  socket.on('disconnect', () => {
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
