import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface RawSpecies {
  id: string;
  name: string;
  stage: 'base' | 'evolved';
  types: string[];
  stats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  moves: string[];
  learnset?: { level: number; moveId: string }[];
}

interface RawMove {
  id: string;
  name: string;
  type: string;
  category: 'physical' | 'special' | 'status';
  power: number;
  accuracy: number;
  priority?: number;
  status?: { effect: string; chance: number };
}

type TypeChart = Record<string, { strong: string[]; weak: string[] }>;

function loadGameJson<T>(filename: string): T {
  const candidates = [
    path.resolve(__dirname, '..', 'data', 'game', filename),
    path.resolve(__dirname, '..', '..', 'client', 'public', 'data', filename),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8')) as T;
    }
  }
  throw new Error(`Missing game data file: ${filename}`);
}

const speciesMap = new Map<string, RawSpecies>();
const moveMap = new Map<string, RawMove>();
let typeChart: TypeChart = {};

function ensureDataLoaded(): void {
  if (speciesMap.size > 0) return;
  try {
    const rJson = loadGameJson<{ ritmons: RawSpecies[] }>('ritmons.json');
    for (const sp of rJson.ritmons ?? []) speciesMap.set(sp.id, sp);
    const mJson = loadGameJson<{ moves: RawMove[]; typeChart?: TypeChart }>('moves.json');
    for (const mv of mJson.moves ?? []) moveMap.set(mv.id, mv);
    typeChart = mJson.typeChart ?? {};
  } catch (err) {
    console.error('[pvpManager] Failed loading game data:', err);
  }
}

export interface PvpMonSnapshot {
  uid: string;
  speciesId: string;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  atkStage: number;
  defStage: number;
  moveIds: string[];
  isUpgraded: boolean;
}

export interface PvpActionInput {
  type: 'move' | 'switch' | 'item' | 'run';
  moveId?: string;
  switchIndex?: number;
  itemId?: string;
  itemName?: string;
  healAmount?: number;
}

export interface PvpTurnEvent {
  kind: 'move' | 'switch' | 'heal' | 'faint' | 'end';
  actorUserId: string;
  targetUserId?: string;
  moveId?: string;
  moveName?: string;
  damage?: number;
  superEff?: boolean;
  missed?: boolean;
  statText?: string;
  healAmount?: number;
  newHp?: number;
  newActiveIndex?: number;
  text: string;
}

export interface PvpRoomRules {
  useMainLevel: boolean;
  hpMode: 'default' | '100' | '200' | '500' | 'double';
  maxRitmons: 1 | 2 | 3 | 6;
  allowItems: boolean;
}

const DEFAULT_PVP_RULES: PvpRoomRules = {
  useMainLevel: true,
  hpMode: 'default',
  maxRitmons: 3,
  allowItems: true,
};

export interface PvpPerspectiveView {
  duelId: string;
  mode: 'arena' | 'overworld';
  mapKey: string;
  turn: number;
  status: 'active' | 'ended';
  winnerUserId: string | null;
  youUserId: string;
  opponentUserId: string;
  opponentName: string;
  youTeam: PvpMonSnapshot[];
  youActiveIdx: number;
  opponentTeam: PvpMonSnapshot[];
  opponentActiveIdx: number;
  waitingForOpponent: boolean;
  opponentLockedIn: boolean;
  rules: PvpRoomRules;
}

interface InternalPlayer {
  userId: string;
  displayName: string;
  team: PvpMonSnapshot[];
  activeIdx: number;
  pendingAction: PvpActionInput | null;
}

interface InternalMatch {
  duelId: string;
  mode: 'arena' | 'overworld';
  mapKey: string;
  rules: PvpRoomRules;
  turn: number;
  status: 'active' | 'ended';
  winnerUserId: string | null;
  p1: InternalPlayer;
  p2: InternalPlayer;
  createdAt: number;
}

const activeMatches = new Map<string, InternalMatch>();
const userToDuel = new Map<string, string>();

function calcStats(sp: RawSpecies, level: number, isUpgraded: boolean) {
  const mult = isUpgraded || level >= 50 ? 1.3 : 1.0;
  const maxHp = Math.round(((sp.stats.hp * 2 * level) / 50 + level + 16) * mult);
  const atk = Math.round(((sp.stats.atk * 2 * level) / 55 + 6) * mult);
  const def = Math.round(((sp.stats.def * 2 * level) / 55 + 6) * mult);
  const spa = Math.round(((sp.stats.spa * 2 * level) / 55 + 6) * mult);
  const spd = Math.round(((sp.stats.spd * 2 * level) / 55 + 6) * mult);
  const spe = Math.round(((sp.stats.spe * 2 * level) / 55 + 6) * mult);
  return { maxHp, atk, def, spa, spd, spe };
}

