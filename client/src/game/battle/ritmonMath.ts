import type {
  MoveDef,
  OwnedRitmon,
  PendingEvolution,
  PendingMoveLearn,
  RitmonSpecies,
  TypeChart,
} from '../../types/game';

export interface ComputedBattleStats {
  maxHp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

/**
 * True level-scaled RPG stats:
 * - Lv.1 (~24 HP) -> Lv.10 (~70 HP, much higher ATK/DMG) -> Lv.50+ Upgraded Form (+30% Apex Boost!).
 */
export function calcStatsForLevel(
  species: RitmonSpecies,
  level: number,
  isUpgraded = false
): ComputedBattleStats {
  const lv = Math.max(1, Math.min(100, level));
  const upgradeMult = isUpgraded || lv >= 50 ? 1.3 : 1.0;

  // Clear visible HP scaling per level (e.g. Base 50 HP: Lv.1 = 23, Lv.5 = 42, Lv.10 = 66, Lv.50 Upgraded = 325!)
  const maxHp = Math.floor((((species.stats.hp * 2.2 * lv) / 50) + lv * 2.2 + 18) * upgradeMult);
  const scale = (base: number) => Math.floor((((base * 2.1 * lv) / 55) + lv * 0.85 + 7) * upgradeMult);

  return {
    maxHp,
    atk: scale(species.stats.atk),
    def: scale(species.stats.def),
    spa: scale(species.stats.spa),
    spd: scale(species.stats.spd),
    spe: scale(species.stats.spe),
  };
}

/** Returns ordered learnset (7 level-gated moves: Lv.1, 5, 10, 15, 22, 32, 45) for any species. */
export function getSpeciesLearnset(species: RitmonSpecies): { level: number; moveId: string }[] {
  if (species.learnset && species.learnset.length > 0) {
    return species.learnset;
  }
  const levels = [1, 5, 10, 15, 22, 32, 45];
  return species.moves.slice(0, 7).map((moveId, idx) => ({
    level: levels[idx] ?? 45,
    moveId,
  }));
}

/** Returns initial active moves (max 4) already unlocked at a Ritmon's current level. */
export function getUnlockedMovesForLevel(species: RitmonSpecies, level: number): string[] {
  const ls = getSpeciesLearnset(species);
  const unlocked = ls.filter((e) => e.level <= level).map((e) => e.moveId);
  const list = unlocked.length > 0 ? unlocked : [ls[0]?.moveId ?? species.moves[0] ?? 'tackle'];
  return list.slice(-4);
}

/** Ensures an OwnedRitmon always has valid level-appropriate active moves (1 at Lv.1, 2 at Lv.5, 3 at Lv.10, 4 at Lv.15+). */
export function resolveActiveMoveIds(inst: OwnedRitmon, species: RitmonSpecies): string[] {
  if (inst.learnedMoves && inst.learnedMoves.length > 0) {
    return inst.learnedMoves.slice(0, 4);
  }
  return getUnlockedMovesForLevel(species, inst.level);
}

export function xpNeededForLevel(level: number): number {
  return Math.floor(35 + level * level * 8);
}

export function playerXpNeededForLevel(level: number): number {
  return Math.floor(80 + level * 45);
}

export function getTypeMultiplier(moveType: string, defenderTypes: string[], typeChart: TypeChart): number {
  const entry = typeChart[moveType];
  if (!entry) return 1;
  let mult = 1;
  for (const dt of defenderTypes) {
    if (entry.strong.includes(dt)) mult *= 2;
    if (entry.weak.includes(dt)) mult *= 0.5;
  }
  return mult;
}

export function calculateDamage(
  attackerSpecies: RitmonSpecies,
  attackerLevel: number,
  attackerAtkStage: number,
  defenderSpecies: RitmonSpecies,
  defenderLevel: number,
  defenderDefStage: number,
  move: MoveDef,
  typeChart: TypeChart,
  attackerUpgraded = false,
  defenderUpgraded = false
): { damage: number; effectiveness: number; missed: boolean; stab: boolean } {
  if (move.category === 'status' || move.power <= 0) {
    return { damage: 0, effectiveness: 1, missed: false, stab: false };
  }
  if (Math.random() * 100 > move.accuracy) {
    return { damage: 0, effectiveness: 1, missed: true, stab: false };
  }

  const aStats = calcStatsForLevel(attackerSpecies, attackerLevel, attackerUpgraded);
  const dStats = calcStatsForLevel(defenderSpecies, defenderLevel, defenderUpgraded);

  const stageMult = (stage: number) => (stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage));
  const offense =
    move.category === 'physical'
      ? aStats.atk * stageMult(attackerAtkStage)
      : aStats.spa * stageMult(attackerAtkStage);
  const defense = Math.max(
    1,
    move.category === 'physical'
      ? dStats.def * stageMult(defenderDefStage)
      : dStats.spd * stageMult(defenderDefStage)
  );

