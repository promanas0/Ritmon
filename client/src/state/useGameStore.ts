import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthUser,
  AxeQuestStatus,
  BattleResult,
  CharacterOutfit,
  FishQuestStatus,
  ForestHuntQuestStatus,
  GhostEscortQuestStatus,
  HoneyQuestStatus,
  HudSettings,
  ItemDef,
  JungleBoyQuestStatus,
  KingdomBossQuestStatus,
  LostGirlQuestStatus,
  MountainBrotherQuestStatus,
  MoveDef,
  PendingEvolution,
  PendingMoveLearn,
  PlayerSave,
  RitmonSpecies,
  RopeQuestStatus,
  TorchQuestStatus,
  TypeChart,
  VfxSheetMeta,
  WorldChestReward,
} from '../types/game';
import {
  applyRitmonXp,
  calcStatsForLevel,
  createOwnedRitmon,
  playerXpNeededForLevel,
} from '../game/battle/ritmonMath';
import { apiUrl } from '../config/api';

const TOKEN_KEY = 'ritmon_auth_token_v1';
const SESSION_CACHE_KEY = 'ritmon_session_cache_v1';

function readCachedSession(): { user: AuthUser; save: PlayerSave } | null {
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { user?: AuthUser; save?: Partial<PlayerSave> };
    if (!parsed?.user?.id) return null;
    return { user: parsed.user, save: normalizeSave(parsed.save) };
  } catch {
    return null;
  }
}

function writeCachedSession(user: AuthUser, save: PlayerSave): void {
  try {
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify({ user, save }));
  } catch {
    // ignore storage quota errors
  }
}

export const DEFAULT_OUTFITS: CharacterOutfit[] = [
  {
    id: 'dlicom_blue',
    name: 'Dlicom Blue',
    color: 'blue',
    accentHex: '#38bdf8',
    tagline: 'Calm explorer suit tuned for rivers, caves, and coastal routes.',
    role: 'playable_hero',
    spriteSheet: '/sprites/characters/dlicom_blue.png',
    portrait: '/sprites/characters/portraits/dlicom_blue_portrait.png',
    fullArt: '/sprites/characters/portraits/dlicom_blue_full.png',
  },
  {
    id: 'dlicom_green',
    name: 'Dlicom Green',
    color: 'green',
    accentHex: '#4ade80',
    tagline: 'Forest ranger armor built for Green Valley and Mystic Jungle trails.',
    role: 'playable_hero',
    spriteSheet: '/sprites/characters/dlicom_green.png',
    portrait: '/sprites/characters/portraits/dlicom_green_portrait.png',
    fullArt: '/sprites/characters/portraits/dlicom_green_full.png',
  },
  {
    id: 'dlicom_purple',
    name: 'Dlicom Purple',
    color: 'purple',
    accentHex: '#c084fc',
    tagline: 'Ancient ruin seeker cloak forged for deep caverns and lost temples.',
    role: 'playable_hero',
    spriteSheet: '/sprites/characters/dlicom_purple.png',
    portrait: '/sprites/characters/portraits/dlicom_purple_portrait.png',
    fullArt: '/sprites/characters/portraits/dlicom_purple_full.png',
  },
  {
    id: 'dlicom_orange',
    name: 'Dlicom Orange',
    color: 'orange',
    accentHex: '#fb923c',
    tagline: 'Blazing vanguard cape made for mountain passes and arena battles.',
    role: 'playable_hero',
    spriteSheet: '/sprites/characters/dlicom_orange.png',
    portrait: '/sprites/characters/portraits/dlicom_orange_portrait.png',
    fullArt: '/sprites/characters/portraits/dlicom_orange_full.png',
  },
  {
    id: 'hero_ninja',
    name: 'Shadow Ninja',
    color: 'crimson',
    accentHex: '#f43f5e',
    tagline: 'Silent midnight shinobi with a flowing crimson scarf and glowing cyan eyes.',
    role: 'playable_hero',
    spriteSheet: '/sprites/characters/hero_ninja.png',
    portrait: '/sprites/characters/portraits/hero_ninja_portrait.png',
    fullArt: '/sprites/characters/portraits/hero_ninja_full.png',
  },
  {
    id: 'hero_knight',
    name: 'Flame Knight',
    color: 'gold',
    accentHex: '#f59e0b',
    tagline: 'Dragon-crest crimson knight armored for fierce trainer & boss battles.',
    role: 'playable_hero',
    spriteSheet: '/sprites/characters/hero_knight.png',
    portrait: '/sprites/characters/portraits/hero_knight_portrait.png',
    fullArt: '/sprites/characters/portraits/hero_knight_full.png',
  },
  {
    id: 'hero_cyber',
    name: 'Cyber Ranger',
    color: 'cyan',
    accentHex: '#22d3ee',
    tagline: 'Futuristic neon-visor scout equipped for high-speed Ritmon exploration.',
    role: 'playable_hero',
    spriteSheet: '/sprites/characters/hero_cyber.png',
    portrait: '/sprites/characters/portraits/hero_cyber_portrait.png',
    fullArt: '/sprites/characters/portraits/hero_cyber_full.png',
  },
  {
    id: 'hero_mage',
    name: 'Emerald Mage',
    color: 'emerald',
    accentHex: '#10b981',
    tagline: 'Ancient forest mystic wearing a star-buckled hat and emerald spell cloak.',
    role: 'playable_hero',
    spriteSheet: '/sprites/characters/hero_mage.png',
    portrait: '/sprites/characters/portraits/hero_mage_portrait.png',
    fullArt: '/sprites/characters/portraits/hero_mage_full.png',
  },
];