function getUnlockedMoves(sp: RawSpecies, level: number): string[] {
  if (Array.isArray(sp.learnset) && sp.learnset.length > 0) {
    const unlocked = sp.learnset.filter((e) => e.level <= level).map((e) => e.moveId);
    if (unlocked.length > 0) return unlocked.slice(-4);
  }
  return sp.moves.slice(0, 4);
}

function resolveRuleMaxHp(baseMaxHp: number, hpMode: PvpRoomRules['hpMode']): number {
  if (hpMode === '100') return 100;
  if (hpMode === '200') return 200;
  if (hpMode === '500') return 500;
  if (hpMode === 'double') return Math.max(20, baseMaxHp * 2);
  return baseMaxHp;
}

function buildPvpTeam(
  userId: string,
  entries: { speciesId: string; level: number; instanceId?: string; learnedMoves?: string[]; isUpgraded?: boolean }[],
  rules: PvpRoomRules
): PvpMonSnapshot[] {
  ensureDataLoaded();
  const fallback = Array.from(speciesMap.values())[0];
  const limit = Math.max(1, Math.min(6, Number(rules.maxRitmons || 3)));
  const src = entries.length > 0 ? entries.slice(0, limit) : [{ speciesId: fallback?.id ?? 'lilbloom', level: 5 }];
  return src.map((e, idx) => {
    const sp = speciesMap.get(e.speciesId) ?? fallback;
    const rawLv = Math.max(1, Math.min(100, Math.round(Number(e.level || 5))));
    // Level Rule: Equalized (useMainLevel === false) sets ALL Ritmons to fair Lv.50!
    const lv = rules.useMainLevel ? rawLv : 50;
    const isUpgraded = Boolean(e.isUpgraded || lv >= 50 || sp?.stage === 'evolved');
    const st = sp ? calcStats(sp, lv, isUpgraded) : { maxHp: 45, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 };
    const finalMaxHp = resolveRuleMaxHp(st.maxHp, rules.hpMode);
    const moveIds =
      rules.useMainLevel && Array.isArray(e.learnedMoves) && e.learnedMoves.length > 0
        ? e.learnedMoves.slice(0, 4)
        : sp
          ? getUnlockedMoves(sp, lv)
          : ['tackle'];
    return {
      uid: e.instanceId || `${userId}_m${idx}`,
      speciesId: sp?.id ?? e.speciesId,
      name: sp?.name ?? e.speciesId,
      level: lv,
      hp: finalMaxHp,
      maxHp: finalMaxHp,
      atkStage: 0,
      defStage: 0,
      moveIds: moveIds.length ? moveIds : ['tackle'],
      isUpgraded,
    };
  });
}

function calcEffectiveness(moveType: string, defTypes: string[]): number {
  const row = typeChart[moveType];
  if (!row) return 1;
  let mult = 1;
  for (const dt of defTypes) {
    if (row.strong?.includes(dt)) mult *= 1.5;
    if (row.weak?.includes(dt)) mult *= 0.65;
  }
  return mult;
}

function calcDamage(att: PvpMonSnapshot, def: PvpMonSnapshot, mv: RawMove): { damage: number; effectiveness: number; missed: boolean } {
  if (Math.random() * 100 > (mv.accuracy || 95)) {
    return { damage: 0, effectiveness: 1, missed: true };
  }
  const attSp = speciesMap.get(att.speciesId);
  const defSp = speciesMap.get(def.speciesId);
  if (!attSp || !defSp) return { damage: 12, effectiveness: 1, missed: false };

  const aSt = calcStats(attSp, att.level, att.isUpgraded);
  const dSt = calcStats(defSp, def.level, def.isUpgraded);
  const offBase = mv.category === 'physical' ? aSt.atk : aSt.spa;
  const defBase = mv.category === 'physical' ? dSt.def : dSt.spd;
  const stageOff = 1 + Math.max(-0.5, Math.min(1.0, att.atkStage * 0.25));
  const stageDef = 1 + Math.max(-0.5, Math.min(1.0, def.defStage * 0.25));

  const stab = attSp.types.includes(mv.type) ? 1.25 : 1.0;
  const eff = calcEffectiveness(mv.type, defSp.types);
  const rand = 0.88 + Math.random() * 0.22;
  const raw = (((2 * att.level) / 5 + 2) * (mv.power || 40) * ((offBase * stageOff) / Math.max(1, defBase * stageDef))) / 28 + 3;
  const damage = Math.max(2, Math.round(raw * stab * eff * rand));
  return { damage, effectiveness: eff, missed: false };
}

