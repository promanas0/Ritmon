import { supabase } from './store.js';

export type BattleRoomMode = '1v1' | '2v2' | '4v4' | '20p';
export type RoomHpMode = 'default' | '100' | '200' | '500' | 'double';
export type RoomTotalRounds = 5 | 7 | 9 | 11 | 14;
export type SpawnFacing = 'left' | 'right' | 'up' | 'down';

export interface ArenaSpawnPoint {
  x: number;
  y: number;
  facing: SpawnFacing;
}

export interface BattleRoomSettings {
  roomName: string;
  mode: BattleRoomMode;
  totalRounds: RoomTotalRounds;
  useMainLevel: boolean;
  hpMode: RoomHpMode;
  maxRitmons: 1 | 2 | 3 | 6;
  allowItems: boolean;
}

export interface RoomParticipant {
  userId: string;
  username: string;
  displayName: string;
  playerCode: string;
  outfitId: string;
  level: number;
  team: 'A' | 'B';
  slot: number; // 1..perTeam
  ready: boolean;
  wins: number;
  losses: number;
}

export interface RoomLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  playerCode: string;
  team: 'A' | 'B';
  wins: number;
  losses: number;
  points: number;
}

export interface BattleRoomState {
  code: string;
  hostId: string;
  status: 'lobby' | 'in_progress' | 'completed';
  arenaMapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p';
  maxPlayers: number;
  settings: BattleRoomSettings;
  currentRound: number;
  teamAScore: number;
  teamBScore: number;
  roundDuelsCompleted: number;
  eliminatedUserIds: string[];
  winnerTeam: 'A' | 'B' | 'DRAW' | null;
  winnerUserId: string | null;
  participants: RoomParticipant[];
  leaderboard: RoomLeaderboardEntry[];
  spawnsByUserId: Record<string, ArenaSpawnPoint>;
  createdAt: string;
}

const VALID_ROUNDS: RoomTotalRounds[] = [5, 7, 9, 11, 14];

const MODE_CONFIG: Record<BattleRoomMode, { maxPlayers: number; arenaMapKey: BattleRoomState['arenaMapKey'] }> = {
  '1v1': { maxPlayers: 2, arenaMapKey: 'arena_1v1' },
  '2v2': { maxPlayers: 4, arenaMapKey: 'arena_2v2' },
  '4v4': { maxPlayers: 8, arenaMapKey: 'arena_4v4' },
  '20p': { maxPlayers: 20, arenaMapKey: 'arena_20p' },
};

// Verified walkable opposite-side spawns matching every arena JSON Spawns layer!
const ARENA_SPAWN_TABLES: Record<
  BattleRoomState['arenaMapKey'],
  { left: ArenaSpawnPoint[]; right: ArenaSpawnPoint[] }
> = {
  arena_1v1: {
    left: [{ x: 336, y: 432, facing: 'right' }],
    right: [{ x: 848, y: 432, facing: 'left' }],
  },
  arena_2v2: {
    left: [
      { x: 336, y: 496, facing: 'right' },
      { x: 336, y: 688, facing: 'right' },
    ],
    right: [
      { x: 1296, y: 496, facing: 'left' },
      { x: 1296, y: 688, facing: 'left' },
    ],
  },
  arena_4v4: {
    left: [
      { x: 240, y: 592, facing: 'right' },
      { x: 240, y: 720, facing: 'right' },
      { x: 240, y: 848, facing: 'right' },
      { x: 240, y: 976, facing: 'right' },
    ],
    right: [
      { x: 1872, y: 592, facing: 'left' },
      { x: 1872, y: 720, facing: 'left' },
      { x: 1872, y: 848, facing: 'left' },
      { x: 1872, y: 976, facing: 'left' },
    ],
  },
  arena_20p: {
    left: [
      { x: 208, y: 720, facing: 'right' },
      { x: 304, y: 816, facing: 'right' },
      { x: 208, y: 912, facing: 'right' },
      { x: 304, y: 1008, facing: 'right' },
      { x: 208, y: 1104, facing: 'right' },
      { x: 304, y: 1200, facing: 'right' },
      { x: 208, y: 1296, facing: 'right' },
      { x: 304, y: 1392, facing: 'right' },
      { x: 208, y: 1488, facing: 'right' },
      { x: 304, y: 1584, facing: 'right' },
    ],
    right: [
      { x: 2864, y: 720, facing: 'left' },
      { x: 2768, y: 816, facing: 'left' },
      { x: 2864, y: 912, facing: 'left' },
      { x: 2768, y: 1008, facing: 'left' },
      { x: 2864, y: 1104, facing: 'left' },
      { x: 2768, y: 1200, facing: 'left' },
      { x: 2864, y: 1296, facing: 'left' },
      { x: 2768, y: 1392, facing: 'left' },
      { x: 2864, y: 1488, facing: 'left' },
      { x: 2768, y: 1584, facing: 'left' },
    ],
  },
};

