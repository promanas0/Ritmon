/**
 * RITMON Main Open-World Server Channels (12 Players Max per Server)
 *
 * - Every time players press the main PLAY button, they join an active open-world server channel
 *   holding up to 12 live multiplayer trainers (`Server #1`, `Server #2`, ...).
 * - Each of the 12 slots in a server maps to a DIFFERENT house / home spot in 1st Village (`pehla`),
 *   so multiple players entering the same server spawn in separate Village 1 houses and meet live
 *   when stepping outside!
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
  // Slots 0..4: The 5 distinct enterable houses in 1st Village (pehla)
  { slotIndex: 0, houseName: "Player's Home (House 1)", mapKey: 'pehla_house01', regionName: 'Green Valley', x: 5 * 32 + 16, y: 5 * 32 + 16, facing: 'down' },
  { slotIndex: 1, houseName: 'Kitchen Cottage (House 2)', mapKey: 'pehla_house02', regionName: 'Green Valley', x: 5 * 32 + 16, y: 5 * 32 + 16, facing: 'down' },
  { slotIndex: 2, houseName: 'Ritmon Research Lab', mapKey: 'pehla_lab', regionName: 'Green Valley', x: 7 * 32 + 16, y: 7 * 32 + 16, facing: 'up' },
  { slotIndex: 3, houseName: 'Green Valley Inn', mapKey: 'pehla_inn', regionName: 'Green Valley', x: 6 * 32 + 16, y: 6 * 32 + 16, facing: 'down' },
  { slotIndex: 4, houseName: "Gardener's House (House 5)", mapKey: 'pehla_house05', regionName: 'Green Valley', x: 5 * 32 + 16, y: 5 * 32 + 16, facing: 'down' },
  // Slots 5..11: Distinct front porches & village squares around 1st Village (pehla)
  { slotIndex: 5, houseName: 'House 1 Front Yard', mapKey: 'pehla', regionName: 'Green Valley', x: 14 * 32 + 16, y: 14 * 32 + 16, facing: 'down' },
  { slotIndex: 6, houseName: 'House 2 Front Yard', mapKey: 'pehla', regionName: 'Green Valley', x: 30 * 32 + 16, y: 13 * 32 + 16, facing: 'down' },
  { slotIndex: 7, houseName: 'Research Lab Courtyard', mapKey: 'pehla', regionName: 'Green Valley', x: 49 * 32 + 16, y: 14 * 32 + 16, facing: 'down' },
  { slotIndex: 8, houseName: 'Village Inn Courtyard', mapKey: 'pehla', regionName: 'Green Valley', x: 16 * 32 + 16, y: 34 * 32 + 16, facing: 'down' },
  { slotIndex: 9, houseName: "Gardener's Porch", mapKey: 'pehla', regionName: 'Green Valley', x: 45 * 32 + 16, y: 34 * 32 + 16, facing: 'down' },
  { slotIndex: 10, houseName: 'Village Center Square', mapKey: 'pehla', regionName: 'Green Valley', x: 32 * 32 + 16, y: 21 * 32 + 16, facing: 'down' },
  { slotIndex: 11, houseName: 'West Meadow Path', mapKey: 'pehla', regionName: 'Green Valley', x: 22 * 32 + 16, y: 21 * 32 + 16, facing: 'right' },
];

export interface LiveWorldPlayer {
  socketId: string;
  userId: string;
  displayName: string;
  playerCode: string;
  outfitId: string;
  level: number;
  slotIndex: number;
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
  players: Map<string, LiveWorldPlayer>; // socketId -> player
}

const channels = new Map<string, WorldServerChannel>();
const socketToServer = new Map<string, string>(); // socketId -> serverId

function getOrCreateChannel(index: number): WorldServerChannel {
  const id = `srv-${index}`;
  let ch = channels.get(id);
  if (!ch) {
    ch = {
      id,
      index,
      name: `Server #${index}`,
      players: new Map(),
    };
    channels.set(id, ch);
  }
  return ch;
}

// Always keep Server #1 warm
getOrCreateChannel(1);

function findOpenSlotIndex(ch: WorldServerChannel): number {
  const used = new Set(Array.from(ch.players.values()).map((p) => p.slotIndex));
  for (let i = 0; i < MAX_PLAYERS_PER_WORLD_SERVER; i++) {
    if (!used.has(i)) return i;
  }
  return 0;
}

export function listWorldServers() {
  return Array.from(channels.values())
    .sort((a, b) => a.index - b.index)
    .map((ch) => ({
      serverId: ch.id,
      serverName: ch.name,
      count: ch.players.size,
      maxPlayers: MAX_PLAYERS_PER_WORLD_SERVER,
    }));
}

export function getWorldServerPlayers(serverId: string): LiveWorldPlayer[] {
  const ch = channels.get(serverId);
  if (!ch) return [];
  return Array.from(ch.players.values());
}

export function joinWorldServer(
  socketId: string,
  info: {
    userId: string;
    displayName: string;
    playerCode: string;
    outfitId: string;
    level: number;
    mapKey?: string;
    x?: number;
    y?: number;
    facing?: 'up' | 'down' | 'left' | 'right';
    starterChosen?: boolean;
  }
): {
  serverId: string;
  serverName: string;
  count: number;
  maxPlayers: number;
  slotIndex: number;
  assignedSpawn: VillageSpawnPoint;
  players: LiveWorldPlayer[];
} {
  // Clean up any stale socket belonging to this same user or socketId
  leaveWorldServer(socketId);
  for (const ch of channels.values()) {
    for (const [sid, pl] of ch.players.entries()) {
      if (pl.userId === info.userId) {
        ch.players.delete(sid);
        socketToServer.delete(sid);
      }
    }
  }

  // Pick lowest-numbered server channel with < 12 players
  const sorted = Array.from(channels.values()).sort((a, b) => a.index - b.index);
  let target = sorted.find((ch) => ch.players.size < MAX_PLAYERS_PER_WORLD_SERVER);
  if (!target) {
    const nextIdx = (sorted[sorted.length - 1]?.index ?? 0) + 1;
    target = getOrCreateChannel(nextIdx);
  }

  const slotIndex = findOpenSlotIndex(target);
  const assignedSpawn = VILLAGE1_HOUSE_SPAWNS[slotIndex % VILLAGE1_HOUSE_SPAWNS.length];

  // If starter isn't picked yet, keep them inside Research Lab (slot 2) until starter chosen;
  // otherwise assign them their distinct Village 1 house if they're spawning into Village 1!
  const effectiveSpawn = info.starterChosen === false ? VILLAGE1_HOUSE_SPAWNS[2] : assignedSpawn;

  const livePlayer: LiveWorldPlayer = {
    socketId,
    userId: info.userId,
    displayName: info.displayName,
    playerCode: info.playerCode,
    outfitId: info.outfitId || 'dlicom_blue',
    level: Math.max(1, Number(info.level || 1)),
    slotIndex,
    mapKey: info.mapKey || effectiveSpawn.mapKey,
    x: Number.isFinite(info.x) ? Number(info.x) : effectiveSpawn.x,
    y: Number.isFinite(info.y) ? Number(info.y) : effectiveSpawn.y,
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
    maxPlayers: MAX_PLAYERS_PER_WORLD_SERVER,
    slotIndex,
    assignedSpawn: effectiveSpawn,
    players: Array.from(target.players.values()),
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
  }
): { serverId: string; player: LiveWorldPlayer; mapChanged: boolean } | null {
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
  player.updatedAt = Date.now();

  return { serverId, player, mapChanged: prevMap !== player.mapKey };
}

export function leaveWorldServer(socketId: string): { serverId: string; count: number; players: LiveWorldPlayer[] } | null {
  const serverId = socketToServer.get(socketId);
  if (!serverId) return null;
  socketToServer.delete(socketId);
  const ch = channels.get(serverId);
  if (!ch) return null;
  ch.players.delete(socketId);

  const remaining = Array.from(ch.players.values());
  // Keep Server #1 always alive; prune empty overflow servers > #1
  if (ch.players.size === 0 && ch.index > 1) {
    channels.delete(serverId);
  }
  return { serverId, count: remaining.length, players: remaining };
}
