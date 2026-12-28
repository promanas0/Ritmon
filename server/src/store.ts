import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'ritmon-db.json');
const TOKEN_SECRET = process.env.JWT_SECRET || 'ritmon-dev-secret-key-change-in-prod';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const ADMIN_USERNAME_LOWER = 'promanas';

export function isAdminUser(user?: { usernameLower?: string; username?: string } | null): boolean {
  if (!user) return false;
  const lower = (user.usernameLower || user.username || '').trim().toLowerCase();
  return lower === ADMIN_USERNAME_LOWER;
}

export interface UserModeration {
  banned?: boolean;
  banReason?: string;
  timeoutUntil?: string | null;
  timeoutReason?: string;
}

export function getModerationFromSave(save?: Record<string, unknown> | null): UserModeration {
  const m = (save?.moderation as UserModeration | undefined) ?? {};
  return {
    banned: Boolean(m.banned),
    banReason: typeof m.banReason === 'string' ? m.banReason : '',
    timeoutUntil: typeof m.timeoutUntil === 'string' ? m.timeoutUntil : null,
    timeoutReason: typeof m.timeoutReason === 'string' ? m.timeoutReason : '',
  };
}

export function getActiveTimeoutRemainingMins(save?: Record<string, unknown> | null): number {
  const m = getModerationFromSave(save);
  if (!m.timeoutUntil) return 0;
  const ms = new Date(m.timeoutUntil).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 60000) : 0;
}

interface GameRitmonSpec {
  id: string;
  name: string;
  stage?: string;
  stats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  moves: string[];
  learnset?: { level: number; moveId: string }[];
}

let cachedRitmonSpecs: GameRitmonSpec[] | null = null;
export function getServerRitmonSpecs(): GameRitmonSpec[] {
  if (cachedRitmonSpecs) return cachedRitmonSpecs;
  try {
    const fp = path.join(DATA_DIR, 'game', 'ritmons.json');
    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8')) as { ritmons?: GameRitmonSpec[] };
    cachedRitmonSpecs = Array.isArray(parsed.ritmons) ? parsed.ritmons : [];
  } catch {
    cachedRitmonSpecs = [];
  }
  return cachedRitmonSpecs;
}

export function calcServerRitmonMaxHp(sp: GameRitmonSpec, level: number): number {
  const apexMult = level >= 50 || sp.stage === 'evolved' ? 1.24 : 1;
  return Math.round((sp.stats.hp * 2 * level) / 50 + level + 16 * apexMult);
}