const rooms = new Map<string, BattleRoomState>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'RM-';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? `RM-${Math.floor(1000 + Math.random() * 9000)}` : code;
}

function findFirstOpenSlot(room: BattleRoomState, team: 'A' | 'B'): number | null {
  const perTeam = room.maxPlayers / 2;
  const used = new Set(room.participants.filter((p) => p.team === team).map((p) => p.slot));
  for (let s = 1; s <= perTeam; s++) {
    if (!used.has(s)) return s;
  }
  return null;
}

/** Rebuilds sorted live Room Leaderboard (higher wins = better rank #1, #2, #3...) */
export function refreshRoomLeaderboard(room: BattleRoomState): void {
  const sorted = [...room.participants].sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (a.losses !== b.losses) return a.losses - b.losses;
    return a.displayName.localeCompare(b.displayName);
  });
  room.leaderboard = sorted.map((p, idx) => ({
    rank: idx + 1,
    userId: p.userId,
    displayName: p.displayName,
    playerCode: p.playerCode,
    team: p.team,
    wins: p.wins,
    losses: p.losses,
    points: p.wins * 100,
  }));
}

/**
 * Guarantees EVERY participant spawns in a distinct opposite/spread spot AND swaps/rotates EVERY round!
 * - 1v1 / 2v2 / 4v4: Odd rounds = Team A Left vs Team B Right; Even rounds = SWAPPED (Team A Right vs Team B Left)!
 * - 20P: All 20 players get 20 completely unique positions around the giant arena, rotating by +7 every round!
 */
export function computeRoomSpawns(room: BattleRoomState): Record<string, ArenaSpawnPoint> {
  const table = ARENA_SPAWN_TABLES[room.arenaMapKey];
  const out: Record<string, ArenaSpawnPoint> = {};
  const round = Math.max(1, room.currentRound);

  if (room.settings.mode === '20p') {
    // Interleave left & right so even 2–4 players testing 20P spawn on opposite ends!
    const all20: ArenaSpawnPoint[] = [];
    for (let i = 0; i < 10; i++) {
      all20.push(table.left[i], table.right[i]);
    }
    const shift = ((round - 1) * 7) % all20.length;
    const sorted = [...room.participants].sort((a, b) => {
      const aKey = (a.team === 'B' ? 10 : 0) + a.slot;
      const bKey = (b.team === 'B' ? 10 : 0) + b.slot;
      return aKey - bKey;
    });
    sorted.forEach((p, idx) => {
      out[p.userId] = { ...all20[(idx + shift) % all20.length] };
    });
    room.spawnsByUserId = out;
    return out;
  }

  // Team modes (1v1 / 2v2 / 4v4): swap sides on every even round!
  const swapped = round % 2 === 0;
  const usedLeft = new Set<number>();
  const usedRight = new Set<number>();

  for (const p of room.participants) {
    const wantsRight = swapped ? p.team === 'A' : p.team === 'B';
    const primary = wantsRight ? table.right : table.left;
    const primaryUsed = wantsRight ? usedRight : usedLeft;
    const fallback = wantsRight ? table.left : table.right;
    const fallbackUsed = wantsRight ? usedLeft : usedRight;

    const preferredIdx = Math.max(0, Math.min(primary.length - 1, p.slot - 1));
    let chosen: ArenaSpawnPoint | null = null;

    if (!primaryUsed.has(preferredIdx)) {
      primaryUsed.add(preferredIdx);
      chosen = primary[preferredIdx];
    } else {
      for (let i = 0; i < primary.length; i++) {
        if (!primaryUsed.has(i)) {
          primaryUsed.add(i);
          chosen = primary[i];
          break;
        }
      }
    }
    if (!chosen) {
      for (let i = 0; i < fallback.length; i++) {
        if (!fallbackUsed.has(i)) {
          fallbackUsed.add(i);
          chosen = fallback[i];
          break;
        }
      }
    }
    out[p.userId] = { ...(chosen ?? primary[0]) };
  }

  room.spawnsByUserId = out;
  return out;
}