function createFallbackSave(): PlayerSave {
  return {
    playerCode: 'RTM-000000',
    displayName: 'Adventurer',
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
    kingdomBossQuest: 'not_started',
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
    partnerHidden: false,
    hud: {
      showMinimap: true,
      showControlsHint: true,
      showCoordinates: true,
      compactMode: false,
    },
  };
}

function normalizeSave(raw?: Partial<PlayerSave>): PlayerSave {
  const base = createFallbackSave();
  if (!raw) return base;
  const col = Array.isArray(raw.collection) ? raw.collection : base.collection;
  const team = Array.isArray(raw.activeTeamIds) ? raw.activeTeamIds.slice(0, 3) : base.activeTeamIds;
  const starterChosen = raw.starterChosen !== undefined ? Boolean(raw.starterChosen) : col.length > 0;
  // NEVER let a saved open-world account stay stuck on a temporary Battle Arena map!
  const rawMap = typeof raw.currentMap === 'string' ? raw.currentMap : base.currentMap;
  const stuckInArena = rawMap.startsWith('arena_');
  const safeMap = stuckInArena ? (starterChosen ? 'pehla' : 'pehla_lab') : rawMap;
  const safeRegion = stuckInArena ? 'Green Valley' : (raw.regionName || base.regionName);
  const safePosX = stuckInArena ? (starterChosen ? 32 * 32 + 16 : 7 * 32 + 16) : (typeof raw.posX === 'number' ? raw.posX : base.posX);
  const safePosY = stuckInArena ? (starterChosen ? 21 * 32 + 16 : 7 * 32 + 16) : (typeof raw.posY === 'number' ? raw.posY : base.posY);
  return {
    ...base,
    ...raw,
    currentMap: safeMap,
    regionName: safeRegion,
    posX: safePosX,
    posY: safePosY,
    coins: typeof raw.coins === 'number' ? raw.coins : base.coins,
    starterChosen,
    firstRivalDefeated: Boolean(raw.firstRivalDefeated),
    lostGirlQuest: raw.lostGirlQuest ?? 'not_started',
    honeyQuest: raw.honeyQuest ?? 'not_started',
    forestHuntQuest: raw.forestHuntQuest ?? 'not_started',
    forestHuntCount: typeof raw.forestHuntCount === 'number' ? raw.forestHuntCount : 0,
    mountainBrotherQuest: raw.mountainBrotherQuest ?? 'not_started',
    caveTreasureClaimed: Boolean(raw.caveTreasureClaimed),
    axeQuest: raw.axeQuest ?? 'not_started',
    ropeQuest: raw.ropeQuest ?? 'not_started',
    torchQuest: raw.torchQuest ?? 'not_started',
    hasTorch: Boolean(raw.hasTorch || raw.torchQuest === 'completed' || (raw.inventory?.cave_torch ?? 0) > 0),
    portalVillage1Unlocked: Boolean(raw.portalVillage1Unlocked),
    claimedChests: Array.isArray(raw.claimedChests) ? raw.claimedChests : [],
    ghostEscortQuest: raw.ghostEscortQuest ?? 'not_started',
    fishQuest: raw.fishQuest ?? 'not_started',
    fishCaughtCount: typeof raw.fishCaughtCount === 'number' ? raw.fishCaughtCount : 0,
    jungleBoyQuest: raw.jungleBoyQuest ?? 'not_started',
    kingdomBossQuest: raw.kingdomBossQuest ?? 'not_started',
    visitedMaps: (() => {
      const set = new Set<string>(['pehla']);
      if (Array.isArray(raw.visitedMaps)) {
        for (const m of raw.visitedMaps) if (typeof m === 'string' && m) set.add(m);
      }
      if (safeMap && !safeMap.startsWith('arena_')) {
        const parent = safeMap.match(/^(pehla\d*)_/)?.[1] ?? safeMap;
        set.add(parent);
      }
      return Array.from(set);
    })(),
    defeatedTrainers: Array.isArray(raw.defeatedTrainers) ? raw.defeatedTrainers : [],
    inventory: { ...base.inventory, ...(raw.inventory ?? {}) },
    hud: { ...base.hud, ...(raw.hud ?? {}) },
    collection: col,
    activeTeamIds: team,
    partnerHidden: Boolean(raw.partnerHidden),
    discoveredAreas: raw.discoveredAreas?.length ? raw.discoveredAreas : base.discoveredAreas,
  };
}