  // Strong level scaling: Lv.10 hits dramatically harder than Lv.1; Lv.50 Upgraded hits like a titan!
  const levelFactor = (2.4 * attackerLevel) / 5 + 2;
  const base = (levelFactor * move.power * (offense / defense)) / 36 + 2 + attackerLevel * 0.45;
  const stab = attackerSpecies.types.includes(move.type);
  const effectiveness = getTypeMultiplier(move.type, defenderSpecies.types, typeChart);
  const rand = 0.9 + Math.random() * 0.1;
  const damage = Math.max(2, Math.round(base * (stab ? 1.25 : 1) * effectiveness * rand));

  return { damage, effectiveness, missed: false, stab };
}

export function createOwnedRitmon(species: RitmonSpecies, level: number, hpOverride?: number): OwnedRitmon {
  const isUpgraded = level >= 50;
  const stats = calcStatsForLevel(species, level, isUpgraded);
  return {
    instanceId: `rit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    speciesId: species.id,
    level,
    xp: 0,
    maxHp: stats.maxHp,
    currentHp: hpOverride !== undefined ? Math.min(stats.maxHp, Math.max(1, hpOverride)) : stats.maxHp,
    learnedMoves: getUnlockedMovesForLevel(species, level),
    isUpgraded,
  };
}

export function applyRitmonXp(
  inst: OwnedRitmon,
  xpGain: number,
  speciesMap: Map<string, RitmonSpecies>
): {
  updated: OwnedRitmon;
  leveledUp: boolean;
  evolvedToName?: string;
  evolutionEvent?: PendingEvolution;
  autoLearnedMoves: string[];
  pendingMoveLearns: PendingMoveLearn[];
} {
  let sp = speciesMap.get(inst.speciesId);
  if (!sp) {
    return { updated: inst, leveledUp: false, autoLearnedMoves: [], pendingMoveLearns: [] };
  }

  let level = inst.level;
  let xp = inst.xp + xpGain;
  let speciesId = inst.speciesId;
  let isUpgraded = Boolean(inst.isUpgraded || level >= 50);
  const currentMoves = [...resolveActiveMoveIds(inst, sp)];
  let leveledUp = false;
  let evolvedToName: string | undefined;
  let evolutionEvent: PendingEvolution | undefined;
  const autoLearnedMoves: string[] = [];
  const pendingMoveLearns: PendingMoveLearn[] = [];

  while (level < 100 && xp >= xpNeededForLevel(level)) {
    xp -= xpNeededForLevel(level);
    level++;
    leveledUp = true;

    // 1. Check Level 50 Upgrade Evolution (every single Ritmon upgrades at Lv.50!)
    if (level >= 50 && !isUpgraded) {
      isUpgraded = true;
      const fromSp = sp;
      if (sp.evolvesTo) {
        const nextSp = speciesMap.get(sp.evolvesTo);
        if (nextSp) {
          speciesId = nextSp.id;
          sp = nextSp;
          evolvedToName = nextSp.name;
          evolutionEvent = {
            instanceId: inst.instanceId,
            fromSpeciesId: fromSp.id,
            toSpeciesId: nextSp.id,
            fromName: fromSp.name,
            toName: nextSp.name,
            newLevel: level,
          };
        }
      } else {
        evolvedToName = sp.upgradeName || `Apex ${sp.name}`;
        evolutionEvent = {
          instanceId: inst.instanceId,
          fromSpeciesId: fromSp.id,
          toSpeciesId: fromSp.id,
          fromName: fromSp.name,
          toName: evolvedToName,
          newLevel: level,
        };
      }
    }

    // 2. Check Level-Gated Skill Unlocks (Lv. 5, 10, 15, 20...)
    const ls = getSpeciesLearnset(sp);
    for (const entry of ls) {
      if (entry.level === level && !currentMoves.includes(entry.moveId)) {
        if (currentMoves.length < 4) {
          currentMoves.push(entry.moveId);
          autoLearnedMoves.push(entry.moveId);
        } else {
          // Already knows 4 moves (e.g. Lv. 20 Ultimate!) -> Ask player which old skill to replace!
          pendingMoveLearns.push({
            instanceId: inst.instanceId,
            speciesId,
            moveId: entry.moveId,
            levelLearned: level,
          });
        }
      }
    }
  }

  const newStats = calcStatsForLevel(sp, level, isUpgraded);
  const hpDiff = Math.max(0, newStats.maxHp - inst.maxHp);
  return {
    updated: {
      ...inst,
      speciesId,
      level,
      xp,
      maxHp: newStats.maxHp,
      currentHp: inst.currentHp > 0 ? Math.min(newStats.maxHp, inst.currentHp + hpDiff) : 0,
      learnedMoves: currentMoves.slice(0, 4),
      isUpgraded,
    },
    leveledUp,
    evolvedToName,
    evolutionEvent,
    autoLearnedMoves,
    pendingMoveLearns,
  };
}