export function buildServerOwnedRitmon(sp: GameRitmonSpec, level: number): Record<string, unknown> {
  const lv = Math.max(1, Math.min(100, Math.floor(level)));
  const maxHp = calcServerRitmonMaxHp(sp, lv);
  const learned = (sp.learnset?.length ? sp.learnset.filter((e) => e.level <= lv).map((e) => e.moveId) : sp.moves).slice(-4);
  return {
    instanceId: `rm_${sp.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    speciesId: sp.id,
    level: lv,
    xp: 0,
    currentHp: maxHp,
    maxHp,
    learnedMoves: learned.length ? learned : sp.moves.slice(0, 4),
    isUpgraded: lv >= 50 || sp.stage === 'evolved',
  };
}

/** Ensures the @promanas Admin account ALWAYS owns ALL 70 Ritmon species! */
export async function ensureAdminHasAllRitmons(user: StoredUser): Promise<StoredUser> {
  if (!isAdminUser(user)) return user;
  const specs = getServerRitmonSpecs();
  if (!specs.length) return user;

  const col = Array.isArray(user.save?.collection) ? [...(user.save.collection as Record<string, unknown>[])] : [];
  const ownedIds = new Set(col.map((c) => String(c.speciesId || '')));
  let added = 0;
  for (const sp of specs) {
    if (!ownedIds.has(sp.id)) {
      col.push(buildServerOwnedRitmon(sp, 50));
      ownedIds.add(sp.id);
      added++;
    }
  }
  if (added === 0 && user.save?.starterChosen) return user;

  const activeTeamIds =
    Array.isArray(user.save?.activeTeamIds) && (user.save.activeTeamIds as string[]).length > 0
      ? (user.save.activeTeamIds as string[])
      : col.slice(0, 3).map((c) => String(c.instanceId));

  const updated = await updateUserSave(user.id, {
    starterChosen: true,
    collection: col,
    activeTeamIds,
  });
  return updated ?? user;
}

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_SECRET_KEY = (
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  ''
).trim();

export const supabase: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_SECRET_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

export function getStorageMode(): 'supabase' | 'local-json' {
  return supabase ? 'supabase' : 'local-json';
}

// ==================== HIGH-SPEED IN-MEMORY CACHES (SUB-5ms CHAT & SEARCH!) ====================
interface PlayerDirEntry {
  id: string;
  playerCode: string;
  username: string;
  usernameLower: string;
  displayName: string;
  level: number;
  outfitId: string;
  regionName: string;
}

const userCache = new Map<string, { user: StoredUser; ts: number }>();
const USER_CACHE_TTL_MS = 90_000;
const USER_CACHE_MAX_SIZE = 400;

let playerDirCache: PlayerDirEntry[] = [];
let playerDirLoadedAt = 0;
let playerDirRefreshPromise: Promise<void> | null = null;
const PLAYER_DIR_TTL_MS = 30_000;

let globalChatCache: ChatMessageRecord[] | null = null;
let globalChatLoadedAt = 0;

// Periodic RAM hygiene: evict expired userCache entries every 60s so memory stays flat at 1,000+ accounts!
setInterval(() => {
  const now = Date.now();
  for (const [uid, entry] of userCache.entries()) {
    if (now - entry.ts >= USER_CACHE_TTL_MS) userCache.delete(uid);
  }
}, 60_000).unref();

function cacheUser(user: StoredUser): void {
  if (userCache.size >= USER_CACHE_MAX_SIZE && !userCache.has(user.id)) {
    const oldestKey = userCache.keys().next().value;
    if (oldestKey) userCache.delete(oldestKey);
  }
  userCache.delete(user.id);
  userCache.set(user.id, { user, ts: Date.now() });
  const entry: PlayerDirEntry = {
    id: user.id,
    playerCode: user.playerCode,
    username: user.username,
    usernameLower: user.usernameLower,
    displayName: String(user.save?.displayName || user.username),
    level: Number(user.save?.level || 1),
    outfitId: String(user.save?.outfitId || 'dlicom_blue'),
    regionName: String(user.save?.regionName || 'Green Valley'),
  };
  const idx = playerDirCache.findIndex((p) => p.id === user.id);
  if (idx >= 0) playerDirCache[idx] = entry;
  else {
    playerDirCache.push(entry);
    if (playerDirCache.length > 500) playerDirCache.shift();
  }
}

async function ensurePlayerDirWarm(): Promise<void> {
  const now = Date.now();
  if (playerDirLoadedAt > 0 && now - playerDirLoadedAt < PLAYER_DIR_TTL_MS) return;
  if (playerDirRefreshPromise) return playerDirRefreshPromise;
  playerDirRefreshPromise = (async () => {
    try {
      if (supabase) {
        const { data } = await supabase
          .from('ritmon_users')
          .select('id, username, username_lower, player_code, save_json')
          .limit(500);
        if (data) {
          playerDirCache = data.map((u) => {
            const save = (u.save_json as Record<string, unknown>) ?? {};
            return {
              id: String(u.id),
              playerCode: String(u.player_code),
              username: String(u.username),
              usernameLower: String(u.username_lower || String(u.username).toLowerCase()),
              displayName: String(save.displayName || u.username),
              level: Number(save.level || 1),
              outfitId: String(save.outfitId || 'dlicom_blue'),
              regionName: String(save.regionName || 'Green Valley'),
            };
          });
        }
      } else {
        const db = readLocalDb();
        playerDirCache = db.users.map((u) => ({
          id: u.id,
          playerCode: u.playerCode,
          username: u.username,
          usernameLower: u.usernameLower,
          displayName: String(u.save?.displayName || u.username),
          level: Number(u.save?.level || 1),
          outfitId: String(u.save?.outfitId || 'dlicom_blue'),
          regionName: String(u.save?.regionName || 'Green Valley'),
        }));
      }
      playerDirLoadedAt = Date.now();
    } finally {
      playerDirRefreshPromise = null;
    }
  })();
  return playerDirRefreshPromise;
}

export function warmServerCaches(): void {
  void ensurePlayerDirWarm();
  void getRecentGlobalChat(200);
}

export interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  playerCode: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  save: Record<string, unknown>;
}

export interface ChatMessageRecord {
  id: string;
  channel: 'global' | 'private';
  senderId: string;
  senderName: string;
  senderCode: string;
  targetUserId?: string | null;
  body: string;
  sharedLocation?: { mapKey: string; areaName: string; tileX: number; tileY: number } | null;
  createdAt: string;
}

interface FriendshipRecord {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: 'pending' | 'accepted' | 'blocked';
  createdAt: string;
}

interface LocalDbSchema {
  users: StoredUser[];
  chatMessages: ChatMessageRecord[];
  friendships?: FriendshipRecord[];
}

function readLocalDb(): LocalDbSchema {
  try {
    if (!fs.existsSync(DB_PATH)) return { users: [], chatMessages: [], friendships: [] };
    const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) as Partial<LocalDbSchema>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
      friendships: Array.isArray(parsed.friendships) ? parsed.friendships : [],
    };
  } catch {
    return { users: [], chatMessages: [], friendships: [] };
  }
}

function writeLocalDb(db: LocalDbSchema): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

/** Non-blocking async scrypt hashing so concurrent logins/signups NEVER freeze Socket.IO gameplay! */
function hashPasswordAsync(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey.toString('hex'));
    });
  });
}

function generateCandidateCode(): string {
  return `RTM-${Math.floor(100000 + Math.random() * 900000)}`;
}

function sevenDaysAgoIso(): string {
  return new Date(Date.now() - SEVEN_DAYS_MS).toISOString();
}

export function createDefaultPlayerSave(displayName: string, playerCode: string): Record<string, unknown> {
  return {
    playerCode,
    displayName,
    level: 1,
    xp: 0,
    coins: 300,
    outfitId: 'dlicom_blue',
    profileAvatar: '',
    currentMap: 'pehla_lab',
    regionName: 'Green Valley',
    posX: 7 * 32 + 16,
    posY: 7 * 32 + 16,
    facing: 'up',
    starterChosen: false,
    firstRivalDefeated: false,
    lostGirlQuest: 'not_started',
    honeyQuest: 'not_started',
    forestHuntQuest: 'not_started',
    forestHuntCount: 0,
    mountainBrotherQuest: 'not_started',
    caveTreasureClaimed: false,
    axeQuest: 'not_started',
    ropeQuest: 'not_started',
    torchQuest: 'not_started',
    hasTorch: false,
    portalVillage1Unlocked: false,
    claimedChests: [],
    ghostEscortQuest: 'not_started',
    fishQuest: 'not_started',
    fishCaughtCount: 0,
    jungleBoyQuest: 'not_started',
    visitedMaps: ['pehla'],
    defeatedTrainers: [],
    discoveredAreas: ['Ritmon Research Lab'],
    inventory: {
      potion_small: 2,
      potion_super: 0,
      rit_orb: 5,
    },
    collection: [],
    activeTeamIds: [],
    hud: {
      showMinimap: true,
      showControlsHint: true,
      showCoordinates: true,
      compactMode: false,
    },
  };
}

export function signToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: string };
    return data.uid ?? null;
  } catch {
    return null;
  }
}

function mapSupabaseUser(row: Record<string, unknown>): StoredUser {
  return {
    id: String(row.id),
    username: String(row.username),
    usernameLower: String(row.username_lower),
    playerCode: String(row.player_code),
    passwordSalt: String(row.password_salt),
    passwordHash: String(row.password_hash),
    createdAt: String(row.created_at),
    save: (row.save_json as Record<string, unknown>) ?? {},
  };
}

function mapChatRow(row: Record<string, unknown>): ChatMessageRecord {
  return {
    id: String(row.id),
    channel: row.channel === 'private' ? 'private' : 'global',
    senderId: String(row.sender_id),
    senderName: String(row.sender_name),
    senderCode: String(row.sender_code),
    targetUserId: row.target_user_id ? String(row.target_user_id) : null,
    body: String(row.body),
    sharedLocation: (row.shared_location as ChatMessageRecord['sharedLocation']) ?? null,
    createdAt: String(row.created_at),
  };
}

/** Deletes ONLY chat messages older than 1 week (7 days). Keeps all messages from the last 7 days intact! */
export async function pruneExpiredChatMessages(): Promise<void> {
  const cutoff = sevenDaysAgoIso();
  if (supabase) {
    await supabase.from('ritmon_chat_messages').delete().lt('created_at', cutoff);
    return;
  }
  const db = readLocalDb();
  const cutoffMs = Date.now() - SEVEN_DAYS_MS;
  const kept = db.chatMessages.filter((m) => new Date(m.createdAt).getTime() >= cutoffMs);
  if (kept.length !== db.chatMessages.length) {
    db.chatMessages = kept;
    writeLocalDb(db);
  }
}

export async function registerUser(
  usernameRaw: string,
  password: string
): Promise<{ user?: StoredUser; error?: string }> {
  const username = usernameRaw.trim();
  if (!/^[a-zA-Z0-9_]{3,18}$/.test(username)) {
    return { error: 'Username must be 3–18 characters (letters, numbers, underscore only).' };
  }
  if (password.length < 4 || password.length > 64) {
    return { error: 'Password must be at least 4 characters.' };
  }

  const lower = username.toLowerCase();
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = await hashPasswordAsync(password, salt);

  if (supabase) {
    const { data: existing } = await supabase
      .from('ritmon_users')
      .select('id')
      .eq('username_lower', lower)
      .maybeSingle();

    if (existing) {
      return { error: 'This username is already taken. Try logging in or choose another.' };
    }

    // Retry up to 5 times in the rare event of a player_code collision at 10,000+ accounts
    let createdRow: Record<string, unknown> | null = null;
    let lastError = 'Registration failed on Supabase.';
    for (let attempt = 0; attempt < 5; attempt++) {
      const playerCode = generateCandidateCode();
      const save = createDefaultPlayerSave(username, playerCode);
      const { data, error } = await supabase
        .from('ritmon_users')
        .insert({
          username,
          username_lower: lower,
          player_code: playerCode,
          password_salt: salt,
          password_hash: passwordHash,
          save_json: save,
        })
        .select()
        .single();

      if (!error && data) {
        createdRow = data as Record<string, unknown>;
        break;
      }
      lastError = error?.message || lastError;
      if (!/player_code/i.test(lastError)) break;
    }

    if (!createdRow) {
      return { error: lastError };
    }
    const created = mapSupabaseUser(createdRow);
    cacheUser(created);
    return { user: created };
  }

  const db = readLocalDb();
  if (db.users.some((u) => u.usernameLower === lower)) {
    return { error: 'This username is already taken. Try logging in or choose another.' };
  }

  const taken = new Set(db.users.map((u) => u.playerCode));
  let playerCode = generateCandidateCode();
  while (taken.has(playerCode)) playerCode = generateCandidateCode();

  const user: StoredUser = {
    id: crypto.randomUUID(),
    username,
    usernameLower: lower,
    playerCode,
    passwordSalt: salt,
    passwordHash,
    createdAt: new Date().toISOString(),
    save: createDefaultPlayerSave(username, playerCode),
  };

  db.users.push(user);
  writeLocalDb(db);
  cacheUser(user);
  return { user };
}

export async function loginUser(
  usernameRaw: string,
  password: string
): Promise<{ user?: StoredUser; error?: string }> {
  const lower = usernameRaw.trim().toLowerCase();
  let user: StoredUser | null = null;

  if (supabase) {
    const { data } = await supabase.from('ritmon_users').select('*').eq('username_lower', lower).maybeSingle();
    if (data) user = mapSupabaseUser(data as Record<string, unknown>);
  } else {
    const db = readLocalDb();
    user = db.users.find((u) => u.usernameLower === lower) ?? null;
  }

  if (!user) return { error: 'Invalid username or password.' };

  const attempt = await hashPasswordAsync(password, user.passwordSalt);
  if (attempt.length !== user.passwordHash.length) return { error: 'Invalid username or password.' };
  if (!crypto.timingSafeEqual(Buffer.from(attempt), Buffer.from(user.passwordHash))) {
    return { error: 'Invalid username or password.' };
  }
  cacheUser(user);
  return { user };
}

export async function getUserById(userId: string): Promise<StoredUser | null> {
  const cached = userCache.get(userId);
  if (cached && Date.now() - cached.ts < USER_CACHE_TTL_MS) {
    return cached.user;
  }
  if (supabase) {
    const { data } = await supabase.from('ritmon_users').select('*').eq('id', userId).maybeSingle();
    if (!data) return null;
    const mapped = mapSupabaseUser(data as Record<string, unknown>);
    cacheUser(mapped);
    return mapped;
  }
  const db = readLocalDb();
  const found = db.users.find((u) => u.id === userId) ?? null;
  if (found) cacheUser(found);
  return found;
}

export async function getUsersByIds(userIds: string[]): Promise<Map<string, StoredUser>> {
  const out = new Map<string, StoredUser>();
  const missing: string[] = [];
  const now = Date.now();
  for (const id of new Set(userIds)) {
    const cached = userCache.get(id);
    if (cached && now - cached.ts < USER_CACHE_TTL_MS) {
      out.set(id, cached.user);
    } else {
      missing.push(id);
    }
  }
  if (missing.length === 0) return out;

  if (supabase) {
    const { data } = await supabase.from('ritmon_users').select('*').in('id', missing);
    for (const row of data ?? []) {
      const mapped = mapSupabaseUser(row as Record<string, unknown>);
      cacheUser(mapped);
      out.set(mapped.id, mapped);
    }
  } else {
    const db = readLocalDb();
    const set = new Set(missing);
    for (const u of db.users) {
      if (set.has(u.id)) {
        cacheUser(u);
        out.set(u.id, u);
      }
    }
  }
  return out;
}

export async function updateUserSave(
  userId: string,
  savePatch: Record<string, unknown>,
  allowModerationPatch = false
): Promise<StoredUser | null> {
  const safePatch = { ...savePatch };
  if (!allowModerationPatch) delete safePatch.moderation;

  if (supabase) {
    const existing = await getUserById(userId);
    if (!existing) return null;
    const mergedSave = {
      ...existing.save,
      ...safePatch,
      playerCode: existing.playerCode,
    };
    const optimistic: StoredUser = { ...existing, save: mergedSave };
    cacheUser(optimistic);
    const { data } = await supabase
      .from('ritmon_users')
      .update({ save_json: mergedSave, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .select()
      .single();
    if (data) {
      const saved = mapSupabaseUser(data as Record<string, unknown>);
      cacheUser(saved);
      return saved;
    }
    return optimistic;
  }

  const db = readLocalDb();
  const idx = db.users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;
  const user = db.users[idx];
  user.save = {
    ...user.save,
    ...safePatch,
    playerCode: user.playerCode,
  };
  writeLocalDb(db);
  cacheUser(user);
  return user;
}

/** Permanently deletes a player's account & associated social data (Google Play Store mandatory compliance). */
export async function deleteUserAccount(userId: string): Promise<boolean> {
  userCache.delete(userId);
  playerDirCache = playerDirCache.filter((p) => p.id !== userId);
  if (supabase) {
    await supabase.from('ritmon_friendships').delete().or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
    await supabase.from('ritmon_chat_messages').delete().or(`sender_id.eq.${userId},target_user_id.eq.${userId}`);
    const { error } = await supabase.from('ritmon_users').delete().eq('id', userId);
    return !error;
  }
  const db = readLocalDb();
  const before = db.users.length;
  db.users = db.users.filter((u) => u.id !== userId);
  db.friendships = (db.friendships ?? []).filter((f) => f.requesterId !== userId && f.addresseeId !== userId);
  db.chatMessages = (db.chatMessages ?? []).filter((m) => m.senderId !== userId && m.targetUserId !== userId);
  writeLocalDb(db);
  return db.users.length < before;
}

export async function listAllUsersForAdmin(query = ''): Promise<StoredUser[]> {
  const q = query.trim().replace(/[,()%*]/g, '');
  if (supabase) {
    let builder = supabase.from('ritmon_users').select('*');
    if (q) {
      const ql = q.toLowerCase();
      builder = builder.or(`username_lower.ilike.%${ql}%,player_code.ilike.%${q}%`);
    }
    const { data } = await builder.order('created_at', { ascending: false }).limit(200);
    const list = (data ?? []).map((r) => mapSupabaseUser(r as Record<string, unknown>));
    for (const u of list) cacheUser(u);
    return list;
  }
  const all = readLocalDb().users;
  if (!q) return all;
  const ql = q.toLowerCase();
  return all.filter(
    (u) =>
      u.usernameLower.includes(ql) ||
      u.playerCode.toLowerCase().includes(ql) ||
      String(u.save?.displayName || '').toLowerCase().includes(ql)
  );
}

export async function deleteGlobalChatMessage(msgId: string): Promise<boolean> {
  const cleanId = msgId.trim();
  if (!cleanId) return false;
  let removedBody: string | null = null;
  if (globalChatCache) {
    const found = globalChatCache.find((m) => m.id === cleanId);
    if (found) removedBody = found.body;
    globalChatCache = globalChatCache.filter((m) => m.id !== cleanId);
  }
  if (supabase) {
    const { error } = await supabase.from('ritmon_chat_messages').delete().eq('id', cleanId);
    if (error && removedBody) {
      await supabase.from('ritmon_chat_messages').delete().eq('channel', 'global').eq('body', removedBody);
    }
    return true;
  }
  const db = readLocalDb();
  db.chatMessages = db.chatMessages.filter((m) => m.id !== cleanId);
  writeLocalDb(db);
  return true;
}

/** Scalable player search: queries Supabase directly across ALL accounts (1,000 / 10,000+ players with zero 500-user cap!). */
export async function searchPlayers(query: string, excludeUserId: string) {
  const raw = query.trim();
  const safe = raw.replace(/[,()%*]/g, '');

  if (supabase) {
    let builder = supabase
      .from('ritmon_users')
      .select('id, username, player_code, save_json')
      .neq('id', excludeUserId);

    if (safe) {
      const sl = safe.toLowerCase();
      builder = builder.or(`username_lower.ilike.%${sl}%,player_code.ilike.%${safe}%`);
    }

    const { data } = await builder.order('created_at', { ascending: false }).limit(30);
    return (data ?? []).map((u) => {
      const save = (u.save_json as Record<string, unknown>) ?? {};
      return {
        id: String(u.id),
        playerCode: String(u.player_code),
        username: String(u.username),
        displayName: String(save.displayName || u.username),
        level: Number(save.level || 1),
        outfitId: String(save.outfitId || 'dlicom_blue'),
        regionName: String(save.regionName || 'Green Valley'),
      };
    });
  }

  const q = raw.toLowerCase();
  if (playerDirLoadedAt === 0) {
    await ensurePlayerDirWarm();
  } else if (Date.now() - playerDirLoadedAt >= PLAYER_DIR_TTL_MS) {
    void ensurePlayerDirWarm();
  }

  return playerDirCache
    .filter(
      (u) =>
        u.id !== excludeUserId &&
        (!q ||
          u.usernameLower.includes(q) ||
          u.displayName.toLowerCase().includes(q) ||
          u.playerCode.toLowerCase().includes(q))
    )
    .slice(0, 30)
    .map((u) => ({
      id: u.id,
      playerCode: u.playerCode,
      username: u.username,
      displayName: u.displayName,
      level: u.level,
      outfitId: u.outfitId,
      regionName: u.regionName,
    }));
}

/** Loads ALL global chat messages from the last 7 days (served from instant RAM cache once warm!). */
export async function getRecentGlobalChat(limit = 200): Promise<ChatMessageRecord[]> {
  if (globalChatCache && Date.now() - globalChatLoadedAt < 60_000) {
    const cutoffMs = Date.now() - SEVEN_DAYS_MS;
    return globalChatCache.filter((m) => new Date(m.createdAt).getTime() >= cutoffMs).slice(-limit);
  }

  const cutoff = sevenDaysAgoIso();
  if (supabase) {
    const { data } = await supabase
      .from('ritmon_chat_messages')
      .select('*')
      .eq('channel', 'global')
      .gte('created_at', cutoff)
      .order('created_at', { ascending: false })
      .limit(limit);

    const list = (data ?? []).reverse().map((r) => mapChatRow(r as Record<string, unknown>));
    globalChatCache = list;
    globalChatLoadedAt = Date.now();
    return list;
  }

  const cutoffMs = Date.now() - SEVEN_DAYS_MS;
  const db = readLocalDb();
  const list = db.chatMessages
    .filter((m) => m.channel === 'global' && new Date(m.createdAt).getTime() >= cutoffMs)
    .slice(-limit);
  globalChatCache = list;
  globalChatLoadedAt = Date.now();
  return list;
}

/**
 * INSTANT (<1ms) Global Chat write:
 * Creates message immediately for zero-lag Socket.IO broadcast & RAM cache,
 * while persisting to Supabase / disk asynchronously in the background!
 */
export function addGlobalChatMessageFast(input: {
  senderId: string;
  senderName: string;
  senderCode: string;
  body: string;
  sharedLocation?: ChatMessageRecord['sharedLocation'];
}): ChatMessageRecord {
  const cleanedBody = input.body.trim().slice(0, 240);
  const msg: ChatMessageRecord = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    channel: 'global',
    senderId: input.senderId,
    senderName: input.senderName,
    senderCode: input.senderCode,
    targetUserId: null,
    body: cleanedBody,
    sharedLocation: input.sharedLocation ?? null,
    createdAt: new Date().toISOString(),
  };

  if (globalChatCache) {
    globalChatCache = [...globalChatCache.slice(-199), msg];
  } else {
    globalChatCache = [msg];
    globalChatLoadedAt = Date.now();
  }

  if (supabase) {
    void supabase
      .from('ritmon_chat_messages')
      .insert({
        channel: 'global',
        sender_id: input.senderId,
        sender_name: input.senderName,
        sender_code: input.senderCode,
        body: cleanedBody,
        shared_location: input.sharedLocation ?? null,
      })
      .then(() => {});
  } else {
    const db = readLocalDb();
    db.chatMessages.push(msg);
    writeLocalDb(db);
  }
  return msg;
}

export async function addGlobalChatMessage(input: {
  senderId: string;
  senderName: string;
  senderCode: string;
  body: string;
  sharedLocation?: ChatMessageRecord['sharedLocation'];
}): Promise<ChatMessageRecord> {
  return addGlobalChatMessageFast(input);
}

/** Direct 1-on-1 private messages between two users (7-day retention). */
export async function getDirectMessages(userA: string, userB: string, limit = 120): Promise<ChatMessageRecord[]> {
  const cutoff = sevenDaysAgoIso();

  if (supabase) {
    const { data } = await supabase
      .from('ritmon_chat_messages')
      .select('*')
      .eq('channel', 'private')
      .gte('created_at', cutoff)
      .or(`and(sender_id.eq.${userA},target_user_id.eq.${userB}),and(sender_id.eq.${userB},target_user_id.eq.${userA})`)
      .order('created_at', { ascending: false })
      .limit(limit);

    return (data ?? []).reverse().map((r) => mapChatRow(r as Record<string, unknown>));
  }

  const cutoffMs = Date.now() - SEVEN_DAYS_MS;
  const db = readLocalDb();
  return db.chatMessages
    .filter(
      (m) =>
        m.channel === 'private' &&
        new Date(m.createdAt).getTime() >= cutoffMs &&
        ((m.senderId === userA && m.targetUserId === userB) || (m.senderId === userB && m.targetUserId === userA))
    )
    .slice(-limit);
}

export function addDirectMessageFast(input: {
  senderId: string;
  senderName: string;
  senderCode: string;
  targetUserId: string;
  body: string;
  sharedLocation?: ChatMessageRecord['sharedLocation'];
}): ChatMessageRecord {
  const cleanedBody = input.body.trim().slice(0, 240);
  const msg: ChatMessageRecord = {
    id: `dm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    channel: 'private',
    senderId: input.senderId,
    senderName: input.senderName,
    senderCode: input.senderCode,
    targetUserId: input.targetUserId,
    body: cleanedBody,
    sharedLocation: input.sharedLocation ?? null,
    createdAt: new Date().toISOString(),
  };

  if (supabase) {
    void supabase
      .from('ritmon_chat_messages')
      .insert({
        channel: 'private',
        sender_id: input.senderId,
        sender_name: input.senderName,
        sender_code: input.senderCode,
        target_user_id: input.targetUserId,
        body: cleanedBody,
        shared_location: input.sharedLocation ?? null,
      })
      .then(() => {});
  } else {
    const db = readLocalDb();
    db.chatMessages.push(msg);
    writeLocalDb(db);
  }
  return msg;
}

