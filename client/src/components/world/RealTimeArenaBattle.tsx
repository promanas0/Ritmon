import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BattleRequest,
  BattleResult,
  ItemDef,
  OwnedRitmon,
  PlayerSave,
  RitmonSpecies,
  TypeChart,
} from '../../types/game';
import type {
  ArenaMapDefinition,
  CombatAnimState,
  RitmonAbilityConfig,
  RitmonIndividualConfig,
  WalkDir,
} from '../../game/arena/arenaTypes';
import {
  ARENA_MAPS,
  loadHtmlImage,
  loadRitmonArenaConfig,
  pickArenaBiomeForMap,
} from '../../game/arena/ritmonCreatureLoader';
import { soundFx } from '../../game/audio/soundFx';
import { voicePack } from '../../game/audio/voicePack';

interface Props {
  request: BattleRequest;
  save: PlayerSave;
  ritmons: RitmonSpecies[];
  typeChart: TypeChart;
  items: ItemDef[];
  isPrototypeShowcase?: boolean;
  onConsumeItem: (itemId: string) => void;
  onFinish: (result: BattleResult) => void;
}

interface RosterMember {
  instanceId: string;
  species: RitmonSpecies;
  level: number;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  cfg?: RitmonIndividualConfig;
  walkImg?: HTMLImageElement | null;
  combatImg?: HTMLImageElement | null;
  refImg?: HTMLImageElement | null;
}

interface FighterRuntime {
  side: 'player' | 'enemy';
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  facingRight: boolean;
  walkDir: WalkDir;
  walkTime: number;
  isMoving: boolean;
  isRunning: boolean;
  animState: CombatAnimState;
  stateTimerMs: number;
  // Active ability timers
  pendingAbility: {
    ability: RitmonAbilityConfig;
    angle: number;
    timeLeftMs: number;
    fired: boolean;
  } | null;
  dashTimerMs: number;
  dashVx: number;
  dashVy: number;
  dashHitApplied: boolean;
  shieldTimerMs: number;
  hitFlashMs: number;
  invulnMs: number;
  // Cooldowns (ms remaining)
  cdNormal: number;
  cdSpecial: number;
  cdSecondary: number;
  cdDefense: number;
  cdDash: number;
  // AI memory
  aiStrafeDir: number;
  aiDecisionTimerMs: number;
  aiComboStep: number;
}

interface ArenaProjectile {
  id: number;
  owner: 'player' | 'enemy';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  element: string;
  color: string;
  secondaryColor: string;
  lifeMs: number;
  maxLifeMs: number;
  angle: number;
}

interface ArenaSlashVfx {
  x: number;
  y: number;
  angle: number;
  radius: number;
  color: string;
  secondaryColor: string;
  kind: 'slash' | 'aoe' | 'dash_burst' | 'shield_hit';
  lifeMs: number;
  maxLifeMs: number;
}

interface DashGhost {
  x: number;
  y: number;
  facingRight: boolean;
  lifeMs: number;
  maxLifeMs: number;
  color: string;
  side: 'player' | 'enemy';
}

interface ArenaParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  lifeMs: number;
  maxLifeMs: number;
  glow?: boolean;
}

interface FloatingDmg {
  x: number;
  y: number;
  text: string;
  color: string;
  scale: number;
  lifeMs: number;
  maxLifeMs: number;
}

interface HudSnapshot {
  playerName: string;
  playerTitle: string;
  playerElement: string;
  playerLevel: number;
  playerHp: number;
  playerMaxHp: number;
  playerState: string;
  playerWalkDir: WalkDir;
  playerHasFullSheet: boolean;
  enemyName: string;
  enemyElement: string;
  enemyLevel: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyRemainingCount: number;
  enemyTotalCount: number;
  cdNormal: number;
  cdNormalMax: number;
  cdSpecial: number;
  cdSpecialMax: number;
  cdSecondary: number;
  cdSecondaryMax: number;
  cdDefense: number;
  cdDefenseMax: number;
  cdDash: number;
  cdDashMax: number;
  normalName: string;
  specialName: string;
  secondaryName: string;
  defenseName: string;
  comboCount: number;
  activePlayerIdx: number;
  teamSummary: { instanceId: string; name: string; hp: number; maxHp: number; icon: string; level: number }[];
  bannerText: string | null;
}

function calcMaxHp(sp: RitmonSpecies, level: number): number {
  return Math.max(45, Math.round(sp.stats.hp * 2.1 + level * 6.5));
}

function calcStat(base: number, level: number): number {
  return Math.max(12, Math.round(base * 0.72 + level * 2.1));
}

function getTypeMultiplier(atkEl: string, defTypes: string[], chart: TypeChart): number {
  const entry = chart[atkEl];
  if (!entry) return 1;
  let mult = 1;
  for (const dt of defTypes) {
    if (entry.strong.includes(dt)) mult *= 1.35;
    if (entry.weak.includes(dt)) mult *= 0.72;
  }
  return mult;
}