async function persistRoomToSupabase(room: BattleRoomState): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('ritmon_battle_rooms').upsert(
      {
        room_code: room.code,
        host_id: room.hostId,
        mode: room.settings.mode,
        status: room.status,
        state_json: room,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'room_code' }
    );
  } catch {
    // Non-blocking cloud mirror
  }
}

export function listOpenRooms(): BattleRoomState[] {
  return Array.from(rooms.values())
    .filter((r) => r.status !== 'completed')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getRoomByCode(rawCode: string): BattleRoomState | null {
  return rooms.get(rawCode.trim().toUpperCase()) ?? null;
}

export function findActiveRoomForUsers(userIdA: string, userIdB: string): BattleRoomState | null {
  for (const room of rooms.values()) {
    if (room.status !== 'in_progress') continue;
    const hasA = room.participants.some((p) => p.userId === userIdA);
    const hasB = room.participants.some((p) => p.userId === userIdB);
    if (hasA && hasB) return room;
  }
  return null;
}

export async function updateBattleRoomSettings(
  rawCode: string,
  hostId: string,
  patch: {
    roomName?: string;
    mode?: BattleRoomMode;
    totalRounds?: number;
    useMainLevel?: boolean;
    hpMode?: RoomHpMode;
    maxRitmons?: number;
    allowItems?: boolean;
  }
): Promise<{ room?: BattleRoomState; error?: string }> {
  const room = rooms.get(rawCode.trim().toUpperCase());
  if (!room) return { error: 'Room not found.' };
  if (room.hostId !== hostId) return { error: 'Only the host can edit room settings.' };
  if (room.status !== 'lobby') return { error: 'Settings are locked after the match starts.' };

  if (typeof patch.roomName === 'string' && patch.roomName.trim()) {
    room.settings.roomName = patch.roomName.trim().slice(0, 32);
  }

  if (patch.mode && MODE_CONFIG[patch.mode] && patch.mode !== room.settings.mode) {
    const cfg = MODE_CONFIG[patch.mode];
    if (room.participants.length > cfg.maxPlayers) {
      return { error: `Too many players (${room.participants.length}) for ${patch.mode.toUpperCase()} (max ${cfg.maxPlayers}).` };
    }
    room.settings.mode = patch.mode;
    room.maxPlayers = cfg.maxPlayers;
    room.arenaMapKey = cfg.arenaMapKey;
    // Re-pack all participants into valid slots for the new mode!
    const perTeam = cfg.maxPlayers / 2;
    let nextA = 1;
    let nextB = 1;
    for (const p of room.participants) {
      if (p.team === 'A' && nextA <= perTeam) {
        p.slot = nextA++;
      } else if (p.team === 'B' && nextB <= perTeam) {
        p.slot = nextB++;
      } else if (nextA <= perTeam) {
        p.team = 'A';
        p.slot = nextA++;
      } else {
        p.team = 'B';
        p.slot = nextB++;
      }
    }
  }

  if (patch.totalRounds !== undefined) {
    const reqRounds = Number(patch.totalRounds);
    if (VALID_ROUNDS.includes(reqRounds as RoomTotalRounds)) {
      room.settings.totalRounds = reqRounds as RoomTotalRounds;
    }
  }

  if (typeof patch.useMainLevel === 'boolean') {
    room.settings.useMainLevel = patch.useMainLevel;
  }

  if (patch.hpMode && ['default', '100', '200', '500', 'double'].includes(String(patch.hpMode))) {
    room.settings.hpMode = patch.hpMode;
  }

  if (patch.maxRitmons !== undefined && [1, 2, 3, 6].includes(Number(patch.maxRitmons))) {
    room.settings.maxRitmons = Number(patch.maxRitmons) as 1 | 2 | 3 | 6;
  }

  if (typeof patch.allowItems === 'boolean') {
    room.settings.allowItems = patch.allowItems;
  }

  refreshRoomLeaderboard(room);
  computeRoomSpawns(room);
  await persistRoomToSupabase(room);
  return { room };
}

export async function createBattleRoom(
  host: { userId: string; username: string; displayName: string; playerCode: string; outfitId: string; level: number },
  input: {
    roomName?: string;
    mode?: BattleRoomMode;
    totalRounds?: number;
    useMainLevel?: boolean;
    hpMode?: RoomHpMode;
    maxRitmons?: number;
    allowItems?: boolean;
  }
): Promise<BattleRoomState> {
  const mode: BattleRoomMode = input.mode && MODE_CONFIG[input.mode] ? input.mode : '1v1';
  const cfg = MODE_CONFIG[mode];
  const reqRounds = Number(input.totalRounds);
  const totalRounds: RoomTotalRounds = VALID_ROUNDS.includes(reqRounds as RoomTotalRounds)
    ? (reqRounds as RoomTotalRounds)
    : 5;
  const allowedRitmons = [1, 2, 3, 6].includes(Number(input.maxRitmons))
    ? (Number(input.maxRitmons) as 1 | 2 | 3 | 6)
    : 3;
  const hpMode: RoomHpMode = ['default', '100', '200', '500', 'double'].includes(String(input.hpMode))
    ? (String(input.hpMode) as RoomHpMode)
    : 'default';

  const roomName =
    String(input.roomName ?? '').trim().slice(0, 32) || `${host.displayName}'s ${mode.toUpperCase()} Room`;
  const code = generateRoomCode();

  // Remove host from any old room they were in
  for (const existing of rooms.values()) {
    existing.participants = existing.participants.filter((p) => p.userId !== host.userId);
    if (existing.participants.length === 0) rooms.delete(existing.code);
  }

  const room: BattleRoomState = {
    code,
    hostId: host.userId,
    status: 'lobby',
    arenaMapKey: cfg.arenaMapKey,
    maxPlayers: cfg.maxPlayers,
    settings: {
      roomName,
      mode,
      totalRounds,
      useMainLevel: input.useMainLevel !== false,
      hpMode,
      maxRitmons: allowedRitmons,
      allowItems: input.allowItems !== false,
    },
    currentRound: 1,
    teamAScore: 0,
    teamBScore: 0,
    roundDuelsCompleted: 0,
    eliminatedUserIds: [],
    winnerTeam: null,
    winnerUserId: null,
    participants: [
      {
        ...host,
        team: 'A',
        slot: 1,
        ready: true,
        wins: 0,
        losses: 0,
      },
    ],
    leaderboard: [],
    spawnsByUserId: {},
    createdAt: new Date().toISOString(),
  };

  refreshRoomLeaderboard(room);
  computeRoomSpawns(room);
  rooms.set(code, room);
  await persistRoomToSupabase(room);
  return room;
}

export async function joinBattleRoom(
  rawCode: string,
  player: { userId: string; username: string; displayName: string; playerCode: string; outfitId: string; level: number }
): Promise<{ room?: BattleRoomState; error?: string }> {
  const code = rawCode.trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return { error: `Room "${code}" not found.` };
  if (room.status !== 'lobby') return { error: 'Match already started in this room.' };

  const already = room.participants.find((p) => p.userId === player.userId);
  if (already) return { room };

  if (room.participants.length >= room.maxPlayers) {
    return { error: `Room is full (${room.maxPlayers}/${room.maxPlayers}).` };
  }

  const countA = room.participants.filter((p) => p.team === 'A').length;
  const countB = room.participants.filter((p) => p.team === 'B').length;
  const preferredTeam: 'A' | 'B' = countA <= countB ? 'A' : 'B';
  let team: 'A' | 'B' = preferredTeam;
  let slot = findFirstOpenSlot(room, preferredTeam);
  if (!slot) {
    team = preferredTeam === 'A' ? 'B' : 'A';
    slot = findFirstOpenSlot(room, team);
  }
  if (!slot) return { error: `Room is full (${room.maxPlayers}/${room.maxPlayers}).` };

  room.participants.push({
    ...player,
    team,
    slot,
    ready: false,
    wins: 0,
    losses: 0,
  });

  refreshRoomLeaderboard(room);
  computeRoomSpawns(room);
  await persistRoomToSupabase(room);
  return { room };
}

export async function moveRoomSlot(
  rawCode: string,
  userId: string,
  targetTeam: 'A' | 'B',
  targetSlot: number
): Promise<{ room?: BattleRoomState; error?: string }> {
  const room = rooms.get(rawCode.trim().toUpperCase());
  if (!room) return { error: 'Room not found.' };
  if (room.status !== 'lobby') return { error: 'Slots are locked after match start.' };

  const member = room.participants.find((p) => p.userId === userId);
  if (!member) return { error: 'Not in this room.' };

  const perTeam = room.maxPlayers / 2;
  const cleanSlot = Math.floor(Number(targetSlot));
  if (!Number.isFinite(cleanSlot) || cleanSlot < 1 || cleanSlot > perTeam) {
    return { error: `Invalid slot number (1-${perTeam}).` };
  }

  if (member.team === targetTeam && member.slot === cleanSlot) {
    return { room };
  }

  const occupied = room.participants.find((p) => p.team === targetTeam && p.slot === cleanSlot);
  if (occupied) {
    return { error: `Team ${targetTeam} Slot ${cleanSlot} is already taken by ${occupied.displayName}.` };
  }

  member.team = targetTeam;
  member.slot = cleanSlot;
  refreshRoomLeaderboard(room);
  computeRoomSpawns(room);
  await persistRoomToSupabase(room);
  return { room };
}

export async function switchRoomTeam(
  rawCode: string,
  userId: string,
  targetTeam: 'A' | 'B'
): Promise<{ room?: BattleRoomState; error?: string }> {
  const room = rooms.get(rawCode.trim().toUpperCase());
  if (!room) return { error: 'Room not found.' };
  if (room.status !== 'lobby') return { error: 'Teams are locked after match start.' };

  const member = room.participants.find((p) => p.userId === userId);
  if (!member) return { error: 'Not in this room.' };
  if (member.team === targetTeam) return { room };

  const openSlot = findFirstOpenSlot(room, targetTeam);
  if (!openSlot) return { error: `Team ${targetTeam} is full!` };

  member.team = targetTeam;
  member.slot = openSlot;
  refreshRoomLeaderboard(room);
  computeRoomSpawns(room);
  await persistRoomToSupabase(room);
  return { room };
}

export async function toggleRoomReady(
  rawCode: string,
  userId: string
): Promise<{ room?: BattleRoomState; error?: string }> {
  const room = rooms.get(rawCode.trim().toUpperCase());
  if (!room) return { error: 'Room not found.' };
  const member = room.participants.find((p) => p.userId === userId);
  if (!member) return { error: 'Not in this room.' };
  member.ready = !member.ready;
  await persistRoomToSupabase(room);
  return { room };
}

export async function kickRoomPlayer(
  rawCode: string,
  hostId: string,
  targetUserId: string
): Promise<{ room?: BattleRoomState; error?: string }> {
  const room = rooms.get(rawCode.trim().toUpperCase());
  if (!room) return { error: 'Room not found.' };
  if (room.hostId !== hostId) return { error: 'Only host can remove players.' };
  if (targetUserId === hostId) return { error: 'Host cannot kick themselves.' };
  room.participants = room.participants.filter((p) => p.userId !== targetUserId);
  refreshRoomLeaderboard(room);
  computeRoomSpawns(room);
  await persistRoomToSupabase(room);
  return { room };
}

export async function leaveBattleRoom(
  rawCode: string,
  userId: string
): Promise<{ closed: boolean; room?: BattleRoomState }> {
  const code = rawCode.trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return { closed: true };
  room.participants = room.participants.filter((p) => p.userId !== userId);
  if (room.participants.length === 0) {
    rooms.delete(code);
    if (supabase) {
      await supabase.from('ritmon_battle_rooms').update({ status: 'closed' }).eq('room_code', code);
    }
    return { closed: true };
  }
  if (room.hostId === userId) {
    room.hostId = room.participants[0].userId;
  }
  refreshRoomLeaderboard(room);
  computeRoomSpawns(room);
  await persistRoomToSupabase(room);
  return { closed: false, room };
}

export async function startBattleRoom(
  rawCode: string,
  hostId: string
): Promise<{ room?: BattleRoomState; error?: string }> {
  const room = rooms.get(rawCode.trim().toUpperCase());
  if (!room) return { error: 'Room not found.' };
  if (room.hostId !== hostId) return { error: 'Only the host can start the arena match.' };
  if (!room.participants.every((p) => p.ready)) {
    return { error: 'All participants in the room must press READY first!' };
  }
  room.status = 'in_progress';
  room.currentRound = 1;
  room.teamAScore = 0;
  room.teamBScore = 0;
  room.roundDuelsCompleted = 0;
  room.eliminatedUserIds = [];
  room.winnerTeam = null;
  room.winnerUserId = null;
  for (const p of room.participants) {
    p.wins = 0;
    p.losses = 0;
  }
  refreshRoomLeaderboard(room);
  computeRoomSpawns(room);
  await persistRoomToSupabase(room);
  return { room };
}

/**
 * Server-authoritative scoring after an Arena PvP Duel finishes!
 * - Updates individual player wins/losses & live Leaderboard rank
 * - In 1v1 / 2v2 / 4v4: increments Team A/B score, checks best-of-(5/7/9/11/14) winner, advances round & SWAPS spawns!
 * - In 20P: tracks opponents defeated per player on Leaderboard & rotates all 20 spawns each round!
 */
export async function recordArenaDuelResult(
  winnerUserId: string,
  loserUserId: string
): Promise<{
  room: BattleRoomState;
  roundAdvanced: boolean;
  matchCompleted: boolean;
  roundWinnerName: string;
  roundWinnerTeam: 'A' | 'B';
} | null> {
  const room = findActiveRoomForUsers(winnerUserId, loserUserId);
  if (!room) return null;

  const winner = room.participants.find((p) => p.userId === winnerUserId);
  const loser = room.participants.find((p) => p.userId === loserUserId);
  if (!winner || !loser) return null;

  winner.wins += 1;
  loser.losses += 1;
  room.roundDuelsCompleted += 1;
  refreshRoomLeaderboard(room);

  let roundAdvanced = false;
  let matchCompleted = false;

  if (room.settings.mode === '20p') {
    // 20P Solo Free-For-All: defeated player becomes a Spectator until the round ends (<= 1 alive left)!
    if (!room.eliminatedUserIds.includes(loserUserId)) {
      room.eliminatedUserIds.push(loserUserId);
    }
    const aliveCount = room.participants.filter((p) => !room.eliminatedUserIds.includes(p.userId)).length;
    if (aliveCount <= 1) {
      room.roundDuelsCompleted = 0;
      room.eliminatedUserIds = [];
      if (room.currentRound >= room.settings.totalRounds) {
        room.status = 'completed';
        room.winnerUserId = room.leaderboard[0]?.userId ?? winner.userId;
        matchCompleted = true;
      } else {
        room.currentRound += 1;
        computeRoomSpawns(room);
        roundAdvanced = true;
      }
    }
  } else {
    // Team Modes (1v1 / 2v2 / 4v4): Team with more round wins wins the match!
    if (winner.team === 'A') room.teamAScore += 1;
    else room.teamBScore += 1;

    const neededToClinch = Math.floor(room.settings.totalRounds / 2) + 1;
    const reachedEnd =
      room.teamAScore >= neededToClinch ||
      room.teamBScore >= neededToClinch ||
      room.currentRound >= room.settings.totalRounds;

    if (reachedEnd) {
      room.status = 'completed';
      room.winnerTeam =
        room.teamAScore > room.teamBScore
          ? 'A'
          : room.teamBScore > room.teamAScore
            ? 'B'
            : 'DRAW';
      matchCompleted = true;
    } else {
      room.currentRound += 1;
      computeRoomSpawns(room); // Swaps Team A <-> Team B sides for the next round!
      roundAdvanced = true;
    }
  }

  await persistRoomToSupabase(room);
  return {
    room,
    roundAdvanced,
    matchCompleted,
    roundWinnerName: winner.displayName,
    roundWinnerTeam: winner.team,
  };
}

export async function cancelBattleRoom(
  rawCode: string,
  hostId: string
): Promise<{ ok?: boolean; error?: string }> {
  const code = rawCode.trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return { ok: true };
  if (room.hostId !== hostId) return { error: 'Only the host can cancel this room.' };
  rooms.delete(code);
  if (supabase) {
    await supabase.from('ritmon_battle_rooms').update({ status: 'closed' }).eq('room_code', code);
  }
  return { ok: true };
}

export async function returnRoomToLobby(
  rawCode: string,
  userId: string
): Promise<{ room?: BattleRoomState; error?: string }> {
  const code = rawCode.trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return { error: 'Room has been closed.' };
  const inRoom = room.participants.some((p) => p.userId === userId);
  if (!inRoom) return { error: 'You are not in this room.' };
  if (room.status === 'in_progress' || room.status === 'completed') {
    room.status = 'lobby';
    for (const p of room.participants) {
      p.ready = p.userId === room.hostId;
    }
    computeRoomSpawns(room);
    await persistRoomToSupabase(room);
  }
  return { room };
}
