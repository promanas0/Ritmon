/**
 * RITMON Main Open-World Server Channels (12 Players Max per Server) + Server Chat + Arena Channels
 */

export const MAX_PLAYERS_PER_WORLD_SERVER = 12;

export interface VillageSpawnPoint {
  slotIndex: number;
  houseName: string;
  mapKey: string;
  regionName: string;
  x: number;
  y: number;
  facing: 'up' | 'down' | 'left' | 'right';
}

export const VILLAGE1_HOUSE_SPAWNS: VillageSpawnPoint[] = [
  // All 12 slots spawn right outside DIFFERENT houses/yards of 1st Village (`pehla`) so players immediately share the village map & see each other live!
  { slotIndex: 0, houseName: 'House 1 Front Yard', mapKey: 'pehla', regionName: 'Green Valley', x: 14 * 32 + 16, y: 14 * 32 + 16, facing: 'down' },
  { slotIndex: 1, houseName: 'House 2 Front Yard', mapKey: 'pehla', regionName: 'Green Valley', x: 30 * 32 + 16, y: 13 * 32 + 16, facing: 'down' },
  { slotIndex: 2, houseName: 'Research Lab Courtyard', mapKey: 'pehla', regionName: 'Green Valley', x: 49 * 32 + 16, y: 14 * 32 + 16, facing: 'down' },
  { slotIndex: 3, houseName: 'Village Inn Courtyard', mapKey: 'pehla', regionName: 'Green Valley', x: 16 * 32 + 16, y: 34 * 32 + 16, facing: 'down' },
  { slotIndex: 4, houseName: "Gardener's Porch (House 5)", mapKey: 'pehla', regionName: 'Green Valley', x: 45 * 32 + 16, y: 34 * 32 + 16, facing: 'down' },
  { slotIndex: 5, houseName: 'Village Center Square', mapKey: 'pehla', regionName: 'Green Valley', x: 32 * 32 + 16, y: 21 * 32 + 16, facing: 'down' },
  { slotIndex: 6, houseName: 'West Meadow Path', mapKey: 'pehla', regionName: 'Green Valley', x: 22 * 32 + 16, y: 21 * 32 + 16, facing: 'right' },
  { slotIndex: 7, houseName: 'East Village Road', mapKey: 'pehla', regionName: 'Green Valley', x: 42 * 32 + 16, y: 21 * 32 + 16, facing: 'left' },
  { slotIndex: 8, houseName: 'North Village Lane', mapKey: 'pehla', regionName: 'Green Valley', x: 22 * 32 + 16, y: 15 * 32 + 16, facing: 'down' },
  { slotIndex: 9, houseName: 'South Village Path', mapKey: 'pehla', regionName: 'Green Valley', x: 30 * 32 + 16, y: 30 * 32 + 16, facing: 'up' },
  { slotIndex: 10, houseName: 'East Garden Square', mapKey: 'pehla', regionName: 'Green Valley', x: 40 * 32 + 16, y: 15 * 32 + 16, facing: 'down' },
  { slotIndex: 11, houseName: 'West Fountain Path', mapKey: 'pehla', regionName: 'Green Valley', x: 26 * 32 + 16, y: 26 * 32 + 16, facing: 'up' },
];

export const STARTER_LAB_SPAWN: VillageSpawnPoint = {
  slotIndex: 2,
  houseName: 'Ritmon Research Lab',
  mapKey: 'pehla_lab',
  regionName: 'Green Valley',
  x: 7 * 32 + 16,
  y: 7 * 32 + 16,
  facing: 'up',
};

export interface ServerChatMessage {
  id: string;
  serverId: string;
  senderId: string;
  senderName: string;
  senderCode: string;
  body: string;
  sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null;
  createdAt: string;
}

export interface LiveWorldPlayer {
  socketId: string;
  userId: string;
  displayName: string;
  playerCode: string;
  outfitId: string;
  level: number;
  slotIndex: number;
  team?: 'A' | 'B' | null;
  activeTeam?: { speciesId: string; level: number }[];
  mapKey: string;
  x: number;
  y: number;
  facing: 'up' | 'down' | 'left' | 'right';
  moving: boolean;
  running: boolean;
  updatedAt: number;
}

interface WorldServerChannel {
  id: string;
  index: number;
  name: string;
  maxPlayers: number;
  isArena?: boolean;
  players: Map<string, LiveWorldPlayer>;
  chatHistory: ServerChatMessage[];
}

const channels = new Map<string, WorldServerChannel>();
const socketToServer = new Map<string, string>();