export function RealTimeArenaBattle({
  request,
  save,
  ritmons,
  typeChart,
  items,
  isPrototypeShowcase = false,
  onConsumeItem,
  onFinish,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const joystickRef = useRef<HTMLDivElement | null>(null);

  const arena: ArenaMapDefinition = useMemo(() => {
    const isCave = Boolean(request.mapKey && /cave|pehla6|pehla10|pehla11/i.test(request.mapKey));
    return ARENA_MAPS[pickArenaBiomeForMap(request.mapKey, isCave)];
  }, [request.mapKey]);

  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<'fighting' | 'recruit' | 'victory' | 'defeat'>('fighting');
  const [potionsOpen, setPotionsOpen] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>({
    playerName: 'Sheru',
    playerTitle: 'Glacier Wolf Cub',
    playerElement: 'Ice',
    playerLevel: 10,
    playerHp: 100,
    playerMaxHp: 100,
    playerState: 'idle',
    playerWalkDir: 'east',
    playerHasFullSheet: false,
    enemyName: 'Wild Ritmon',
    enemyElement: 'Fire',
    enemyLevel: 10,
    enemyHp: 100,
    enemyMaxHp: 100,
    enemyRemainingCount: 1,
    enemyTotalCount: 1,
    cdNormal: 0,
    cdNormalMax: 420,
    cdSpecial: 0,
    cdSpecialMax: 2600,
    cdSecondary: 0,
    cdSecondaryMax: 3900,
    cdDefense: 0,
    cdDefenseMax: 3400,
    cdDash: 0,
    cdDashMax: 1300,
    normalName: 'Attack',
    specialName: 'Special',
    secondaryName: 'Surge',
    defenseName: 'Guard',
    comboCount: 0,
    activePlayerIdx: 0,
    teamSummary: [],
    bannerText: 'ARENA READY!',
  });

  // Mutable engine refs (zero React re-renders inside the 60fps animation loop!)
  const playerTeamRef = useRef<RosterMember[]>([]);
  const enemyTeamRef = useRef<RosterMember[]>([]);
  const activePlayerIdxRef = useRef(0);
  const activeEnemyIdxRef = useRef(0);
  const participatedIdsRef = useRef<Set<string>>(new Set());
  const backdropImgRef = useRef<HTMLImageElement | null>(null);
  const phaseRef = useRef<'fighting' | 'recruit' | 'victory' | 'defeat'>('fighting');
  const finishedRef = useRef(false);

  const playerRtRef = useRef<FighterRuntime>({
    side: 'player',
    x: arena.playerSpawn.x,
    y: arena.playerSpawn.y,
    vx: 0,
    vy: 0,
    aimAngle: 0,
    facingRight: true,
    walkDir: 'east',
    walkTime: 0,
    isMoving: false,
    isRunning: false,
    animState: 'idle',
    stateTimerMs: 0,
    pendingAbility: null,
    dashTimerMs: 0,
    dashVx: 0,
    dashVy: 0,
    dashHitApplied: false,
    shieldTimerMs: 0,
    hitFlashMs: 0,
    invulnMs: 0,
    cdNormal: 0,
    cdSpecial: 0,
    cdSecondary: 0,
    cdDefense: 0,
    cdDash: 0,
    aiStrafeDir: 1,
    aiDecisionTimerMs: 0,
    aiComboStep: 0,
  });

  const enemyRtRef = useRef<FighterRuntime>({
    side: 'enemy',
    x: arena.enemySpawn.x,
    y: arena.enemySpawn.y,
    vx: 0,
    vy: 0,
    aimAngle: Math.PI,
    facingRight: false,
    walkDir: 'west',
    walkTime: 0,
    isMoving: false,
    isRunning: false,
    animState: 'idle',
    stateTimerMs: 0,
    pendingAbility: null,
    dashTimerMs: 0,
    dashVx: 0,
    dashVy: 0,
    dashHitApplied: false,
    shieldTimerMs: 0,
    hitFlashMs: 0,
    invulnMs: 0,
    cdNormal: 400,
    cdSpecial: 1800,
    cdSecondary: 3200,
    cdDefense: 2600,
    cdDash: 1400,
    aiStrafeDir: 1,
    aiDecisionTimerMs: 400,
    aiComboStep: 0,
  });

  const keysRef = useRef<Set<string>>(new Set());
  const mouseWorldRef = useRef<{ x: number; y: number; active: boolean }>({
    x: arena.enemySpawn.x,
    y: arena.enemySpawn.y,
    active: false,
  });
  const joystickVecRef = useRef<{ dx: number; dy: number; mag: number; pointerId: number | null }>({
    dx: 0,
    dy: 0,
    mag: 0,
    pointerId: null,
  });
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const projectilesRef = useRef<ArenaProjectile[]>([]);
  const slashVfxRef = useRef<ArenaSlashVfx[]>([]);
  const ghostsRef = useRef<DashGhost[]>([]);
  const particlesRef = useRef<ArenaParticle[]>([]);
  const floatingDmgRef = useRef<FloatingDmg[]>([]);
  const nextProjIdRef = useRef(1);
  const cameraRef = useRef({ x: arena.width / 2, y: arena.height / 2, zoom: 1, shake: 0 });
  const hitStopMsRef = useRef(0);
  const comboRef = useRef({ count: 0, timerMs: 0 });
  const bannerRef = useRef<{ text: string | null; timerMs: number }>({ text: `${arena.name.toUpperCase()}`, timerMs: 1800 });

  // Heal potions available from player's bag
  const healPotions = useMemo(() => {
    return items
      .filter((it) => it.category === 'heal' && (it.healAmount ?? 0) > 0)
      .map((it) => ({ item: it, qty: save.inventory[it.id] ?? 0 }))
      .filter((e) => e.qty > 0);
  }, [items, save.inventory]);

  // Build player & enemy rosters + load HD Ritmon individual configs & sheets
  useEffect(() => {
    let cancelled = false;

    async function initArena() {
      const findSpecies = (id: string) => ritmons.find((r) => r.id === id) ?? ritmons[0];

      // Build player team
      let rawPlayerTeam: OwnedRitmon[];
      if (isPrototypeShowcase) {
        const sheruSp = findSpecies('icey');
        const sheruMax = calcMaxHp(sheruSp, 25);
        rawPlayerTeam = [
          {
            instanceId: 'proto_sheru',
            speciesId: sheruSp.id,
            level: 25,
            xp: 0,
            currentHp: sheruMax,
            maxHp: sheruMax,
          },
        ];
      } else {
        const activeOwned = save.activeTeamIds
          .map((id) => save.collection.find((c) => c.instanceId === id))
          .filter((x): x is OwnedRitmon => Boolean(x));
        rawPlayerTeam = activeOwned.length
          ? activeOwned
          : [
              {
                instanceId: 'fallback_mon',
                speciesId: ritmons[0]?.id ?? 'lilbloom',
                level: Math.max(5, save.level),
                xp: 0,
                currentHp: 85,
                maxHp: 85,
              },
            ];
      }

      const pRoster: RosterMember[] = rawPlayerTeam.map((owned) => {
        const sp = findSpecies(owned.speciesId);
        const maxHp = Math.max(owned.maxHp || calcMaxHp(sp, owned.level), 50);
        return {
          instanceId: owned.instanceId,
          species: sp,
          level: owned.level,
          maxHp,
          hp: owned.currentHp > 0 ? Math.min(maxHp, owned.currentHp) : maxHp,
          atk: calcStat(sp.stats.atk, owned.level),
          def: calcStat(sp.stats.def, owned.level),
        };
      });

      // Start on first living Ritmon
      const firstAlive = pRoster.findIndex((m) => m.hp > 0);
      const startPIdx = firstAlive >= 0 ? firstAlive : 0;
      if (pRoster[startPIdx] && pRoster[startPIdx].hp <= 0) {
        pRoster[startPIdx].hp = pRoster[startPIdx].maxHp;
      }

      const eRoster: RosterMember[] = (request.enemies.length ? request.enemies : [{ speciesId: 'firebud', level: 8 }]).map(
        (en, idx) => {
          const sp = findSpecies(en.speciesId);
          const maxHp = calcMaxHp(sp, en.level);
          return {
            instanceId: `enemy_${idx}_${sp.id}`,
            species: sp,
            level: en.level,
            maxHp,
            hp: maxHp,
            atk: calcStat(sp.stats.atk, en.level),
            def: calcStat(sp.stats.def, en.level),
          };
        }
      );

      // Load backdrop + individual creature configs + sheets in parallel
      const [bgImg] = await Promise.all([
        loadHtmlImage(arena.backdropUrl),
        ...pRoster.map(async (m) => {
          const cfg = await loadRitmonArenaConfig(m.species);
          m.cfg = cfg;
          const [wImg, cImg, rImg] = await Promise.all([
            cfg.walkSheet ? loadHtmlImage(cfg.walkSheet.url) : Promise.resolve(null),
            cfg.combatSheet ? loadHtmlImage(cfg.combatSheet.url) : Promise.resolve(null),
            loadHtmlImage(cfg.referenceImage),
          ]);
          m.walkImg = wImg;
          m.combatImg = cImg;
          m.refImg = rImg;
        }),
        ...eRoster.map(async (m) => {
          const cfg = await loadRitmonArenaConfig(m.species);
          m.cfg = cfg;
          const [wImg, cImg, rImg] = await Promise.all([
            cfg.walkSheet ? loadHtmlImage(cfg.walkSheet.url) : Promise.resolve(null),
            cfg.combatSheet ? loadHtmlImage(cfg.combatSheet.url) : Promise.resolve(null),
            loadHtmlImage(cfg.referenceImage),
          ]);
          m.walkImg = wImg;
          m.combatImg = cImg;
          m.refImg = rImg;
        }),
      ]);

      if (cancelled) return;

      backdropImgRef.current = bgImg;
      playerTeamRef.current = pRoster;
      enemyTeamRef.current = eRoster;
      activePlayerIdxRef.current = startPIdx;
      activeEnemyIdxRef.current = 0;
      participatedIdsRef.current = new Set([pRoster[startPIdx].instanceId]);

      soundFx.playSummon();
      const lead = pRoster[startPIdx];
      if (lead) {
        void voicePack.speakChooseRitmon(lead.species.name, false);
      }
      setReady(true);
    }

    void initArena();
    return () => {
      cancelled = true;
    };
  }, [arena.backdropUrl, isPrototypeShowcase, request.enemies, ritmons, save.activeTeamIds, save.collection, save.level]);

  // Helper: spawn particle burst
  const spawnBurst = useCallback(
    (x: number, y: number, color: string, secondary: string, count: number, speed = 220, size = 5) => {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const spd = speed * (0.45 + Math.random() * 0.75);
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: size * (0.65 + Math.random() * 0.7),
          color: i % 2 === 0 ? color : secondary,
          lifeMs: 260 + Math.random() * 240,
          maxLifeMs: 500,
          glow: true,
        });
      }
    },
    []
  );

  // Build final BattleResult & invoke onFinish
  const emitFinish = useCallback(
    (outcome: 'win' | 'lose' | 'run' | 'captured') => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const updatedTeamHp: Record<string, number> = {};
      for (const m of playerTeamRef.current) {
        updatedTeamHp[m.instanceId] = Math.max(0, Math.round(m.hp));
      }
      const won = outcome === 'win' || outcome === 'captured';
      const totalEnemyLevels = enemyTeamRef.current.reduce((acc, e) => acc + e.level, 0);
      const baseRitmonXp = won ? Math.max(28, Math.round(totalEnemyLevels * 16)) : 0;
      const xpByInstance: Record<string, number> = {};
      if (won) {
        for (const id of participatedIdsRef.current) {
          xpByInstance[id] = baseRitmonXp;
        }
      }
      const lastEnemy = enemyTeamRef.current[enemyTeamRef.current.length - 1];
      onFinish({
        outcome,
        request,
        updatedTeamHp,
        ritmonXpGained: baseRitmonXp,
        ritmonXpByInstance: xpByInstance,
        playerXpGained: won ? request.rewardPlayerXp : 0,
        coinsGained: won ? request.rewardCoins : 0,
        capturedEnemy:
          outcome === 'captured' && lastEnemy
            ? {
                speciesId: lastEnemy.species.id,
                level: lastEnemy.level,
                currentHp: Math.max(1, Math.round(lastEnemy.maxHp * 0.65)),
              }
            : undefined,
      });
    },
    [onFinish, request]
  );

  // Trigger combat ability for either fighter
  const triggerAbility = useCallback(
    (side: 'player' | 'enemy', slot: 'normal' | 'special' | 'secondary' | 'defense', overrideAngle?: number) => {
      if (phaseRef.current !== 'fighting') return;
      const rt = side === 'player' ? playerRtRef.current : enemyRtRef.current;
      const roster = side === 'player' ? playerTeamRef.current : enemyTeamRef.current;
      const idx = side === 'player' ? activePlayerIdxRef.current : activeEnemyIdxRef.current;
      const mon = roster[idx];
      if (!mon || mon.hp <= 0 || !mon.cfg) return;

      const ab = mon.cfg.abilities[slot];
      if (!ab) return;

      if (slot === 'normal' && rt.cdNormal > 0) return;
      if (slot === 'special' && rt.cdSpecial > 0) return;
      if (slot === 'secondary' && rt.cdSecondary > 0) return;
      if (slot === 'defense' && rt.cdDefense > 0) return;
      if (rt.pendingAbility || rt.dashTimerMs > 0) return;

      const targetRt = side === 'player' ? enemyRtRef.current : playerRtRef.current;
      const angle =
        overrideAngle !== undefined
          ? overrideAngle
          : side === 'player' && mouseWorldRef.current.active
            ? Math.atan2(mouseWorldRef.current.y - rt.y, mouseWorldRef.current.x - rt.x)
            : Math.atan2(targetRt.y - rt.y, targetRt.x - rt.x);

      rt.aimAngle = angle;
      rt.facingRight = Math.cos(angle) >= 0;

      if (slot === 'defense') {
        rt.cdDefense = ab.cooldownMs;
        rt.shieldTimerMs = ab.activeMs;
        rt.animState = 'defense';
        rt.stateTimerMs = ab.activeMs;
        soundFx.playAttack(ab.element, 'status');
        spawnBurst(rt.x, rt.y, ab.color, ab.secondaryColor, 10, 120, 4);
        return;
      }

      if (slot === 'normal') rt.cdNormal = ab.cooldownMs;
      if (slot === 'special') rt.cdSpecial = ab.cooldownMs;
      if (slot === 'secondary') rt.cdSecondary = ab.cooldownMs;

      rt.animState = 'prep';
      rt.stateTimerMs = Math.max(80, ab.prepMs);
      rt.pendingAbility = {
        ability: ab,
        angle,
        timeLeftMs: Math.max(40, ab.prepMs),
        fired: false,
      };

      if (side === 'player' && (slot === 'special' || slot === 'secondary')) {
        voicePack.speakAttackCommand(mon.species.name, ab.name, 'special');
      }
    },
    [spawnBurst]
  );

  // Trigger unique elemental Dash (Wolf Pounce / Flame Surge / Lightning Blink / etc.)
  const triggerDash = useCallback(
    (side: 'player' | 'enemy', overrideDir?: { dx: number; dy: number }) => {
      if (phaseRef.current !== 'fighting') return;
      const rt = side === 'player' ? playerRtRef.current : enemyRtRef.current;
      const roster = side === 'player' ? playerTeamRef.current : enemyTeamRef.current;
      const idx = side === 'player' ? activePlayerIdxRef.current : activeEnemyIdxRef.current;
      const mon = roster[idx];
      if (!mon || mon.hp <= 0 || !mon.cfg) return;
      if (rt.cdDash > 0 || rt.dashTimerMs > 0) return;

      let dx = overrideDir?.dx ?? 0;
      let dy = overrideDir?.dy ?? 0;
      if (side === 'player' && Math.hypot(dx, dy) < 0.05) {
        if (Math.hypot(rt.vx, rt.vy) > 10) {
          dx = rt.vx;
          dy = rt.vy;
        } else {
          dx = Math.cos(rt.aimAngle);
          dy = Math.sin(rt.aimAngle);
        }
      }
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;

      rt.cdDash = mon.cfg.stats.dashCooldownMs;
      rt.dashTimerMs = mon.cfg.stats.dashDurationMs;
      rt.dashVx = dx * mon.cfg.stats.dashSpeed;
      rt.dashVy = dy * mon.cfg.stats.dashSpeed;
      rt.dashHitApplied = false;
      rt.invulnMs = Math.max(rt.invulnMs, mon.cfg.stats.dashDurationMs * 0.85);
      rt.facingRight = dx >= 0;
      rt.aimAngle = Math.atan2(dy, dx);
      rt.animState = 'dash';
      rt.stateTimerMs = mon.cfg.stats.dashDurationMs + 80;
      rt.pendingAbility = null;

      soundFx.playAttack(mon.cfg.element, 'physical');
      spawnBurst(rt.x, rt.y + 8, mon.cfg.trailColor, mon.cfg.trailGlow, 12, 180, 5);
      slashVfxRef.current.push({
        x: rt.x,
        y: rt.y,
        angle: rt.aimAngle,
        radius: 48,
        color: mon.cfg.trailColor,
        secondaryColor: mon.cfg.trailGlow,
        kind: 'dash_burst',
        lifeMs: 220,
        maxLifeMs: 220,
      });
    },
    [spawnBurst]
  );

  // Switch active player Ritmon (keys 1 / 2 / 3 or team slot click)
  const switchPlayerMon = useCallback((nextIdx: number) => {
    if (phaseRef.current !== 'fighting') return;
    const team = playerTeamRef.current;
    if (nextIdx < 0 || nextIdx >= team.length) return;
    if (nextIdx === activePlayerIdxRef.current) return;
    if (team[nextIdx].hp <= 0) return;

    activePlayerIdxRef.current = nextIdx;
    participatedIdsRef.current.add(team[nextIdx].instanceId);
    const rt = playerRtRef.current;
    rt.pendingAbility = null;
    rt.dashTimerMs = 0;
    rt.shieldTimerMs = 0;
    rt.invulnMs = 450;
    rt.animState = 'idle';
    soundFx.playSummon();
    void voicePack.speakChooseRitmon(team[nextIdx].species.name, true);
    bannerRef.current = { text: `GO, ${team[nextIdx].species.name.toUpperCase()}!`, timerMs: 1100 };
  }, []);

  // Use a heal potion from the player's bag in real-time!
  const handleUsePotion = useCallback(
    (item: ItemDef) => {
      if (phaseRef.current !== 'fighting') return;
      const mon = playerTeamRef.current[activePlayerIdxRef.current];
      if (!mon || mon.hp <= 0 || mon.hp >= mon.maxHp) return;
      const heal = item.healAmount ?? 50;
      mon.hp = Math.min(mon.maxHp, mon.hp + heal);
      onConsumeItem(item.id);
      soundFx.playHeal();
      const rt = playerRtRef.current;
      spawnBurst(rt.x, rt.y, '#4ade80', '#bbf7d0', 14, 150, 5);
      floatingDmgRef.current.push({
        x: rt.x,
        y: rt.y - 48,
        text: `+${heal} HP`,
        color: '#4ade80',
        scale: 1.15,
        lifeMs: 900,
        maxLifeMs: 900,
      });
      setPotionsOpen(false);
    },
    [onConsumeItem, spawnBurst]
  );

  // Keyboard bindings (WASD, Arrows, Shift, Space, Q, E, 1-3, F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      keysRef.current.add(code);

      if (phaseRef.current !== 'fighting') return;
      if (code === 'Space') triggerDash('player');
      else if (code === 'KeyE') triggerAbility('player', 'secondary');
      else if (code === 'KeyQ') triggerAbility('player', 'defense');
      else if (code === 'KeyJ') triggerAbility('player', 'normal');
      else if (code === 'KeyK') triggerAbility('player', 'special');
      else if (code === 'Digit1') switchPlayerMon(0);
      else if (code === 'Digit2') switchPlayerMon(1);
      else if (code === 'Digit3') switchPlayerMon(2);
      else if (code === 'KeyF') {
        if (healPotions[0]) handleUsePotion(healPotions[0].item);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUsePotion, healPotions, switchPlayerMon, triggerAbility, triggerDash]);

  // Main 60 FPS Real-Time Arena Physics, Combat, AI, and HD Canvas Renderer!
  useEffect(() => {
    if (!ready) return;
    let rafId = 0;
    let lastTs = performance.now();
    let hudSyncAccum = 0;
    let ambientTimer = 0;

    const applyDamage = (
      attackerSide: 'player' | 'enemy',
      rawPowerMult: number,
      element: string,
      knockAngle: number,
      knockSpeed: number,
      hitX: number,
      hitY: number,
      vfxColor: string,
      vfxSecondary: string
    ) => {
      const atkMon =
        attackerSide === 'player'
          ? playerTeamRef.current[activePlayerIdxRef.current]
          : enemyTeamRef.current[activeEnemyIdxRef.current];
      const defSide = attackerSide === 'player' ? 'enemy' : 'player';
      const defMon =
        defSide === 'player'
          ? playerTeamRef.current[activePlayerIdxRef.current]
          : enemyTeamRef.current[activeEnemyIdxRef.current];
      const defRt = defSide === 'player' ? playerRtRef.current : enemyRtRef.current;

      if (!atkMon || !defMon || defMon.hp <= 0) return;
      if (defRt.invulnMs > 0) return;

      const typeMult = getTypeMultiplier(element, defMon.species.types, typeChart);
      const isCrit = Math.random() < 0.14;
      const baseDmg = ((atkMon.atk * 1.15) / Math.max(20, defMon.def * 0.85)) * 16 * rawPowerMult;
      let dmg = Math.max(4, Math.round(baseDmg * typeMult * (isCrit ? 1.45 : 1) * (0.92 + Math.random() * 0.16)));

      const blocked = defRt.shieldTimerMs > 0;
      if (blocked) {
        dmg = Math.max(1, Math.round(dmg * 0.22));
        slashVfxRef.current.push({
          x: defRt.x,
          y: defRt.y,
          angle: knockAngle + Math.PI,
          radius: 56,
          color: '#bae6fd',
          secondaryColor: '#38bdf8',
          kind: 'shield_hit',
          lifeMs: 240,
          maxLifeMs: 240,
        });
      }

      defMon.hp = Math.max(0, defMon.hp - dmg);
      defRt.hitFlashMs = 150;
      if (!blocked) {
        defRt.vx += Math.cos(knockAngle) * knockSpeed;
        defRt.vy += Math.sin(knockAngle) * knockSpeed;
        if (defRt.dashTimerMs <= 0 && !defRt.pendingAbility) {
          defRt.animState = 'hit';
          defRt.stateTimerMs = 210;
        }
      }

      spawnBurst(hitX, hitY, vfxColor, vfxSecondary, isCrit ? 18 : 11, isCrit ? 280 : 200, isCrit ? 6 : 4.5);
      soundFx.playHit(typeMult > 1.1 || isCrit);

      cameraRef.current.shake = Math.min(14, cameraRef.current.shake + (blocked ? 2 : isCrit ? 9 : 5));
      if (isCrit || rawPowerMult >= 1.4) hitStopMsRef.current = 42;

      if (attackerSide === 'player') {
        comboRef.current.count += 1;
        comboRef.current.timerMs = 2600;
      }

      const tag = blocked
        ? `🛡 -${dmg}`
        : isCrit
          ? `CRIT! -${dmg}`
          : typeMult > 1.15
            ? `SUPER! -${dmg}`
            : `-${dmg}`;
      floatingDmgRef.current.push({
        x: defRt.x + (Math.random() - 0.5) * 24,
        y: defRt.y - 54,
        text: tag,
        color: blocked ? '#bae6fd' : isCrit ? '#fde047' : typeMult > 1.15 ? '#fb923c' : '#ffffff',
        scale: isCrit ? 1.32 : blocked ? 0.92 : 1.08,
        lifeMs: 820,
        maxLifeMs: 820,
      });

      // Check KO!
      if (defMon.hp <= 0) {
        defRt.animState = 'defeat';
        defRt.stateTimerMs = 99999;
        defRt.pendingAbility = null;
        defRt.dashTimerMs = 0;

        if (defSide === 'enemy') {
          const nextEnemyIdx = enemyTeamRef.current.findIndex((e, i) => i > activeEnemyIdxRef.current && e.hp > 0);
          if (nextEnemyIdx >= 0) {
            activeEnemyIdxRef.current = nextEnemyIdx;
            const nextEn = enemyTeamRef.current[nextEnemyIdx];
            enemyRtRef.current.x = arena.enemySpawn.x;
            enemyRtRef.current.y = arena.enemySpawn.y;
            enemyRtRef.current.animState = 'idle';
            enemyRtRef.current.invulnMs = 900;
            soundFx.playSummon();
            bannerRef.current = { text: `${nextEn.species.name.toUpperCase()} ENTERS THE ARENA!`, timerMs: 1400 };
          } else {
            playerRtRef.current.animState = 'victory';
            playerRtRef.current.stateTimerMs = 99999;
            soundFx.playVictory();
            if (!isPrototypeShowcase && request.canCapture && request.kind === 'wild') {
              phaseRef.current = 'recruit';
              setPhase('recruit');
            } else {
              phaseRef.current = 'victory';
              setPhase('victory');
              voicePack.speakVictory();
            }
          }
        } else {
          const nextAlive = playerTeamRef.current.findIndex((m) => m.hp > 0);
          if (nextAlive >= 0) {
            activePlayerIdxRef.current = nextAlive;
            participatedIdsRef.current.add(playerTeamRef.current[nextAlive].instanceId);
            playerRtRef.current.x = arena.playerSpawn.x;
            playerRtRef.current.y = arena.playerSpawn.y;
            playerRtRef.current.animState = 'idle';
            playerRtRef.current.invulnMs = 1100;
            soundFx.playSummon();
            bannerRef.current = { text: `GO, ${playerTeamRef.current[nextAlive].species.name.toUpperCase()}!`, timerMs: 1400 };
          } else {
            enemyRtRef.current.animState = 'victory';
            enemyRtRef.current.stateTimerMs = 99999;
            phaseRef.current = 'defeat';
            setPhase('defeat');
          }
        }
      }
    };

    const executePendingAbility = (side: 'player' | 'enemy') => {
      const rt = side === 'player' ? playerRtRef.current : enemyRtRef.current;
      const otherRt = side === 'player' ? enemyRtRef.current : playerRtRef.current;
      const mon =
        side === 'player'
          ? playerTeamRef.current[activePlayerIdxRef.current]
          : enemyTeamRef.current[activeEnemyIdxRef.current];
      const pend = rt.pendingAbility;
      if (!pend || !mon || !mon.cfg) return;

      const ab = pend.ability;
      pend.fired = true;
      rt.animState = ab.kind === 'melee' ? 'attack' : 'special';
      rt.stateTimerMs = Math.max(180, ab.activeMs);
      soundFx.playAttack(ab.element, ab.kind === 'melee' ? 'physical' : 'special');

      if (ab.kind === 'melee') {
        // Directional lunge + crescent melee hitbox
        rt.vx += Math.cos(pend.angle) * 230;
        rt.vy += Math.sin(pend.angle) * 230;
        const cx = rt.x + Math.cos(pend.angle) * (ab.range * 0.52);
        const cy = rt.y + Math.sin(pend.angle) * (ab.range * 0.52);
        slashVfxRef.current.push({
          x: cx,
          y: cy,
          angle: pend.angle,
          radius: ab.radius,
          color: ab.color,
          secondaryColor: ab.secondaryColor,
          kind: 'slash',
          lifeMs: 210,
          maxLifeMs: 210,
        });
        const dist = Math.hypot(otherRt.x - cx, otherRt.y - cy);
        if (dist <= ab.radius + 36) {
          applyDamage(side, ab.powerMultiplier, ab.element, pend.angle, 230, otherRt.x, otherRt.y, ab.color, ab.secondaryColor);
        }
      } else if (ab.kind === 'projectile') {
        const count = ab.projectileCount ?? 1;
        const spread = count > 1 ? 0.24 : 0;
        const speed = ab.projectileSpeed ?? 640;
        const startOffset = -((count - 1) * spread) / 2;
        for (let i = 0; i < count; i++) {
          const ang = pend.angle + startOffset + i * spread;
          projectilesRef.current.push({
            id: nextProjIdRef.current++,
            owner: side,
            x: rt.x + Math.cos(ang) * 44,
            y: rt.y + Math.sin(ang) * 44,
            vx: Math.cos(ang) * speed,
            vy: Math.sin(ang) * speed,
            radius: ab.radius,
            damage: ab.powerMultiplier * (count > 1 ? 0.62 : 1),
            element: ab.element,
            color: ab.color,
            secondaryColor: ab.secondaryColor,
            lifeMs: Math.round((ab.range / speed) * 1000),
            maxLifeMs: Math.round((ab.range / speed) * 1000),
            angle: ang,
          });
        }
        spawnBurst(rt.x + Math.cos(pend.angle) * 36, rt.y + Math.sin(pend.angle) * 36, ab.color, ab.secondaryColor, 10, 170, 5);
      } else if (ab.kind === 'aoe') {
        slashVfxRef.current.push({
          x: rt.x,
          y: rt.y,
          angle: 0,
          radius: ab.radius,
          color: ab.color,
          secondaryColor: ab.secondaryColor,
          kind: 'aoe',
          lifeMs: 340,
          maxLifeMs: 340,
        });
        spawnBurst(rt.x, rt.y, ab.color, ab.secondaryColor, 20, 260, 6);
        const dist = Math.hypot(otherRt.x - rt.x, otherRt.y - rt.y);
        if (dist <= ab.radius + 32) {
          const pushAng = Math.atan2(otherRt.y - rt.y, otherRt.x - rt.x);
          applyDamage(side, ab.powerMultiplier, ab.element, pushAng, 340, otherRt.x, otherRt.y, ab.color, ab.secondaryColor);
        }
      }
    };

    const resolveArenaBoundsAndObstacles = (rt: FighterRuntime, hitR: number) => {
      const b = arena.playableBounds;
      rt.x = Math.max(b.minX + hitR, Math.min(b.maxX - hitR, rt.x));
      rt.y = Math.max(b.minY + hitR, Math.min(b.maxY - hitR, rt.y));
      for (const ob of arena.obstacles) {
        const dx = rt.x - ob.x;
        const dy = rt.y - ob.y;
        const d = Math.hypot(dx, dy);
        const minDist = hitR + ob.r;
        if (d < minDist && d > 0.001) {
          const push = minDist - d;
          rt.x += (dx / d) * push;
          rt.y += (dy / d) * push;
        }
      }
    };

    const updateFighter = (side: 'player' | 'enemy', dtMs: number) => {
      const dt = dtMs / 1000;
      const rt = side === 'player' ? playerRtRef.current : enemyRtRef.current;
      const otherRt = side === 'player' ? enemyRtRef.current : playerRtRef.current;
      const mon =
        side === 'player'
          ? playerTeamRef.current[activePlayerIdxRef.current]
          : enemyTeamRef.current[activeEnemyIdxRef.current];
      if (!mon || !mon.cfg) return;
      const cfg = mon.cfg;

      // Decay cooldowns & timers
      rt.cdNormal = Math.max(0, rt.cdNormal - dtMs);
      rt.cdSpecial = Math.max(0, rt.cdSpecial - dtMs);
      rt.cdSecondary = Math.max(0, rt.cdSecondary - dtMs);
      rt.cdDefense = Math.max(0, rt.cdDefense - dtMs);
      rt.cdDash = Math.max(0, rt.cdDash - dtMs);
      rt.shieldTimerMs = Math.max(0, rt.shieldTimerMs - dtMs);
      rt.hitFlashMs = Math.max(0, rt.hitFlashMs - dtMs);
      rt.invulnMs = Math.max(0, rt.invulnMs - dtMs);

      if (phaseRef.current !== 'fighting') {
        rt.isMoving = false;
        rt.vx *= 0.85;
        rt.vy *= 0.85;
        return;
      }

      // Pending windup execution
      if (rt.pendingAbility) {
        rt.pendingAbility.timeLeftMs -= dtMs;
        if (rt.pendingAbility.timeLeftMs <= 0 && !rt.pendingAbility.fired) {
          executePendingAbility(side);
          rt.pendingAbility = null;
        }
      }

      // Dash physics + ghost trails!
      if (rt.dashTimerMs > 0) {
        rt.dashTimerMs -= dtMs;
        const progress = 1 - Math.max(0, rt.dashTimerMs) / cfg.stats.dashDurationMs;
        const ease = 1 - progress * 0.35; // smooth acceleration -> deceleration
        rt.x += rt.dashVx * ease * dt;
        rt.y += rt.dashVy * ease * dt;

        // Spawn motion trail ghost every ~32ms
        if (Math.random() < 0.65) {
          ghostsRef.current.push({
            x: rt.x,
            y: rt.y,
            facingRight: rt.facingRight,
            lifeMs: 180,
            maxLifeMs: 180,
            color: cfg.trailColor,
            side,
          });
        }
        // Subtle elemental particles trailing paws
        if (Math.random() < 0.75) {
          particlesRef.current.push({
            x: rt.x + (Math.random() - 0.5) * 26,
            y: rt.y + 12 + (Math.random() - 0.5) * 14,
            vx: -rt.dashVx * 0.14 + (Math.random() - 0.5) * 40,
            vy: -rt.dashVy * 0.14 + (Math.random() - 0.5) * 40,
            size: 3.5 + Math.random() * 3,
            color: cfg.trailColor,
            lifeMs: 240,
            maxLifeMs: 240,
            glow: true,
          });
        }

        // Dash pounce impact collision!
        if (!rt.dashHitApplied && Math.hypot(otherRt.x - rt.x, otherRt.y - rt.y) < cfg.stats.hitboxRadius + 34) {
          rt.dashHitApplied = true;
          applyDamage(side, 0.55, cfg.element, rt.aimAngle, 210, otherRt.x, otherRt.y, cfg.trailColor, cfg.trailGlow);
        }
      } else {
        // Movement input (Player or Enemy AI)
        let moveX = 0;
        let moveY = 0;
        let running = false;

        if (side === 'player') {
          const keys = keysRef.current;
          if (keys.has('KeyW') || keys.has('ArrowUp')) moveY -= 1;
          if (keys.has('KeyS') || keys.has('ArrowDown')) moveY += 1;
          if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
          if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
          running = keys.has('ShiftLeft') || keys.has('ShiftRight');

          if (joystickVecRef.current.mag > 0.08) {
            moveX = joystickVecRef.current.dx;
            moveY = joystickVecRef.current.dy;
            running = joystickVecRef.current.mag > 0.78;
          }
        } else {
          // Smart tactical AI driven by creature's individual combatBehavior!
          const dx = otherRt.x - rt.x;
          const dy = otherRt.y - rt.y;
          const dist = Math.hypot(dx, dy) || 1;
          const beh = cfg.combatBehavior;
          rt.aimAngle = Math.atan2(dy, dx);
          rt.facingRight = dx >= 0;

          rt.aiDecisionTimerMs -= dtMs;
          if (rt.aiDecisionTimerMs <= 0) {
            rt.aiDecisionTimerMs = 450 + Math.random() * 650;
            if (Math.random() < 0.45) rt.aiStrafeDir *= -1;
          }

          // Dodge incoming player windup!
          if (
            otherRt.pendingAbility &&
            dist < 185 &&
            rt.cdDash <= 0 &&
            Math.random() < beh.dashDodgeChance * 0.09
          ) {
            const perpAngle = rt.aimAngle + (Math.PI / 2) * rt.aiStrafeDir;
            triggerDash('enemy', { dx: Math.cos(perpAngle), dy: Math.sin(perpAngle) });
          } else if (otherRt.pendingAbility && dist < 130 && rt.cdDefense <= 0 && Math.random() < 0.04) {
            triggerAbility('enemy', 'defense');
          }

          // Movement approach / kite / circle strafe
          if (dist > beh.preferredRange + 24) {
            moveX = dx / dist + (-dy / dist) * 0.25 * rt.aiStrafeDir;
            moveY = dy / dist + (dx / dist) * 0.25 * rt.aiStrafeDir;
            running = dist > 260;
          } else if (beh.kiteOnCooldown && rt.cdNormal > 120 && dist < 95) {
            moveX = -dx / dist + (-dy / dist) * 0.55 * rt.aiStrafeDir;
            moveY = -dy / dist + (dx / dist) * 0.55 * rt.aiStrafeDir;
          } else {
            moveX = (-dy / dist) * 0.65 * rt.aiStrafeDir;
            moveY = (dx / dist) * 0.65 * rt.aiStrafeDir;
          }

          // Enemy attacks with clean pacing so players can react & dodge!
          if (!rt.pendingAbility && rt.shieldTimerMs <= 0) {
            if (dist <= 125 && rt.cdNormal <= 0 && Math.random() < beh.aggression * 0.08) {
              triggerAbility('enemy', 'normal', rt.aimAngle);
            } else if (dist <= 150 && rt.cdSecondary <= 0 && Math.random() < 0.035) {
              triggerAbility('enemy', 'secondary', rt.aimAngle);
            } else if (dist > 140 && dist < 440 && rt.cdSpecial <= 0 && Math.random() < 0.032) {
              triggerAbility('enemy', 'special', rt.aimAngle);
            }
          }
        }

        const mag = Math.hypot(moveX, moveY);
        const canWalk = !rt.pendingAbility && rt.shieldTimerMs <= 0 && rt.animState !== 'hit';
        if (canWalk && mag > 0.05) {
          const nx = moveX / mag;
          const ny = moveY / mag;
          const spd = running ? cfg.stats.runSpeed : cfg.stats.moveSpeed;
          rt.vx = rt.vx * 0.62 + nx * spd * 0.38;
          rt.vy = rt.vy * 0.62 + ny * spd * 0.38;
          rt.isMoving = true;
          rt.isRunning = running;
          rt.walkTime += dt * (running ? 1.48 : 1.0);

          // Determine cardinal walk direction for 4-row walk spritesheet!
          if (Math.abs(nx) >= Math.abs(ny) * 0.85) {
            rt.walkDir = nx >= 0 ? 'east' : 'west';
            rt.facingRight = nx >= 0;
          } else {
            rt.walkDir = ny >= 0 ? 'south' : 'north';
          }
          if (side === 'player' && !mouseWorldRef.current.active) {
            rt.aimAngle = Math.atan2(ny, nx);
          }

          // Gentle creature-specific footstep elemental particles while running!
          if (Math.random() < (running ? 0.28 : 0.1)) {
            particlesRef.current.push({
              x: rt.x + (Math.random() - 0.5) * 20,
              y: rt.y + 22,
              vx: -nx * 35 + (Math.random() - 0.5) * 18,
              vy: -ny * 35 - 12,
              size: 2.8 + Math.random() * 2.2,
              color: cfg.trailColor,
              lifeMs: 280,
              maxLifeMs: 280,
              glow: true,
            });
          }
        } else {
          rt.vx *= 0.78;
          rt.vy *= 0.78;
          rt.isMoving = false;
          rt.isRunning = false;
        }

        rt.x += rt.vx * dt;
        rt.y += rt.vy * dt;
      }

      resolveArenaBoundsAndObstacles(rt, cfg.stats.hitboxRadius);

      // Update combat anim state expiration -> return to idle
      if (rt.stateTimerMs > 0 && rt.animState !== 'victory' && rt.animState !== 'defeat') {
        rt.stateTimerMs -= dtMs;
        if (rt.stateTimerMs <= 0 && !rt.pendingAbility && rt.dashTimerMs <= 0 && rt.shieldTimerMs <= 0) {
          rt.animState = 'idle';
        }
      }
    };

    const drawFighter = (ctx: CanvasRenderingContext2D, side: 'player' | 'enemy', nowSec: number) => {
      const rt = side === 'player' ? playerRtRef.current : enemyRtRef.current;
      const mon =
        side === 'player'
          ? playerTeamRef.current[activePlayerIdxRef.current]
          : enemyTeamRef.current[activeEnemyIdxRef.current];
      if (!mon || !mon.cfg) return;
      const cfg = mon.cfg;
      const size = cfg.stats.displaySize;

      // Ground contact shadow
      ctx.save();
      ctx.fillStyle = 'rgba(8, 18, 12, 0.38)';
      ctx.beginPath();
      ctx.ellipse(rt.x, rt.y + 24, size * 0.34, size * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();

      // Player subtle MOBA selection & aim ring on ground!
      if (side === 'player' && phaseRef.current === 'fighting') {
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(rt.x, rt.y + 24, size * 0.42, size * 0.17, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Aim arrow chevron pointing toward cursor/target
        const ax = rt.x + Math.cos(rt.aimAngle) * 56;
        const ay = rt.y + 10 + Math.sin(rt.aimAngle) * 32;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(rt.aimAngle);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-4, -6);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-4, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (side === 'enemy' && phaseRef.current === 'fighting') {
        // Enemy red telegraph ring when preparing an attack!
        if (rt.pendingAbility) {
          const pulse = 0.6 + 0.4 * Math.sin(nowSec * 28);
          ctx.strokeStyle = `rgba(248, 113, 113, ${pulse})`;
          ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
          ctx.lineWidth = 3;
          const r = rt.pendingAbility.ability.kind === 'aoe' ? rt.pendingAbility.ability.radius : 68;
          ctx.beginPath();
          ctx.arc(rt.x, rt.y + 12, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Draw sprite: use full Nano Banana 4x4 walk + 3x3 combat sheets when available!
      const useCombatSheet =
        Boolean(mon.combatImg && cfg.combatSheet) &&
        (rt.animState !== 'idle' || !rt.isMoving);
      const useWalkSheet = Boolean(mon.walkImg && cfg.walkSheet) && rt.isMoving && rt.animState === 'idle';

      ctx.translate(rt.x, rt.y);
      if (rt.hitFlashMs > 0) {
        ctx.filter = 'brightness(1.75) saturate(1.4)';
      }

      if (useWalkSheet && mon.walkImg && cfg.walkSheet) {
        const ws = cfg.walkSheet;
        const rowIdx = Math.max(0, ws.rowOrder.indexOf(rt.walkDir));
        const colIdx = Math.floor(rt.walkTime * ws.fps) % ws.cols;
        const bob = Math.abs(Math.sin(rt.walkTime * ws.fps * 0.8)) * (rt.isRunning ? -5 : -2.5);
        ctx.drawImage(
          mon.walkImg,
          colIdx * ws.frameW,
          rowIdx * ws.frameH,
          ws.frameW,
          ws.frameH,
          -size / 2,
          -size * 0.72 + bob,
          size,
          size
        );
      } else if (useCombatSheet && mon.combatImg && cfg.combatSheet) {
        const cs = cfg.combatSheet;
        const cell = cs.cellMap[rt.animState] ?? cs.cellMap.idle;
        // Combat poses are authored facing RIGHT; flip horizontally when facing LEFT!
        if (!rt.facingRight) ctx.scale(-1, 1);
        const breathe = rt.animState === 'idle' ? 1 + Math.sin(nowSec * 3.8) * 0.025 : 1;
        const victoryHop = rt.animState === 'victory' ? Math.abs(Math.sin(nowSec * 6.5)) * -18 : 0;
        ctx.scale(breathe, 2 - breathe);
        ctx.drawImage(
          mon.combatImg,
          cell.col * cs.frameW,
          cell.row * cs.frameH,
          cs.frameW,
          cs.frameH,
          -size / 2,
          -size * 0.72 + victoryHop,
          size,
          size
        );
      } else if (mon.refImg) {
        // Fallback HD portrait with procedural directional tilt, walk bounce, lunge & defense pose!
        if (!rt.facingRight) ctx.scale(-1, 1);
        const bob = rt.isMoving ? Math.abs(Math.sin(rt.walkTime * 10)) * -7 : Math.sin(nowSec * 3.6) * 2.5;
        const tilt = rt.animState === 'dash' ? 0.24 : rt.animState === 'attack' ? 0.18 : rt.animState === 'hit' ? -0.22 : 0;
        ctx.rotate(tilt);
        if (rt.animState === 'defeat') ctx.globalAlpha = 0.45;
        ctx.drawImage(mon.refImg, -size * 0.48, -size * 0.72 + bob, size * 0.96, size * 0.96);
      }
      ctx.restore();

      // Active Elemental Defense Shield Dome
      if (rt.shieldTimerMs > 0) {
        ctx.save();
        ctx.translate(rt.x, rt.y - 6);
        const pulse = 0.65 + 0.25 * Math.sin(nowSec * 14);
        ctx.strokeStyle = cfg.trailColor;
        ctx.fillStyle = `${cfg.trailColor}33`;
        ctx.lineWidth = 3.5;
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i + nowSec * 0.8;
          const px = Math.cos(a) * 54;
          const py = Math.sin(a) * 54;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Crisp overhead name + HP bar right above each Ritmon!
      const barW = 86;
      const barH = 8;
      const bx = rt.x - barW / 2;
      const by = rt.y - size * 0.76 - 14;
      const hpRatio = Math.max(0, Math.min(1, mon.hp / mon.maxHp));
      ctx.save();
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(6, 12, 24, 0.75)';
      ctx.fillText(`${mon.species.name} Lv.${mon.level}`, rt.x + 1, by - 5);
      ctx.fillStyle = side === 'player' ? '#7dd3fc' : '#fca5a5';
      ctx.fillText(`${mon.species.name} Lv.${mon.level}`, rt.x, by - 6);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.beginPath();
      ctx.roundRect(bx - 2, by - 2, barW + 4, barH + 4, 5);
      ctx.fill();

      ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
      if (hpRatio > 0) {
        ctx.beginPath();
        ctx.roundRect(bx, by, Math.max(4, barW * hpRatio), barH, 3);
        ctx.fill();
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      const rawDt = Math.min(48, Math.max(4, now - lastTs));
      lastTs = now;
      const nowSec = now / 1000;

      // Hit-stop freeze frame for juicy melee impacts
      const dtMs = hitStopMsRef.current > 0 ? rawDt * 0.12 : rawDt;
      if (hitStopMsRef.current > 0) hitStopMsRef.current = Math.max(0, hitStopMsRef.current - rawDt);

      if (comboRef.current.timerMs > 0) {
        comboRef.current.timerMs -= rawDt;
        if (comboRef.current.timerMs <= 0) comboRef.current.count = 0;
      }
      if (bannerRef.current.timerMs > 0) {
        bannerRef.current.timerMs -= rawDt;
        if (bannerRef.current.timerMs <= 0) bannerRef.current.text = null;
      }

      // 1. Update Fighters
      updateFighter('player', dtMs);
      updateFighter('enemy', dtMs);

      // Soft body separation between player & enemy so they never stack identically
      const pRt = playerRtRef.current;
      const eRt = enemyRtRef.current;
      const sepDx = pRt.x - eRt.x;
      const sepDy = pRt.y - eRt.y;
      const sepDist = Math.hypot(sepDx, sepDy);
      if (sepDist < 54 && sepDist > 0.01) {
        const push = (54 - sepDist) * 0.5;
        pRt.x += (sepDx / sepDist) * push;
        pRt.y += (sepDy / sepDist) * push;
        eRt.x -= (sepDx / sepDist) * push;
        eRt.y -= (sepDy / sepDist) * push;
      }

      // 2. Update Projectiles
      const nextProjs: ArenaProjectile[] = [];
      for (const pr of projectilesRef.current) {
        pr.lifeMs -= dtMs;
        if (pr.lifeMs <= 0) continue;
        pr.x += pr.vx * (dtMs / 1000);
        pr.y += pr.vy * (dtMs / 1000);

        // Obstacle collision
        let hitWall =
          pr.x < arena.playableBounds.minX ||
          pr.x > arena.playableBounds.maxX ||
          pr.y < arena.playableBounds.minY ||
          pr.y > arena.playableBounds.maxY;
        if (!hitWall) {
          for (const ob of arena.obstacles) {
            if (Math.hypot(pr.x - ob.x, pr.y - ob.y) < ob.r + pr.radius * 0.6) {
              hitWall = true;
              break;
            }
          }
        }
        if (hitWall) {
          spawnBurst(pr.x, pr.y, pr.color, pr.secondaryColor, 8, 150, 4);
          continue;
        }

        // Target hit check
        const tgt = pr.owner === 'player' ? eRt : pRt;
        if (Math.hypot(pr.x - tgt.x, pr.y - tgt.y) <= pr.radius + 32) {
          applyDamage(pr.owner, pr.damage, pr.element, pr.angle, 190, pr.x, pr.y, pr.color, pr.secondaryColor);
          continue;
        }

        // Projectile trail sparkle
        if (Math.random() < 0.55) {
          particlesRef.current.push({
            x: pr.x,
            y: pr.y,
            vx: (Math.random() - 0.5) * 35,
            vy: (Math.random() - 0.5) * 35,
            size: 3.2,
            color: pr.secondaryColor,
            lifeMs: 180,
            maxLifeMs: 180,
            glow: true,
          });
        }
        nextProjs.push(pr);
      }
      projectilesRef.current = nextProjs;

      // 3. Ambient Floating Arena Particles (petals / fireflies / snow)
      ambientTimer -= dtMs;
      if (ambientTimer <= 0 && particlesRef.current.length < 140) {
        ambientTimer = 180;
        const pColor =
          arena.particleType === 'snow'
            ? '#e0f2fe'
            : arena.particleType === 'embers'
              ? '#fb923c'
              : arena.particleType === 'droplets'
                ? '#7dd3fc'
                : arena.particleType === 'fireflies'
                  ? '#fde047'
                  : '#dcfce7';
        particlesRef.current.push({
          x: arena.playableBounds.minX + Math.random() * (arena.playableBounds.maxX - arena.playableBounds.minX),
          y: arena.playableBounds.minY + Math.random() * (arena.playableBounds.maxY - arena.playableBounds.minY),
          vx: 14 + Math.random() * 20,
          vy: -8 + Math.random() * 18,
          size: 2.5 + Math.random() * 2.5,
          color: pColor,
          lifeMs: 2400,
          maxLifeMs: 2400,
          glow: true,
        });
      }

      // 4. Decay VFX arrays
      slashVfxRef.current = slashVfxRef.current.filter((v) => {
        v.lifeMs -= dtMs;
        return v.lifeMs > 0;
      });
      ghostsRef.current = ghostsRef.current.filter((g) => {
        g.lifeMs -= dtMs;
        return g.lifeMs > 0;
      });
      particlesRef.current = particlesRef.current.filter((pt) => {
        pt.lifeMs -= dtMs;
        pt.x += pt.vx * (dtMs / 1000);
        pt.y += pt.vy * (dtMs / 1000);
        return pt.lifeMs > 0;
      });
      floatingDmgRef.current = floatingDmgRef.current.filter((fd) => {
        fd.lifeMs -= dtMs;
        fd.y -= 36 * (dtMs / 1000);
        return fd.lifeMs > 0;
      });

      // 5. Render 60 FPS High-DPI HD Canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const viewW = canvas.clientWidth || window.innerWidth;
        const viewH = canvas.clientHeight || window.innerHeight;
        if (canvas.width !== Math.round(viewW * dpr) || canvas.height !== Math.round(viewH * dpr)) {
          canvas.width = Math.round(viewW * dpr);
          canvas.height = Math.round(viewH * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';

          // Smooth weighted camera tracking (72% player, 28% opponent)
          const fitScale = Math.max(viewW / arena.width, viewH / arena.height);
          const fighterDist = Math.hypot(pRt.x - eRt.x, pRt.y - eRt.y);
          const dynamicZoom = fitScale * (fighterDist < 320 ? 1.09 : 1.03);
          const cam = cameraRef.current;
          const targetCamX = pRt.x * 0.72 + eRt.x * 0.28;
          const targetCamY = pRt.y * 0.72 + eRt.y * 0.28;
          cam.x += (targetCamX - cam.x) * Math.min(1, dtMs * 0.009);
          cam.y += (targetCamY - cam.y) * Math.min(1, dtMs * 0.009);
          cam.zoom += (dynamicZoom - cam.zoom) * Math.min(1, dtMs * 0.006);
          cam.shake *= 0.84;

          const halfW = viewW / (2 * cam.zoom);
          const halfH = viewH / (2 * cam.zoom);
          const clampedX = Math.max(halfW, Math.min(arena.width - halfW, cam.x));
          const clampedY = Math.max(halfH, Math.min(arena.height - halfH, cam.y));
          const shakeX = cam.shake > 0.3 ? (Math.random() - 0.5) * cam.shake * 2 : 0;
          const shakeY = cam.shake > 0.3 ? (Math.random() - 0.5) * cam.shake * 2 : 0;

          ctx.fillStyle = '#09150f';
          ctx.fillRect(0, 0, viewW, viewH);

          ctx.save();
          ctx.translate(viewW / 2 + shakeX, viewH / 2 + shakeY);
          ctx.scale(cam.zoom, cam.zoom);
          ctx.translate(-clampedX, -clampedY);

          // Arena HD Hand-Painted Backdrop
          if (backdropImgRef.current) {
            ctx.drawImage(backdropImgRef.current, 0, 0, arena.width, arena.height);
          }

          // Subtle breathing magical glow along the center stone ring
          const ringAlpha = 0.09 + 0.05 * Math.sin(nowSec * 2.2);
          ctx.strokeStyle = `rgba(186, 230, 253, ${ringAlpha})`;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(arena.centerCircle.x, arena.centerCircle.y, arena.centerCircle.r, 0, Math.PI * 2);
          ctx.stroke();

          // Dash Afterimage Ghost Trails
          for (const g of ghostsRef.current) {
            const mon =
              g.side === 'player'
                ? playerTeamRef.current[activePlayerIdxRef.current]
                : enemyTeamRef.current[activeEnemyIdxRef.current];
            if (!mon || !mon.cfg) continue;
            const alpha = (g.lifeMs / g.maxLifeMs) * 0.45;
            const size = mon.cfg.stats.displaySize;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(g.x, g.y);
            if (!g.facingRight) ctx.scale(-1, 1);
            if (mon.combatImg && mon.cfg.combatSheet) {
              const cell = mon.cfg.combatSheet.cellMap.dash;
              ctx.drawImage(
                mon.combatImg,
                cell.col * mon.cfg.combatSheet.frameW,
                cell.row * mon.cfg.combatSheet.frameH,
                mon.cfg.combatSheet.frameW,
                mon.cfg.combatSheet.frameH,
                -size / 2,
                -size * 0.72,
                size,
                size
              );
            } else if (mon.refImg) {
              ctx.drawImage(mon.refImg, -size * 0.45, -size * 0.7, size * 0.9, size * 0.9);
            }
            ctx.restore();
          }

          // Y-sorted Fighters (proper 2D top-down depth!)
          if (pRt.y <= eRt.y) {
            drawFighter(ctx, 'player', nowSec);
            drawFighter(ctx, 'enemy', nowSec);
          } else {
            drawFighter(ctx, 'enemy', nowSec);
            drawFighter(ctx, 'player', nowSec);
          }

          // Slash / AOE / Dash Burst VFX
          for (const v of slashVfxRef.current) {
            const t = 1 - v.lifeMs / v.maxLifeMs;
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - t);
            ctx.translate(v.x, v.y);
            if (v.kind === 'slash') {
              ctx.rotate(v.angle);
              ctx.strokeStyle = v.color;
              ctx.lineWidth = 10 * (1 - t * 0.5);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.arc(-10, 0, v.radius * (0.78 + t * 0.28), -0.95, 0.95);
              ctx.stroke();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 4 * (1 - t * 0.6);
              ctx.beginPath();
              ctx.arc(-8, 0, v.radius * (0.82 + t * 0.25), -0.78, 0.78);
              ctx.stroke();
            } else if (v.kind === 'aoe') {
              const curR = v.radius * (0.35 + t * 0.72);
              const grad = ctx.createRadialGradient(0, 0, curR * 0.4, 0, 0, curR);
              grad.addColorStop(0, 'rgba(255,255,255,0)');
              grad.addColorStop(0.75, `${v.color}66`);
              grad.addColorStop(1, v.secondaryColor);
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.arc(0, 0, curR, 0, Math.PI * 2);
              ctx.fill();
              // Jagged elemental spike ring
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 3;
              ctx.beginPath();
              for (let i = 0; i < 16; i++) {
                const a = (Math.PI * 2 * i) / 16;
                const rad = i % 2 === 0 ? curR : curR * 0.78;
                if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
                else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
              }
              ctx.closePath();
              ctx.stroke();
            } else if (v.kind === 'dash_burst' || v.kind === 'shield_hit') {
              ctx.strokeStyle = v.color;
              ctx.lineWidth = 5 * (1 - t);
              ctx.beginPath();
              ctx.arc(0, 0, v.radius * (0.4 + t * 0.85), 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Projectiles (crystalline shards / fireballs / bolts!)
          for (const pr of projectilesRef.current) {
            ctx.save();
            ctx.translate(pr.x, pr.y);
            ctx.rotate(pr.angle);
            ctx.shadowColor = pr.color;
            ctx.shadowBlur = 16;
            ctx.fillStyle = pr.color;
            ctx.beginPath();
            ctx.moveTo(pr.radius * 1.15, 0);
            ctx.lineTo(-pr.radius * 0.65, -pr.radius * 0.55);
            ctx.lineTo(-pr.radius * 0.35, 0);
            ctx.lineTo(-pr.radius * 0.65, pr.radius * 0.55);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(pr.radius * 0.7, 0);
            ctx.lineTo(-pr.radius * 0.25, -pr.radius * 0.22);
            ctx.lineTo(-pr.radius * 0.25, pr.radius * 0.22);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }

          // Particles
          for (const pt of particlesRef.current) {
            const a = Math.max(0, pt.lifeMs / pt.maxLifeMs);
            ctx.save();
            ctx.globalAlpha = a;
            ctx.fillStyle = pt.color;
            if (pt.glow) {
              ctx.shadowColor = pt.color;
              ctx.shadowBlur = 8;
            }
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Floating Damage Numbers
          for (const fd of floatingDmgRef.current) {
            const a = Math.min(1, (fd.lifeMs / fd.maxLifeMs) * 1.5);
            ctx.save();
            ctx.globalAlpha = a;
            ctx.font = `900 ${Math.round(18 * fd.scale)}px "Segoe UI", system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
            ctx.strokeText(fd.text, fd.x, fd.y);
            ctx.fillStyle = fd.color;
            ctx.fillText(fd.text, fd.x, fd.y);
            ctx.restore();
          }

          ctx.restore();
        }
      }

      // 6. Throttled HUD State Sync (~16 Hz so React UI stays ultra-light!)
      hudSyncAccum += rawDt;
      if (hudSyncAccum >= 65) {
        hudSyncAccum = 0;
        const pMon = playerTeamRef.current[activePlayerIdxRef.current];
        const eMon = enemyTeamRef.current[activeEnemyIdxRef.current];
        if (pMon && pMon.cfg && eMon && eMon.cfg) {
          setHud({
            playerName: pMon.species.name,
            playerTitle: pMon.cfg.title,
            playerElement: pMon.cfg.element,
            playerLevel: pMon.level,
            playerHp: Math.round(pMon.hp),
            playerMaxHp: pMon.maxHp,
            playerState: pRt.animState === 'idle' && pRt.isMoving ? (pRt.isRunning ? 'run' : 'walk') : pRt.animState,
            playerWalkDir: pRt.walkDir,
            playerHasFullSheet: Boolean(pMon.walkImg && pMon.combatImg),
            enemyName: eMon.species.name,
            enemyElement: eMon.cfg.element,
            enemyLevel: eMon.level,
            enemyHp: Math.round(eMon.hp),
            enemyMaxHp: eMon.maxHp,
            enemyRemainingCount: enemyTeamRef.current.filter((e) => e.hp > 0).length,
            enemyTotalCount: enemyTeamRef.current.length,
            cdNormal: pRt.cdNormal,
            cdNormalMax: pMon.cfg.abilities.normal.cooldownMs,
            cdSpecial: pRt.cdSpecial,
            cdSpecialMax: pMon.cfg.abilities.special.cooldownMs,
            cdSecondary: pRt.cdSecondary,
            cdSecondaryMax: pMon.cfg.abilities.secondary.cooldownMs,
            cdDefense: pRt.cdDefense,
            cdDefenseMax: pMon.cfg.abilities.defense.cooldownMs,
            cdDash: pRt.cdDash,
            cdDashMax: pMon.cfg.stats.dashCooldownMs,
            normalName: pMon.cfg.abilities.normal.name,
            specialName: pMon.cfg.abilities.special.name,
            secondaryName: pMon.cfg.abilities.secondary.name,
            defenseName: pMon.cfg.abilities.defense.name,
            comboCount: comboRef.current.count,
            activePlayerIdx: activePlayerIdxRef.current,
            teamSummary: playerTeamRef.current.map((m) => ({
              instanceId: m.instanceId,
              name: m.species.name,
              hp: Math.round(m.hp),
              maxHp: m.maxHp,
              icon: `/${m.species.overworldSprite.replace(/^public\//, '')}`,
              level: m.level,
            })),
            bannerText: bannerRef.current.text,
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [arena, isPrototypeShowcase, ready, request.canCapture, request.kind, spawnBurst, triggerAbility, triggerDash, typeChart]);

  // Convert pointer screen coords to arena world coords for pinpoint Mouse Aiming!
  const updateMouseAim = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const cam = cameraRef.current;
      const halfW = rect.width / (2 * cam.zoom);
      const halfH = rect.height / (2 * cam.zoom);
      const clampedX = Math.max(halfW, Math.min(arena.width - halfW, cam.x));
      const clampedY = Math.max(halfH, Math.min(arena.height - halfH, cam.y));
      const wx = clampedX + (sx - rect.width / 2) / cam.zoom;
      const wy = clampedY + (sy - rect.height / 2) / cam.zoom;
      mouseWorldRef.current = { x: wx, y: wy, active: true };
      const rt = playerRtRef.current;
      rt.aimAngle = Math.atan2(wy - rt.y, wx - rt.x);
      if (rt.animState === 'idle' && !rt.isMoving) {
        rt.facingRight = Math.cos(rt.aimAngle) >= 0;
      }
    },
    [arena.height, arena.width]
  );

  // Mobile Virtual Joystick handlers
  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joystickVecRef.current.pointerId = e.pointerId;
    updateJoy(e.clientX, e.clientY);
  };
  const updateJoy = (cx: number, cy: number) => {
    const el = joystickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    const dx = cx - ox;
    const dy = cy - oy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const nx = dist > 2 ? dx / dist : 0;
    const ny = dist > 2 ? dy / dist : 0;
    joystickVecRef.current.dx = nx;
    joystickVecRef.current.dy = ny;
    joystickVecRef.current.mag = clamped / maxR;
    setJoyKnob({ x: nx * clamped, y: ny * clamped });
  };
  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickVecRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    updateJoy(e.clientX, e.clientY);
  };
  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickVecRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    joystickVecRef.current = { dx: 0, dy: 0, mag: 0, pointerId: null };
    setJoyKnob({ x: 0, y: 0 });
  };

  const renderCdOverlay = (cd: number, max: number) => {
    if (cd <= 0 || max <= 0) return null;
    const pct = Math.min(100, Math.round((cd / max) * 100));
    return (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          background: `linear-gradient(to top, rgba(2,6,23,0.82) ${pct}%, rgba(2,6,23,0.18) ${pct}%)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 900,
          fontSize: 13,
          color: '#f8fafc',
          pointerEvents: 'none',
        }}
      >
        {(cd / 1000).toFixed(1)}s
      </div>
    );
  };

  const pPct = Math.max(0, Math.min(100, (hud.playerHp / Math.max(1, hud.playerMaxHp)) * 100));
  const ePct = Math.max(0, Math.min(100, (hud.enemyHp / Math.max(1, hud.enemyMaxHp)) * 100));

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: '#050c08',
        overflow: 'hidden',
        userSelect: 'none',
        touchAction: 'none',
        fontFamily: '"Segoe UI", system-ui, sans-serif',
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 60 FPS Full-Screen HD 2D Real-Time Arena Canvas */}
      <canvas
        ref={canvasRef}
        onMouseMove={(e) => updateMouseAim(e.clientX, e.clientY)}
        onMouseDown={(e) => {
          updateMouseAim(e.clientX, e.clientY);
          if (e.button === 0) triggerAbility('player', 'normal');
          else if (e.button === 2) triggerAbility('player', 'special');
        }}
        style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
      />

      {/* TOP HUD: Player & Opponent Health Bars + Arena Title + Run/Exit */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 12,
          right: 12,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
          pointerEvents: 'none',
        }}
      >
        {/* Player Status Card */}
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(10,18,34,0.88), rgba(15,32,56,0.82))',
            border: '2px solid rgba(56,189,248,0.55)',
            borderRadius: 14,
            padding: '8px 12px',
            minWidth: 185,
            maxWidth: '40vw',
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            pointerEvents: 'auto',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ color: '#e0f2fe', fontWeight: 900, fontSize: 14 }}>
              {hud.playerName}{' '}
              <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>LV.{hud.playerLevel}</span>
            </span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                padding: '2px 7px',
                borderRadius: 99,
                background: 'rgba(56,189,248,0.2)',
                color: '#7dd3fc',
              }}
            >
              {hud.playerElement}
            </span>
          </div>
          <div
            style={{
              height: 11,
              background: '#0f172a',
              borderRadius: 6,
              overflow: 'hidden',
              marginTop: 5,
              border: '1px solid rgba(255,255,255,0.14)',
            }}
          >
            <div
              style={{
                width: `${pPct}%`,
                height: '100%',
                background: pPct > 50 ? 'linear-gradient(90deg,#22c55e,#4ade80)' : pPct > 25 ? '#f59e0b' : '#ef4444',
                transition: 'width 110ms ease-out',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: 11, color: '#cbd5e1', fontWeight: 700 }}>
            <span>
              HP {hud.playerHp}/{hud.playerMaxHp}
            </span>
            {hud.comboCount >= 2 && <span style={{ color: '#fde047' }}>{hud.comboCount}x COMBO!</span>}
          </div>

          {/* 3-Ritmon Quick Switch Strip */}
          {hud.teamSummary.length > 1 && (
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              {hud.teamSummary.map((tm, i) => (
                <button
                  key={tm.instanceId}
                  onClick={() => switchPlayerMon(i)}
                  disabled={tm.hp <= 0}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 6px',
                    borderRadius: 8,
                    border: i === hud.activePlayerIdx ? '1.5px solid #38bdf8' : '1px solid rgba(148,163,184,0.3)',
                    background: i === hud.activePlayerIdx ? 'rgba(56,189,248,0.25)' : 'rgba(15,23,42,0.7)',
                    color: tm.hp > 0 ? '#f8fafc' : '#64748b',
                    fontSize: 10,
                    fontWeight: 800,
                    cursor: tm.hp > 0 ? 'pointer' : 'not-allowed',
                  }}
                >
                  <img src={tm.icon} alt="" width={18} height={18} style={{ objectFit: 'contain' }} />
                  <span>{i + 1}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Center Arena Badge + Live Prototype State Pill */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <div
            style={{
              background: 'rgba(10, 18, 28, 0.82)',
              border: '1.5px solid rgba(250, 204, 21, 0.5)',
              borderRadius: 99,
              padding: '4px 14px',
              color: '#fef08a',
              fontWeight: 900,
              fontSize: 11,
              letterSpacing: '0.06em',
            }}
          >
            ⚔ {arena.name.toUpperCase()}
          </div>
          {hud.playerHasFullSheet && (
            <div
              style={{
                background: 'rgba(8, 47, 73, 0.84)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                borderRadius: 99,
                padding: '2px 10px',
                color: '#bae6fd',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              Ritmon_01 HD · {hud.playerState.toUpperCase()} ({hud.playerWalkDir})
            </div>
          )}
        </div>

        {/* Opponent Status Card + Run / Exit */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, pointerEvents: 'auto' }}>
          <div
            style={{
              background: 'linear-gradient(135deg, rgba(34,12,18,0.88), rgba(56,16,24,0.82))',
              border: '2px solid rgba(248,113,113,0.55)',
              borderRadius: 14,
              padding: '8px 12px',
              minWidth: 175,
              maxWidth: '38vw',
              boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#fee2e2', fontWeight: 900, fontSize: 14 }}>
                {hud.enemyName}{' '}
                <span style={{ fontSize: 11, color: '#fca5a5', fontWeight: 700 }}>LV.{hud.enemyLevel}</span>
              </span>
              <span style={{ fontSize: 10, fontWeight: 800, color: '#fca5a5' }}>
                {hud.enemyRemainingCount}/{hud.enemyTotalCount}
              </span>
            </div>
            <div
              style={{
                height: 11,
                background: '#0f172a',
                borderRadius: 6,
                overflow: 'hidden',
                marginTop: 5,
                border: '1px solid rgba(255,255,255,0.14)',
              }}
            >
              <div
                style={{
                  width: `${ePct}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg,#ef4444,#fb923c)',
                  transition: 'width 110ms ease-out',
                }}
              />
            </div>
            <div style={{ marginTop: 4, fontSize: 11, color: '#fecaca', fontWeight: 700, textAlign: 'right' }}>
              HP {hud.enemyHp}/{hud.enemyMaxHp}
            </div>
          </div>

          {(request.canRun || isPrototypeShowcase) && phase === 'fighting' && (
            <button
              onClick={() => emitFinish('run')}
              style={{
                background: 'rgba(15, 23, 42, 0.88)',
                border: '1.5px solid rgba(148,163,184,0.5)',
                color: '#f8fafc',
                borderRadius: 10,
                padding: '8px 11px',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              ✕ {isPrototypeShowcase ? 'Exit' : 'Run'}
            </button>
          )}
        </div>
      </div>

      {/* Dynamic Center Callout Banner */}
      {hud.bannerText && phase === 'fighting' && (
        <div
          style={{
            position: 'absolute',
            top: '18%',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(2, 6, 23, 0.78)',
            border: '2px solid rgba(56, 189, 248, 0.75)',
            borderRadius: 99,
            padding: '6px 22px',
            color: '#f8fafc',
            fontWeight: 900,
            fontSize: 15,
            letterSpacing: '0.08em',
            pointerEvents: 'none',
            boxShadow: '0 0 24px rgba(56,189,248,0.45)',
          }}
        >
          {hud.bannerText}
        </div>
      )}

      {/* BOTTOM-LEFT: Touch Virtual Joystick (works smoothly on mobile & touch!) */}
      {phase === 'fighting' && (
        <div
          ref={joystickRef}
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          style={{
            position: 'absolute',
            bottom: 22,
            left: 22,
            width: 118,
            height: 118,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(15,23,42,0.52), rgba(15,23,42,0.25))',
            border: '2px solid rgba(125,211,252,0.42)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            touchAction: 'none',
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 35% 35%, #7dd3fc, #0284c7)',
              border: '2px solid #e0f2fe',
              boxShadow: '0 4px 16px rgba(2,132,199,0.55)',
              transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
              pointerEvents: 'none',
            }}
          />
        </div>
      )}

      {/* BOTTOM-CENTER: Subtle PC Controls Strip + Heal Potion Button */}
      {phase === 'fighting' && (
        <div
          style={{
            position: 'absolute',
            bottom: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          {healPotions.length > 0 && (
            <button
              onClick={() => setPotionsOpen((v) => !v)}
              style={{
                background: 'linear-gradient(135deg,#15803d,#16a34a)',
                border: '2px solid #86efac',
                color: '#ffffff',
                borderRadius: 12,
                padding: '7px 12px',
                fontWeight: 900,
                fontSize: 12,
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(22,163,74,0.45)',
              }}
            >
              🧪 Potion ({healPotions.reduce((a, b) => a + b.qty, 0)})
            </button>
          )}
          <div
            style={{
              background: 'rgba(2, 6, 23, 0.72)',
              border: '1px solid rgba(148,163,184,0.28)',
              borderRadius: 10,
              padding: '5px 11px',
              color: '#cbd5e1',
              fontSize: 11,
              fontWeight: 700,
              pointerEvents: 'none',
            }}
          >
            WASD Move · SPACE Dash · LMB Attack · RMB Special · E Surge · Q Shield
          </div>
        </div>
      )}

      {/* Quick Potion Drawer */}
      {potionsOpen && phase === 'fighting' && (
        <div
          style={{
            position: 'absolute',
            bottom: 62,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(15, 23, 42, 0.96)',
            border: '2px solid #4ade80',
            borderRadius: 14,
            padding: 10,
            display: 'flex',
            gap: 8,
            zIndex: 100,
          }}
        >
          {healPotions.map(({ item, qty }) => (
            <button
              key={item.id}
              onClick={() => handleUsePotion(item)}
              style={{
                background: 'rgba(22, 163, 74, 0.2)',
                border: '1px solid #4ade80',
                borderRadius: 10,
                padding: '6px 10px',
                color: '#f8fafc',
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {item.name} (+{item.healAmount} HP) ×{qty}
            </button>
          ))}
        </div>
      )}

      {/* BOTTOM-RIGHT: Tactile MOBA Action Pad (Attack, Dash, Special, Surge, Shield) */}
      {phase === 'fighting' && (
        <div
          style={{
            position: 'absolute',
            bottom: 18,
            right: 18,
            display: 'grid',
            gridTemplateColumns: '64px 64px 76px',
            gridTemplateRows: '62px 68px',
            gap: 8,
            alignItems: 'center',
            justifyItems: 'center',
          }}
        >
          {/* Shield (Q) */}
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              triggerAbility('player', 'defense');
            }}
            style={{
              position: 'relative',
              width: 58,
              height: 58,
              borderRadius: '50%',
              background: 'linear-gradient(135deg,#0ea5e9,#0369a1)',
              border: '2px solid #bae6fd',
              color: '#fff',
              fontWeight: 900,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(14,165,233,0.45)',
            }}
          >
            🛡<div style={{ fontSize: 9 }}>Q</div>
            {renderCdOverlay(hud.cdDefense, hud.cdDefenseMax)}
          </button>

          {/* Secondary AOE Surge (E) */}
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              triggerAbility('player', 'secondary');
            }}
            style={{
              position: 'relative',
              width: 60,
              height: 60,
              borderRadius: '50%',
              background: 'linear-gradient(135deg,#8b5cf6,#6d28d9)',
              border: '2px solid #ddd6fe',
              color: '#fff',
              fontWeight: 900,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(139,92,246,0.45)',
            }}
          >
            ✦<div style={{ fontSize: 9 }}>E</div>
            {renderCdOverlay(hud.cdSecondary, hud.cdSecondaryMax)}
          </button>

          {/* Special Ability (RMB) */}
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              triggerAbility('player', 'special');
            }}
            style={{
              position: 'relative',
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'linear-gradient(135deg,#0284c7,#2563eb)',
              border: '2.5px solid #7dd3fc',
              color: '#fff',
              fontWeight: 900,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: '0 6px 18px rgba(37,99,235,0.5)',
            }}
          >
            ❄<div style={{ fontSize: 9 }}>RMB</div>
            {renderCdOverlay(hud.cdSpecial, hud.cdSpecialMax)}
          </button>

          {/* Spacer */}
          <div />

          {/* Unique Wolf-Pounce / Elemental Dash (SPACE) */}
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              triggerDash('player');
            }}
            style={{
              position: 'relative',
              width: 62,
              height: 62,
              borderRadius: '50%',
              background: 'linear-gradient(135deg,#f59e0b,#d97706)',
              border: '2.5px solid #fef08a',
              color: '#fff',
              fontWeight: 900,
              fontSize: 11,
              cursor: 'pointer',
              boxShadow: '0 6px 18px rgba(245,158,11,0.5)',
            }}
          >
            💨<div style={{ fontSize: 9 }}>DASH</div>
            {renderCdOverlay(hud.cdDash, hud.cdDashMax)}
          </button>

          {/* Primary Normal Attack (LMB) */}
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              triggerAbility('player', 'normal');
            }}
            style={{
              position: 'relative',
              width: 74,
              height: 74,
              borderRadius: '50%',
              background: 'linear-gradient(135deg,#ef4444,#b91c1c)',
              border: '3px solid #fecaca',
              color: '#fff',
              fontWeight: 900,
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: '0 8px 22px rgba(239,68,68,0.55)',
            }}
          >
            ⚔<div style={{ fontSize: 10 }}>ATK</div>
            {renderCdOverlay(hud.cdNormal, hud.cdNormalMax)}
          </button>
        </div>
      )}

      {/* WILD RECRUITMENT MODAL */}
      {phase === 'recruit' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              background: 'linear-gradient(160deg,#0f172a,#1e293b)',
              border: '2px solid #38bdf8',
              borderRadius: 20,
              padding: 24,
              maxWidth: 380,
              width: '100%',
              textAlign: 'center',
              color: '#f8fafc',
              boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 900, color: '#4ade80', letterSpacing: '0.1em' }}>
              VICTORY IN THE ARENA!
            </div>
            <h2 style={{ margin: '8px 0 6px', fontSize: 22 }}>
              Recruit {hud.enemyName}?
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: 13, color: '#cbd5e1' }}>
              Wild {hud.enemyName} (Lv.{hud.enemyLevel}) respects your strength and wants to join your RITMON team!
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button
                onClick={() => {
                  voicePack.speakVictory(hud.enemyName);
                  emitFinish('captured');
                }}
                style={{
                  flex: 1,
                  padding: '12px 16px',
                  borderRadius: 12,
                  border: '2px solid #86efac',
                  background: 'linear-gradient(135deg,#16a34a,#22c55e)',
                  color: '#fff',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                ✦ Recruit Partner
              </button>
              <button
                onClick={() => {
                  voicePack.speakVictory();
                  emitFinish('win');
                }}
                style={{
                  flex: 1,
                  padding: '12px 16px',
                  borderRadius: 12,
                  border: '1.5px solid #64748b',
                  background: 'rgba(30,41,59,0.9)',
                  color: '#e2e8f0',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Let Go
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT OVERLAY */}
      {(phase === 'victory' || phase === 'defeat') && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              background: 'linear-gradient(160deg,#0f172a,#1e293b)',
              border: `2.5px solid ${phase === 'victory' ? '#4ade80' : '#f87171'}`,
              borderRadius: 20,
              padding: 24,
              maxWidth: 380,
              width: '100%',
              textAlign: 'center',
              color: '#f8fafc',
              boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            }}
          >
            <h2
              style={{
                margin: '0 0 8px',
                fontSize: 28,
                color: phase === 'victory' ? '#4ade80' : '#f87171',
              }}
            >
              {phase === 'victory' ? '🏆 VICTORY!' : '💥 DEFEATED'}
            </h2>
            <p style={{ margin: '0 0 18px', fontSize: 13, color: '#cbd5e1' }}>
              {isPrototypeShowcase
                ? phase === 'victory'
                  ? 'Sheru (Ritmon_01) dominated the Emerald Meadow Real-Time Arena!'
                  : 'Good spar! Ready to jump back in and test Sheru again?'
                : phase === 'victory'
                  ? `You defeated ${request.opponentName}! Earned +${request.rewardCoins} Coins & EXP.`
                  : 'Your Ritmon team needs healing! Return to the world and recover.'}
            </p>
            <button
              onClick={() => emitFinish(phase === 'victory' ? 'win' : 'lose')}
              style={{
                width: '100%',
                padding: '13px 18px',
                borderRadius: 12,
                border: 'none',
                background:
                  phase === 'victory'
                    ? 'linear-gradient(135deg,#16a34a,#22c55e)'
                    : 'linear-gradient(135deg,#dc2626,#ef4444)',
                color: '#fff',
                fontWeight: 900,
                fontSize: 15,
                cursor: 'pointer',
              }}
            >
              {isPrototypeShowcase ? 'Return to Lobby' : 'Continue Adventure'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