function toView(match: InternalMatch, viewerUserId: string): PvpPerspectiveView {
  const isP1 = match.p1.userId === viewerUserId;
  const you = isP1 ? match.p1 : match.p2;
  const opp = isP1 ? match.p2 : match.p1;
  return {
    duelId: match.duelId,
    mode: match.mode,
    mapKey: match.mapKey,
    turn: match.turn,
    status: match.status,
    winnerUserId: match.winnerUserId,
    youUserId: you.userId,
    opponentUserId: opp.userId,
    opponentName: opp.displayName,
    youTeam: you.team.map((m) => ({ ...m })),
    youActiveIdx: you.activeIdx,
    opponentTeam: opp.team.map((m) => ({ ...m })),
    opponentActiveIdx: opp.activeIdx,
    waitingForOpponent: Boolean(you.pendingAction && !opp.pendingAction && match.status === 'active'),
    opponentLockedIn: Boolean(opp.pendingAction && !you.pendingAction && match.status === 'active'),
    rules: { ...match.rules },
  };
}

export function isUserInPvp(userId: string): boolean {
  return userToDuel.has(userId);
}

export function createLivePvpMatch(input: {
  mode: 'arena' | 'overworld';
  mapKey: string;
  rules?: Partial<PvpRoomRules>;
  p1: {
    userId: string;
    displayName: string;
    team: { speciesId: string; level: number; instanceId?: string; learnedMoves?: string[]; isUpgraded?: boolean }[];
  };
  p2: {
    userId: string;
    displayName: string;
    team: { speciesId: string; level: number; instanceId?: string; learnedMoves?: string[]; isUpgraded?: boolean }[];
  };
}): { duelId: string; p1View: PvpPerspectiveView; p2View: PvpPerspectiveView } | null {
  if (input.p1.userId === input.p2.userId) return null;
  if (userToDuel.has(input.p1.userId) || userToDuel.has(input.p2.userId)) return null;

  const rules: PvpRoomRules = {
    useMainLevel: input.rules?.useMainLevel ?? DEFAULT_PVP_RULES.useMainLevel,
    hpMode: input.rules?.hpMode ?? DEFAULT_PVP_RULES.hpMode,
    maxRitmons: input.rules?.maxRitmons ?? DEFAULT_PVP_RULES.maxRitmons,
    allowItems: input.rules?.allowItems ?? DEFAULT_PVP_RULES.allowItems,
  };

  const duelId = `duel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const match: InternalMatch = {
    duelId,
    mode: input.mode,
    mapKey: input.mapKey,
    rules,
    turn: 1,
    status: 'active',
    winnerUserId: null,
    p1: {
      userId: input.p1.userId,
      displayName: input.p1.displayName,
      team: buildPvpTeam(input.p1.userId, input.p1.team, rules),
      activeIdx: 0,
      pendingAction: null,
    },
    p2: {
      userId: input.p2.userId,
      displayName: input.p2.displayName,
      team: buildPvpTeam(input.p2.userId, input.p2.team, rules),
      activeIdx: 0,
      pendingAction: null,
    },
    createdAt: Date.now(),
  };

  activeMatches.set(duelId, match);
  userToDuel.set(match.p1.userId, duelId);
  userToDuel.set(match.p2.userId, duelId);

  return {
    duelId,
    p1View: toView(match, match.p1.userId),
    p2View: toView(match, match.p2.userId),
  };
}

function cleanupMatch(match: InternalMatch): void {
  userToDuel.delete(match.p1.userId);
  userToDuel.delete(match.p2.userId);
  activeMatches.delete(match.duelId);
}

export function submitPvpAction(
  duelId: string,
  userId: string,
  action: PvpActionInput
):
  | {
      kind: 'waiting';
      p1UserId: string;
      p2UserId: string;
      p1View: PvpPerspectiveView;
      p2View: PvpPerspectiveView;
    }
  | {
      kind: 'resolved';
      p1UserId: string;
      p2UserId: string;
      events: PvpTurnEvent[];
      p1View: PvpPerspectiveView;
      p2View: PvpPerspectiveView;
    }
  | { kind: 'error'; error: string } {
  const match = activeMatches.get(duelId);
  if (!match || match.status !== 'active') {
    return { kind: 'error', error: 'Battle match already ended.' };
  }

  const actor = match.p1.userId === userId ? match.p1 : match.p2.userId === userId ? match.p2 : null;
  const other = actor === match.p1 ? match.p2 : match.p1;
  if (!actor) return { kind: 'error', error: 'Not a participant in this match.' };

  // Handle forfeit / run immediately!
  if (action.type === 'run') {
    match.status = 'ended';
    match.winnerUserId = other.userId;
    const events: PvpTurnEvent[] = [
      {
        kind: 'end',
        actorUserId: actor.userId,
        text: `${actor.displayName} forfeited the PvP duel! ${other.displayName} wins!`,
      },
    ];
    const p1View = toView(match, match.p1.userId);
    const p2View = toView(match, match.p2.userId);
    cleanupMatch(match);
    return { kind: 'resolved', p1UserId: match.p1.userId, p2UserId: match.p2.userId, events, p1View, p2View };
  }

  // Strictly enforce Room Rule: Allow Items (YES / NO)!
  if (action.type === 'item' && !match.rules.allowItems) {
    return { kind: 'error', error: '🚫 Items are disabled in this Battle Room!' };
  }

  actor.pendingAction = action;

  // Wait until BOTH real players have chosen their action — NEVER auto-play AI!
  if (!other.pendingAction) {
    return {
      kind: 'waiting',
      p1UserId: match.p1.userId,
      p2UserId: match.p2.userId,
      p1View: toView(match, match.p1.userId),
      p2View: toView(match, match.p2.userId),
    };
  }

  // BOTH PLAYERS READY — Resolve the synchronized turn authoritatively!
  const events: PvpTurnEvent[] = [];
  const act1 = match.p1.pendingAction!;
  const act2 = match.p2.pendingAction!;
  match.p1.pendingAction = null;
  match.p2.pendingAction = null;

  const execSwitchOrItem = (pl: InternalPlayer, act: PvpActionInput) => {
    if (act.type === 'switch') {
      const idx = Number(act.switchIndex ?? -1);
      if (idx >= 0 && idx < pl.team.length && idx !== pl.activeIdx && pl.team[idx].hp > 0) {
        pl.activeIdx = idx;
        events.push({
          kind: 'switch',
          actorUserId: pl.userId,
          newActiveIndex: idx,
          text: `${pl.displayName} sent out ${pl.team[idx].name}!`,
        });
      }
    } else if (act.type === 'item') {
      const mon = pl.team[pl.activeIdx];
      const amt = Math.max(10, Math.min(200, Number(act.healAmount || 50)));
      if (mon && mon.hp > 0) {
        const before = mon.hp;
        mon.hp = Math.min(mon.maxHp, mon.hp + amt);
        const healed = mon.hp - before;
        events.push({
          kind: 'heal',
          actorUserId: pl.userId,
          healAmount: healed,
          newHp: mon.hp,
          text: `${pl.displayName} used ${act.itemName || 'Heal Bottle'}! ${mon.name} recovered +${healed} HP!`,
        });
      }
    }
  };

  execSwitchOrItem(match.p1, act1);
  execSwitchOrItem(match.p2, act2);

  // Determine Speed order for Attack Moves
  const speedOf = (pl: InternalPlayer, act: PvpActionInput) => {
    const mon = pl.team[pl.activeIdx];
    const sp = mon ? speciesMap.get(mon.speciesId) : undefined;
    const mv = act.moveId ? moveMap.get(act.moveId) : undefined;
    const baseSpe = sp ? calcStats(sp, mon.level, mon.isUpgraded).spe : 20;
    return baseSpe + (mv?.priority ?? 0) * 100;
  };

  const order: [InternalPlayer, PvpActionInput, InternalPlayer][] =
    speedOf(match.p1, act1) >= speedOf(match.p2, act2)
      ? [
          [match.p1, act1, match.p2],
          [match.p2, act2, match.p1],
        ]
      : [
          [match.p2, act2, match.p1],
          [match.p1, act1, match.p2],
        ];

  for (const [attPl, act, defPl] of order) {
    if (match.status !== 'active') break;
    if (act.type !== 'move') continue;
    const attMon = attPl.team[attPl.activeIdx];
    const defMon = defPl.team[defPl.activeIdx];
    if (!attMon || attMon.hp <= 0 || !defMon || defMon.hp <= 0) continue;

    const mv =
      (act.moveId ? moveMap.get(act.moveId) : undefined) ??
      moveMap.get(attMon.moveIds[0]) ??
      Array.from(moveMap.values())[0];
    if (!mv) continue;

    if (mv.category === 'status') {
      if (mv.status?.effect === 'attack_up') attMon.atkStage = Math.min(4, attMon.atkStage + 1);
      if (mv.status?.effect === 'defense_up') attMon.defStage = Math.min(4, attMon.defStage + 1);
      events.push({
        kind: 'move',
        actorUserId: attPl.userId,
        targetUserId: attPl.userId,
        moveId: mv.id,
        moveName: mv.name,
        statText: 'STAT UP!',
        text: `${attPl.displayName}'s ${attMon.name} used ${mv.name}! Its power surged!`,
      });
      continue;
    }

    const hit = calcDamage(attMon, defMon, mv);
    if (hit.missed) {
      events.push({
        kind: 'move',
        actorUserId: attPl.userId,
        targetUserId: defPl.userId,
        moveId: mv.id,
        moveName: mv.name,
        missed: true,
        newHp: defMon.hp,
        text: `${attPl.displayName}'s ${attMon.name} used ${mv.name} — it missed!`,
      });
      continue;
    }

    defMon.hp = Math.max(0, defMon.hp - hit.damage);
    const effTxt = hit.effectiveness > 1 ? ' Super effective!' : hit.effectiveness < 1 ? ' Not very effective.' : '';
    events.push({
      kind: 'move',
      actorUserId: attPl.userId,
      targetUserId: defPl.userId,
      moveId: mv.id,
      moveName: mv.name,
      damage: hit.damage,
      superEff: hit.effectiveness > 1,
      newHp: defMon.hp,
      text: `${attPl.displayName}'s ${attMon.name} used ${mv.name}! ${defMon.name} took ${hit.damage} dmg!${effTxt}`,
    });

    if (defMon.hp <= 0) {
      events.push({
        kind: 'faint',
        actorUserId: defPl.userId,
        text: `${defPl.displayName}'s ${defMon.name} fainted!`,
      });
      const nextAlive = defPl.team.findIndex((m) => m.hp > 0);
      if (nextAlive === -1) {
        match.status = 'ended';
        match.winnerUserId = attPl.userId;
        events.push({
          kind: 'end',
          actorUserId: attPl.userId,
          text: `🏆 ${attPl.displayName} won the live PvP battle!`,
        });
        break;
      } else {
        defPl.activeIdx = nextAlive;
        events.push({
          kind: 'switch',
          actorUserId: defPl.userId,
          newActiveIndex: nextAlive,
          text: `${defPl.displayName} sent out ${defPl.team[nextAlive].name}!`,
        });
      }
    }
  }

  match.turn += 1;
  const p1View = toView(match, match.p1.userId);
  const p2View = toView(match, match.p2.userId);
  if (match.status === 'ended') {
    cleanupMatch(match);
  }

  return {
    kind: 'resolved',
    p1UserId: match.p1.userId,
    p2UserId: match.p2.userId,
    events,
    p1View,
    p2View,
  };
}

export function forfeitUserPvpOnDisconnect(userId: string): {
  opponentUserId: string;
  events: PvpTurnEvent[];
  opponentView: PvpPerspectiveView;
} | null {
  const duelId = userToDuel.get(userId);
  if (!duelId) return null;
  const match = activeMatches.get(duelId);
  if (!match) {
    userToDuel.delete(userId);
    return null;
  }
  const leaver = match.p1.userId === userId ? match.p1 : match.p2;
  const winner = leaver === match.p1 ? match.p2 : match.p1;
  match.status = 'ended';
  match.winnerUserId = winner.userId;
  const events: PvpTurnEvent[] = [
    {
      kind: 'end',
      actorUserId: winner.userId,
      text: `${leaver.displayName} disconnected — ${winner.displayName} wins by forfeit!`,
    },
  ];
  const opponentView = toView(match, winner.userId);
  cleanupMatch(match);
  return { opponentUserId: winner.userId, events, opponentView };
}