function getOrCreateChannel(index: number): WorldServerChannel {
  const id = `srv-${index}`;
  let ch = channels.get(id);
  if (!ch) {
    ch = {
      id,
      index,
      name: `Server #${index}`,
      maxPlayers: MAX_PLAYERS_PER_WORLD_SERVER,
      players: new Map(),
      chatHistory: [],
    };
    channels.set(id, ch);
  }
  return ch;
}

function getOrCreateArenaChannel(roomCode: string): WorldServerChannel {
  const clean = roomCode.trim().toUpperCase();
  const id = `arena-${clean}`;
  let ch = channels.get(id);
  if (!ch) {
    ch = {
      id,
      index: 999,
      name: `Arena ${clean}`,
      maxPlayers: 20,
      isArena: true,
      players: new Map(),
      chatHistory: [],
    };
    channels.set(id, ch);
  }
  return ch;
}

getOrCreateChannel(1);

function findOpenSlotIndex(ch: WorldServerChannel): number {
  const used = new Set(Array.from(ch.players.values()).map((p) => p.slotIndex));
  for (let i = 0; i < ch.maxPlayers; i++) {
    if (!used.has(i)) return i;
  }
  return 0;
}

export function listWorldServers() {
  return Array.from(channels.values())
    .filter((ch) => !ch.isArena)
    .sort((a, b) => a.index - b.index)
    .map((ch) => ({
      serverId: ch.id,
      serverName: ch.name,
      count: ch.players.size,
      maxPlayers: ch.maxPlayers,
    }));
}

export function getWorldServerPlayers(serverId: string): LiveWorldPlayer[] {
  const ch = channels.get(serverId);
  if (!ch) return [];
  return Array.from(ch.players.values());
}

export function getSocketServerInfo(socketId: string): { serverId: string; serverName: string; isArena?: boolean } | null {
  const sid = socketToServer.get(socketId);
  if (!sid) return null;
  const ch = channels.get(sid);
  if (!ch) return null;
  return { serverId: ch.id, serverName: ch.name, isArena: ch.isArena };
}

