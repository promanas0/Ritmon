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
  buildServerOwnedRitmon,
  calcServerRitmonMaxHp,
  deleteGlobalChatMessage,
  ensureAdminHasAllRitmons,
  getActiveTimeoutRemainingMins,
  getDirectMessages,
  getModerationFromSave,
  getRecentGlobalChat,
  getServerRitmonSpecs,
  getStorageMode,
  getUserById,
  isAdminUser,
  listAllUsersForAdmin,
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
  findActiveRoomForUsers,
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
  updateBattleRoomSettings,
} from './battleRooms.js';
import {
  addServerChatMessage,
  deleteServerChatMessage,
  getSocketServerInfo,
  getWorldServerPlayers,
  joinWorldServer,
  leaveWorldServer,
  listAllServerChatMessages,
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
import { parseVoiceRole, synthesizeNeuralVoice } from './voiceTts.js';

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

// Studio-Quality English Human Neural Voice Pack Endpoint (cached MP3s)
app.get('/api/tts', async (req: Request, res: Response) => {
  try {
    const role = parseVoiceRole(req.query.role);
    const text = String(req.query.text ?? '').trim();
    if (!text || text.length > 400) {
      res.status(400).json({ error: 'Invalid TTS text' });
      return;
    }
    const mp3 = await synthesizeNeuralVoice(role, text);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(mp3);
  } catch (err) {
    console.warn('[TTS] Neural synthesis failed:', err instanceof Error ? err.message : err);
    res.status(503).json({ error: 'TTS unavailable' });
  }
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
    let authedUser = result.user;
    if (isAdminUser(authedUser)) {
      authedUser = await ensureAdminHasAllRitmons(authedUser);
    }
    const token = signToken(authedUser.id);
    res.status(201).json({
      token,
      user: {
        id: authedUser.id,
        username: authedUser.username,
        playerCode: authedUser.playerCode,
        isAdmin: isAdminUser(authedUser),
      },
      save: authedUser.save,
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
    const mod = getModerationFromSave(result.user.save);
    if (mod.banned && !isAdminUser(result.user)) {
      res.status(403).json({ error: `Account banned by Admin.${mod.banReason ? ` Reason: ${mod.banReason}` : ''}` });
      return;
    }
    let authedUser = result.user;
    if (isAdminUser(authedUser)) {
      authedUser = await ensureAdminHasAllRitmons(authedUser);
    }
    const token = signToken(authedUser.id);
    res.json({
      token,
      user: {
        id: authedUser.id,
        username: authedUser.username,
        playerCode: authedUser.playerCode,
        isAdmin: isAdminUser(authedUser),
      },
      save: authedUser.save,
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
  const mod = getModerationFromSave(user.save);
  if (mod.banned && !isAdminUser(user)) {
    res.status(403).json({ error: `Account banned by Admin.${mod.banReason ? ` Reason: ${mod.banReason}` : ''}` });
    return;
  }
  const synced = isAdminUser(user) ? await ensureAdminHasAllRitmons(user) : user;
  res.json({
    user: { id: synced.id, username: synced.username, playerCode: synced.playerCode, isAdmin: isAdminUser(synced) },
    save: synced.save,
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

app.post('/api/rooms/:code/settings', async (req: Request, res: Response) => {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  const result = await updateBattleRoomSettings(String(req.params.code), uid, req.body ?? {});
  if (result.error || !result.room) {
    res.status(400).json({ error: result.error ?? 'Cannot update room settings.' });
    return;
  }
  io.to(`room:${result.room.code}`).emit('room:state', { room: result.room });
  io.to('global').emit('rooms:updated', { rooms: listOpenRooms() });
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

// ==================== ADMIN DASHBOARD API (STRICTLY @promanas ONLY!) ====================
async function requireAdmin(req: Request, res: Response) {
  const uid = extractUserId(req);
  if (!uid) {
    res.status(401).json({ error: 'Not authenticated.' });
    return null;
  }
  const user = await getUserById(uid);
  if (!user || !isAdminUser(user)) {
    res.status(403).json({ error: 'Admin access restricted to @promanas only.' });
    return null;
  }
  return user;
}

app.get('/api/admin/overview', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const onlineSet = new Set(onlineSockets.values());
  const q = String(req.query.q ?? '').trim();
  const allUsers = await listAllUsersForAdmin(q);
  const globalMessages = await getRecentGlobalChat(80);
  const serverMessages = listAllServerChatMessages();

  res.json({
    players: allUsers.map((u) => {
      const s = u.save ?? {};
      const col = Array.isArray(s.collection) ? (s.collection as Record<string, unknown>[]) : [];
      const mod = getModerationFromSave(s);
      return {
        id: u.id,
        username: u.username,
        displayName: String(s.displayName || u.username),
        playerCode: u.playerCode,
        isAdmin: isAdminUser(u),
        online: onlineSet.has(u.id),
        level: Number(s.level || 1),
        coins: Number(s.coins || 0),
        currentMap: String(s.currentMap || 'pehla'),
        regionName: String(s.regionName || 'Green Valley'),
        ritmonCount: col.length,
        ritmons: col.slice(0, 80).map((c) => ({
          instanceId: String(c.instanceId),
          speciesId: String(c.speciesId),
          level: Number(c.level || 1),
        })),
        banned: Boolean(mod.banned),
        banReason: mod.banReason || '',
        timeoutUntil: mod.timeoutUntil || null,
        timeoutRemainingMins: getActiveTimeoutRemainingMins(s),
      };
    }),
    globalMessages,
    serverMessages,
  });
});

app.post('/api/admin/sync-all-ritmons', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const updated = await ensureAdminHasAllRitmons(admin);
  io.to(`user:${admin.id}`).emit('admin:save_sync', {
    save: updated.save,
    notice: '🛡 All 70 Ritmons synced to your Admin account!',
  });
  res.json({ ok: true, count: Array.isArray(updated.save.collection) ? updated.save.collection.length : 0, save: updated.save });
});

app.post('/api/admin/player/:userId/ban', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const targetId = String(req.params.userId || '').trim();
  const target = await getUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Player not found.' });
    return;
  }
  if (isAdminUser(target)) {
    res.status(400).json({ error: 'Cannot ban the Admin account!' });
    return;
  }
  const banned = Boolean(req.body?.banned);
  const banReason = String(req.body?.reason ?? '').trim().slice(0, 140);
  const curMod = getModerationFromSave(target.save);
  const updated = await updateUserSave(
    target.id,
    { moderation: { ...curMod, banned, banReason: banned ? banReason : '' } },
    true
  );

  if (banned) {
    io.to(`user:${target.id}`).emit('admin:kicked', {
      reason: `You have been banned by Admin promanas.${banReason ? ` Reason: ${banReason}` : ''}`,
    });
    for (const [sid, uid] of onlineSockets.entries()) {
      if (uid === target.id) {
        io.sockets.sockets.get(sid)?.disconnect(true);
      }
    }
  }
  res.json({ ok: true, banned, user: updated?.username });
});

app.post('/api/admin/player/:userId/timeout', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const targetId = String(req.params.userId || '').trim();
  const target = await getUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Player not found.' });
    return;
  }
  if (isAdminUser(target)) {
    res.status(400).json({ error: 'Cannot timeout the Admin account!' });
    return;
  }
  const minutes = Math.max(0, Math.min(10080, Number(req.body?.minutes ?? 0)));
  const timeoutReason = String(req.body?.reason ?? '').trim().slice(0, 140);
  const timeoutUntil = minutes > 0 ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
  const curMod = getModerationFromSave(target.save);
  await updateUserSave(
    target.id,
    { moderation: { ...curMod, timeoutUntil, timeoutReason: minutes > 0 ? timeoutReason : '' } },
    true
  );

  io.to(`user:${target.id}`).emit('notify:info', {
    text:
      minutes > 0
        ? `⏳ Admin promanas timed you out from chat for ${minutes} min(s).${timeoutReason ? ` (${timeoutReason})` : ''}`
        : '✔ Your chat timeout has been removed by Admin promanas.',
  });
  res.json({ ok: true, timeoutUntil, minutes });
});

app.post('/api/admin/player/:userId/level', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const targetId = String(req.params.userId || '').trim();
  const target = await getUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Player not found.' });
    return;
  }
  const specs = new Map(getServerRitmonSpecs().map((s) => [s.id, s]));
  const patch: Record<string, unknown> = {};
  const notices: string[] = [];

  if (req.body?.playerLevel !== undefined && req.body?.playerLevel !== '') {
    const lv = Math.max(1, Math.min(100, Math.floor(Number(req.body.playerLevel))));
    patch.level = lv;
    patch.xp = 0;
    notices.push(`Trainer LV.${lv}`);
  }
  if (req.body?.coins !== undefined && req.body?.coins !== '') {
    const coins = Math.max(0, Math.min(9999999, Math.floor(Number(req.body.coins))));
    patch.coins = coins;
    notices.push(`${coins} Coins`);
  }

  const col = Array.isArray(target.save?.collection) ? [...(target.save.collection as Record<string, unknown>[])] : [];
  const allLvRaw = req.body?.allRitmonsLevel;
  const singleInstId = typeof req.body?.instanceId === 'string' ? req.body.instanceId : '';
  const singleLvRaw = req.body?.ritmonLevel;

  if (allLvRaw !== undefined && allLvRaw !== '') {
    const rLv = Math.max(1, Math.min(100, Math.floor(Number(allLvRaw))));
    patch.collection = col.map((c) => {
      const sp = specs.get(String(c.speciesId || ''));
      const maxHp = sp ? calcServerRitmonMaxHp(sp, rLv) : Math.max(20, rLv * 4 + 20);
      return { ...c, level: rLv, xp: 0, maxHp, currentHp: maxHp, isUpgraded: rLv >= 50 || sp?.stage === 'evolved' };
    });
    notices.push(`All Ritmons LV.${rLv}`);
  } else if (singleInstId && singleLvRaw !== undefined && singleLvRaw !== '') {
    const rLv = Math.max(1, Math.min(100, Math.floor(Number(singleLvRaw))));
    patch.collection = col.map((c) => {
      if (String(c.instanceId) !== singleInstId) return c;
      const sp = specs.get(String(c.speciesId || ''));
      const maxHp = sp ? calcServerRitmonMaxHp(sp, rLv) : Math.max(20, rLv * 4 + 20);
      return { ...c, level: rLv, xp: 0, maxHp, currentHp: maxHp, isUpgraded: rLv >= 50 || sp?.stage === 'evolved' };
    });
    notices.push(`Ritmon LV.${rLv}`);
  }

  const updated = await updateUserSave(target.id, patch);
  if (updated) {
    io.to(`user:${target.id}`).emit('admin:save_sync', {
      save: updated.save,
      notice: `🛡 Admin updated your stats: ${notices.join(', ')}!`,
    });
  }
  res.json({ ok: true, save: updated?.save });
});

app.post('/api/admin/player/:userId/gift-ritmon', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const targetId = String(req.params.userId || '').trim();
  const target = await getUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'Player not found.' });
    return;
  }
  const speciesId = String(req.body?.speciesId || '').trim().toLowerCase();
  const sp = getServerRitmonSpecs().find((s) => s.id === speciesId);
  if (!sp) {
    res.status(400).json({ error: `Unknown Ritmon species: ${speciesId}` });
    return;
  }
  const level = Math.max(1, Math.min(100, Math.floor(Number(req.body?.level ?? 15))));
  const gifted = buildServerOwnedRitmon(sp, level);
  const col = Array.isArray(target.save?.collection) ? [...(target.save.collection as Record<string, unknown>[])] : [];
  col.push(gifted);
  const activeTeamIds = Array.isArray(target.save?.activeTeamIds) ? [...(target.save.activeTeamIds as string[])] : [];
  if (activeTeamIds.length < 3) activeTeamIds.push(String(gifted.instanceId));

  const updated = await updateUserSave(target.id, {
    starterChosen: true,
    collection: col,
    activeTeamIds,
  });
  if (updated) {
    io.to(`user:${target.id}`).emit('admin:save_sync', {
      save: updated.save,
      notice: `🎁 Admin promanas gifted you Lv.${level} ${sp.name}!`,
    });
  }
  res.json({ ok: true, gifted, save: updated?.save });
});

