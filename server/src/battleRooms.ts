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
  hasPassword: boolean;
}

export interface RoomParticipant {
  userId: string;
  username: string;
  displayName: string;
  playerCode: string;
  outfitId: string;
  level: number;
  team: 'A' | 'B';
  slot: number;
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

interface InternalRoom extends BattleRoomState {
  password: string;
}

const MODE_CONFIG: Record<BattleRoomMode, { maxPlayers: number; arenaMapKey: BattleRoomState['arenaMapKey'] }> = {
  '1v1': { maxPlayers: 2, arenaMapKey: 'arena_1v1' },
  '2v2': { maxPlayers: 4, arenaMapKey: 'arena_2v2' },
  '4v4': { maxPlayers: 8, arenaMapKey: 'arena_4v4' },
  '20p': { maxPlayers: 20, arenaMapKey: 'arena_20p' },
};

const rooms = new Map<string, InternalRoom>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'RM-';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? `RM-${Math.floor(1000 + Math.random() * 9000)}` : code;
}

function toPublicRoom(r: InternalRoom): BattleRoomState {
  const { password: _hidden, ...pub } = r;
  return pub;
}

async function persistRoomToSupabase(room: InternalRoom): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('ritmon_battle_rooms').upsert(
      {
        room_code: room.code,
        host_id: room.hostId,
        mode: room.settings.mode,
        status: room.status,
        state_json: toPublicRoom(room),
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
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toPublicRoom);
}

export function getRoomByCode(rawCode: string): BattleRoomState | null {
  const r = rooms.get(rawCode.trim().toUpperCase());
  return r ? toPublicRoom(r) : null;
}

export async function createBattleRoom(
  host: { userId: string; username: string; displayName: string; playerCode: string; outfitId: string; level: number },
  input: {
    roomName?: string;
    password?: string;
    mode?: BattleRoomMode;
    useMainLevel?: boolean;
    hpMode?: RoomHpMode;
    maxRitmons?: number;
    allowItems?: boolean;
  }
): Promise<BattleRoomState> {
  const mode: BattleRoomMode = input.mode && MODE_CONFIG[input.mode] ? input.mode : '4v4';
  const cfg = MODE_CONFIG[mode];
  const password = String(input.password ?? '').trim().slice(0, 24);
  const allowedRitmons = [1, 2, 3, 6].includes(Number(input.maxRitmons))
    ? (Number(input.maxRitmons) as 1 | 2 | 3 | 6)
    : 3;
  const hpMode: RoomHpMode = ['default', '100', '200', '500', 'double'].includes(String(input.hpMode))
    ? (String(input.hpMode) as RoomHpMode)
    : 'default';

  const roomName = String(input.roomName ?? '').trim().slice(0, 32) || `${host.displayName}'s ${mode.toUpperCase()} Room`;
  const code = generateRoomCode();

  // Remove host from any old room they were in
  for (const existing of rooms.values()) {
    existing.participants = existing.participants.filter((p) => p.userId !== host.userId);
    if (existing.participants.length === 0) rooms.delete(existing.code);
  }

  const room: InternalRoom = {
    code,
    hostId: host.userId,
    status: 'lobby',
    arenaMapKey: cfg.arenaMapKey,
    maxPlayers: cfg.maxPlayers,
    password,
    settings: {
      roomName,
      mode,
      useMainLevel: input.useMainLevel !== false,
      hpMode,
      maxRitmons: allowedRitmons,
      allowItems: input.allowItems !== false,
      hasPassword: password.length > 0,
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
  return toPublicRoom(room);
}

export async function joinBattleRoom(
  rawCode: string,
  passwordAttempt: string,
  player: { userId: string; username: string; displayName: string; playerCode: string; outfitId: string; level: number }
): Promise<{ room?: BattleRoomState; error?: string }> {
  const code = rawCode.trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return { error: `Room "${code}" not found.` };
  if (room.status !== 'lobby') return { error: 'Match already started in this room.' };

  const already = room.participants.find((p) => p.userId === player.userId);
  if (already) return { room: toPublicRoom(room) };

  if (room.password && room.password !== passwordAttempt.trim()) {
    return { error: 'Wrong room password!' };
  }
  if (room.participants.length >= room.maxPlayers) {
    return { error: `Room is full (${room.maxPlayers}/${room.maxPlayers}).` };
  }

  const perTeam = room.maxPlayers / 2;
  const countA = room.participants.filter((p) => p.team === 'A').length;
  const countB = room.participants.filter((p) => p.team === 'B').length;
  const team: 'A' | 'B' = countA <= countB && countA < perTeam ? 'A' : 'B';
  const slot = (team === 'A' ? countA : countB) + 1;

  room.participants.push({
    ...player,
    team,
    slot,
    ready: false,
  });

  await persistRoomToSupabase(room);
  return { room: toPublicRoom(room) };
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
  if (member.team === targetTeam) return { room: toPublicRoom(room) };

  const perTeam = room.maxPlayers / 2;
  const targetCount = room.participants.filter((p) => p.team === targetTeam).length;
  if (targetCount >= perTeam) return { error: `Team ${targetTeam} is full!` };

  member.team = targetTeam;
  member.slot = targetCount + 1;
  await persistRoomToSupabase(room);
  return { room: toPublicRoom(room) };
}

export async function toggleRoomReady(rawCode: string, userId: string): Promise<{ room?: BattleRoomState; error?: string }> {
  const room = rooms.get(rawCode.trim().toUpperCase());
  if (!room) return { error: 'Room not found.' };
  const member = room.participants.find((p) => p.userId === userId);
  if (!member) return { error: 'Not in this room.' };
  member.ready = !member.ready;
  await persistRoomToSupabase(room);
  return { room: toPublicRoom(room) };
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
  return { room: toPublicRoom(room) };
}

export async function leaveBattleRoom(rawCode: string, userId: string): Promise<{ closed: boolean; room?: BattleRoomState }> {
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
  return { closed: false, room: toPublicRoom(room) };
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
  return { room: toPublicRoom(room) };
}