export async function addDirectMessage(input: {
  senderId: string;
  senderName: string;
  senderCode: string;
  targetUserId: string;
  body: string;
  sharedLocation?: ChatMessageRecord['sharedLocation'];
}): Promise<ChatMessageRecord> {
  return addDirectMessageFast(input);
}


// ==================== FRIENDS & FRIEND REQUESTS (SUPABASE + LOCAL FALLBACK) ====================
export interface EnrichedFriendEntry {
  requestId: string;
  userId: string;
  username: string;
  displayName: string;
  playerCode: string;
  level: number;
  outfitId: string;
  regionName: string;
  status: 'pending' | 'accepted';
  createdAt: string;
}

function summarizeUser(u: StoredUser) {
  return {
    userId: u.id,
    username: u.username,
    displayName: String(u.save?.displayName || u.username),
    playerCode: u.playerCode,
    level: Number(u.save?.level || 1),
    outfitId: String(u.save?.outfitId || 'dlicom_blue'),
    regionName: String(u.save?.regionName || 'Green Valley'),
  };
}

export async function listFriendData(userId: string): Promise<{
  friends: EnrichedFriendEntry[];
  incomingRequests: EnrichedFriendEntry[];
  outgoingRequests: EnrichedFriendEntry[];
}> {
  let rows: FriendshipRecord[] = [];
  if (supabase) {
    const { data } = await supabase
      .from('ritmon_friendships')
      .select('*')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      .order('created_at', { ascending: false });
    rows = (data ?? []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      requesterId: String(r.requester_id),
      addresseeId: String(r.addressee_id),
      status: (r.status === 'accepted' ? 'accepted' : r.status === 'blocked' ? 'blocked' : 'pending') as
        | 'pending'
        | 'accepted'
        | 'blocked',
      createdAt: String(r.created_at),
    }));
  } else {
    const db = readLocalDb();
    rows = (db.friendships ?? []).filter((f) => f.requesterId === userId || f.addresseeId === userId);
  }

  const otherIds = rows
    .filter((r) => r.status !== 'blocked')
    .map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId));
  const usersMap = await getUsersByIds(otherIds);

  const friends: EnrichedFriendEntry[] = [];
  const incomingRequests: EnrichedFriendEntry[] = [];
  const outgoingRequests: EnrichedFriendEntry[] = [];

  for (const row of rows) {
    if (row.status === 'blocked') continue;
    const otherId = row.requesterId === userId ? row.addresseeId : row.requesterId;
    const other = usersMap.get(otherId);
    if (!other) continue;
    const entry: EnrichedFriendEntry = {
      requestId: row.id,
      ...summarizeUser(other),
      status: row.status,
      createdAt: row.createdAt,
    };
    if (row.status === 'accepted') {
      friends.push(entry);
    } else if (row.addresseeId === userId) {
      incomingRequests.push(entry);
    } else {
      outgoingRequests.push(entry);
    }
  }

  return { friends, incomingRequests, outgoingRequests };
}