app.delete('/api/admin/chat/global/:msgId', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const msgId = String(req.params.msgId || '').trim();
  await deleteGlobalChatMessage(msgId);
  io.to('global').emit('chat:deleted', { channel: 'global', id: msgId });
  res.json({ ok: true, id: msgId });
});

app.delete('/api/admin/chat/server/:msgId', async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const msgId = String(req.params.msgId || '').trim();
  const removed = deleteServerChatMessage(msgId);
  if (removed) {
    io.to(`world:${removed.serverId}`).emit('chat:deleted', { channel: 'server', id: msgId });
  } else {
    io.to('global').emit('chat:deleted', { channel: 'server', id: msgId });
  }
  res.json({ ok: true, id: msgId });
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
    async (payload: { body?: string; sharedLocation?: ChatMessageRecord['sharedLocation'] }) => {
      const latest = (await getUserById(user.id)) ?? user;
      const remTimeout = getActiveTimeoutRemainingMins(latest.save);
      if (remTimeout > 0 && !isAdminUser(latest)) {
        socket.emit('chat:error', { error: `⏳ You are timed out from chat for ${remTimeout} more min(s).` });
        return;
      }
      const body = String(payload?.body ?? '').trim().slice(0, 240);
      if (!body) return;
      const displayName = String((latest.save as Record<string, unknown>)?.displayName || latest.username);
      const msg = addServerChatMessage(socket.id, {
        senderId: latest.id,
        senderName: displayName,
        senderCode: latest.playerCode,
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
  function extractRealTeamFromSave(save: Record<string, unknown>, maxRitmons = 3) {
    const limit = Math.max(1, Math.min(6, Number(maxRitmons || 3)));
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
    const chosen: typeof col = [];
    const seen = new Set<string>();
    // 1. Add player's chosen activeTeam order first
    for (const id of ids) {
      const found = col.find((c) => c.instanceId === id);
      if (found && !seen.has(found.instanceId)) {
        seen.add(found.instanceId);
        chosen.push(found);
      }
      if (chosen.length >= limit) break;
    }
    // 2. If room allows >3 (e.g. 6 Ritmons) or player has <limit active, fill remaining slots with highest-level collection Ritmons!
    if (chosen.length < limit) {
      const extras = col
        .filter((c) => !seen.has(c.instanceId))
        .sort((a, b) => Number(b.level || 1) - Number(a.level || 1));
      for (const extra of extras) {
        chosen.push(extra);
        if (chosen.length >= limit) break;
      }
    }
    const finalList = chosen.slice(0, limit);
    return finalList.length
      ? finalList
      : [{ instanceId: 'default_0', speciesId: 'lilbloom', level: Math.max(5, Number(save.level || 5)) }];
  }

  socket.on(
    'pvp:challenge',
    async (payload: {
      targetUserId?: string;
      mode?: 'overworld' | 'arena';
      mapKey?: string;
      roomCode?: string;
      enemies?: { speciesId: string; level: number }[];
    }) => {
      const targetUserId = String(payload?.targetUserId ?? '').trim();
      if (!targetUserId || targetUserId === user.id) return;
      if (isUserInPvp(user.id) || isUserInPvp(targetUserId)) return;

      const latestUser = (await getUserById(user.id)) ?? user;
      const save = (latestUser.save as Record<string, unknown>) ?? {};
      const displayName = String(save.displayName || latestUser.username);

      if (payload?.mode === 'arena') {
        const targetUser = await getUserById(targetUserId);
        if (!targetUser) return;
        const tSave = (targetUser.save as Record<string, unknown>) ?? {};
        const tName = String(tSave.displayName || targetUser.username || 'Opponent');

        // Look up the exact active Battle Room so ALL room rules (Level, HP, Max Ritmons, Items) are strictly enforced!
        const activeRoom =
          (payload.roomCode ? getRoomByCode(payload.roomCode) : null) ??
          findActiveRoomForUsers(latestUser.id, targetUser.id);
        const roomRules = activeRoom
          ? {
              useMainLevel: activeRoom.settings.useMainLevel,
              hpMode: activeRoom.settings.hpMode,
              maxRitmons: activeRoom.settings.maxRitmons,
              allowItems: activeRoom.settings.allowItems,
            }
          : undefined;
        const maxRitmons = roomRules?.maxRitmons ?? 3;

        const myRealTeam = extractRealTeamFromSave(save, maxRitmons);
        const targetRealTeam = extractRealTeamFromSave(tSave, maxRitmons);

        const created = createLivePvpMatch({
          mode: 'arena',
          mapKey: payload?.mapKey || activeRoom?.arenaMapKey || 'arena_1v1',
          rules: roomRules,
          p1: { userId: latestUser.id, displayName, team: myRealTeam },
          p2: { userId: targetUser.id, displayName: tName, team: targetRealTeam },
        });
        if (!created) return;

        io.to(`user:${latestUser.id}`).emit('pvp:start', created.p1View);
        io.to(`user:${targetUser.id}`).emit('pvp:start', created.p2View);
        return;
      }

      const myRealTeam = extractRealTeamFromSave(save, 3);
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
    async (payload: { body?: string; sharedLocation?: ChatMessageRecord['sharedLocation'] }) => {
      const latest = (await getUserById(user.id)) ?? user;
      const remTimeout = getActiveTimeoutRemainingMins(latest.save);
      if (remTimeout > 0 && !isAdminUser(latest)) {
        socket.emit('chat:error', { error: `⏳ You are timed out from chat for ${remTimeout} more min(s).` });
        return;
      }
      const now = Date.now();
      const prev = lastChatSentAt.get(user.id) ?? 0;
      if (now - prev < 280) {
        socket.emit('chat:error', { error: 'Slow down! Wait a moment before sending again.' });
        return;
      }

      const body = String(payload?.body ?? '').trim().slice(0, 240);
      if (!body) return;
      lastChatSentAt.set(user.id, now);

      const displayName = String((latest.save as Record<string, unknown>)?.displayName || latest.username);
      const msg = addGlobalChatMessageFast({
        senderId: latest.id,
        senderName: displayName,
        senderCode: latest.playerCode,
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