export function addServerChatMessage(
  socketId: string,
  msg: Omit<ServerChatMessage, 'id' | 'serverId' | 'createdAt'>
): ServerChatMessage | null {
  const serverId = socketToServer.get(socketId);
  if (!serverId) return null;
  const ch = channels.get(serverId);
  if (!ch) return null;
  const full: ServerChatMessage = {
    id: `srvmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    serverId,
    ...msg,
    body: msg.body.trim().slice(0, 240),
    createdAt: new Date().toISOString(),
  };
  ch.chatHistory.push(full);
  if (ch.chatHistory.length > 80) ch.chatHistory.shift();
  return full;
}

export function deleteServerChatMessage(msgId: string): { serverId: string; msgId: string } | null {
  for (const ch of channels.values()) {
    const idx = ch.chatHistory.findIndex((m) => m.id === msgId);
    if (idx >= 0) {
      ch.chatHistory.splice(idx, 1);
      return { serverId: ch.id, msgId };
    }
  }
  return null;
}

export function listAllServerChatMessages(): ServerChatMessage[] {
  const all: ServerChatMessage[] = [];
  for (const ch of channels.values()) {
    all.push(...ch.chatHistory);
  }
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-120);
}

export function joinWorldServer(
  socketId: string,
  info: {
    userId: string;
    displayName: string;
    playerCode: string;
    outfitId: string;
    level: number;
    team?: 'A' | 'B' | null;
    activeTeam?: { speciesId: string; level: number }[];
    mapKey?: string;
    x?: number;
    y?: number;
    facing?: 'up' | 'down' | 'left' | 'right';
    starterChosen?: boolean;
    preferredServerId?: string;
    arenaRoomCode?: string;
  }
): {
  serverId: string;
  serverName: string;
  count: number;
  maxPlayers: number;
  slotIndex: number;
  assignedSpawn: VillageSpawnPoint;
  players: LiveWorldPlayer[];
  serverChatHistory: ServerChatMessage[];
} {
  leaveWorldServer(socketId);
  for (const ch of channels.values()) {
    for (const [sid, pl] of ch.players.entries()) {
      if (pl.userId === info.userId) {
        ch.players.delete(sid);
        socketToServer.delete(sid);
      }
    }
  }

  let target: WorldServerChannel | undefined;
  if (info.arenaRoomCode) {
    target = getOrCreateArenaChannel(info.arenaRoomCode);
  } else if (info.preferredServerId && channels.has(info.preferredServerId)) {
    const pref = channels.get(info.preferredServerId)!;
    if (pref.players.size < pref.maxPlayers) target = pref;
  }

  if (!target) {
    const sorted = Array.from(channels.values())
      .filter((ch) => !ch.isArena)
      .sort((a, b) => a.index - b.index);
    target = sorted.find((ch) => ch.players.size < ch.maxPlayers);
    if (!target) {
      const nextIdx = (sorted[sorted.length - 1]?.index ?? 0) + 1;
      target = getOrCreateChannel(nextIdx);
    }
  }

  const slotIndex = findOpenSlotIndex(target);
  const assignedSpawn = VILLAGE1_HOUSE_SPAWNS[slotIndex % VILLAGE1_HOUSE_SPAWNS.length];
  const effectiveSpawn = info.starterChosen === false ? STARTER_LAB_SPAWN : assignedSpawn;
  const inVillage1 =
    !info.mapKey ||
    ['pehla', 'pehla_house01', 'pehla_house02', 'pehla_lab', 'pehla_inn', 'pehla_house05'].includes(info.mapKey);

  // Sync the server's initial live position with effectiveSpawn whenever spawning into Village 1!
  const startMap = inVillage1 && !info.arenaRoomCode ? effectiveSpawn.mapKey : info.mapKey || effectiveSpawn.mapKey;
  const startX =
    inVillage1 && !info.arenaRoomCode
      ? effectiveSpawn.x
      : Number.isFinite(info.x)
        ? Number(info.x)
        : effectiveSpawn.x;
  const startY =
    inVillage1 && !info.arenaRoomCode
      ? effectiveSpawn.y
      : Number.isFinite(info.y)
        ? Number(info.y)
        : effectiveSpawn.y;

  const livePlayer: LiveWorldPlayer = {
    socketId,
    userId: info.userId,
    displayName: info.displayName,
    playerCode: info.playerCode,
    outfitId: info.outfitId || 'dlicom_blue',
    level: Math.max(1, Number(info.level || 1)),
    slotIndex,
    team: info.team ?? null,
    activeTeam: Array.isArray(info.activeTeam) ? info.activeTeam.slice(0, 3) : undefined,
    mapKey: startMap,
    x: startX,
    y: startY,
    facing: info.facing || effectiveSpawn.facing,
    moving: false,
    running: false,
    updatedAt: Date.now(),
  };

  target.players.set(socketId, livePlayer);
  socketToServer.set(socketId, target.id);

  return {
    serverId: target.id,
    serverName: target.name,
    count: target.players.size,
    maxPlayers: target.maxPlayers,
    slotIndex,
    assignedSpawn: effectiveSpawn,
    players: Array.from(target.players.values()),
    serverChatHistory: [...target.chatHistory],
  };
}

export function updateWorldPlayer(
  socketId: string,
  patch: {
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
  }
): { serverId: string; player: LiveWorldPlayer; mapChanged: boolean; maxPlayers: number } | null {
  const serverId = socketToServer.get(socketId);
  if (!serverId) return null;
  const ch = channels.get(serverId);
  if (!ch) return null;
  const player = ch.players.get(socketId);
  if (!player) return null;

  const prevMap = player.mapKey;
  if (typeof patch.mapKey === 'string' && patch.mapKey) player.mapKey = patch.mapKey;
  if (typeof patch.x === 'number' && Number.isFinite(patch.x)) player.x = patch.x;
  if (typeof patch.y === 'number' && Number.isFinite(patch.y)) player.y = patch.y;
  if (patch.facing === 'up' || patch.facing === 'down' || patch.facing === 'left' || patch.facing === 'right') {
    player.facing = patch.facing;
  }
  if (typeof patch.moving === 'boolean') player.moving = patch.moving;
  if (typeof patch.running === 'boolean') player.running = patch.running;
  if (typeof patch.outfitId === 'string' && patch.outfitId) player.outfitId = patch.outfitId;
  if (typeof patch.level === 'number' && Number.isFinite(patch.level)) player.level = Math.max(1, patch.level);
  if (typeof patch.displayName === 'string' && patch.displayName) player.displayName = patch.displayName.slice(0, 24);
  if (patch.team !== undefined) player.team = patch.team;
  if (Array.isArray(patch.activeTeam)) player.activeTeam = patch.activeTeam.slice(0, 3);
  player.updatedAt = Date.now();

  return { serverId, player, mapChanged: prevMap !== player.mapKey, maxPlayers: ch.maxPlayers };
}

export function leaveWorldServer(socketId: string): { serverId: string; count: number; maxPlayers: number; players: LiveWorldPlayer[] } | null {
  const serverId = socketToServer.get(socketId);
  if (!serverId) return null;
  socketToServer.delete(socketId);
  const ch = channels.get(serverId);
  if (!ch) return null;
  ch.players.delete(socketId);

  const remaining = Array.from(ch.players.values());
  const maxPlayers = ch.maxPlayers;
  if (ch.players.size === 0 && (ch.isArena || ch.index > 1)) {
    channels.delete(serverId);
  }
  return { serverId, count: remaining.length, maxPlayers, players: remaining };
}