export function useGameStore() {
  const initialToken = localStorage.getItem(TOKEN_KEY);
  const initialCached = initialToken ? readCachedSession() : null;
  const [token, setToken] = useState<string | null>(initialToken);
  const [user, setUser] = useState<AuthUser | null>(initialCached?.user ?? null);
  const [authChecked, setAuthChecked] = useState<boolean>(Boolean(initialCached));
  const [save, setSave] = useState<PlayerSave>(() => initialCached?.save ?? createFallbackSave());
  const [ritmons, setRitmons] = useState<RitmonSpecies[]>([]);
  const [moves, setMoves] = useState<MoveDef[]>([]);
  const [typeChart, setTypeChart] = useState<TypeChart>({});
  const [vfxSheet, setVfxSheet] = useState<VfxSheetMeta | null>(null);
  const [items, setItems] = useState<ItemDef[]>([]);
  const [pendingMoveLearns, setPendingMoveLearns] = useState<PendingMoveLearn[]>([]);
  const [pendingEvolutions, setPendingEvolutions] = useState<PendingEvolution[]>([]);
  const saveTimerRef = useRef<number | undefined>(undefined);
  const pendingSaveRef = useRef<PlayerSave | null>(null);
  const pendingUrgentRef = useRef(false);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const userRef = useRef(user);
  userRef.current = user;

  // Permanent Login Session: stay logged in forever until explicit Logout!
  // Never wipes localStorage token on Render cold-start, 502/503, or temporary network drops!
  useEffect(() => {
    let active = true;
    const savedToken = localStorage.getItem(TOKEN_KEY);
    if (!savedToken) {
      setAuthChecked(true);
      return;
    }

    const verifySession = async (attempt: number) => {
      try {
        const res = await fetch(apiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        if (!active) return;

        if (res.ok) {
          const data = (await res.json()) as { user: AuthUser; save: Partial<PlayerSave> };
          if (!active) return;
          const norm = normalizeSave(data.save);
          setUser(data.user);
          setSave(norm);
          setToken(savedToken);
          setAuthChecked(true);
          writeCachedSession(data.user, norm);
          return;
        }

        // ONLY clear session if server explicitly rejects token (401) or account was banned (403)!
        if (res.status === 401 || res.status === 403) {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(SESSION_CACHE_KEY);
          setToken(null);
          setUser(null);
          setAuthChecked(true);
          return;
        }

        // 502/503/504 (Render cold start waking up): keep cached session & retry silently!
        if (attempt < 5) {
          window.setTimeout(() => void verifySession(attempt + 1), 3500);
        } else {
          setAuthChecked(true);
        }
      } catch {
        // Offline / Render spinning up: NEVER log user out — keep cached session & retry!
        if (!active) return;
        if (attempt < 5) {
          window.setTimeout(() => void verifySession(attempt + 1), 3500);
        } else {
          setAuthChecked(true);
        }
      }
    };

    void verifySession(0);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/data/ritmons.json').then((r) => r.json()),
      fetch('/data/moves.json').then((r) => r.json()),
      fetch('/data/items.json').then((r) => r.json()),
    ])
      .then(
        ([rJson, mJson, iJson]: [
          { ritmons: RitmonSpecies[] },
          { moves: MoveDef[]; typeChart: TypeChart; vfxSheet: VfxSheetMeta },
          { items: ItemDef[] },
        ]) => {
          if (!active) return;
          setRitmons(rJson.ritmons ?? []);
          setMoves(mJson.moves ?? []);
          setTypeChart(mJson.typeChart ?? {});
          setVfxSheet(mJson.vfxSheet ?? null);
          setItems(iJson.items ?? []);
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const flushPendingSaveNow = useCallback((useKeepalive = false) => {
    const tk = tokenRef.current;
    const payload = pendingSaveRef.current;
    if (!tk || !payload) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = undefined;
    }
    pendingSaveRef.current = null;
    pendingUrgentRef.current = false;
    fetch(apiUrl('/api/profile/save'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
      body: JSON.stringify({ save: payload }),
      keepalive: useKeepalive,
    }).catch(() => {});
  }, []);

  // Zero-loss guarantee: if player buys a potion/item or walks and closes/backgrounds the app 0.5s later, flush immediately!
  useEffect(() => {
    const onHide = () => flushPendingSaveNow(true);
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushPendingSaveNow(true);
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [flushPendingSaveNow]);

  /**
   * Smart Two-Speed Cloud Save:
   * - Critical actions (Buy potion, use item, battle, quest, chest, team, moves, map change): 300ms INSTANT save!
   * - Passive walking tile coordinates on the same map: gentle 12s batch (cuts DB writes by 80% for 50+ players!),
   *   AND still flushed immediately via keepalive:true if player backs out or switches apps!
   */
  const persistToServer = useCallback(
    (nextSave: PlayerSave, delayMs = 300) => {
      const tk = tokenRef.current;
      if (!tk) return;
      pendingSaveRef.current = nextSave;
      const isUrgent = delayMs <= 500;
      // Never let a lazy 12s walking ping push back an already-queued 300ms urgent save (like a Potion purchase!)
      if (!isUrgent && pendingUrgentRef.current && saveTimerRef.current) {
        return;
      }
      if (isUrgent) pendingUrgentRef.current = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        flushPendingSaveNow(false);
      }, delayMs);
    },
    [flushPendingSaveNow]
  );

  const applyRemoteSaveSync = useCallback((rawSave: Partial<PlayerSave>) => {
    const norm = normalizeSave(rawSave);
    setSave(norm);
    if (userRef.current) writeCachedSession(userRef.current, norm);
  }, []);

  const updateSave = useCallback(
    (updater: (prev: PlayerSave) => PlayerSave, delayMs = 300) => {
      setSave((prev) => {
        const next = updater(prev);
        if (userRef.current) writeCachedSession(userRef.current, next);
        persistToServer(next, delayMs);
        return next;
      });
    },
    [persistToServer]
  );

  const authSubmit = useCallback(
    async (mode: 'login' | 'register', username: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(apiUrl(`/api/auth/${mode}`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = (await res.json()) as {
          token?: string;
          user?: AuthUser;
          save?: Partial<PlayerSave>;
          error?: string;
        };
        if (!res.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Authentication failed.' };
        }
        const norm = normalizeSave(data.save);
        localStorage.setItem(TOKEN_KEY, data.token);
        writeCachedSession(data.user, norm);
        setToken(data.token);
        setUser(data.user);
        setSave(norm);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Cannot reach RITMON server (port 4000).' };
      }
    },
    []
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(SESSION_CACHE_KEY);
    setToken(null);
    setUser(null);
    setSave(createFallbackSave());
  }, []);

  const setOutfit = useCallback((outfitId: string) => {
    updateSave((prev) => ({ ...prev, outfitId }));
  }, [updateSave]);

  const setDisplayName = useCallback((displayName: string) => {
    const cleaned = displayName.trim().slice(0, 18) || 'Adventurer';
    updateSave((prev) => ({ ...prev, displayName: cleaned }));
  }, [updateSave]);

  const setProfileAvatar = useCallback((profileAvatar: string) => {
    updateSave((prev) => ({ ...prev, profileAvatar }));
  }, [updateSave]);

  const chooseStarter = useCallback(
    (speciesId: string) => {
      const sp = ritmons.find((r) => r.id === speciesId);
      if (!sp) return;
      const starter = createOwnedRitmon(sp, 5);
      updateSave((prev) => ({
        ...prev,
        starterChosen: true,
        collection: [starter, ...prev.collection],
        activeTeamIds: [starter.instanceId, ...prev.activeTeamIds].slice(0, 3),
      }));
    },
    [ritmons, updateSave]
  );

  const toggleActiveTeam = useCallback((instanceId: string) => {
    updateSave((prev) => {
      const exists = prev.activeTeamIds.includes(instanceId);
      if (exists) {
        if (prev.activeTeamIds.length <= 1) return prev;
        return { ...prev, activeTeamIds: prev.activeTeamIds.filter((id) => id !== instanceId) };
      }
      if (prev.activeTeamIds.length >= 3) return prev;
      return { ...prev, activeTeamIds: [...prev.activeTeamIds, instanceId] };
    });
  }, [updateSave]);

  const reorderActiveTeam = useCallback(
    (orderedIds: string[]) => {
      updateSave((prev) => {
        const validSet = new Set(prev.activeTeamIds);
        const cleaned = orderedIds.filter((id) => validSet.has(id));
        for (const id of prev.activeTeamIds) {
          if (!cleaned.includes(id)) cleaned.push(id);
        }
        return { ...prev, activeTeamIds: cleaned.slice(0, 3) };
      });
    },
    [updateSave]
  );

  const buyItem = useCallback(
    (itemId: string): { ok: boolean; message: string } => {
      const item = items.find((i) => i.id === itemId);
      if (!item) return { ok: false, message: 'Item not found.' };
      let ok = false;
      updateSave((prev) => {
        if (prev.coins < item.price) return prev;
        ok = true;
        return {
          ...prev,
          coins: prev.coins - item.price,
          inventory: { ...prev.inventory, [itemId]: (prev.inventory[itemId] ?? 0) + 1 },
        };
      });
      return ok ? { ok: true, message: `Bought 1 ${item.name}!` } : { ok: false, message: 'Not enough coins!' };
    },
    [items, updateSave]
  );

  const consumeInventoryItem = useCallback(
    (itemId: string) => {
      updateSave((prev) => {
        const cur = prev.inventory[itemId] ?? 0;
        if (cur <= 0) return prev;
        return { ...prev, inventory: { ...prev.inventory, [itemId]: cur - 1 } };
      });
    },
    [updateSave]
  );

  const useHealItemOutOfBattle = useCallback(
    (itemId: string, instanceId: string): boolean => {
      const item = items.find((i) => i.id === itemId);
      if (!item || !item.healAmount) return false;
      let used = false;
      updateSave((prev) => {
        if ((prev.inventory[itemId] ?? 0) <= 0) return prev;
        const target = prev.collection.find((c) => c.instanceId === instanceId);
        if (!target || (target.currentHp >= target.maxHp && target.status !== 'poison')) return prev;
        used = true;
        return {
          ...prev,
          inventory: { ...prev.inventory, [itemId]: prev.inventory[itemId] - 1 },
          collection: prev.collection.map((c) =>
            c.instanceId === instanceId
              ? { ...c, currentHp: Math.min(c.maxHp, c.currentHp + item.healAmount!), status: null }
              : c
          ),
        };
      });
      return used;
    },
    [items, updateSave]
  );

  const useExpPotionOutOfBattle = useCallback(
    (itemId: string, instanceId: string): { ok: boolean; leveledUp: boolean; newLevel: number; xpAdded: number } => {
      const item = items.find((i) => i.id === itemId);
      if (!item || !item.xpAmount) return { ok: false, leveledUp: false, newLevel: 0, xpAdded: 0 };
      const spMap = new Map(ritmons.map((r) => [r.id, r]));
      let ok = false;
      let leveledUp = false;
      let newLevel = 0;
      const newlyQueuedLearns: PendingMoveLearn[] = [];
      const newlyQueuedEvos: PendingEvolution[] = [];

      updateSave((prev) => {
        if ((prev.inventory[itemId] ?? 0) <= 0) return prev;
        const target = prev.collection.find((c) => c.instanceId === instanceId);
        if (!target) return prev;
        ok = true;
        const prog = applyRitmonXp(target, item.xpAmount!, spMap);
        const hpDelta = Math.max(0, prog.updated.maxHp - target.maxHp);
        const updatedMon = {
          ...prog.updated,
          currentHp: Math.min(prog.updated.maxHp, target.currentHp + hpDelta),
        };
        leveledUp = updatedMon.level > target.level;
        newLevel = updatedMon.level;
        if (prog.pendingMoveLearns.length > 0) {
          newlyQueuedLearns.push(...prog.pendingMoveLearns);
        }
        if (prog.evolutionEvent) {
          newlyQueuedEvos.push(prog.evolutionEvent);
        }
        return {
          ...prev,
          inventory: { ...prev.inventory, [itemId]: prev.inventory[itemId] - 1 },
          collection: prev.collection.map((c) => (c.instanceId === instanceId ? updatedMon : c)),
        };
      });

      if (newlyQueuedLearns.length > 0) {
        setPendingMoveLearns((prev) => [...prev, ...newlyQueuedLearns]);
      }
      if (newlyQueuedEvos.length > 0) {
        setPendingEvolutions((prev) => [...prev, ...newlyQueuedEvos]);
      }
      return { ok, leveledUp, newLevel, xpAdded: item.xpAmount };
    },
    [items, ritmons, updateSave]
  );

  const claimCaveTreasure = useCallback((): boolean => {
    let claimed = false;
    updateSave((prev) => {
      if (prev.caveTreasureClaimed) return prev;
      claimed = true;
      return {
        ...prev,
        caveTreasureClaimed: true,
        inventory: {
          ...prev.inventory,
          exp_potion: (prev.inventory.exp_potion ?? 0) + 5,
          high_exp_potion: (prev.inventory.high_exp_potion ?? 0) + 5,
        },
      };
    });
    return claimed;
  }, [updateSave]);

  const healAllRitmons = useCallback(() => {
    const spMap = new Map(ritmons.map((r) => [r.id, r]));
    updateSave((prev) => ({
      ...prev,
      collection: prev.collection.map((c) => {
        const sp = spMap.get(c.speciesId);
        const maxHp = sp ? calcStatsForLevel(sp, c.level, Boolean(c.isUpgraded || c.level >= 50)).maxHp : c.maxHp;
        return { ...c, maxHp, currentHp: maxHp, status: null };
      }),
    }));
  }, [ritmons, updateSave]);

  const replaceRitmonMove = useCallback(
    (instanceId: string, slotIndex: number, newMoveId: string) => {
      updateSave((prev) => ({
        ...prev,
        collection: prev.collection.map((c) => {
          if (c.instanceId !== instanceId) return c;
          const nextMoves = [...(c.learnedMoves ?? [])];
          if (slotIndex >= 0 && slotIndex < 4) {
            nextMoves[slotIndex] = newMoveId;
          }
          return { ...c, learnedMoves: nextMoves.slice(0, 4) };
        }),
      }));
      setPendingMoveLearns((prev) => prev.slice(1));
    },
    [updateSave]
  );

  /** Equip / unequip any unlocked move from a Ritmon's 7-move learnset into its 4 active battle slots! */
  const toggleRitmonMove = useCallback(
    (instanceId: string, moveId: string) => {
      const spMap = new Map(ritmons.map((r) => [r.id, r]));
      updateSave((prev) => ({
        ...prev,
        collection: prev.collection.map((c) => {
          if (c.instanceId !== instanceId) return c;
          const sp = spMap.get(c.speciesId);
          const current = c.learnedMoves && c.learnedMoves.length > 0
            ? [...c.learnedMoves]
            : sp
              ? sp.learnset?.filter((e) => e.level <= c.level).map((e) => e.moveId).slice(-4) ?? sp.moves.slice(0, 4)
              : [];
          const idx = current.indexOf(moveId);
          if (idx >= 0) {
            // Keep at least 1 active battle move equipped
            if (current.length <= 1) return c;
            current.splice(idx, 1);
            return { ...c, learnedMoves: current };
          }
          if (current.length < 4) {
            return { ...c, learnedMoves: [...current, moveId] };
          }
          // Already 4 equipped -> rotate oldest slot out and equip the newly selected move!
          return { ...c, learnedMoves: [...current.slice(1), moveId] };
        }),
      }));
    },
    [ritmons, updateSave]
  );

  const skipPendingMoveLearn = useCallback(() => {
    setPendingMoveLearns((prev) => prev.slice(1));
  }, []);

  const dismissPendingEvolution = useCallback(() => {
    setPendingEvolutions((prev) => prev.slice(1));
  }, []);

  const applyBattleResult = useCallback(
    (result: BattleResult): { playerLeveledUp: boolean; evolutions: string[] } => {
      const spMap = new Map(ritmons.map((r) => [r.id, r]));
      let playerLeveledUp = false;
      const evolutions: string[] = [];
      const newlyQueuedLearns: PendingMoveLearn[] = [];
      const newlyQueuedEvos: PendingEvolution[] = [];

      updateSave((prev) => {
        // 1. Update exact remaining HP & award EXP ONLY to participating Ritmons (ZERO EXP on defeat!)
        let nextCol = prev.collection.map((inst) => {
          const hp = result.updatedTeamHp[inst.instanceId];
          const nextHp = hp !== undefined ? Math.max(0, Math.min(inst.maxHp, hp)) : inst.currentHp;
          const nextStatus =
            nextHp <= 0
              ? null
              : result.updatedTeamStatus && inst.instanceId in result.updatedTeamStatus
                ? result.updatedTeamStatus[inst.instanceId]
                : (inst.status ?? null);
          let updated =
            hp !== undefined || result.updatedTeamStatus
              ? { ...inst, currentHp: nextHp, status: nextStatus }
              : inst;
          const earnedXp =
            result.outcome === 'lose'
              ? 0
              : result.ritmonXpByInstance
                ? (result.ritmonXpByInstance[inst.instanceId] ?? 0)
                : prev.activeTeamIds.includes(inst.instanceId) && updated.currentHp > 0
                  ? result.ritmonXpGained
                  : 0;
          if (earnedXp > 0) {
            const prog = applyRitmonXp(updated, earnedXp, spMap);
            const hpDelta = Math.max(0, prog.updated.maxHp - updated.maxHp);
            updated = {
              ...prog.updated,
              currentHp: Math.min(prog.updated.maxHp, updated.currentHp + hpDelta),
            };
            if (prog.evolvedToName) evolutions.push(prog.evolvedToName);
            if (prog.evolutionEvent) newlyQueuedEvos.push(prog.evolutionEvent);
            if (prog.pendingMoveLearns.length > 0) {
              newlyQueuedLearns.push(...prog.pendingMoveLearns);
            }
          }
          return updated;
        });

        // On total defeat only, leave lead Ritmon at 1 HP so player must heal with Potion or Nurse/Inn!
        if (result.outcome === 'lose') {
          const leadId = prev.activeTeamIds[0] ?? nextCol[0]?.instanceId;
          nextCol = nextCol.map((c) => (c.instanceId === leadId ? { ...c, currentHp: Math.max(1, c.currentHp) } : c));
        }

        // 2. Add captured wild Ritmon
        let nextTeam = [...prev.activeTeamIds];
        if (result.capturedEnemy) {
          const capSp = spMap.get(result.capturedEnemy.speciesId);
          if (capSp) {
            const created = createOwnedRitmon(capSp, result.capturedEnemy.level, result.capturedEnemy.currentHp);
            nextCol = [...nextCol, created];
            if (nextTeam.length < 3) nextTeam.push(created.instanceId);
          }
        }

        // 3. Separate Player XP & Level (ZERO XP on defeat!)
        let pLevel = prev.level;
        const playerXpAward = result.outcome === 'lose' ? 0 : result.playerXpGained;
        let pXp = prev.xp + playerXpAward;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
          playerLeveledUp = true;
        }

        // 4. Mark rival / trainer defeated & update Map 2 Forest Hunt, Map 3 Honey Boss & Map 4 Rescue Brother quests!
        const defeated = new Set(prev.defeatedTrainers);
        let firstRivalDefeated = prev.firstRivalDefeated;
        let nextHoneyQuest = prev.honeyQuest;
        let nextForestHuntCount = prev.forestHuntCount;
        let nextMountainBrotherQuest = prev.mountainBrotherQuest;
        let nextRopeQuest = prev.ropeQuest;
        let nextGhostEscortQuest = prev.ghostEscortQuest;
        let nextJungleBoyQuest = prev.jungleBoyQuest;
        let nextKingdomBossQuest = prev.kingdomBossQuest;
        const nextInv = { ...prev.inventory };

        if ((result.outcome === 'win' || result.outcome === 'captured') && result.request.kind === 'wild') {
          if (result.request.mapKey === 'pehla2' && prev.forestHuntQuest === 'accepted') {
            nextForestHuntCount = Math.min(5, prev.forestHuntCount + 1);
          }
          if (result.request.mapKey === 'pehla5' && prev.jungleBoyQuest === 'following') {
            nextJungleBoyQuest = 'caught';
          }
        }

        if (result.outcome === 'win' && result.request.trainerId) {
          defeated.add(result.request.trainerId);
          if (result.request.kind === 'rival') firstRivalDefeated = true;
          if (result.request.trainerId === 'quest_honey_beefy') {
            nextInv.wild_honey = (nextInv.wild_honey ?? 0) + 1;
            if (nextHoneyQuest !== 'completed') nextHoneyQuest = 'got_honey';
          }
          if (result.request.trainerId === 'quest_map4_brothers_ambush') {
            if (nextMountainBrotherQuest !== 'completed') nextMountainBrotherQuest = 'escorting';
          }
          if (result.request.trainerId === 'quest_map4_cave_ghost') {
            nextInv.escape_rope = (nextInv.escape_rope ?? 0) + 1;
            nextRopeQuest = 'completed';
          }
          if (result.request.trainerId === 'quest_map6_lost_ghost') {
            if (nextGhostEscortQuest !== 'completed') nextGhostEscortQuest = 'escorting';
          }
          if (result.request.trainerId === 'quest_kingdom_void_boss') {
            if (nextKingdomBossQuest !== 'completed' && nextKingdomBossQuest !== 'guardians_defeated') {
              nextKingdomBossQuest = 'boss_defeated';
            }
          }
          if (result.request.trainerId === 'quest_kingdom_bed_guardians') {
            if (nextKingdomBossQuest !== 'completed') {
              nextKingdomBossQuest = 'guardians_defeated';
            }
          }
        }

        return {
          ...prev,
          level: pLevel,
          xp: pXp,
          coins: prev.coins + (result.outcome === 'lose' ? 0 : result.coinsGained),
          firstRivalDefeated,
          honeyQuest: nextHoneyQuest,
          forestHuntCount: nextForestHuntCount,
          mountainBrotherQuest: nextMountainBrotherQuest,
          ropeQuest: nextRopeQuest,
          ghostEscortQuest: nextGhostEscortQuest,
          jungleBoyQuest: nextJungleBoyQuest,
          kingdomBossQuest: nextKingdomBossQuest,
          inventory: nextInv,
          defeatedTrainers: Array.from(defeated),
          collection: nextCol,
          activeTeamIds: nextTeam,
        };
      });

      if (newlyQueuedLearns.length > 0) {
        setPendingMoveLearns((prev) => [...prev, ...newlyQueuedLearns]);
      }
      if (newlyQueuedEvos.length > 0) {
        setPendingEvolutions((prev) => [...prev, ...newlyQueuedEvos]);
      }

      return { playerLeveledUp, evolutions };
    },
    [ritmons, updateSave]
  );

  const setLostGirlQuest = useCallback(
    (status: LostGirlQuestStatus, grantReward = false) => {
      updateSave((prev) => {
        if (!grantReward) {
          return { ...prev, lostGirlQuest: status };
        }
        let pLevel = prev.level;
        let pXp = prev.xp + 80;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        return {
          ...prev,
          lostGirlQuest: status,
          coins: prev.coins + 200,
          level: pLevel,
          xp: pXp,
        };
      });
    },
    [updateSave]
  );

  const setHoneyQuest = useCallback(
    (status: HoneyQuestStatus, completeWithReward = false) => {
      updateSave((prev) => {
        if (!completeWithReward) {
          return { ...prev, honeyQuest: status };
        }
        let pLevel = prev.level;
        let pXp = prev.xp + 120;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        const nextInv = { ...prev.inventory };
        nextInv.wild_honey = Math.max(0, (nextInv.wild_honey ?? 1) - 1);
        return {
          ...prev,
          honeyQuest: status,
          inventory: nextInv,
          coins: prev.coins + 350,
          level: pLevel,
          xp: pXp,
        };
      });
    },
    [updateSave]
  );

  const setForestHuntQuest = useCallback(
    (status: ForestHuntQuestStatus, grantReward = false) => {
      updateSave((prev) => {
        if (!grantReward) {
          return { ...prev, forestHuntQuest: status };
        }
        let pLevel = prev.level;
        let pXp = prev.xp + 150;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        return {
          ...prev,
          forestHuntQuest: status,
          coins: prev.coins + 1000,
          level: pLevel,
          xp: pXp,
        };
      });
    },
    [updateSave]
  );

  const setMountainBrotherQuest = useCallback(
    (status: MountainBrotherQuestStatus, grantReward = false) => {
      updateSave((prev) => {
        if (!grantReward) {
          return { ...prev, mountainBrotherQuest: status };
        }
        let pLevel = prev.level;
        let pXp = prev.xp + 200;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        return {
          ...prev,
          mountainBrotherQuest: status,
          coins: prev.coins + 600,
          level: pLevel,
          xp: pXp,
        };
      });
    },
    [updateSave]
  );

  const setAxeQuest = useCallback(
    (status: AxeQuestStatus) => {
      updateSave((prev) => {
        const nextInv = { ...prev.inventory };
        if (status === 'got_axe' && (nextInv.wood_axe ?? 0) < 1) {
          nextInv.wood_axe = 1;
        }
        return {
          ...prev,
          axeQuest: status,
          inventory: nextInv,
          coins: status === 'completed' && prev.axeQuest !== 'completed' ? prev.coins + 250 : prev.coins,
        };
      });
    },
    [updateSave]
  );

  const setRopeQuest = useCallback(
    (status: RopeQuestStatus) => {
      updateSave((prev) => {
        const nextInv = { ...prev.inventory };
        if (status === 'completed' && prev.ropeQuest !== 'completed') {
          nextInv.escape_rope = (nextInv.escape_rope ?? 0) + 1;
        }
        return { ...prev, ropeQuest: status, inventory: nextInv };
      });
    },
    [updateSave]
  );

  const setTorchQuest = useCallback(
    (status: TorchQuestStatus) => {
      updateSave((prev) => {
        const nextInv = { ...prev.inventory };
        let hasTorch = prev.hasTorch;
        if (status === 'completed') {
          nextInv.cave_torch = Math.max(1, nextInv.cave_torch ?? 0);
          hasTorch = true;
        }
        return { ...prev, torchQuest: status, hasTorch, inventory: nextInv };
      });
    },
    [updateSave]
  );

  const unlockVillage1Portal = useCallback(() => {
    updateSave((prev) => (prev.portalVillage1Unlocked ? prev : { ...prev, portalVillage1Unlocked: true }));
  }, [updateSave]);

  const claimWorldChest = useCallback(
    (chestId: string, reward: WorldChestReward): boolean => {
      let claimed = false;
      updateSave((prev) => {
        if (prev.claimedChests.includes(chestId)) return prev;
        claimed = true;
        let pLevel = prev.level;
        let pXp = prev.xp + (reward.xp ?? 0);
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        const nextInv = { ...prev.inventory };
        if (reward.items) {
          for (const [itemId, qty] of Object.entries(reward.items)) {
            nextInv[itemId] = (nextInv[itemId] ?? 0) + qty;
          }
        }
        return {
          ...prev,
          claimedChests: [...prev.claimedChests, chestId],
          coins: prev.coins + (reward.coins ?? 0),
          level: pLevel,
          xp: pXp,
          inventory: nextInv,
        };
      });
      return claimed;
    },
    [updateSave]
  );

  const setGhostEscortQuest = useCallback(
    (status: GhostEscortQuestStatus, grantReward = false) => {
      updateSave((prev) => {
        if (!grantReward) return { ...prev, ghostEscortQuest: status };
        let pLevel = prev.level;
        let pXp = prev.xp + 220;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        return {
          ...prev,
          ghostEscortQuest: status,
          coins: prev.coins + 600,
          level: pLevel,
          xp: pXp,
          inventory: {
            ...prev.inventory,
            potion_super: (prev.inventory.potion_super ?? 0) + 2,
          },
        };
      });
    },
    [updateSave]
  );

  const setFishQuest = useCallback(
    (status: FishQuestStatus, grantReward = false) => {
      updateSave((prev) => {
        const baseInv = { ...prev.inventory };
        // Accepting Fisherman Corin's quest automatically hands you the Fishing Rod permanently!
        if (status === 'accepted' || status === 'completed') {
          baseInv.fishing_rod = Math.max(1, baseInv.fishing_rod ?? 0);
        }
        if (!grantReward) return { ...prev, fishQuest: status, inventory: baseInv };
        let pLevel = prev.level;
        let pXp = prev.xp + 160;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        baseInv.jungle_fish = Math.max(0, (baseInv.jungle_fish ?? 0) - 3);
        return {
          ...prev,
          fishQuest: status,
          coins: prev.coins + 500,
          level: pLevel,
          xp: pXp,
          inventory: baseInv,
        };
      });
    },
    [updateSave]
  );

  const catchJungleFish = useCallback((): number => {
    let nextCount = 0;
    updateSave((prev) => {
      const questActive = prev.fishQuest === 'accepted';
      nextCount = questActive ? Math.min(3, prev.fishCaughtCount + 1) : prev.fishCaughtCount;
      return {
        ...prev,
        fishCaughtCount: nextCount,
        inventory: {
          ...prev.inventory,
          jungle_fish: (prev.inventory.jungle_fish ?? 0) + 1,
        },
      };
    });
    return nextCount;
  }, [updateSave]);

  const setJungleBoyQuest = useCallback(
    (status: JungleBoyQuestStatus, grantReward = false) => {
      updateSave((prev) => {
        if (!grantReward) return { ...prev, jungleBoyQuest: status };
        let pLevel = prev.level;
        let pXp = prev.xp + 150;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        return {
          ...prev,
          jungleBoyQuest: status,
          coins: prev.coins + 450,
          level: pLevel,
          xp: pXp,
        };
      });
    },
    [updateSave]
  );

  const setKingdomBossQuest = useCallback(
    (status: KingdomBossQuestStatus, grantReward = false) => {
      updateSave((prev) => {
        if (!grantReward) return { ...prev, kingdomBossQuest: status };
        let pLevel = prev.level;
        let pXp = prev.xp + 400;
        while (pXp >= playerXpNeededForLevel(pLevel)) {
          pXp -= playerXpNeededForLevel(pLevel);
          pLevel++;
        }
        return {
          ...prev,
          kingdomBossQuest: status,
          coins: prev.coins + 1500,
          level: pLevel,
          xp: pXp,
        };
      });
    },
    [updateSave]
  );

  const updateHud = useCallback((patch: Partial<HudSettings>) => {
    updateSave((prev) => ({ ...prev, hud: { ...prev.hud, ...patch } }));
  }, [updateSave]);

  const resetHud = useCallback(() => {
    updateSave((prev) => ({
      ...prev,
      hud: { showMinimap: true, showControlsHint: true, showCoordinates: true, compactMode: false },
    }));
  }, [updateSave]);

  const saveWorldLocation = useCallback(
    (currentMap: string, regionName: string, posX: number, posY: number, facing: PlayerSave['facing']) => {
      setSave((prev) => {
        const mapChanged = prev.currentMap !== currentMap;
        const discovered = prev.discoveredAreas.includes(regionName)
          ? prev.discoveredAreas
          : [...prev.discoveredAreas, regionName];
        const parentMap = currentMap.startsWith('arena_')
          ? null
          : (currentMap.match(/^(pehla\d*)_/)?.[1] ?? currentMap);
        const visitedMaps =
          parentMap && !prev.visitedMaps.includes(parentMap)
            ? [...prev.visitedMaps, parentMap]
            : prev.visitedMaps;
        const next: PlayerSave = {
          ...prev,
          currentMap,
          regionName,
          posX: Math.round(posX),
          posY: Math.round(posY),
          facing,
          discoveredAreas: discovered,
          visitedMaps,
        };
        if (userRef.current) writeCachedSession(userRef.current, next);
        // Save map/door transitions IMMEDIATELY (300ms), while routine same-map walking batches gently at 12s!
        persistToServer(next, mapChanged ? 300 : 12_000);
        return next;
      });
    },
    [persistToServer]
  );

  const setPartnerHidden = useCallback(
    (hidden: boolean) => {
      setSave((prev) => {
        const next: PlayerSave = { ...prev, partnerHidden: hidden };
        if (userRef.current) writeCachedSession(userRef.current, next);
        persistToServer(next, 250);
        return next;
      });
    },
    [persistToServer]
  );

  const currentOutfit = DEFAULT_OUTFITS.find((o) => o.id === save.outfitId) ?? DEFAULT_OUTFITS[0];

  return {
    token,
    user,
    authChecked,
    save,
    ritmons,
    moves,
    typeChart,
    vfxSheet,
    items,
    pendingMoveLearns,
    pendingEvolutions,
    outfits: DEFAULT_OUTFITS,
    currentOutfit,
    authSubmit,
    logout,
    setOutfit,
    setDisplayName,
    setProfileAvatar,
    applyRemoteSaveSync,
    chooseStarter,
    toggleActiveTeam,
    reorderActiveTeam,
    setPartnerHidden,
    buyItem,
    consumeInventoryItem,
    useHealItemOutOfBattle,
    useExpPotionOutOfBattle,
    claimCaveTreasure,
    healAllRitmons,
    replaceRitmonMove,
    toggleRitmonMove,
    skipPendingMoveLearn,
    dismissPendingEvolution,
    applyBattleResult,
    setLostGirlQuest,
    setHoneyQuest,
    setForestHuntQuest,
    setMountainBrotherQuest,
    setAxeQuest,
    setRopeQuest,
    setTorchQuest,
    unlockVillage1Portal,
    claimWorldChest,
    setGhostEscortQuest,
    setFishQuest,
    catchJungleFish,
    setJungleBoyQuest,
    setKingdomBossQuest,
    updateHud,
    resetHud,
    saveWorldLocation,
  };
}