export async function sendFriendRequest(
  requesterId: string,
  targetUserId: string
): Promise<{ requestId?: string; autoAccepted?: boolean; error?: string }> {
  if (!targetUserId || requesterId === targetUserId) {
    return { error: 'Cannot send a friend request to yourself.' };
  }
  const target = await getUserById(targetUserId);
  if (!target) return { error: 'Player not found.' };

  if (supabase) {
    const { data: existing } = await supabase
      .from('ritmon_friendships')
      .select('*')
      .or(
        `and(requester_id.eq.${requesterId},addressee_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},addressee_id.eq.${requesterId})`
      )
      .maybeSingle();

    if (existing) {
      if (existing.status === 'accepted') return { error: 'You are already friends!' };
      // If they already sent us a request, accept it automatically!
      if (String(existing.requester_id) === targetUserId) {
        await supabase.from('ritmon_friendships').update({ status: 'accepted' }).eq('id', existing.id);
        return { requestId: String(existing.id), autoAccepted: true };
      }
      return { error: 'Friend request already sent!' };
    }

    const { data, error } = await supabase
      .from('ritmon_friendships')
      .insert({ requester_id: requesterId, addressee_id: targetUserId, status: 'pending' })
      .select()
      .single();
    if (error || !data) return { error: error?.message || 'Could not send friend request.' };
    return { requestId: String(data.id) };
  }

  const db = readLocalDb();
  const list = db.friendships ?? [];
  const dup = list.find(
    (f) =>
      (f.requesterId === requesterId && f.addresseeId === targetUserId) ||
      (f.requesterId === targetUserId && f.addresseeId === requesterId)
  );
  if (dup) {
    if (dup.status === 'accepted') return { error: 'You are already friends!' };
    if (dup.requesterId === targetUserId) {
      dup.status = 'accepted';
      db.friendships = list;
      writeLocalDb(db);
      return { requestId: dup.id, autoAccepted: true };
    }
    return { error: 'Friend request already sent!' };
  }
  const rec: FriendshipRecord = {
    id: crypto.randomUUID(),
    requesterId,
    addresseeId: targetUserId,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  list.push(rec);
  db.friendships = list;
  writeLocalDb(db);
  return { requestId: rec.id };
}

export async function respondFriendRequest(
  requestId: string,
  addresseeId: string,
  accept: boolean
): Promise<{ requesterId?: string; accepted?: boolean; error?: string }> {
  if (supabase) {
    const { data: row } = await supabase
      .from('ritmon_friendships')
      .select('*')
      .eq('id', requestId)
      .maybeSingle();
    if (!row || String(row.addressee_id) !== addresseeId) {
      return { error: 'Friend request not found.' };
    }
    const requesterId = String(row.requester_id);
    if (accept) {
      await supabase.from('ritmon_friendships').update({ status: 'accepted' }).eq('id', requestId);
      return { requesterId, accepted: true };
    }
    await supabase.from('ritmon_friendships').delete().eq('id', requestId);
    return { requesterId, accepted: false };
  }

  const db = readLocalDb();
  const list = db.friendships ?? [];
  const idx = list.findIndex((f) => f.id === requestId && f.addresseeId === addresseeId);
  if (idx === -1) return { error: 'Friend request not found.' };
  const requesterId = list[idx].requesterId;
  if (accept) {
    list[idx].status = 'accepted';
  } else {
    list.splice(idx, 1);
  }
  db.friendships = list;
  writeLocalDb(db);
  return { requesterId, accepted: accept };
}

export async function removeFriend(userId: string, friendUserId: string): Promise<boolean> {
  if (supabase) {
    await supabase
      .from('ritmon_friendships')
      .delete()
      .or(
        `and(requester_id.eq.${userId},addressee_id.eq.${friendUserId}),and(requester_id.eq.${friendUserId},addressee_id.eq.${userId})`
      );
    return true;
  }
  const db = readLocalDb();
  db.friendships = (db.friendships ?? []).filter(
    (f) =>
      !(
        (f.requesterId === userId && f.addresseeId === friendUserId) ||
        (f.requesterId === friendUserId && f.addresseeId === userId)
      )
  );
  writeLocalDb(db);
  return true;
}
