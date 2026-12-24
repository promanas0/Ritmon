import { supabase } from './store.js';

export type BattleRoomMode = '1v1' | '2v2' | '4v4' | '20p';
export type RoomHpMode = 'default' | '100' | '200' | '500' | 'double';

export interface BattleRoomSettings {
  roomName: string;
  mode: BattleRoomMode;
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
}

export interface BattleRoomState {
  code: string;
  hostId: string;
  status: 'lobby' | 'in_progress' | 'completed';
  arenaMapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p';
  maxPlayers: number;
  settings: BattleRoomSettings;
  participants: RoomParticipant[];
  createdAt: string;
}

const MODE_CONFIG: Record<BattleRoomMode, { maxPlayers: number; arenaMapKey: BattleRoomState['arenaMapKey'] }> = {
  '1v1': { maxPlayers: 2, arenaMapKey: 'arena_1v1' },
  '2v2': { maxPlayers: 4, arenaMapKey: 'arena_2v2' },
  '4v4': { maxPlayers: 8, arenaMapKey: 'arena_4v4' },
  '20p': { maxPlayers: 20, arenaMapKey: 'arena_20p' },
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

export async function createBattleRoom(
  host: { userId: string; username: string; displayName: string; playerCode: string; outfitId: string; level: number },
  input: {
    roomName?: string;
    mode?: BattleRoomMode;
    useMainLevel?: boolean;
    hpMode?: RoomHpMode;
    maxRitmons?: number;
    allowItems?: boolean;
  }
): Promise<BattleRoomState> {
  const mode: BattleRoomMode = input.mode && MODE_CONFIG[input.mode] ? input.mode : '1v1';
  const cfg = MODE_CONFIG[mode];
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
      useMainLevel: input.useMainLevel !== false,
      hpMode,
      maxRitmons: allowedRitmons,
      allowItems: input.allowItems !== false,
    },
    participants: [
      {
        ...host,
        team: 'A',
        slot: 1,
        ready: true,
      },
    ],
    createdAt: new Date().toISOString(),
  };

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
  });

  await persistRoomToSupabase(room);
  return { room };
}

/**
 * Let any player inside a Battle Room freely click & move into ANY open slot in Team A or Team B!
 */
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
  await persistRoomToSupabase(room);
  return { room };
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
  if (room.status === 'in_progress') {
    room.status = 'lobby';
    for (const p of room.participants) {
      p.ready = p.userId === room.hostId;
    }
    await persistRoomToSupabase(room);
  }
  return { room };
}
