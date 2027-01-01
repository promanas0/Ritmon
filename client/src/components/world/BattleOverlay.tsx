import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BattleRequest,
  BattleResult,
  CharacterOutfit,
  ItemDef,
  MoveDef,
  PlayerSave,
  RitmonSpecies,
  TypeChart,
  VfxSheetMeta,
} from '../../types/game';
import {
  calcStatsForLevel,
  calculateDamage,
  getUnlockedMovesForLevel,
  resolveActiveMoveIds,
  xpNeededForLevel,
} from '../../game/battle/ritmonMath';
import { soundFx } from '../../game/audio/soundFx';
import { voicePack } from '../../game/audio/voicePack';
import { BattleMapBackdrop } from './BattleMapBackdrop';
import type {
  PvpActionInput,
  PvpMonSnapshot,
  PvpPerspectiveView,
  PvpTurnEvent,
} from '../../state/useGlobalChat';

interface BattleOverlayProps {
  request: BattleRequest;
  save: PlayerSave;
  outfit: CharacterOutfit;
  ritmons: RitmonSpecies[];
  moves: MoveDef[];
  typeChart: TypeChart;
  vfxSheet: VfxSheetMeta | null;
  items: ItemDef[];
  livePvpView?: PvpPerspectiveView | null;
  onSendPvpAction?: (duelId: string, action: PvpActionInput) => void;
  registerPvpTurnListener?: (
    cb: ((payload: { state: PvpPerspectiveView; events: PvpTurnEvent[] }) => void) | null
  ) => void;
  onConsumeItem: (itemId: string) => void;
  onFinish: (result: BattleResult) => void;
}

type BattleStatusEffect = 'burn' | 'poison' | 'freeze' | 'paralyze';

const STATUS_META: Record<BattleStatusEffect, { badge: string; color: string; bg: string; label: string }> = {
  burn: { badge: '🔥 BRN', color: '#fed7aa', bg: '#9a3412', label: 'BURNED' },
  poison: { badge: '☠️ PSN', color: '#d9f99d', bg: '#3f6212', label: 'POISONED' },
  freeze: { badge: '❄️ FRZ', color: '#bae6fd', bg: '#075985', label: 'FROZEN' },
  paralyze: { badge: '⚡ PAR', color: '#fef08a', bg: '#854d0e', label: 'PARALYZED' },
};

interface Combatant {
  uid: string;
  species: RitmonSpecies;
  level: number;
  hp: number;
  maxHp: number;
  atkStage: number;
  defStage: number;
  moveIds: string[];
  isUpgraded: boolean;
  status?: BattleStatusEffect | null;
  freezeTurns?: number;
}

export function BattleOverlay({
  request,
  save,
  outfit,
  ritmons,
  moves,
  typeChart,
  vfxSheet,
  items,
  livePvpView,
  onSendPvpAction,
  registerPvpTurnListener,
  onConsumeItem,
  onFinish,
}: BattleOverlayProps) {
  const spMap = useMemo(() => new Map(ritmons.map((r) => [r.id, r])), [ritmons]);
  const moveMap = useMemo(() => new Map(moves.map((m) => [m.id, m])), [moves]);
  const initPvp = (request.pvpInitialView as PvpPerspectiveView | undefined) ?? null;
  const isLivePvp = Boolean(request.pvpDuelId && initPvp);
  const pvpRules = livePvpView?.rules ?? initPvp?.rules ?? null;
  const allowItems = request.allowItems !== false && (pvpRules ? pvpRules.allowItems : true);

  const mapPvpTeam = (snaps: PvpMonSnapshot[]): Combatant[] =>
    snaps.map((m) => ({
      uid: m.uid,
      species: spMap.get(m.speciesId) ?? ritmons[0],
      level: m.level,
      hp: m.hp,
      maxHp: m.maxHp,
      atkStage: m.atkStage,
      defStage: m.defStage,
      moveIds: m.moveIds,
      isUpgraded: m.isUpgraded,
    }));

  // Persistent HP + Level-Gated Moves + Lv.50 Upgrade Form (or exact server-synced Live PvP teams!)
  const [playerTeam, setPlayerTeam] = useState<Combatant[]>(() => {
    if (initPvp) return mapPvpTeam(initPvp.youTeam);
    const active = save.activeTeamIds
      .map((id) => save.collection.find((c) => c.instanceId === id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const list = active.length ? active : save.collection.slice(0, 1);
    return list
      .map((inst): Combatant | null => {
        const sp = spMap.get(inst.speciesId);
        if (!sp) return null;
        const isUpgraded = Boolean(inst.isUpgraded || inst.level >= 50);
        const st = calcStatsForLevel(sp, inst.level, isUpgraded);
        return {
          uid: inst.instanceId,
          species: sp,
          level: inst.level,
          hp: Math.max(0, Math.min(st.maxHp, inst.currentHp)),
          maxHp: st.maxHp,
          atkStage: 0,
          defStage: 0,
          status: (inst.status === 'poison' ? 'poison' : null) as BattleStatusEffect | null,
          moveIds: resolveActiveMoveIds(inst, sp),
          isUpgraded,
        };
      })
      .filter((x): x is Combatant => Boolean(x));
  });

  const [enemyTeam, setEnemyTeam] = useState<Combatant[]>(() => {
    if (initPvp) return mapPvpTeam(initPvp.opponentTeam);
    return request.enemies
      .map((e, idx) => {
        const sp = spMap.get(e.speciesId) ?? ritmons[0];
        const isUpgraded = e.level >= 50 || sp.stage === 'evolved';
        const st = calcStatsForLevel(sp, e.level, isUpgraded);
        return {
          uid: `enemy_${idx}`,
          species: sp,
          level: e.level,
          hp: st.maxHp,
          maxHp: st.maxHp,
          atkStage: 0,
          defStage: 0,
          moveIds: getUnlockedMovesForLevel(sp, e.level),
          isUpgraded,
        };
      })
      .filter(Boolean);
  });

  const [pIdx, setPIdx] = useState(() => {
    if (initPvp) return initPvp.youActiveIdx;
    const alive = playerTeam.findIndex((c) => c.hp > 0);
    return alive >= 0 ? alive : 0;
  });
  const [eIdx, setEIdx] = useState(() => (initPvp ? initPvp.opponentActiveIdx : 0));
  const [pvpWaiting, setPvpWaiting] = useState(false);
  const [panel, setPanel] = useState<'moves' | 'bag' | 'team'>('moves');
  const [busy, setBusy] = useState(true);
  const [sendoutStage, setSendoutStage] = useState<'enter' | 'done'>('enter');
  const [sheetPoses, setSheetPoses] = useState<Record<string, { tackle?: boolean; attack?: boolean; victory?: boolean }>>({});
  const [activeMoveKind, setActiveMoveKind] = useState<{ actor: 'player' | 'enemy'; kind: 'physical' | 'special' | 'status' } | null>(null);
  const [expToast, setExpToast] = useState<string | null>(null);
  // Track which player Ritmons ACTUALLY participated against the current enemy Ritmon (only participants earn EXP!)
  const participatedCurEnemyRef = useRef<Set<string>>(
    new Set(playerTeam[pIdx]?.uid ? [playerTeam[pIdx].uid] : [])
  );
  const earnedXpByUidRef = useRef<Record<string, number>>({});
  const [earnedXpDisplay, setEarnedXpDisplay] = useState<Record<string, number>>({});
  const [lungeActor, setLungeActor] = useState<{ actor: 'player' | 'enemy'; style: 'rush' | 'leap' | 'combo' | 'swoop' } | null>(null);
  const [castActor, setCastActor] = useState<{ actor: 'player' | 'enemy'; color: string; isApex?: boolean } | null>(null);
  const [moveCallout, setMoveCallout] = useState<{
    id: number;
    actor: 'player' | 'enemy';
    monName: string;
    moveName: string;
    type: string;
    color: string;
    isApex: boolean;
  } | null>(null);
  const [projectile, setProjectile] = useState<{
    from: 'player' | 'enemy';
    color: string;
    label: string;
    vfxCol: number;
    vfxRow: number;
    vfxSheetNum: 1 | 2 | 3;
    style:
      | 'fire_volley'
      | 'water_wave'
      | 'leaf_storm'
      | 'lightning_bolt'
      | 'ice_barrage'
      | 'shadow_vortex'
      | 'meteor_drop'
      | 'fairy_star'
      | 'wind_cyclone'
      | 'energy_beam';
    isApex?: boolean;
  } | null>(null);
  const [impactFx, setImpactFx] = useState<{
    id: number;
    target: 'player' | 'enemy';
    color: string;
    style: 'slash' | 'burst' | 'bolt' | 'vortex' | 'smash';
    hitCol: number;
    hitRow: number;
    hitClass: string;
    isApex?: boolean;
  } | null>(null);
  const [shieldDome, setShieldDome] = useState<{ actor: 'player' | 'enemy'; id: number } | null>(null);
  const [arenaFlash, setArenaFlash] = useState<string | null>(null);
  const [arenaShake, setArenaShake] = useState<false | 'normal' | 'heavy'>(false);
  const [activeVfx, setActiveVfx] = useState<{
    target: 'player' | 'enemy';
    col: number;
    row: number;
    sheetNum: 1 | 2 | 3;
    color: string;
    isPower: boolean;
  } | null>(null);

  const vfxSheetUrl = (sheetNum: 1 | 2 | 3) =>
    sheetNum === 2
      ? '/sprites/effects/battle_vfx_2.png'
      : sheetNum === 3
        ? '/sprites/effects/battle_vfx_3.png'
        : '/sprites/effects/battle_vfx.png';
  const [hitShake, setHitShake] = useState<'player' | 'enemy' | null>(null);
  const [dmgPopup, setDmgPopup] = useState<{ id: number; target: 'player' | 'enemy'; text: string; superEff?: boolean; isHeal?: boolean } | null>(null);
  const [recruitPrompt, setRecruitPrompt] = useState<{
    enemy: Combatant;
    finalTeam: Combatant[];
  } | null>(null);
  const [ended, setEnded] = useState<BattleResult | null>(null);

  const pMon = playerTeam[pIdx];
  const eMon = enemyTeam[eIdx];

  const pushLog = (_line: string) => {};
  const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

  // Sprites whose source PNG naturally faces LEFT (every other battle PNG faces RIGHT by default!)
  const isLeftFacingSource = (sp?: RitmonSpecies): boolean => {
    if (!sp) return false;
    return /^(spritewing|guardian_water)$/i.test(sp.id);
  };

  // Flying / Hovering Ritmons hover in mid-air & perform aerial Sky-Dive swoops instead of ground tackles!
  const isFlyingSpecies = (sp?: RitmonSpecies): boolean => {
    if (!sp) return false;
    if (sp.types.includes('Wind') || sp.types.includes('Flying')) return true;
    return /^(wingy|beefy|beefy_evo|spritewing|phoenixblaze|vampress|dracor|drago|ghosty|ghosty_evo|ghostblade|void|void_evo|void_boss|candy|jelly|tentak|tentakra)$/i.test(
      sp.id
    );
  };

  // Detect optional Nano Banana dynamic Tackle / Special / Victory sprites for current player & enemy Ritmons!
  useEffect(() => {
    const ids = [pMon?.species.id, eMon?.species.id].filter((x): x is string => Boolean(x));
    for (const id of ids) {
      if (sheetPoses[id] !== undefined) continue;
      setSheetPoses((prev) => ({ ...prev, [id]: {} }));
      (['tackle', 'attack', 'victory'] as const).forEach((pose) => {
        const probe = new Image();
        probe.onload = () =>
          setSheetPoses((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), [pose]: true } }));
        probe.onerror = () =>
          setSheetPoses((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), [pose]: false } }));
        probe.src = `/sprites/ritmons/sheets/${id}_${pose}.png`;
      });
    }
  }, [pMon?.species.id, eMon?.species.id, sheetPoses]);

  const resolveBattleSpriteSrc = (actor: 'player' | 'enemy', mon: Combatant): string => {
    const id = mon.species.id;
    const avail = sheetPoses[id];
    if (avail) {
      if (actor === 'player' && (ended?.outcome === 'win' || ended?.outcome === 'captured') && avail.victory) {
        return `/sprites/ritmons/sheets/${id}_victory.png`;
      }
      if (activeMoveKind?.actor === actor) {
        // Physical moves (Tackle / Rush / Scratch / Slam) ONLY use physical charge pose — NEVER mouth-fire!
        if (activeMoveKind.kind === 'physical' && avail.tackle) {
          return `/sprites/ritmons/sheets/${id}_tackle.png`;
        }
        // Special elemental blasts ONLY use the elemental attack/breath pose!
        if (activeMoveKind.kind === 'special' && avail.attack) {
          return `/sprites/ritmons/sheets/${id}_attack.png`;
        }
      }
    }
    return `/${mon.species.battleSprite.replace(/^public\//, '')}`;
  };

  const playSendOutAnimation = async (monName: string) => {
    setBusy(true);
    setSendoutStage('enter');
    soundFx.playSummon();
    pushLog(`${save.displayName}: "Go, ${monName}!"`);
    if (voicePack.isEnabled()) {
      await voicePack.speakChooseRitmon(monName, true);
    } else {
      await wait(360);
    }
    setSendoutStage('done');
    setBusy(false);
  };

  useEffect(() => {
    if (!pMon) return;
    let alive = true;
    (async () => {
      setBusy(true);
      setSendoutStage('enter');
      soundFx.playSummon();
      // Pre-warm the 4 active move calls in background for instant 0ms battle commands!
      voicePack.prewarmBattleLines(
        pMon.species.name,
        pMon.moveIds.map((id) => moves.find((m) => m.id === id)?.name ?? id)
      );
      pushLog(`${save.displayName}: "Go, ${pMon.species.name}!"`);
      if (voicePack.isEnabled()) {
        await voicePack.speakChooseRitmon(pMon.species.name, false);
      } else {
        await wait(360);
      }
      if (!alive) return;
      setSendoutStage('done');
      setBusy(false);
    })();
    return () => {
      alive = false;
      voicePack.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pre-warm newly switched Ritmon's 4 move calls so every attack call is 0ms instant!
  useEffect(() => {
    if (!pMon) return;
    voicePack.prewarmBattleLines(
      pMon.species.name,
      pMon.moveIds.map((id) => moves.find((m) => m.id === id)?.name ?? id)
    );
  }, [pMon?.uid]);

  const TYPE_COLORS: Record<string, string> = {
    Fire: '#fb923c',
    Water: '#38bdf8',
    Grass: '#4ade80',
    Electric: '#facc15',
    Ice: '#67e8f9',
    Poison: '#a3e635',
    Shadow: '#a855f7',
    Void: '#c084fc',
    Rock: '#d97706',
    Dragon: '#f43f5e',
    Wind: '#bae6fd',
    Steel: '#94a3b8',
    Fairy: '#f472b6',
    Undead: '#818cf8',
    Normal: '#f8fafc',
  };

  const TYPE_ICONS: Record<string, string> = {
    Fire: '🔥',
    Water: '🌊',
    Grass: '🍃',
    Electric: '⚡',
    Ice: '❄️',
    Poison: '☠️',
    Shadow: '👻',
    Void: '🌀',
    Rock: '🪨',
    Dragon: '🐉',
    Wind: '🌪️',
    Steel: '⚔️',
    Fairy: '✨',
    Undead: '💀',
    Normal: '💥',
  };

  const resolveProjectileStyle = (move: MoveDef) => {
    if (move.animation === 'lightning_strike' || move.type === 'Electric') return 'lightning_bolt' as const;
    if (move.type === 'Fire' || move.type === 'Dragon') return 'fire_volley' as const;
    if (move.type === 'Water') return 'water_wave' as const;
    if (move.type === 'Wind') return 'wind_cyclone' as const;
    if (move.type === 'Grass' || move.type === 'Poison') return 'leaf_storm' as const;
    if (move.type === 'Ice') return 'ice_barrage' as const;
    if (move.type === 'Shadow' || move.type === 'Void' || move.type === 'Undead') return 'shadow_vortex' as const;
    if (move.type === 'Rock' || move.type === 'Steel') return 'meteor_drop' as const;
    if (move.type === 'Fairy') return 'fairy_star' as const;
    return 'energy_beam' as const;
  };

  const resolveHitReaction = (move: MoveDef, isSlash: boolean) => {
    // Maps every move to the matching cell on our 4x2 Nano Banana Opponent Hit FX Sheet (battle_hit_fx.png)!
    if (move.category === 'status') return { hitCol: 0, hitRow: 1, hitClass: 'hit-react--shield' };
    if (move.type === 'Electric') return { hitCol: 1, hitRow: 0, hitClass: 'hit-react--shock' };
    if (move.type === 'Ice') return { hitCol: 2, hitRow: 0, hitClass: 'hit-react--freeze' };
    if (move.type === 'Fire' || move.type === 'Dragon') return { hitCol: 0, hitRow: 0, hitClass: 'hit-react--burn' };
    if (move.type === 'Water' || move.type === 'Wind') return { hitCol: 3, hitRow: 0, hitClass: 'hit-react--splash' };
    if (move.type === 'Shadow' || move.type === 'Void' || move.type === 'Undead' || move.type === 'Poison') {
      return { hitCol: 2, hitRow: 1, hitClass: 'hit-react--curse' };
    }
    if (isSlash || move.type === 'Steel') return { hitCol: 1, hitRow: 1, hitClass: 'hit-react--slash' };
    return { hitCol: 3, hitRow: 1, hitClass: 'hit-react--smash' };
  };

  /**
   * High-impact, distinct Nano Banana pixel-art battle choreography across all 70 Ritmon forms!
   */
  const playAttackAnimation = async (
    actor: 'player' | 'enemy',
    move: MoveDef,
    dmgText?: string,
    superEff?: boolean
  ) => {
    const target: 'player' | 'enemy' = actor === 'player' ? 'enemy' : 'player';
    const actorMon = actor === 'player' ? pMon : eMon;
    const isApex = Boolean(actorMon?.isUpgraded);
    const color = TYPE_COLORS[move.type] ?? '#38bdf8';
    const isFlyingActor = isFlyingSpecies(actorMon?.species);
    const isAerialMove =
      move.animation === 'aerial_swoop' ||
      /sky dive|wing|swoop|glide|hurricane|cyclone|gust|aerial/i.test(move.name);
    const isSlash = move.animation === 'slash_combo' || /slash|claw|blade|sword|cut|fang|bite/i.test(move.name);
    const isHeavySlam = /slam|smash|crush|stomp|quake|meteor|hammer|tusk|horn|tackle/i.test(move.name);
    const isPhysicalRush =
      move.category === 'physical' ||
      move.animation === 'lunge_tackle' ||
      move.animation === 'slash_combo' ||
      move.animation === 'aerial_swoop';
    const cell = vfxSheet?.cells?.[move.vfx] ?? { col: 0, row: 0, sheet: 1 };
    const sheetNum: 1 | 2 | 3 = cell.sheet ?? 1;

    setActiveMoveKind({ actor, kind: move.category });

    const actorDisplayName = actorMon?.species.name ?? (actor === 'player' ? 'Ritmon' : 'Opponent');
    if (actor === 'player') {
      voicePack.speakAttackCommand(actorDisplayName, move.name, move.category);
      if (voicePack.isEnabled()) {
        // Brief anime lead-in so Hero shouts "<Ritmon>, use <Move>!" right BEFORE the blast fires!
        await wait(380);
      }
    } else {
      voicePack.speakEnemyAttack(request.opponentName, actorDisplayName, move.name, request.kind === 'wild');
    }
    soundFx.playAttack(move.type, move.category);
    setMoveCallout({
      id: Date.now(),
      actor,
      monName: actorDisplayName,
      moveName: move.name,
      type: move.type,
      color,
      isApex,
    });

    if (move.category === 'status') {
      // Defensive / Shield / Buff moves (Black Shield, Steel Fortress, Aqua Shield!) wrap caster in the Nano Banana Hex Dome!
      setCastActor({ actor, color, isApex });
      setShieldDome({ actor, id: Date.now() });
      setActiveVfx({ target: actor, col: cell.col, row: cell.row, sheetNum, color, isPower: true });
      if (dmgText) setDmgPopup({ id: Date.now(), target: actor, text: dmgText });
      await wait(620);
      setCastActor(null);
      setShieldDome(null);
      setActiveVfx(null);
      setActiveMoveKind(null);
      await wait(260);
      setDmgPopup(null);
      setMoveCallout(null);
      return;
    }

    const projStyle = resolveProjectileStyle(move);

    if (isPhysicalRush) {
      const style = isFlyingActor || isAerialMove ? 'swoop' : isSlash ? 'combo' : isHeavySlam ? 'leap' : 'rush';
      if (isApex) setCastActor({ actor, color, isApex: true });
      setLungeActor({ actor, style });
      // Time hit impact right when Flying Ritmon dives down onto opponent (58% of 620ms) or Tackle hits contact (44% of 520ms)!
      await wait(style === 'swoop' ? 360 : style === 'leap' ? 290 : 240);
    } else {
      setCastActor({ actor, color, isApex });
      await wait(170);
      setProjectile({
        from: actor,
        color,
        label: move.type.toUpperCase(),
        vfxCol: cell.col,
        vfxRow: cell.row,
        vfxSheetNum: sheetNum,
        style: projStyle,
        isApex,
      });
      await wait(360);
      setProjectile(null);
      setCastActor(null);
    }

    if (dmgText && dmgText !== 'MISS') {
      soundFx.playHit(Boolean(superEff));
    }

    const impactStyle = isSlash
      ? 'slash'
      : projStyle === 'lightning_bolt'
        ? 'bolt'
        : projStyle === 'shadow_vortex'
          ? 'vortex'
          : isHeavySlam || projStyle === 'meteor_drop'
            ? 'smash'
            : 'burst';

    const hitReact = resolveHitReaction(move, isSlash);
    setActiveVfx({ target, col: cell.col, row: cell.row, sheetNum, color, isPower: !isPhysicalRush || isApex });
    setImpactFx({
      id: Date.now(),
      target,
      color,
      style: impactStyle,
      hitCol: hitReact.hitCol,
      hitRow: hitReact.hitRow,
      hitClass: hitReact.hitClass,
      isApex,
    });
    setHitShake(target);
    setArenaShake(superEff || isApex || impactStyle === 'smash' ? 'heavy' : 'normal');
    setArenaFlash(color);
    if (dmgText) setDmgPopup({ id: Date.now(), target, text: dmgText, superEff });

    await wait(480);
    setLungeActor(null);
    setCastActor(null);
    setActiveMoveKind(null);
    setActiveVfx(null);
    setImpactFx(null);
    setHitShake(null);
    setArenaShake(false);
    setArenaFlash(null);
    await wait(320);
    setDmgPopup(null);
    setMoveCallout(null);
  };

  const buildHpSnapshot = (team: Combatant[]): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const c of team) out[c.uid] = c.hp;
    return out;
  };

  /** Poison persists outside battle until the player heals the Ritmon via Potion / Nurse / Heal Pad! */
  const buildStatusSnapshot = (team: Combatant[]): Record<string, 'poison' | null> => {
    const out: Record<string, 'poison' | null> = {};
    for (const c of team) {
      out[c.uid] = c.hp > 0 && c.status === 'poison' ? 'poison' : null;
    }
    return out;
  };

  const awardExpForDefeatedEnemy = (defEnemy: Combatant, curPTeam: Combatant[]) => {
    const xpGain = Math.round(defEnemy.level * (request.kind === 'wild' ? 20 : 28));
    const participants = Array.from(participatedCurEnemyRef.current).filter((uid) => {
      const m = curPTeam.find((c) => c.uid === uid);
      return Boolean(m && m.hp > 0);
    });
    const recipients = participants.length
      ? participants
      : curPTeam[pIdx]?.hp > 0
        ? [curPTeam[pIdx].uid]
        : [];

    const names: string[] = [];
    for (const uid of recipients) {
      earnedXpByUidRef.current[uid] = (earnedXpByUidRef.current[uid] ?? 0) + xpGain;
      const mon = curPTeam.find((c) => c.uid === uid);
      if (mon) names.push(mon.species.name);
    }
    setEarnedXpDisplay({ ...earnedXpByUidRef.current });

    if (names.length > 0) {
      const msg = `⭐ ${names.join(' & ')} gained +${xpGain} EXP!`;
      pushLog(msg);
      setExpToast(msg);
      window.setTimeout(() => setExpToast((cur) => (cur === msg ? null : cur)), 2100);
    }
  };

  const finalizeVictory = (finalTeam: Combatant[], captured?: BattleResult['capturedEnemy']) => {
    soundFx.playVictory();
    const capturedSpName = captured
      ? (ritmons.find((r) => r.id === captured.speciesId)?.name ?? captured.speciesId)
      : undefined;
    voicePack.speakVictory(capturedSpName);
    const xpByInst = { ...earnedXpByUidRef.current };
    const totalRitmonXp = Object.values(xpByInst).reduce((s, v) => s + v, 0);
    const enemyLvSum = enemyTeam.reduce((s, e) => s + e.level, 0);
    const playerXpGained = request.rewardPlayerXp + enemyLvSum * 5;
    const coinsGained = request.rewardCoins + enemyLvSum * 12;
    const res: BattleResult = {
      outcome: captured ? 'captured' : 'win',
      request,
      updatedTeamHp: buildHpSnapshot(finalTeam),
      updatedTeamStatus: buildStatusSnapshot(finalTeam),
      ritmonXpGained: totalRitmonXp,
      ritmonXpByInstance: xpByInst,
      playerXpGained,
      coinsGained,
      capturedEnemy: captured,
    };
    pushLog(
      captured
        ? `🐾 ${captured.speciesId.toUpperCase()} became your Pet Ritmon! (+${playerXpGained} Player XP, +${coinsGained} Coins)`
        : `Victory! Earned +${playerXpGained} Player XP and +${coinsGained} Coins!`
    );
    setRecruitPrompt(null);
    setEnded(res);
  };

  const finalizeDefeat = (finalTeam: Combatant[]) => {
    // Player loses -> ZERO EXP gained (enemies do NOT grant EXP when you lose!)
    pushLog('All active Ritmons fainted! No EXP earned. Heal with a Potion or visit the Inn / Healing Centre!');
    setEnded({
      outcome: 'lose',
      request,
      updatedTeamHp: buildHpSnapshot(finalTeam),
      updatedTeamStatus: buildStatusSnapshot(finalTeam),
      ritmonXpGained: 0,
      ritmonXpByInstance: {},
      playerXpGained: 0,
      coinsGained: 0,
    });
  };

  const maybeInflictStatus = (move: MoveDef, defender: Combatant): { nextStatus: BattleStatusEffect | null; freezeTurns?: number; notice?: string } => {
    // Fire moves instantly thaw out a Frozen defender!
    if (defender.status === 'freeze' && move.type === 'Fire') {
      return { nextStatus: null, freezeTurns: 0, notice: '🔥 THAWED!' };
    }
    if (defender.status) {
      return { nextStatus: defender.status ?? null, freezeTurns: defender.freezeTurns };
    }
    // Every Fire attack can Burn (~28%) and every Poison attack can Poison (~38%, lasting until healed!), plus move-specific statuses!
    let eff: BattleStatusEffect | null = null;
    let chance = 0;
    if (move.status) {
      const e = move.status.effect;
      if (e === 'burn' || e === 'poison' || e === 'freeze' || e === 'paralyze') {
        eff = e;
        chance = move.status.chance;
      }
    } else if (move.category !== 'status') {
      if (move.type === 'Fire') {
        eff = 'burn';
        chance = 0.28;
      } else if (move.type === 'Poison') {
        eff = 'poison';
        chance = 0.38;
      }
    }
    if (!eff) return { nextStatus: null };
    // Type immunities: Fire can't be burned, Ice can't be frozen, Poison/Steel can't be poisoned, Electric can't be paralyzed
    if (eff === 'burn' && defender.species.types.includes('Fire')) return { nextStatus: null };
    if (eff === 'freeze' && defender.species.types.includes('Ice')) return { nextStatus: null };
    if (eff === 'poison' && (defender.species.types.includes('Poison') || defender.species.types.includes('Steel'))) return { nextStatus: null };
    if (eff === 'paralyze' && defender.species.types.includes('Electric')) return { nextStatus: null };

    if (Math.random() < chance) {
      return {
        nextStatus: eff,
        freezeTurns: eff === 'freeze' ? 2 : 0,
        notice: `${STATUS_META[eff].badge.split(' ')[0]} ${STATUS_META[eff].label}!`,
      };
    }
    return { nextStatus: null };
  };

  const executeEnemyAttack = async (
    curPTeam: Combatant[],
    curPIdx: number,
    curETeam: Combatant[],
    curEIdx: number
  ): Promise<{ nextPTeam: Combatant[]; nextETeam: Combatant[]; nextPIdx: number; battleEnded: boolean }> => {
    const defender = curPTeam[curPIdx];
    const attacker = curETeam[curEIdx];
    if (!defender || defender.hp <= 0 || !attacker || attacker.hp <= 0) {
      return { nextPTeam: curPTeam, nextETeam: curETeam, nextPIdx: curPIdx, battleEnded: false };
    }

    let nextETeam = curETeam;
    // Check Enemy Freeze / Paralyze before acting!
    if (attacker.status === 'freeze') {
      const rem = (attacker.freezeTurns ?? 1) - 1;
      if (rem <= 0 || Math.random() < 0.35) {
        nextETeam = nextETeam.map((c, i) => (i === curEIdx ? { ...c, status: null, freezeTurns: 0 } : c));
        setEnemyTeam(nextETeam);
        setDmgPopup({ id: Date.now(), target: 'enemy', text: '❄️ THAWED!' });
        await wait(520);
        setDmgPopup(null);
      } else {
        nextETeam = nextETeam.map((c, i) => (i === curEIdx ? { ...c, freezeTurns: rem } : c));
        setEnemyTeam(nextETeam);
        setDmgPopup({ id: Date.now(), target: 'enemy', text: '❄️ FROZEN SOLID!' });
        await wait(680);
        setDmgPopup(null);
        return { nextPTeam: curPTeam, nextETeam, nextPIdx: curPIdx, battleEnded: false };
      }
    } else if (attacker.status === 'paralyze' && Math.random() < 0.25) {
      soundFx.playHit(false);
      setHitShake('enemy');
      setDmgPopup({ id: Date.now(), target: 'enemy', text: '⚡ PARALYZED!' });
      await wait(680);
      setHitShake(null);
      setDmgPopup(null);
      return { nextPTeam: curPTeam, nextETeam, nextPIdx: curPIdx, battleEnded: false };
    }

    const curEnemy = nextETeam[curEIdx];
    const eMoves = curEnemy.moveIds.map((id) => moveMap.get(id)).filter((x): x is MoveDef => Boolean(x));
    const chosen = eMoves[Math.floor(Math.random() * eMoves.length)] ?? moves[0];
    if (!chosen) return { nextPTeam: curPTeam, nextETeam, nextPIdx: curPIdx, battleEnded: false };

    pushLog(`Enemy ${curEnemy.species.name} used ${chosen.name}!`);

    if (chosen.category === 'status') {
      await playAttackAnimation('enemy', chosen, 'POWER UP!');
      pushLog(`${curEnemy.species.name} boosted its battle stance!`);
      return { nextPTeam: curPTeam, nextETeam, nextPIdx: curPIdx, battleEnded: false };
    }

    const hit = calculateDamage(
      curEnemy.species,
      curEnemy.level,
      curEnemy.atkStage,
      defender.species,
      defender.level,
      defender.defStage,
      chosen,
      typeChart,
      curEnemy.isUpgraded,
      defender.isUpgraded
    );

    if (hit.missed) {
      await playAttackAnimation('enemy', chosen, 'MISS');
      pushLog(`${curEnemy.species.name}'s attack missed!`);
      return { nextPTeam: curPTeam, nextETeam, nextPIdx: curPIdx, battleEnded: false };
    }

    const finalDmg =
      curEnemy.status === 'burn' && chosen.category === 'physical'
        ? Math.max(2, Math.round(hit.damage * 0.85))
        : hit.damage;

    await playAttackAnimation('enemy', chosen, `-${finalDmg}`, hit.effectiveness > 1);

    const nextHp = Math.max(0, defender.hp - finalDmg);
    const stRes = nextHp > 0 ? maybeInflictStatus(chosen, defender) : { nextStatus: null, freezeTurns: 0 };
    const updated = curPTeam.map((c, i) =>
      i === curPIdx ? { ...c, hp: nextHp, status: stRes.nextStatus, freezeTurns: stRes.freezeTurns } : c
    );
    setPlayerTeam(updated);

    if (stRes.notice && nextHp > 0) {
      setDmgPopup({ id: Date.now(), target: 'player', text: stRes.notice });
      await wait(520);
      setDmgPopup(null);
    }

    const effMsg = hit.effectiveness > 1 ? ' Super effective!' : hit.effectiveness < 1 ? ' Not very effective.' : '';
    pushLog(`${defender.species.name} took ${finalDmg} dmg!${effMsg}`);
    await wait(220);

    if (nextHp <= 0) {
      pushLog(`${defender.species.name} fainted!`);
      const nextAlive = updated.findIndex((c) => c.hp > 0);
      if (nextAlive === -1) {
        finalizeDefeat(updated);
        return { nextPTeam: updated, nextETeam, nextPIdx: curPIdx, battleEnded: true };
      } else {
        setPIdx(nextAlive);
        participatedCurEnemyRef.current.add(updated[nextAlive].uid);
        await playSendOutAnimation(updated[nextAlive].species.name);
        return { nextPTeam: updated, nextETeam, nextPIdx: nextAlive, battleEnded: false };
      }
    }
    return { nextPTeam: updated, nextETeam, nextPIdx: curPIdx, battleEnded: false };
  };

  /** Applies end-of-turn Burn (1/12 HP) & Poison (1/10 HP) ticks cleanly to surviving active Ritmons! */
  const applyEndOfTurnStatus = async (
    curPTeam: Combatant[],
    curPIdx: number,
    curETeam: Combatant[],
    curEIdx: number
  ): Promise<void> => {
    let pTeamLocal = curPTeam;
    let eTeamLocal = curETeam;
    const pCur = pTeamLocal[curPIdx];
    const eCur = eTeamLocal[curEIdx];

    if (pCur && pCur.hp > 0 && (pCur.status === 'burn' || pCur.status === 'poison')) {
      const tick = Math.max(2, Math.round(pCur.maxHp / (pCur.status === 'poison' ? 10 : 12)));
      const nextHp = Math.max(0, pCur.hp - tick);
      pTeamLocal = pTeamLocal.map((c, i) => (i === curPIdx ? { ...c, hp: nextHp, status: nextHp > 0 ? c.status : null } : c));
      setPlayerTeam(pTeamLocal);
      setHitShake('player');
      setDmgPopup({
        id: Date.now(),
        target: 'player',
        text: `-${tick} ${pCur.status === 'burn' ? '🔥 BURN' : '☠️ PSN'}`,
      });
      soundFx.playHit(false);
      await wait(580);
      setHitShake(null);
      setDmgPopup(null);

      if (nextHp <= 0) {
        const nextAlive = pTeamLocal.findIndex((c) => c.hp > 0);
        if (nextAlive === -1) {
          finalizeDefeat(pTeamLocal);
          return;
        }
        setPIdx(nextAlive);
        participatedCurEnemyRef.current.add(pTeamLocal[nextAlive].uid);
        await playSendOutAnimation(pTeamLocal[nextAlive].species.name);
      }
    }

    if (eCur && eCur.hp > 0 && (eCur.status === 'burn' || eCur.status === 'poison')) {
      const tick = Math.max(2, Math.round(eCur.maxHp / (eCur.status === 'poison' ? 10 : 12)));
      const nextHp = Math.max(0, eCur.hp - tick);
      eTeamLocal = eTeamLocal.map((c, i) => (i === curEIdx ? { ...c, hp: nextHp, status: nextHp > 0 ? c.status : null } : c));
      setEnemyTeam(eTeamLocal);
      setHitShake('enemy');
      setDmgPopup({
        id: Date.now(),
        target: 'enemy',
        text: `-${tick} ${eCur.status === 'burn' ? '🔥 BURN' : '☠️ PSN'}`,
      });
      soundFx.playHit(false);
      await wait(580);
      setHitShake(null);
      setDmgPopup(null);

      if (nextHp <= 0) {
        awardExpForDefeatedEnemy(eCur, pTeamLocal);
        await wait(320);
        const nextEnemy = eTeamLocal.findIndex((c) => c.hp > 0);
        if (nextEnemy === -1) {
          if (request.kind === 'wild') {
            soundFx.playVictory();
            setRecruitPrompt({ enemy: eCur, finalTeam: pTeamLocal });
          } else {
            finalizeVictory(pTeamLocal);
          }
          return;
        }
        setEIdx(nextEnemy);
        participatedCurEnemyRef.current = new Set(pTeamLocal[curPIdx]?.uid ? [pTeamLocal[curPIdx].uid] : []);
      }
    }
  };

  const handleMove = async (move: MoveDef) => {
    if (busy || ended || recruitPrompt || pvpWaiting || !pMon || !eMon) return;

    // REAL SYNCHRONIZED 2-PLAYER LIVE PVP: send chosen move to server & wait for BOTH players!
    if (isLivePvp && request.pvpDuelId && onSendPvpAction) {
      soundFx.playUiConfirm();
      setPvpWaiting(true);
      pushLog(`You chose ${move.name}! Waiting for ${request.opponentName}...`);
      onSendPvpAction(request.pvpDuelId, { type: 'move', moveId: move.id });
      return;
    }

    setBusy(true);

    let curPTeam = [...playerTeam];
    let curETeam = [...enemyTeam];
    let curPIdx = pIdx;
    let curEIdx = eIdx;

    const pSpeRaw = calcStatsForLevel(pMon.species, pMon.level, pMon.isUpgraded).spe;
    const eSpeRaw = calcStatsForLevel(eMon.species, eMon.level, eMon.isUpgraded).spe;
    const pSpe = Math.round(pSpeRaw * (pMon.status === 'paralyze' ? 0.5 : 1)) + (move.priority ?? 0) * 100;
    const eSpe = Math.round(eSpeRaw * (eMon.status === 'paralyze' ? 0.5 : 1));
    const playerFirst = pSpe >= eSpe;

    const runPlayerStrike = async (): Promise<'ended' | 'switched_enemy' | 'continue'> => {
      const att = curPTeam[curPIdx];
      const def = curETeam[curEIdx];
      if (!att || att.hp <= 0 || !def || def.hp <= 0) return 'continue';

      // Check Player Freeze / Paralyze before acting!
      if (att.status === 'freeze') {
        const rem = (att.freezeTurns ?? 1) - 1;
        if (rem <= 0 || Math.random() < 0.35) {
          curPTeam = curPTeam.map((c, i) => (i === curPIdx ? { ...c, status: null, freezeTurns: 0 } : c));
          setPlayerTeam(curPTeam);
          setDmgPopup({ id: Date.now(), target: 'player', text: '❄️ THAWED!' });
          await wait(520);
          setDmgPopup(null);
        } else {
          curPTeam = curPTeam.map((c, i) => (i === curPIdx ? { ...c, freezeTurns: rem } : c));
          setPlayerTeam(curPTeam);
          setDmgPopup({ id: Date.now(), target: 'player', text: '❄️ FROZEN SOLID!' });
          await wait(680);
          setDmgPopup(null);
          return 'continue';
        }
      } else if (att.status === 'paralyze' && Math.random() < 0.25) {
        soundFx.playHit(false);
        setHitShake('player');
        setDmgPopup({ id: Date.now(), target: 'player', text: '⚡ PARALYZED!' });
        await wait(680);
        setHitShake(null);
        setDmgPopup(null);
        return 'continue';
      }

      pushLog(`${att.species.name} used ${move.name}!`);

      if (move.category === 'status') {
        const effect = move.status?.effect;
        curPTeam = curPTeam.map((c, i) =>
          i === curPIdx
            ? {
                ...c,
                atkStage: effect === 'attack_up' ? Math.min(4, c.atkStage + 1) : c.atkStage,
                defStage: effect === 'defense_up' ? Math.min(4, c.defStage + 1) : c.defStage,
              }
            : c
        );
        setPlayerTeam(curPTeam);
        await playAttackAnimation('player', move, 'STAT UP!');
        pushLog(`${att.species.name}'s power surged!`);
        return 'continue';
      }

      const hit = calculateDamage(
        att.species,
        att.level,
        att.atkStage,
        def.species,
        def.level,
        def.defStage,
        move,
        typeChart,
        att.isUpgraded,
        def.isUpgraded
      );

      if (hit.missed) {
        await playAttackAnimation('player', move, 'MISS');
        pushLog(`${att.species.name}'s ${move.name} missed!`);
        return 'continue';
      }

      const finalDmg =
        att.status === 'burn' && move.category === 'physical'
          ? Math.max(2, Math.round(hit.damage * 0.85))
          : hit.damage;

      await playAttackAnimation('player', move, `-${finalDmg}`, hit.effectiveness > 1);

      const newEnemyHp = Math.max(0, def.hp - finalDmg);
      const stRes = newEnemyHp > 0 ? maybeInflictStatus(move, def) : { nextStatus: null, freezeTurns: 0 };
      curETeam = curETeam.map((c, i) =>
        i === curEIdx ? { ...c, hp: newEnemyHp, status: stRes.nextStatus, freezeTurns: stRes.freezeTurns } : c
      );
      setEnemyTeam(curETeam);

      if (stRes.notice && newEnemyHp > 0) {
        setDmgPopup({ id: Date.now(), target: 'enemy', text: stRes.notice });
        await wait(520);
        setDmgPopup(null);
      }

      const effMsg = hit.effectiveness > 1 ? ' Super effective!' : hit.effectiveness < 1 ? ' Not very effective.' : '';
      pushLog(`Enemy ${def.species.name} took ${finalDmg} dmg!${effMsg}`);
      await wait(220);

      if (newEnemyHp <= 0) {
        pushLog(`Enemy ${def.species.name} was defeated!`);
        awardExpForDefeatedEnemy(def, curPTeam);
        await wait(360);

        const nextEnemy = curETeam.findIndex((c) => c.hp > 0);
        if (nextEnemy === -1) {
          if (request.kind === 'wild') {
            soundFx.playVictory();
            pushLog(`${def.species.name} looks up at you! Make it your Pet Ritmon or leave it wild?`);
            setRecruitPrompt({ enemy: def, finalTeam: curPTeam });
            return 'ended';
          }
          finalizeVictory(curPTeam);
          return 'ended';
        }
        curEIdx = nextEnemy;
        setEIdx(nextEnemy);
        participatedCurEnemyRef.current = new Set(curPTeam[curPIdx]?.uid ? [curPTeam[curPIdx].uid] : []);
        pushLog(`${request.opponentName} sent out ${curETeam[nextEnemy].species.name}!`);
        return 'switched_enemy';
      }
      return 'continue';
    };

    let endedThisTurn = false;
    if (playerFirst) {
      const pOutcome = await runPlayerStrike();
      if (pOutcome === 'ended') {
        endedThisTurn = true;
      } else if (pOutcome === 'continue' && curETeam[curEIdx].hp > 0) {
        const eRes = await executeEnemyAttack(curPTeam, curPIdx, curETeam, curEIdx);
        curPTeam = eRes.nextPTeam;
        curETeam = eRes.nextETeam;
        curPIdx = eRes.nextPIdx;
        endedThisTurn = eRes.battleEnded;
      }
    } else {
      const eRes = await executeEnemyAttack(curPTeam, curPIdx, curETeam, curEIdx);
      curPTeam = eRes.nextPTeam;
      curETeam = eRes.nextETeam;
      curPIdx = eRes.nextPIdx;
      endedThisTurn = eRes.battleEnded;
      await wait(120);
      if (!endedThisTurn && curPTeam[curPIdx]?.hp > 0 && curETeam[curEIdx]?.hp > 0) {
        const pOutcome = await runPlayerStrike();
        if (pOutcome === 'ended') endedThisTurn = true;
      }
    }

    if (!endedThisTurn) {
      await applyEndOfTurnStatus(curPTeam, curPIdx, curETeam, curEIdx);
    }

    setBusy(false);
  };

  const handleUseItem = async (item: ItemDef) => {
    if (busy || ended || recruitPrompt || pvpWaiting || !pMon || !eMon) return;
    if (!allowItems) {
      soundFx.playHit(false);
      return;
    }
    if ((save.inventory[item.id] ?? 0) <= 0) return;

    if (isLivePvp && request.pvpDuelId && onSendPvpAction) {
      if (item.category === 'heal' && item.healAmount) {
        if (pMon.hp >= pMon.maxHp) {
          pushLog(`${pMon.species.name} already has full HP!`);
          return;
        }
        onConsumeItem(item.id);
        setPanel('moves');
        setPvpWaiting(true);
        pushLog(`Queued ${item.name}! Waiting for ${request.opponentName}...`);
        onSendPvpAction(request.pvpDuelId, {
          type: 'item',
          itemId: item.id,
          itemName: item.name,
          healAmount: item.healAmount,
        });
      }
      return;
    }

    setBusy(true);
    setPanel('moves');

    if (item.category === 'heal' && item.healAmount) {
      if (pMon.hp >= pMon.maxHp && !pMon.status) {
        pushLog(`${pMon.species.name} already has full HP!`);
        setBusy(false);
        return;
      }
      onConsumeItem(item.id);
      soundFx.playHeal();
      const healedHp = Math.min(pMon.maxHp, pMon.hp + item.healAmount);
      const cured = Boolean(pMon.status);
      const nextTeam = playerTeam.map((c, i) => (i === pIdx ? { ...c, hp: healedHp, status: null, freezeTurns: 0 } : c));
      setPlayerTeam(nextTeam);
      const healDelta = healedHp - pMon.hp;
      setDmgPopup({
        id: Date.now(),
        target: 'player',
        text: cured && healDelta > 0 ? `💚 CURED +${healDelta} HP` : cured ? '💚 CURED!' : `+${healDelta} HP`,
        isHeal: true,
      });
      pushLog(
        cured
          ? `Used ${item.name}! ${pMon.species.name} was cured and recovered +${healDelta} HP!`
          : `Used ${item.name}! ${pMon.species.name} recovered +${healDelta} HP!`
      );
      await wait(780);
      setDmgPopup(null);
      await executeEnemyAttack(nextTeam, pIdx, enemyTeam, eIdx);
      setBusy(false);
      return;
    }

    if (item.category === 'capture') {
      if (!request.canCapture) {
        pushLog("You can't throw a Rit Orb at another trainer's Ritmon!");
        setBusy(false);
        return;
      }
      onConsumeItem(item.id);
      soundFx.playSummon();
      pushLog(`You threw a ${item.name} at wild ${eMon.species.name}...`);
      setProjectile({ from: 'player', color: '#c084fc', label: 'RIT ORB', vfxCol: 2, vfxRow: 2, vfxSheetNum: 1, style: 'energy_beam' });
      await wait(280);
      setProjectile(null);
      const cell = vfxSheet?.cells?.['void_rift'] ?? { col: 2, row: 2, sheet: 1 };
      setActiveVfx({ target: 'enemy', col: cell.col, row: cell.row, sheetNum: cell.sheet ?? 1, color: '#c084fc', isPower: true });
      await wait(440);
      setActiveVfx(null);

      const hpRatio = eMon.hp / Math.max(1, eMon.maxHp);
      const catchChance = Math.min(0.95, 0.35 + (1 - hpRatio) * 0.65);
      if (Math.random() <= catchChance) {
        awardExpForDefeatedEnemy(eMon, playerTeam);
        finalizeVictory(playerTeam, { speciesId: eMon.species.id, level: eMon.level, currentHp: eMon.hp });
      } else {
        pushLog(`Oh no! ${eMon.species.name} broke free! Lower its HP or defeat it to recruit it!`);
        await wait(300);
        await executeEnemyAttack(playerTeam, pIdx, enemyTeam, eIdx);
      }
      setBusy(false);
    }
  };

  const handleSwitch = async (nextIndex: number) => {
    if (busy || ended || recruitPrompt || pvpWaiting || nextIndex === pIdx || playerTeam[nextIndex]?.hp <= 0) return;
    if (isLivePvp && request.pvpDuelId && onSendPvpAction) {
      soundFx.playUiConfirm();
      setPanel('moves');
      setPvpWaiting(true);
      pushLog(`Switching to ${playerTeam[nextIndex].species.name}... Waiting for ${request.opponentName}...`);
      onSendPvpAction(request.pvpDuelId, { type: 'switch', switchIndex: nextIndex });
      return;
    }
    setPIdx(nextIndex);
    participatedCurEnemyRef.current.add(playerTeam[nextIndex].uid);
    setPanel('moves');
    await playSendOutAnimation(playerTeam[nextIndex].species.name);
    setBusy(true);
    await executeEnemyAttack(playerTeam, nextIndex, enemyTeam, eIdx);
    setBusy(false);
  };

  const handleRun = () => {
    if (busy || ended || recruitPrompt) return;
    if (isLivePvp && request.pvpDuelId && onSendPvpAction) {
      soundFx.playUiConfirm();
      setPvpWaiting(true);
      onSendPvpAction(request.pvpDuelId, { type: 'run' });
      return;
    }
    if (!request.canRun) {
      soundFx.playHit(false);
      pushLog("Can't escape! This is a fierce battle you must win!");
      return;
    }
    soundFx.playUiConfirm();
    onFinish({
      outcome: 'run',
      request,
      updatedTeamHp: buildHpSnapshot(playerTeam),
      updatedTeamStatus: buildStatusSnapshot(playerTeam),
      ritmonXpGained: 0,
      playerXpGained: 0,
      coinsGained: 0,
    });
  };

  // Subscribe to Server-Authoritative Synchronized PvP Turn Resolution!
  useEffect(() => {
    if (!isLivePvp || !registerPvpTurnListener || !initPvp) return;
    const myUid = initPvp.youUserId;

    registerPvpTurnListener(async ({ state, events }) => {
      if (state.duelId !== request.pvpDuelId) return;
      setBusy(true);
      setPvpWaiting(false);

      let curPIdx = pIdx;
      let curEIdx = eIdx;

      for (const ev of events) {
        const isMeActor = ev.actorUserId === myUid;
        pushLog(ev.text);

        if (ev.kind === 'switch' && typeof ev.newActiveIndex === 'number') {
          if (isMeActor) {
            curPIdx = ev.newActiveIndex;
            setPIdx(ev.newActiveIndex);
          } else {
            curEIdx = ev.newActiveIndex;
            setEIdx(ev.newActiveIndex);
          }
          soundFx.playSummon();
          await wait(340);
          continue;
        }

        if (ev.kind === 'heal') {
          soundFx.playHeal();
          const target: 'player' | 'enemy' = isMeActor ? 'player' : 'enemy';
          if (typeof ev.newHp === 'number') {
            if (isMeActor) {
              setPlayerTeam((prev) => prev.map((c, i) => (i === curPIdx ? { ...c, hp: ev.newHp! } : c)));
            } else {
              setEnemyTeam((prev) => prev.map((c, i) => (i === curEIdx ? { ...c, hp: ev.newHp! } : c)));
            }
          }
          setDmgPopup({ id: Date.now(), target, text: `+${ev.healAmount ?? 50} HP`, isHeal: true });
          await wait(700);
          setDmgPopup(null);
          continue;
        }

        if (ev.kind === 'move') {
          const mv = (ev.moveId ? moveMap.get(ev.moveId) : undefined) ?? moves[0];
          const actor: 'player' | 'enemy' = isMeActor ? 'player' : 'enemy';
          const dmgText = ev.missed ? 'MISS' : ev.statText ? ev.statText : ev.damage ? `-${ev.damage}` : undefined;
          if (mv) {
            await playAttackAnimation(actor, mv, dmgText, Boolean(ev.superEff));
          }
          if (typeof ev.newHp === 'number') {
            const targetIsMe = ev.targetUserId === myUid;
            if (targetIsMe) {
              setPlayerTeam((prev) => prev.map((c, i) => (i === curPIdx ? { ...c, hp: ev.newHp! } : c)));
            } else {
              setEnemyTeam((prev) => prev.map((c, i) => (i === curEIdx ? { ...c, hp: ev.newHp! } : c)));
            }
          }
          await wait(160);
          continue;
        }

        if (ev.kind === 'faint') {
          await wait(280);
        }
      }

      const syncedYou = mapPvpTeam(state.youTeam);
      const syncedOpp = mapPvpTeam(state.opponentTeam);
      setPlayerTeam(syncedYou);
      setEnemyTeam(syncedOpp);
      setPIdx(state.youActiveIdx);
      setEIdx(state.opponentActiveIdx);

      if (state.status === 'ended') {
        const iWon = state.winnerUserId === myUid;
        if (iWon) soundFx.playVictory();
        const xpMap: Record<string, number> = {};
        if (iWon) {
          for (const uid of participatedCurEnemyRef.current) xpMap[uid] = 85;
          if (Object.keys(xpMap).length === 0 && syncedYou[state.youActiveIdx]?.uid) {
            xpMap[syncedYou[state.youActiveIdx].uid] = 85;
          }
        }
        earnedXpByUidRef.current = xpMap;
        setEarnedXpDisplay(xpMap);
        setEnded({
          outcome: iWon ? 'win' : 'lose',
          request,
          updatedTeamHp: buildHpSnapshot(syncedYou),
          ritmonXpGained: iWon ? Object.values(xpMap).reduce((s, v) => s + v, 0) : 0,
          ritmonXpByInstance: xpMap,
          playerXpGained: iWon ? 90 : 0,
          coinsGained: iWon ? 180 : 0,
        });
      }

      setBusy(false);
    });

    return () => {
      registerPvpTurnListener(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLivePvp, request.pvpDuelId, registerPvpTurnListener]);

  if (!pMon || !eMon) return null;

  const pMoves = pMon.moveIds.map((id) => moveMap.get(id)).filter((x): x is MoveDef => Boolean(x));
  const pHpPct = Math.round((pMon.hp / Math.max(1, pMon.maxHp)) * 100);
  const eHpPct = Math.round((eMon.hp / Math.max(1, eMon.maxHp)) * 100);
  const pOwned = save.collection.find((c) => c.instanceId === pMon.uid);
  const pXpNeed = xpNeededForLevel(pMon.level);
  const pXpCur = (pOwned?.xp ?? 0) + (earnedXpDisplay[pMon.uid] ?? 0);
  const pXpPct = Math.min(100, Math.round(((pXpCur % pXpNeed) / Math.max(1, pXpNeed)) * 100));
  const pAliveCount = playerTeam.filter((c) => c.hp > 0).length;
  const eAliveCount = enemyTeam.filter((c) => c.hp > 0).length;

  return (
    <div className="battle-fullscreen" role="dialog" aria-modal="true" aria-label="Full-Screen Ritmon Battle">
      <header className="battle-topbar">
        <strong className="rpg-pixel-font">
          {request.kind === 'wild'
            ? `WILD ENCOUNTER · ${eMon.species.name.toUpperCase()}`
            : `${(request.opponentTitle ?? 'TRAINER BATTLE').toUpperCase()} · ${request.opponentName.toUpperCase()}`}
        </strong>
        <span className="panel-badge">
          {isLivePvp
            ? pvpWaiting || livePvpView?.waitingForOpponent
              ? `⏳ WAITING FOR ${request.opponentName.toUpperCase()}...`
              : livePvpView?.opponentLockedIn
                ? `⚡ ${request.opponentName.toUpperCase()} READY — PICK MOVE!`
                : `LIVE PVP · TURN ${livePvpView?.turn ?? 1}${
                    pvpRules
                      ? ` · ${pvpRules.useMainLevel ? 'MAIN LV' : 'LV.50'}${
                          pvpRules.hpMode !== 'default' ? ` · ${pvpRules.hpMode === 'double' ? '2×' : pvpRules.hpMode} HP` : ''
                        }${!pvpRules.allowItems ? ' · 🚫 NO ITEMS' : ''}`
                      : ''
                  }`
            : `${!request.canRun ? 'NO ESCAPE · ' : ''}${request.kind === 'rival' ? 'FIRST RIVAL DUEL' : request.kind.toUpperCase()}`}
        </span>
      </header>

      {/* FULL-SCREEN DEDICATED JUNGLE BATTLE GROUND */}
      <div
        className={`battle-arena-full ${
          arenaShake === 'heavy' ? 'arena-impact-shake-heavy' : arenaShake ? 'arena-impact-shake' : ''
        }`}
      >
        <BattleMapBackdrop mapKey={request.mapKey ?? save.currentMap} />

        {/* Live Mid-Battle Per-Defeat EXP Toast! */}
        {expToast && <div className="battle-exp-toast">{expToast}</div>}

        {/* Crisp Dynamic Attack Move Callout Banner */}
        {moveCallout && (
          <div
            key={moveCallout.id}
            className={`battle-move-callout battle-move-callout--${moveCallout.actor} ${moveCallout.isApex ? 'battle-move-callout--apex' : ''}`}
            style={{ borderColor: moveCallout.color, boxShadow: `0 0 22px ${moveCallout.color}88` }}
          >
            <span>{TYPE_ICONS[moveCallout.type] ?? '⚡'}</span>
            <strong>
              {moveCallout.isApex ? '★ ' : ''}
              {moveCallout.monName.toUpperCase()}
            </strong>
            <span className="battle-move-callout-sep">used</span>
            <span style={{ color: moveCallout.color, fontWeight: 900 }}>{moveCallout.moveName.toUpperCase()}!</span>
          </div>
        )}

        {/* Elemental Impact Screen Flash */}
        {arenaFlash && (
          <div
            className="arena-power-flash"
            style={{ background: `radial-gradient(circle, ${arenaFlash}55, transparent 70%)` }}
          />
        )}

        {/* NANO BANANA FLYING POWER SPRITE + ELEMENTAL ATTACK EFFECTS ACROSS ALL 70 RITMON FORMS! */}
        {projectile && (
          <div
            className={`battle-vfx-flyer pixel-art ${
              projectile.from === 'player' ? 'battle-vfx-flyer--to-enemy' : 'battle-vfx-flyer--to-player'
            } ${projectile.isApex ? 'battle-vfx-flyer--apex' : ''}`}
            style={{
              backgroundImage: `url('${vfxSheetUrl(projectile.vfxSheetNum)}')`,
              backgroundPosition: `${-projectile.vfxCol * 144}px ${-projectile.vfxRow * 144}px`,
              backgroundSize: '576px 576px',
              filter: `drop-shadow(0 0 16px ${projectile.color})`,
            }}
          />
        )}

        {projectile && projectile.style === 'lightning_bolt' && (
          <div
            className={`battle-fx-lightning ${
              projectile.from === 'player' ? 'battle-fx-target--enemy' : 'battle-fx-target--player'
            }`}
          >
            <svg viewBox="0 0 90 220" width={96} height={220} aria-hidden="true">
              <polygon
                points="56,0 18,98 44,98 22,220 76,104 48,104 72,0"
                fill="#fef08a"
                stroke="#facc15"
                strokeWidth="4"
              />
            </svg>
          </div>
        )}

        {projectile && projectile.style === 'meteor_drop' && (
          <div
            className={`battle-fx-meteor-group ${
              projectile.from === 'player' ? 'battle-fx-target--enemy' : 'battle-fx-target--player'
            }`}
          >
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="battle-fx-meteor"
                style={{
                  animationDelay: `${i * 70}ms`,
                  left: `${(i - 1) * 38}px`,
                  background: `radial-gradient(circle at 30% 30%, #ffffff, ${projectile.color} 55%, #1e293b 100%)`,
                  boxShadow: `0 0 26px ${projectile.color}`,
                }}
              />
            ))}
          </div>
        )}

        {projectile && projectile.style === 'shadow_vortex' && (
          <div
            className={`battle-fx-vortex ${
              projectile.from === 'player' ? 'battle-fx-target--enemy' : 'battle-fx-target--player'
            }`}
            style={{
              borderColor: projectile.color,
              boxShadow: `0 0 42px ${projectile.color}, inset 0 0 32px ${projectile.color}`,
            }}
          />
        )}

        {projectile &&
          projectile.style !== 'lightning_bolt' &&
          projectile.style !== 'meteor_drop' &&
          projectile.style !== 'shadow_vortex' && (
            <div
              className={`battle-fx-stream battle-fx-stream--${projectile.style} ${
                projectile.from === 'player' ? 'battle-fx-stream--to-enemy' : 'battle-fx-stream--to-player'
              } ${projectile.isApex ? 'battle-fx-stream--apex' : ''}`}
            >
              {(projectile.style === 'ice_barrage'
                ? [0, 1, 2, 3]
                : projectile.style === 'fire_volley' || projectile.style === 'leaf_storm' || projectile.style === 'fairy_star'
                  ? [0, 1, 2]
                  : [0]
              ).map((i) => (
                <div
                  key={i}
                  className={`battle-fx-orb battle-fx-orb--${projectile.style}`}
                  style={{
                    animationDelay: `${i * 55}ms`,
                    top: `${(i - 1) * 18}px`,
                    background: `radial-gradient(circle, #ffffff 18%, ${projectile.color} 60%, transparent 100%)`,
                    boxShadow: `0 0 30px ${projectile.color}, 0 0 58px ${projectile.color}`,
                  }}
                />
              ))}
            </div>
          )}

        {/* CENTERED INSIDE CLEAN SANDY CLEARING — Each Ritmon has ITS OWN Name & HP Bar directly above it! */}
        <div className="battle-clearing-stage">
          {/* LEFT: Player's OWN Ritmon + Player's OWN Name/HP Card */}
          <div className="battle-fighter battle-fighter--player">
            <div className="battle-status-card battle-status-card--player">
              <div className="battle-status-row">
                <span className="battle-owner-tag battle-owner-tag--player">YOU</span>
                <strong className="rpg-pixel-font" style={{ flex: 1, marginInlineStart: '0.35rem' }}>
                  {pMon.isUpgraded ? '★ ' : ''}
                  {pMon.species.name}
                </strong>
                {pMon.status && (
                  <span
                    className="battle-status-badge"
                    style={{ color: STATUS_META[pMon.status].color, background: STATUS_META[pMon.status].bg }}
                  >
                    {STATUS_META[pMon.status].badge}
                  </span>
                )}
                <span className="level-badge">LV.{pMon.level}</span>
              </div>
              <div className="battle-stat-rows">
                <div className="battle-stat-line">
                  <span className="battle-stat-key battle-stat-key--hp">HP</span>
                  <div className="hp-bar-track">
                    <div
                      className="hp-bar-fill"
                      style={{
                        inlineSize: `${pHpPct}%`,
                        background: pHpPct < 25 ? '#f43f5e' : pHpPct < 55 ? '#f59e0b' : '#22c55e',
                      }}
                    />
                  </div>
                  <span className="battle-stat-val">
                    {pMon.hp}/{pMon.maxHp}
                  </span>
                </div>
                <div className="battle-stat-line">
                  <span className="battle-stat-key battle-stat-key--exp">EXP</span>
                  <div className="exp-bar-track">
                    <div className="exp-bar-fill" style={{ inlineSize: `${pXpPct}%` }} />
                  </div>
                  <span className="battle-stat-val battle-stat-val--exp">
                    {pXpCur}/{pXpNeed}
                  </span>
                </div>
                <div className="battle-roster-row" aria-label={`Your remaining Ritmons: ${pAliveCount} of ${playerTeam.length}`}>
                  <span className="battle-roster-label">TEAM</span>
                  <span className="battle-roster-orbs">
                    {playerTeam.map((c, idx) => (
                      <span
                        key={c.uid}
                        title={`${c.species.name} (${c.hp > 0 ? `${c.hp}/${c.maxHp} HP` : 'Fainted'})`}
                        className={`battle-roster-orb ${c.hp > 0 ? 'battle-roster-orb--alive' : 'battle-roster-orb--fainted'} ${idx === pIdx ? 'battle-roster-orb--active' : ''}`}
                      />
                    ))}
                  </span>
                  <span className="battle-roster-count">
                    {pAliveCount}/{playerTeam.length}
                  </span>
                </div>
              </div>
            </div>

            <div
              className={`battle-platform battle-platform--player ${hitShake === 'player' ? `shake-hit ${impactFx?.target === 'player' ? impactFx.hitClass : ''}` : ''} ${
                lungeActor?.actor === 'player'
                  ? lungeActor.style === 'swoop'
                    ? 'swoop-player'
                    : lungeActor.style === 'leap'
                      ? 'leap-player'
                      : lungeActor.style === 'combo'
                        ? 'combo-player'
                        : 'lunge-player'
                  : ''
              } ${castActor?.actor === 'player' ? 'cast-recoil-player' : ''}`}
            >
              {shieldDome?.actor === 'player' && (
                <div
                  key={shieldDome.id}
                  className="battle-shield-dome pixel-art"
                  style={{
                    backgroundImage: `url('/sprites/effects/battle_hit_fx.png')`,
                    backgroundPosition: '0px -176px',
                    backgroundSize: '704px 352px',
                  }}
                />
              )}
              {castActor?.actor === 'player' && (
                <div
                  className={`cast-charge-aura ${castActor.isApex ? 'cast-charge-aura--apex' : ''}`}
                  style={{ borderColor: castActor.color, boxShadow: `0 0 32px ${castActor.color}` }}
                />
              )}

              {/* Ground contact shadow under player's Ritmon */}
              <div
                className={`battle-mon-shadow ${isFlyingSpecies(pMon.species) ? 'battle-mon-shadow--fly' : ''}`}
                aria-hidden="true"
              />

              {/* Partner Ritmon steps directly onto the battlefield facing RIGHT toward opponent! */}
              <img
                src={resolveBattleSpriteSrc('player', pMon)}
                alt={pMon.species.name}
                width={pMon.isUpgraded ? 186 : 158}
                height={pMon.isUpgraded ? 186 : 158}
                className={`pixel-art battle-mon-img ${
                  isFlyingSpecies(pMon.species)
                    ? isLeftFacingSource(pMon.species)
                      ? 'battle-mon-fly-flip'
                      : 'battle-mon-fly'
                    : isLeftFacingSource(pMon.species)
                      ? 'battle-mon-idle-flip'
                      : 'battle-mon-idle'
                } ${sendoutStage === 'enter' ? 'sendout-mon-pop' : ''} ${
                  pMon.isUpgraded ? 'battle-mon-upgraded' : ''
                }`}
              />

              {activeVfx?.target === 'player' && (
                <>
                  <div className="vfx-shockwave" style={{ borderColor: activeVfx.color }} />
                  <div
                    className={`vfx-burst pixel-art ${activeVfx.isPower ? 'vfx-burst--mega' : ''}`}
                    style={{
                      backgroundImage: `url('${vfxSheetUrl(activeVfx.sheetNum)}')`,
                      backgroundPosition: `${-activeVfx.col * (activeVfx.isPower ? 160 : 128)}px ${-activeVfx.row * (activeVfx.isPower ? 160 : 128)}px`,
                      backgroundSize: activeVfx.isPower ? '640px 640px' : '512px 512px',
                    }}
                  />
                </>
              )}
              {impactFx?.target === 'player' && (
                <div key={impactFx.id} className="battle-impact-layer" aria-hidden="true">
                  <div
                    className={`battle-hit-sprite pixel-art ${impactFx.isApex ? 'battle-hit-sprite--apex' : ''}`}
                    style={{
                      backgroundImage: `url('/sprites/effects/battle_hit_fx.png')`,
                      backgroundPosition: `${-impactFx.hitCol * 168}px ${-impactFx.hitRow * 168}px`,
                      backgroundSize: '672px 336px',
                      filter: `drop-shadow(0 0 18px ${impactFx.color})`,
                    }}
                  />
                  {impactFx.style === 'slash' && (
                    <div className="battle-fx-xslash" style={{ color: impactFx.color }} />
                  )}
                  <div className="battle-particles">
                    {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                      <span
                        key={deg}
                        className="battle-particle-spark"
                        style={{
                          ['--p-angle' as string]: `${deg}deg`,
                          background: impactFx.color,
                          boxShadow: `0 0 10px ${impactFx.color}`,
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
              {dmgPopup?.target === 'player' && (
                <span
                  key={dmgPopup.id}
                  className={`dmg-popup ${dmgPopup.superEff ? 'dmg-popup--super' : ''} ${dmgPopup.isHeal ? 'dmg-popup--heal' : ''}`}
                >
                  {dmgPopup.text}
                </span>
              )}
            </div>
          </div>

          {/* RIGHT: Opponent's OWN Ritmon + Opponent's OWN Name/HP Card */}
          <div className="battle-fighter battle-fighter--enemy">
            <div className="battle-status-card battle-status-card--enemy">
              <div className="battle-status-row">
                <span className="battle-owner-tag battle-owner-tag--enemy">
                  {request.kind === 'wild' ? 'WILD' : 'FOE'}
                </span>
                <strong className="rpg-pixel-font" style={{ flex: 1, marginInlineStart: '0.35rem' }}>
                  {eMon.isUpgraded ? '★ ' : ''}
                  {eMon.species.name}
                </strong>
                {eMon.status && (
                  <span
                    className="battle-status-badge"
                    style={{ color: STATUS_META[eMon.status].color, background: STATUS_META[eMon.status].bg }}
                  >
                    {STATUS_META[eMon.status].badge}
                  </span>
                )}
                <span className="level-badge">LV.{eMon.level}</span>
              </div>
              <div className="battle-stat-rows">
                <div className="battle-stat-line">
                  <span className="battle-stat-key battle-stat-key--hp">HP</span>
                  <div className="hp-bar-track">
                    <div
                      className="hp-bar-fill"
                      style={{
                        inlineSize: `${eHpPct}%`,
                        background: eHpPct < 25 ? '#f43f5e' : eHpPct < 55 ? '#f59e0b' : '#22c55e',
                      }}
                    />
                  </div>
                  <span className="battle-stat-val">
                    {eMon.hp}/{eMon.maxHp}
                  </span>
                </div>
                <div className="battle-roster-row" aria-label={`Opponent remaining Ritmons: ${eAliveCount} of ${enemyTeam.length}`}>
                  <span className="battle-roster-label">RITMONS</span>
                  <span className="battle-roster-orbs">
                    {enemyTeam.map((c, idx) => (
                      <span
                        key={c.uid}
                        title={c.hp > 0 ? 'Active / Ready' : 'Fainted'}
                        className={`battle-roster-orb battle-roster-orb--enemy ${c.hp > 0 ? 'battle-roster-orb--alive' : 'battle-roster-orb--fainted'} ${idx === eIdx ? 'battle-roster-orb--active' : ''}`}
                      />
                    ))}
                  </span>
                  <span className="battle-roster-count">
                    {eAliveCount}/{enemyTeam.length}
                  </span>
                </div>
              </div>
            </div>

            <div
              className={`battle-platform battle-platform--enemy ${hitShake === 'enemy' ? `shake-hit ${impactFx?.target === 'enemy' ? impactFx.hitClass : ''}` : ''} ${
                lungeActor?.actor === 'enemy'
                  ? lungeActor.style === 'swoop'
                    ? 'swoop-enemy'
                    : lungeActor.style === 'leap'
                      ? 'leap-enemy'
                      : lungeActor.style === 'combo'
                        ? 'combo-enemy'
                        : 'lunge-enemy'
                  : ''
              } ${castActor?.actor === 'enemy' ? 'cast-recoil-enemy' : ''}`}
            >
              {shieldDome?.actor === 'enemy' && (
                <div
                  key={shieldDome.id}
                  className="battle-shield-dome pixel-art"
                  style={{
                    backgroundImage: `url('/sprites/effects/battle_hit_fx.png')`,
                    backgroundPosition: '0px -176px',
                    backgroundSize: '704px 352px',
                  }}
                />
              )}
              {castActor?.actor === 'enemy' && (
                <div
                  className={`cast-charge-aura ${castActor.isApex ? 'cast-charge-aura--apex' : ''}`}
                  style={{ borderColor: castActor.color, boxShadow: `0 0 32px ${castActor.color}` }}
                />
              )}
              {/* Ground contact shadow under enemy's Ritmon */}
              <div
                className={`battle-mon-shadow ${isFlyingSpecies(eMon.species) ? 'battle-mon-shadow--fly' : ''}`}
                aria-hidden="true"
              />
              {/* Opponent Ritmon faces LEFT directly toward player's Ritmon! */}
              <img
                src={resolveBattleSpriteSrc('enemy', eMon)}
                alt={eMon.species.name}
                width={eMon.isUpgraded ? 182 : 154}
                height={eMon.isUpgraded ? 182 : 154}
                className={`pixel-art battle-mon-img ${
                  isFlyingSpecies(eMon.species)
                    ? isLeftFacingSource(eMon.species)
                      ? 'battle-mon-fly'
                      : 'battle-mon-fly-flip'
                    : isLeftFacingSource(eMon.species)
                      ? 'battle-mon-idle'
                      : 'battle-mon-idle-flip'
                } ${eMon.isUpgraded ? 'battle-mon-upgraded' : ''}`}
                style={{ opacity: eMon.hp <= 0 ? 0.45 : 1 }}
              />
              {activeVfx?.target === 'enemy' && (
                <>
                  <div className="vfx-shockwave" style={{ borderColor: activeVfx.color }} />
                  <div
                    className={`vfx-burst pixel-art ${activeVfx.isPower ? 'vfx-burst--mega' : ''}`}
                    style={{
                      backgroundImage: `url('${vfxSheetUrl(activeVfx.sheetNum)}')`,
                      backgroundPosition: `${-activeVfx.col * (activeVfx.isPower ? 160 : 128)}px ${-activeVfx.row * (activeVfx.isPower ? 160 : 128)}px`,
                      backgroundSize: activeVfx.isPower ? '640px 640px' : '512px 512px',
                    }}
                  />
                </>
              )}
              {impactFx?.target === 'enemy' && (
                <div key={impactFx.id} className="battle-impact-layer" aria-hidden="true">
                  <div
                    className={`battle-hit-sprite pixel-art ${impactFx.isApex ? 'battle-hit-sprite--apex' : ''}`}
                    style={{
                      backgroundImage: `url('/sprites/effects/battle_hit_fx.png')`,
                      backgroundPosition: `${-impactFx.hitCol * 168}px ${-impactFx.hitRow * 168}px`,
                      backgroundSize: '672px 336px',
                      filter: `drop-shadow(0 0 18px ${impactFx.color})`,
                    }}
                  />
                  {impactFx.style === 'slash' && (
                    <div className="battle-fx-xslash" style={{ color: impactFx.color }} />
                  )}
                  <div className="battle-particles">
                    {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                      <span
                        key={deg}
                        className="battle-particle-spark"
                        style={{
                          ['--p-angle' as string]: `${deg}deg`,
                          background: impactFx.color,
                          boxShadow: `0 0 10px ${impactFx.color}`,
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
              {dmgPopup?.target === 'enemy' && (
                <span
                  key={dmgPopup.id}
                  className={`dmg-popup ${dmgPopup.superEff ? 'dmg-popup--super' : ''}`}
                >
                  {dmgPopup.text}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Command Deck (Clean — battle-log text strip removed for pro RPG look!) */}
      <div className="battle-deck">

        {recruitPrompt ? (
          <div className="recruit-choice-bar">
            <div className="recruit-choice-info">
              <img
                src={`/${recruitPrompt.enemy.species.overworldSprite.replace(/^public\//, '')}`}
                alt={recruitPrompt.enemy.species.name}
                width={52}
                height={52}
                className="pixel-art"
              />
              <div>
                <div className="rpg-pixel-font" style={{ color: '#fde047', fontSize: '0.96rem' }}>
                  WILD {recruitPrompt.enemy.species.name.toUpperCase()} DEFEATED!
                </div>
                <div style={{ fontSize: '0.84rem', color: '#cbd5e1' }}>
                  Recruit <strong>{recruitPrompt.enemy.species.name}</strong> (Lv.{recruitPrompt.enemy.level}) as your Pet
                  Ritmon?
                </div>
              </div>
            </div>
            <div className="recruit-choice-actions">
              <button
                type="button"
                className="rpg-action-btn rpg-action-btn--accept"
                onClick={() =>
                  finalizeVictory(recruitPrompt.finalTeam, {
                    speciesId: recruitPrompt.enemy.species.id,
                    level: recruitPrompt.enemy.level,
                    currentHp: Math.max(1, Math.round(recruitPrompt.enemy.maxHp * 0.5)),
                  })
                }
              >
                🐾 Make Pet (Recruit)
              </button>
              <button
                type="button"
                className="rpg-action-btn rpg-action-btn--neutral"
                onClick={() => finalizeVictory(recruitPrompt.finalTeam)}
              >
                ✖ Don&apos;t Recruit (Leave Wild)
              </button>
            </div>
          </div>
        ) : ended ? (
          <div className="battle-end-summary">
            <div className="battle-end-head">
              <strong className="rpg-pixel-font" style={{ color: ended.outcome === 'lose' ? '#fda4af' : '#fde047' }}>
                {ended.outcome === 'lose'
                  ? '✖ DEFEATED — NO EXP GAINED'
                  : ended.outcome === 'captured'
                    ? '🐾 VICTORY & RITMON RECRUITED!'
                    : '🏆 VICTORY REWARDS & EXP!'}
              </strong>
              {ended.outcome !== 'lose' && (
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span className="coin-pill">🪙 +{ended.coinsGained} Coins</span>
                  <span className="type-chip" style={{ color: '#7dd3fc' }}>
                    ⭐ +{ended.playerXpGained} Trainer XP
                  </span>
                </div>
              )}
            </div>

            {ended.outcome !== 'lose' && (
              <div className="battle-end-xp-grid">
                {playerTeam.map((c) => {
                  const inst = save.collection.find((x) => x.instanceId === c.uid);
                  const gained = ended.ritmonXpByInstance?.[c.uid] ?? 0;
                  const baseLv = inst?.level ?? c.level;
                  const baseXp = inst?.xp ?? 0;
                  let simLv = baseLv;
                  let simXp = baseXp + gained;
                  while (simXp >= xpNeededForLevel(simLv)) {
                    simXp -= xpNeededForLevel(simLv);
                    simLv++;
                  }
                  const need = xpNeededForLevel(simLv);
                  const pct = Math.min(100, Math.round((simXp / Math.max(1, need)) * 100));
                  const leveled = simLv > baseLv;
                  return (
                    <div key={c.uid} className={`battle-xp-card ${gained > 0 ? 'has-xp' : ''}`}>
                      <img
                        src={`/${c.species.overworldSprite.replace(/^public\//, '')}`}
                        alt={c.species.name}
                        width={32}
                        height={32}
                        className="pixel-art"
                      />
                      <div style={{ flex: 1, minInlineSize: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem' }}>
                          <strong>
                            {c.species.name} <span className="level-badge">LV.{simLv}</span>
                          </strong>
                          <span style={{ color: gained > 0 ? '#fde047' : '#94a3b8', fontWeight: 800 }}>
                            {gained > 0 ? `+${gained} EXP` : '0 EXP'}
                            {leveled ? ' ★ UP!' : ''}
                          </span>
                        </div>
                        <div className="exp-bar-track" style={{ marginTop: '0.2rem' }}>
                          <div className="exp-bar-fill" style={{ inlineSize: `${pct}%` }} />
                        </div>
                        <div className="hud-sub" style={{ fontSize: '0.62rem' }}>
                          EXP {simXp}/{need}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="battle-end-bar" style={{ padding: '0.25rem 0 0' }}>
              <button
                type="button"
                className="stumble-play-btn"
                onClick={() => {
                  soundFx.playUiConfirm();
                  onFinish(ended);
                }}
              >
                Continue Adventure ▶
              </button>
            </div>
          </div>
        ) : (
          <div className="battle-controls">
            {isLivePvp && (pvpWaiting || livePvpView?.waitingForOpponent) && (
              <div className="pvp-wait-banner">
                ⏳ Move locked in! Waiting for <strong>{request.opponentName}</strong>...
              </div>
            )}
            <div className="battle-tabs">
              <button type="button" className="rpg-btn" aria-pressed={panel === 'moves'} onClick={() => setPanel('moves')}>
                ⚔ FIGHT
              </button>
              <button
                type="button"
                className="rpg-btn"
                aria-pressed={panel === 'bag'}
                disabled={!allowItems}
                style={{ opacity: allowItems ? 1 : 0.45 }}
                onClick={() => {
                  if (!allowItems) {
                    soundFx.playHit(false);
                    return;
                  }
                  setPanel('bag');
                }}
              >
                <img src="/sprites/icons/bag.png" alt="" width={20} height={20} className="pixel-art" />
                {allowItems ? 'BAG' : '🚫 NO ITEMS'}
              </button>
              <button type="button" className="rpg-btn" aria-pressed={panel === 'team'} onClick={() => setPanel('team')}>
                <img src="/sprites/icons/rit_orb.png" alt="" width={20} height={20} className="pixel-art" />
                TEAM ({playerTeam.filter((c) => c.hp > 0).length}/{playerTeam.length})
              </button>
              <button
                type="button"
                className="rpg-btn rpg-btn--danger"
                disabled={busy}
                style={{ opacity: request.canRun ? 1 : 0.6 }}
                onClick={handleRun}
              >
                {request.canRun ? '🏃 RUN' : '🔒 NO RUN'}
              </button>
            </div>

            {panel === 'moves' && (
              <div className="battle-move-grid">
                {pMoves.map((mv) => (
                  <button
                    key={mv.id}
                    type="button"
                    className="battle-move-btn"
                    disabled={busy || pvpWaiting}
                    onClick={() => handleMove(mv)}
                  >
                    <div className="move-row-top">
                      <strong>{mv.name}</strong>
                      <span className="type-chip">{mv.type}</span>
                    </div>
                    <div className="move-row-meta">
                      <span>{mv.category === 'physical' ? '⚡ RUSH HIT' : mv.category === 'special' ? '🔥 POWER BLAST' : '✨ BUFF'}</span>
                      <span>PWR {mv.power || 'BUFF'}</span>
                      <span>ACC {mv.accuracy}%</span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {panel === 'bag' && (
              <div className="battle-move-grid">
                {items
                  .filter((it) => it.category === 'heal' || it.category === 'capture')
                  .map((it) => {
                  const qty = save.inventory[it.id] ?? 0;
                  const disabled = busy || qty <= 0 || (it.category === 'capture' && !request.canCapture);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      className="battle-move-btn"
                      disabled={disabled}
                      onClick={() => handleUseItem(it)}
                    >
                      <div className="move-row-top">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                          <img src={it.icon} alt="" width={26} height={26} className="pixel-art" />
                          <strong>{it.name}</strong>
                        </span>
                        <span className="panel-badge">x{qty}</span>
                      </div>
                      <div className="move-row-meta">
                        <span>{it.healAmount ? `Restores +${it.healAmount} HP` : 'Recruit Wild Ritmon'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {panel === 'team' && (
              <div className="battle-move-grid">
                {playerTeam.map((c, idx) => (
                  <button
                    key={c.uid}
                    type="button"
                    className="battle-move-btn"
                    disabled={busy || idx === pIdx || c.hp <= 0}
                    onClick={() => handleSwitch(idx)}
                  >
                    <div className="move-row-top">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                        <img
                          src={`/${c.species.overworldSprite.replace(/^public\//, '')}`}
                          alt=""
                          width={26}
                          height={26}
                          className="pixel-art"
                        />
                        <strong>
                          {c.species.name} (Lv.{c.level})
                        </strong>
                      </span>
                      <span className="panel-badge">{idx === pIdx ? 'ACTIVE' : c.hp <= 0 ? 'FAINTED' : 'SWITCH'}</span>
                    </div>
                    <div className="move-row-meta">
                      <span>
                        HP {c.hp}/{c.maxHp}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
