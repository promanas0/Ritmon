import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppScreen, BattleRequest, BattleResult, Direction, VirtualInputState, WorldHudState } from './types/game';
import { useGameStore } from './state/useGameStore';
import { AuthScreen } from './components/AuthScreen';
import { MainLobby } from './components/MainLobby';
import { CharactersPage } from './components/pages/CharactersPage';
import { RitmonsPage } from './components/pages/RitmonsPage';
import { BattleRoomsPage, FriendsPage, SettingsPage, type DmPartnerInfo } from './components/pages/LobbySubPages';
import type { ArenaLaunchPayload } from './components/pages/BattleRoomsPage';
import { PhaserCanvas } from './game/PhaserCanvas';
import { markTrainerDefeatedSync } from './game/scenes/WorldScene';
import { WorldHUD } from './components/WorldHUD';
import { StarterPickerOverlay } from './components/world/StarterPickerOverlay';
import { ItemShopOverlay } from './components/world/ItemShopOverlay';
import { HealCenterOverlay } from './components/world/HealCenterOverlay';
import { BattleOverlay } from './components/world/BattleOverlay';
import { RealTimeArenaBattle } from './components/world/RealTimeArenaBattle';
import { MoveLearnOverlay } from './components/world/MoveLearnOverlay';
import { EvolutionOverlay } from './components/world/EvolutionOverlay';
import { GlobalChatPanel } from './components/world/GlobalChatPanel';
import { NotificationsOverlay } from './components/world/NotificationsOverlay';
import { InvitePlayersModal } from './components/world/InvitePlayersModal';
import { WorldMapOverlay } from './components/world/WorldMapOverlay';
import { ProfileModal } from './components/world/ProfileModal';
import { AdminDashboardModal } from './components/world/AdminDashboardModal';

// Escape Rope destinations: every cave -> safe spot right outside its entrance
const CAVE_EXITS: Record<string, { mapKey: string; x: number; y: number; facing: Direction }> = {
  pehla4_hiddencave: { mapKey: 'pehla4', x: 22 * 32 + 16, y: 15 * 32 + 16, facing: 'down' },
  pehla6: { mapKey: 'pehla5', x: 44 * 32 + 16, y: 23 * 32 + 16, facing: 'down' },
  pehla10: { mapKey: 'pehla9', x: 48 * 32, y: 33 * 32 + 16, facing: 'down' },
  pehla11: { mapKey: 'pehla9', x: 48 * 32, y: 33 * 32 + 16, facing: 'down' },
};
import {
  useGlobalChat,
  type IncomingPvpStart,
  type LiveNotification,
  type LiveWorldPlayer,
  type RoomRoundUpdatePayload,
} from './state/useGlobalChat';
import { apiUrl } from './config/api';
import { isTouchDevice, requestMobileFullscreenLandscape } from './utils/mobileFullscreen';

const INITIAL_HUD: WorldHudState = {
  mapKey: 'pehla_lab',
  regionName: 'Green Valley',
  areaName: 'Ritmon Research Lab',
  tileX: 7,
  tileY: 7,
  facing: 'up',
  isRunning: false,
  nearbyInteractable: null,
  activeDialogue: null,
};

export function App() {
  const [screen, setScreen] = useState<AppScreen>(() =>
    localStorage.getItem('ritmon_auth_token_v1') ? 'lobby' : 'auth'
  );
  const [hudState, setHudState] = useState<WorldHudState>(INITIAL_HUD);
  const [activeArenaOverride, setActiveArenaOverride] = useState<{
    roomCode: string;
    mapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p';
    mode: '1v1' | '2v2' | '4v4' | '20p';
    totalRounds: number;
    currentRound: number;
    teamAScore: number;
    teamBScore: number;
    eliminatedUserIds: string[];
    team: 'A' | 'B';
    slot: number;
    x: number;
    y: number;
    facing: Direction;
  } | null>(null);
  const [returnRoomCode, setReturnRoomCode] = useState<string | null>(null);
  const [returnRoomView, setReturnRoomView] = useState<'room' | 'leaderboard'>('room');
  const [starterOpen, setStarterOpen] = useState(false);
  const [shopMode, setShopMode] = useState<'shop' | 'bag' | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDefaultTab, setChatDefaultTab] = useState<'global' | 'server' | 'dm'>('global');
  const [dmInitialPartner, setDmInitialPartner] = useState<DmPartnerInfo | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [healNurseTitle, setHealNurseTitle] = useState<string | null>(null);
  const [activeBattle, setActiveBattle] = useState<BattleRequest | null>(null);
  const [sheruDemoOpen, setSheruDemoOpen] = useState(false);

  const virtualInputRef = useRef<VirtualInputState>({ dx: 0, dy: 0, running: false });
  const gameApiRef = useRef<{
    interact: () => void;
    dismissDialogue: () => void;
    dialogueAction: (actionId: string) => void;
    teleportToMap: (mapKey: string, x: number, y: number, facing?: Direction) => void;
  }>({
    interact: () => {},
    dismissDialogue: () => {},
    dialogueAction: () => {},
    teleportToMap: () => {},
  });

  const {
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
    outfits,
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
  } = useGameStore();

  const myActiveBattleEnemies = useCallback(() => {
    const team = save.activeTeamIds
      .map((id) => save.collection.find((c) => c.instanceId === id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .map((c) => ({ speciesId: c.speciesId, level: c.level }));
    return team.length ? team : [{ speciesId: 'lilbloom', level: Math.max(5, save.level) }];
  }, [save.activeTeamIds, save.collection, save.level]);

  const handleIncomingPvpStart = useCallback((pvp: IncomingPvpStart) => {
    setActiveBattle({
      kind: 'trainer',
      mapKey: pvp.mapKey,
      opponentName: pvp.opponentName,
      opponentTitle: pvp.mode === 'arena' ? 'LIVE ARENA PVP' : 'LIVE PVP DUEL',
      introLine: `⚔ Live Synchronized PvP Duel vs ${pvp.opponentName}! Pick your move!`,
      enemies: pvp.opponentTeam.map((m) => ({ speciesId: m.speciesId, level: m.level })),
      rewardCoins: 180,
      rewardPlayerXp: 90,
      canRun: true,
      canCapture: false,
      pvpDuelId: pvp.duelId,
      pvpInitialView: pvp,
    });
  }, []);

  const pendingRoundAdvanceRef = useRef<RoomRoundUpdatePayload | null>(null);

  const handleRoomRoundUpdate = useCallback(
    (payload: RoomRoundUpdatePayload) => {
      const r = payload.room;
      setActiveArenaOverride((prev) => {
        if (!prev || prev.roomCode !== r.code) return prev;
        const mySpawn = user ? r.spawnsByUserId?.[user.id] : undefined;
        return {
          ...prev,
          currentRound: r.currentRound,
          totalRounds: r.settings.totalRounds,
          teamAScore: r.teamAScore,
          teamBScore: r.teamBScore,
          eliminatedUserIds: r.eliminatedUserIds ?? [],
          x: mySpawn?.x ?? prev.x,
          y: mySpawn?.y ?? prev.y,
          facing: mySpawn?.facing ?? prev.facing,
        };
      });
      pendingRoundAdvanceRef.current = payload;
    },
    [user]
  );

  const chatRefPushNotif = useRef<((text: string) => void) | null>(null);

  const handleAdminSaveSync = useCallback(
    (rawSave: Record<string, unknown>, notice?: string) => {
      applyRemoteSaveSync(rawSave as Partial<typeof save>);
      if (notice) {
        chatRefPushNotif.current?.(notice);
      }
    },
    [applyRemoteSaveSync]
  );

  const handleAdminKicked = useCallback(
    (reason: string) => {
      logout();
      setActiveArenaOverride(null);
      setAdminOpen(false);
      setScreen('auth');
      window.alert(reason);
    },
    [logout]
  );

  const chat = useGlobalChat(
    token,
    chatOpen,
    handleIncomingPvpStart,
    user ? { userId: user.id, displayName: save.displayName, playerCode: save.playerCode } : undefined,
    handleRoomRoundUpdate,
    handleAdminSaveSync,
    handleAdminKicked
  );

  chatRefPushNotif.current = (text: string) =>
    chat.pushNotification({ id: `adm_${Date.now()}`, kind: 'info', text });

  const leadPartner = useMemo(() => {
    const firstId = save.activeTeamIds[0];
    const owned = save.collection.find((c) => c.instanceId === firstId);
    return owned ? ritmons.find((r) => r.id === owned.speciesId) : undefined;
  }, [save.activeTeamIds, save.collection, ritmons]);

  useEffect(() => {
    if (authChecked && user && screen === 'auth') {
      setScreen('lobby');
    }
  }, [authChecked, user, screen]);

  // Automatic mobile 16:9 fullscreen on first touch anywhere (zero manual fullscreen buttons needed!)
  useEffect(() => {
    if (!isTouchDevice()) return;
    const autoFullscreen = () => {
      if (!document.fullscreenElement) {
        void requestMobileFullscreenLandscape();
      }
    };
    window.addEventListener('pointerdown', autoFullscreen, { passive: true });
    return () => window.removeEventListener('pointerdown', autoFullscreen);
  }, []);

  const handleAuthSuccess = useCallback(() => setScreen('lobby'), []);

  const handleLogout = useCallback(() => {
    chat.leaveWorld();
    logout();
    setActiveArenaOverride(null);
    setReturnRoomCode(null);
    setStarterOpen(false);
    setShopMode(null);
    setChatOpen(false);
    setInviteOpen(false);
    setMapOpen(false);
    setProfileOpen(false);
    setAdminOpen(false);
    setHealNurseTitle(null);
    setActiveBattle(null);
    setScreen('auth');
  }, [chat, logout]);

  const VILLAGE1_MAPS = useMemo(
    () => new Set(['pehla', 'pehla_house01', 'pehla_house02', 'pehla_lab', 'pehla_inn', 'pehla_house05']),
    []
  );

  const handlePlay = useCallback(() => {
    if (isTouchDevice()) {
      void requestMobileFullscreenLandscape();
    }
    setActiveArenaOverride(null);
    const baseMap = save.currentMap.startsWith('arena_')
      ? save.starterChosen
        ? 'pehla'
        : 'pehla_lab'
      : save.currentMap;
    const baseX = save.currentMap.startsWith('arena_')
      ? save.starterChosen
        ? 32 * 32 + 16
        : 7 * 32 + 16
      : save.posX;
    const baseY = save.currentMap.startsWith('arena_')
      ? save.starterChosen
        ? 21 * 32 + 16
        : 7 * 32 + 16
      : save.posY;

    if (save.currentMap.startsWith('arena_')) {
      saveWorldLocation(baseMap, 'Green Valley', baseX, baseY, 'down');
    }

    const inVillage1 = VILLAGE1_MAPS.has(baseMap);
    let enteredWorld = false;
    chat.joinWorld(
      {
        mapKey: baseMap,
        x: baseX,
        y: baseY,
        facing: save.facing,
        outfitId: save.outfitId,
        level: save.level,
        displayName: save.displayName,
        starterChosen: save.starterChosen,
        activeTeam: myActiveBattleEnemies(),
      },
      (info) => {
        if (inVillage1 && save.starterChosen && info.assignedSpawn) {
          saveWorldLocation(
            info.assignedSpawn.mapKey,
            info.assignedSpawn.houseName,
            info.assignedSpawn.x,
            info.assignedSpawn.y,
            info.assignedSpawn.facing
          );
          if (enteredWorld) {
            gameApiRef.current.teleportToMap(
              info.assignedSpawn.mapKey,
              info.assignedSpawn.x,
              info.assignedSpawn.y,
              info.assignedSpawn.facing
            );
          }
        }
        enteredWorld = true;
        setScreen('world');
      }
    );
    window.setTimeout(() => {
      enteredWorld = true;
      setScreen((prev) => (prev === 'lobby' ? 'world' : prev));
    }, 550);
  }, [VILLAGE1_MAPS, chat, myActiveBattleEnemies, save, saveWorldLocation]);

  // Return cleanly to Room Page if leaving an Arena match; otherwise return to Lobby!
  const handleExitWorld = useCallback(async () => {
    chat.leaveWorld();
    virtualInputRef.current = { dx: 0, dy: 0, running: false };
    setStarterOpen(false);
    setShopMode(null);
    setChatOpen(false);
    setInviteOpen(false);
    setMapOpen(false);
    setProfileOpen(false);
    setAdminOpen(false);
    setHealNurseTitle(null);
    setActiveBattle(null);

    if (activeArenaOverride) {
      const code = activeArenaOverride.roomCode;
      setActiveArenaOverride(null);
      if (token) {
        await fetch(apiUrl(`/api/rooms/${encodeURIComponent(code)}/reset`), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
      setReturnRoomCode(code);
      setReturnRoomView('room');
      setScreen('battle_rooms');
      return;
    }

    setScreen('lobby');
  }, [activeArenaOverride, chat, token]);

  const handleOpenArenaLeaderboard = useCallback(() => {
    if (!activeArenaOverride) return;
    chat.leaveWorld();
    virtualInputRef.current = { dx: 0, dy: 0, running: false };
    setActiveBattle(null);
    const code = activeArenaOverride.roomCode;
    setActiveArenaOverride(null);
    setReturnRoomCode(code);
    setReturnRoomView('leaderboard');
    setScreen('battle_rooms');
  }, [activeArenaOverride, chat]);

  const handleGameReady = useCallback(
    (api: {
      interact: () => void;
      dismissDialogue: () => void;
      dialogueAction: (actionId: string) => void;
      teleportToMap: (mapKey: string, x: number, y: number, facing?: Direction) => void;
    }) => {
      gameApiRef.current = api;
    },
    []
  );

  const handleOpenStarterPicker = useCallback(() => setStarterOpen(true), []);
  const handleOpenShop = useCallback(() => setShopMode('shop'), []);
  const handleOpenBag = useCallback(() => setShopMode('bag'), []);
  const handleOpenHealCenter = useCallback((title: string) => setHealNurseTitle(title), []);
  const handleStartBattle = useCallback((req: BattleRequest) => setActiveBattle(req), []);

  const handleBattleFinish = useCallback(
    (result: BattleResult) => {
      if (result.outcome === 'win' && result.request.trainerId) {
        markTrainerDefeatedSync(result.request.trainerId);
      }
      applyBattleResult(result);
      setActiveBattle(null);

      // Process multi-round Arena Match progression (swap spawns on new round OR show Leaderboard on match finish!)
      const pending = pendingRoundAdvanceRef.current;
      if (pending && activeArenaOverride && pending.room.code === activeArenaOverride.roomCode) {
        pendingRoundAdvanceRef.current = null;
        const r = pending.room;

        if (pending.matchCompleted) {
          const banner =
            r.settings.mode === '20p'
              ? `🏆 20P MATCH COMPLETE! #1: ${r.leaderboard[0]?.displayName ?? 'Champion'}!`
              : `🏆 MATCH OVER! ${r.winnerTeam === 'DRAW' ? 'DRAW' : `TEAM ${r.winnerTeam} WINS`} (${r.teamAScore}-${r.teamBScore})!`;
          chat.pushNotification({ id: `match_end_${Date.now()}`, kind: 'info', text: banner });
          chat.leaveWorld();
          const code = r.code;
          setActiveArenaOverride(null);
          setReturnRoomCode(code);
          setReturnRoomView('leaderboard');
          setScreen('battle_rooms');
          return;
        }

        if (pending.roundAdvanced && user) {
          healAllRitmons();
          const nextSpawn = r.spawnsByUserId?.[user.id];
          if (nextSpawn) {
            gameApiRef.current.teleportToMap(r.arenaMapKey, nextSpawn.x, nextSpawn.y, nextSpawn.facing);
          }
          const roundMsg =
            r.settings.mode === '20p'
              ? `🔄 ROUND ${r.currentRound}/${r.settings.totalRounds}! All 20 spawns rotated & teams healed!`
              : `🔄 ROUND ${r.currentRound}/${r.settings.totalRounds} · SIDES SWAPPED! (Team A ${r.teamAScore} - ${r.teamBScore} Team B)`;
          chat.pushNotification({ id: `round_adv_${Date.now()}`, kind: 'info', text: roundMsg });
        } else if (
          r.settings.mode === '20p' &&
          user &&
          (r.eliminatedUserIds ?? []).includes(user.id)
        ) {
          chat.pushNotification({
            id: `spec_${Date.now()}`,
            kind: 'info',
            text: '👁 Eliminated for this round! Spectating remaining fighters until Round ends...',
          });
        }
      }
    },
    [activeArenaOverride, applyBattleResult, chat, healAllRitmons, user]
  );

  const handleEnterArena = useCallback(
    (payload: ArenaLaunchPayload) => {
      // Exact opposite-side fallback if server didn't attach spawnsByUserId
      const sideFallbacks: Record<
        ArenaLaunchPayload['arenaMapKey'],
        { A: { x: number; y: number; facing: Direction }; B: { x: number; y: number; facing: Direction } }
      > = {
        arena_1v1: { A: { x: 336, y: 432, facing: 'right' }, B: { x: 848, y: 432, facing: 'left' } },
        arena_2v2: { A: { x: 336, y: 496, facing: 'right' }, B: { x: 1296, y: 496, facing: 'left' } },
        arena_4v4: { A: { x: 240, y: 592, facing: 'right' }, B: { x: 1872, y: 592, facing: 'left' } },
        arena_20p: { A: { x: 208, y: 720, facing: 'right' }, B: { x: 2864, y: 720, facing: 'left' } },
      };
      const sp = payload.spawn ?? sideFallbacks[payload.arenaMapKey][payload.team];
      pendingRoundAdvanceRef.current = null;
      setActiveArenaOverride({
        roomCode: payload.roomCode,
        mapKey: payload.arenaMapKey,
        mode: payload.mode,
        totalRounds: payload.totalRounds,
        currentRound: payload.currentRound,
        teamAScore: payload.teamAScore,
        teamBScore: payload.teamBScore,
        eliminatedUserIds: [],
        team: payload.team,
        slot: payload.slot,
        x: sp.x,
        y: sp.y,
        facing: sp.facing,
      });
      chat.joinWorld({
        arenaRoomCode: payload.roomCode,
        mapKey: payload.arenaMapKey,
        x: sp.x,
        y: sp.y,
        facing: sp.facing,
        outfitId: save.outfitId,
        level: save.level,
        displayName: save.displayName,
        starterChosen: save.starterChosen,
        team: payload.team,
        activeTeam: myActiveBattleEnemies(),
      });
      setScreen('world');
    },
    [chat, myActiveBattleEnemies, save.displayName, save.level, save.outfitId, save.starterChosen]
  );

  const handleSaveWorldLocationSafe = useCallback(
    (mapKey: string, regionName: string, x: number, y: number, facing: Direction) => {
      if (mapKey.startsWith('arena_')) return;
      saveWorldLocation(mapKey, regionName, x, y, facing);
    },
    [saveWorldLocation]
  );

  // Arena Proximity Auto-Fight & Main-Map Interactive PvP
  const handleAutoArenaFight = useCallback(
    (opponent: LiveWorldPlayer) => {
      chat.sendPvpChallenge({
        targetUserId: opponent.userId,
        mode: 'arena',
        mapKey: activeArenaOverride?.mapKey || hudState.mapKey,
        enemies: myActiveBattleEnemies(),
      });
    },
    [activeArenaOverride?.mapKey, chat, hudState.mapKey, myActiveBattleEnemies]
  );

  const handleChallengeOverworldPvp = useCallback(
    (opponent: LiveWorldPlayer) => {
      chat.sendPvpChallenge({
        targetUserId: opponent.userId,
        mode: 'overworld',
        mapKey: hudState.mapKey,
        enemies: myActiveBattleEnemies(),
      });
      chat.pushNotification({
        id: `sent_pvp_${Date.now()}`,
        kind: 'info',
        text: `⚔ PvP Challenge sent to ${opponent.displayName}! Waiting for them to accept...`,
      });
    },
    [chat, hudState.mapKey, myActiveBattleEnemies]
  );

  // Notification Actions (Accept/Decline Friend Request, Join Map Invite, Accept/Decline PvP)
  const handleRespondFriend = useCallback(
    async (requestId: string, notifId: string, accept: boolean) => {
      chat.dismissNotification(notifId);
      if (!token) return;
      await fetch(apiUrl('/api/friends/respond'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requestId, action: accept ? 'accept' : 'decline' }),
      }).catch(() => {});
    },
    [chat, token]
  );

  const handleJoinMapInvite = useCallback(
    (inv: Extract<LiveNotification, { kind: 'map_invite' }>) => {
      chat.dismissNotification(inv.id);
      setActiveArenaOverride(null);
      const spawnX = Math.max(64, inv.x + 36);
      const spawnY = Math.max(64, inv.y);
      saveWorldLocation(inv.mapKey, inv.areaName, spawnX, spawnY, 'down');
      chat.joinWorld({
        preferredServerId: inv.serverId,
        mapKey: inv.mapKey,
        x: spawnX,
        y: spawnY,
        facing: 'down',
        outfitId: save.outfitId,
        level: save.level,
        displayName: save.displayName,
        starterChosen: save.starterChosen,
        activeTeam: myActiveBattleEnemies(),
      });
      if (screen === 'world') {
        gameApiRef.current.teleportToMap(inv.mapKey, spawnX, spawnY, 'down');
      } else {
        setScreen('world');
      }
    },
    [chat, myActiveBattleEnemies, save.displayName, save.level, save.outfitId, save.starterChosen, saveWorldLocation, screen]
  );

  const handleRespondPvp = useCallback(
    (n: Extract<LiveNotification, { kind: 'pvp_challenge' }>, accept: boolean) => {
      chat.dismissNotification(n.id);
      chat.respondPvpChallenge({
        challengerId: n.fromUserId,
        challengerName: n.fromName,
        challengerEnemies: n.enemies,
        myEnemies: myActiveBattleEnemies(),
        mapKey: n.mapKey,
        accept,
      });
    },
    [chat, myActiveBattleEnemies]
  );

  const activeMoveLearn = pendingMoveLearns[0] ?? null;
  const activeMoveLearnInst = activeMoveLearn
    ? save.collection.find((c) => c.instanceId === activeMoveLearn.instanceId)
    : undefined;
  const activeMoveLearnSp = activeMoveLearn ? ritmons.find((r) => r.id === activeMoveLearn.speciesId) : undefined;

  const isAdmin = Boolean(user && (user.isAdmin || user.username.toLowerCase() === 'promanas'));

  const handleAdminTeleport = useCallback(
    (mapKey: string, tileX: number, tileY: number, facing: Direction = 'down') => {
      const px = tileX * 32 + 16;
      const py = tileY * 32 + 16;
      if (mapKey.startsWith('arena_')) {
        setActiveArenaOverride({
          roomCode: 'ADMIN',
          mapKey: mapKey as 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p',
          mode: mapKey === 'arena_20p' ? '20p' : mapKey === 'arena_4v4' ? '4v4' : mapKey === 'arena_2v2' ? '2v2' : '1v1',
          totalRounds: 5,
          currentRound: 1,
          teamAScore: 0,
          teamBScore: 0,
          eliminatedUserIds: [],
          team: 'A',
          slot: 1,
          x: px,
          y: py,
          facing,
        });
      } else {
        setActiveArenaOverride(null);
        saveWorldLocation(mapKey, mapKey, px, py, facing);
      }
      if (screen === 'world') {
        gameApiRef.current.teleportToMap(mapKey, px, py, facing);
      } else {
        chat.joinWorld({
          mapKey,
          x: px,
          y: py,
          facing,
          outfitId: save.outfitId,
          level: save.level,
          displayName: save.displayName,
          starterChosen: save.starterChosen,
          activeTeam: myActiveBattleEnemies(),
        });
        setScreen('world');
      }
    },
    [chat, myActiveBattleEnemies, save.displayName, save.level, save.outfitId, save.starterChosen, saveWorldLocation, screen]
  );

  const overlayActive = Boolean(
    starterOpen ||
      shopMode ||
      chatOpen ||
      inviteOpen ||
      mapOpen ||
      profileOpen ||
      adminOpen ||
      healNurseTitle ||
      activeBattle ||
      pendingEvolutions.length > 0 ||
      activeMoveLearn
  );

  const isSpectator = Boolean(
    activeArenaOverride &&
      activeArenaOverride.mode === '20p' &&
      user &&
      activeArenaOverride.eliminatedUserIds.includes(user.id)
  );

  // Clean PC keyboard shortcuts: M = Map, B = Bag (strictly ignored when typing inside any input/chat!)
  useEffect(() => {
    if (screen !== 'world') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'm' && !activeBattle && !chatOpen) {
        setMapOpen((prev) => !prev);
      } else if (k === 'b' && !activeBattle && !chatOpen) {
        setShopMode((prev) => (prev === 'bag' ? null : 'bag'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBattle, chatOpen, screen]);

  const inCave = Boolean(CAVE_EXITS[hudState.mapKey]);
  const handleUseEscapeRope = () => {
    const exit = CAVE_EXITS[hudState.mapKey];
    if (!exit || (save.inventory.escape_rope ?? 0) <= 0) return;
    consumeInventoryItem('escape_rope');
    setShopMode(null);
    chat.pushNotification({ id: `rope_${Date.now()}`, kind: 'info', text: '🪢 Used Escape Rope! You climbed safely out of the cave.' });
    window.setTimeout(() => gameApiRef.current.teleportToMap(exit.mapKey, exit.x, exit.y, exit.facing), 60);
  };

  if (token && !user && !authChecked) {
    return (
      <main className="auth-screen">
        <div style={{ color: '#fde047', fontWeight: 800, letterSpacing: '0.06em' }}>
          Loading RITMON...
        </div>
      </main>
    );
  }

  if (!user) {
    return <AuthScreen onSubmit={authSubmit} onSuccess={handleAuthSuccess} />;
  }

  const globalNotifications = (
    <NotificationsOverlay
      notifications={chat.notifications}
      onAcceptFriend={(reqId, nid) => void handleRespondFriend(reqId, nid, true)}
      onDeclineFriend={(reqId, nid) => void handleRespondFriend(reqId, nid, false)}
      onJoinInvite={handleJoinMapInvite}
      onRespondPvp={handleRespondPvp}
      onDismiss={chat.dismissNotification}
    />
  );

  const chatModal = chatOpen ? (
    <GlobalChatPanel
      token={token}
      myUserId={user.id}
      myPlayerCode={save.playerCode}
      messages={chat.messages}
      serverMessages={chat.serverMessages}
      dmMessages={chat.dmMessages}
      worldServerInfo={chat.worldServerInfo}
      onlineCount={chat.onlineCount}
      connected={chat.connected}
      errorMsg={chat.errorMsg}
      defaultTab={chatDefaultTab}
      dmOnly={screen === 'friends'}
      isAdmin={isAdmin}
      initialPartner={screen === 'friends' ? dmInitialPartner : null}
      currentLocation={
        screen === 'world'
          ? {
              mapKey: hudState.mapKey,
              areaName: hudState.areaName,
              tileX: hudState.tileX,
              tileY: hudState.tileY,
            }
          : null
      }
      onSendGlobal={chat.sendMessage}
      onSendServer={chat.sendServerMessage}
      onDeleteMessage={isAdmin ? (ch, id) => void chat.deleteChatMessage(ch, id) : undefined}
      onLoadDm={chat.loadDirectThread}
      onSendDm={chat.sendDirectMessage}
      onClose={() => setChatOpen(false)}
    />
  ) : null;

  if (screen === 'characters') {
    return (
      <>
        {globalNotifications}
        <CharactersPage
          save={save}
          outfits={outfits}
          currentOutfit={currentOutfit}
          partnerRitmon={leadPartner}
          onSelectOutfit={setOutfit}
          onChangeName={setDisplayName}
          onBack={() => setScreen('lobby')}
        />
      </>
    );
  }

  if (screen === 'ritmons') {
    return (
      <>
        {globalNotifications}
        <RitmonsPage
          save={save}
          ritmons={ritmons}
          moves={moves}
          onToggleTeam={toggleActiveTeam}
          onToggleMove={toggleRitmonMove}
          onBack={() => setScreen('lobby')}
        />
      </>
    );
  }

  if (screen === 'battle_rooms') {
    return (
      <>
        {globalNotifications}
        <BattleRoomsPage
          user={user}
          token={token}
          save={save}
          initialRoomCode={returnRoomCode}
          initialRoomView={returnRoomView}
          onClearInitialRoom={() => {
            setReturnRoomCode(null);
            setReturnRoomView('room');
          }}
          onEnterArena={handleEnterArena}
          onBack={() => setScreen('lobby')}
        />
      </>
    );
  }

  if (screen === 'friends') {
    return (
      <>
        {globalNotifications}
        <FriendsPage
          user={user}
          token={token}
          unreadDmCount={chat.unreadDmCount}
          onOpenDmChat={(partner) => {
            setDmInitialPartner(partner ?? null);
            setChatDefaultTab('dm');
            setChatOpen(true);
          }}
          onBack={() => setScreen('lobby')}
        />
        {chatModal}
      </>
    );
  }

  if (screen === 'settings') {
    return (
      <>
        {globalNotifications}
        <SettingsPage
          user={user}
          save={save}
          onUpdateHud={updateHud}
          onResetHud={resetHud}
          onLogout={handleLogout}
          onBack={() => setScreen('lobby')}
        />
      </>
    );
  }

  const profileModal = profileOpen ? (
    <ProfileModal
      user={user}
      save={save}
      outfits={outfits}
      currentOutfit={currentOutfit}
      ritmons={ritmons}
      onChangeName={setDisplayName}
      onChangeAvatar={setProfileAvatar}
      onClose={() => setProfileOpen(false)}
    />
  ) : null;

  const adminModal =
    adminOpen && isAdmin ? (
      <AdminDashboardModal
        token={token}
        ritmons={ritmons}
        currentMapKey={hudState.mapKey || save.currentMap}
        onTeleport={handleAdminTeleport}
        onSyncSave={(rawSave) => applyRemoteSaveSync(rawSave as Partial<typeof save>)}
        onDeleteChat={(ch, id) => void chat.deleteChatMessage(ch, id)}
        onClose={() => setAdminOpen(false)}
      />
    ) : null;

  if (screen === 'lobby' || screen === 'auth') {
    return (
      <>
        {globalNotifications}
        <MainLobby
          user={user}
          save={save}
          currentOutfit={currentOutfit}
          ritmons={ritmons}
          onNavigate={setScreen}
          onOpenProfile={() => setProfileOpen(true)}
          onOpenAdmin={isAdmin ? () => setAdminOpen(true) : undefined}
          onTestSheruArena={() => setSheruDemoOpen(true)}
          unreadDmCount={chat.unreadDmCount}
          onLogout={handleLogout}
          onPlay={handlePlay}
        />
        {profileModal}
        {adminModal}
        {sheruDemoOpen && (
          <RealTimeArenaBattle
            request={{
              kind: 'trainer',
              mapKey: 'pehla',
              opponentName: 'Arena Sparring Duo',
              introLine: 'Test Ritmon_01 Sheru in the Emerald Meadow Real-Time Arena!',
              enemies: [
                { speciesId: 'firebud', level: 22 },
                { speciesId: 'lilbloom', level: 24 },
              ],
              rewardCoins: 0,
              rewardPlayerXp: 0,
              canRun: true,
              canCapture: false,
            }}
            save={save}
            ritmons={ritmons}
            typeChart={typeChart}
            items={items}
            isPrototypeShowcase
            onConsumeItem={() => {}}
            onFinish={() => setSheruDemoOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <main className="world-container">
      {globalNotifications}
      <PhaserCanvas
        myUserId={user.id}
        arenaTeam={activeArenaOverride?.team ?? null}
        arenaSlot={activeArenaOverride?.slot ?? null}
        isSpectator={isSpectator}
        eliminatedUserIds={activeArenaOverride?.eliminatedUserIds ?? []}
        save={
          activeArenaOverride
            ? {
                ...save,
                currentMap: activeArenaOverride.mapKey,
                posX: activeArenaOverride.x,
                posY: activeArenaOverride.y,
                facing: activeArenaOverride.facing,
              }
            : save
        }
        ritmons={ritmons}
        overlayActive={overlayActive}
        virtualInputRef={virtualInputRef}
        remotePlayersRef={chat.remotePlayersRef}
        chatBubblesRef={chat.chatBubblesRef}
        onWorldMove={chat.emitWorldMove}
        onHealPadUsed={healAllRitmons}
        onAutoArenaFight={handleAutoArenaFight}
        onChallengeOverworldPvp={handleChallengeOverworldPvp}
        onHudUpdate={setHudState}
        onSaveLocation={handleSaveWorldLocationSafe}
        onOpenStarterPicker={handleOpenStarterPicker}
        onOpenShop={handleOpenShop}
        onOpenHealCenter={handleOpenHealCenter}
        onStartBattle={handleStartBattle}
        onUpdateLostGirlQuest={setLostGirlQuest}
        onUpdateHoneyQuest={setHoneyQuest}
        onUpdateForestHuntQuest={setForestHuntQuest}
        onUpdateMountainBrotherQuest={setMountainBrotherQuest}
        onClaimCaveTreasure={claimCaveTreasure}
        onUpdateAxeQuest={setAxeQuest}
        onUpdateRopeQuest={setRopeQuest}
        onUpdateTorchQuest={setTorchQuest}
        onUnlockVillage1Portal={unlockVillage1Portal}
        onClaimWorldChest={claimWorldChest}
        onUpdateGhostEscortQuest={setGhostEscortQuest}
        onUpdateFishQuest={setFishQuest}
        onCatchJungleFish={catchJungleFish}
        onUpdateJungleBoyQuest={setJungleBoyQuest}
        onUpdateKingdomBossQuest={setKingdomBossQuest}
        onGameReady={handleGameReady}
      />

      {!overlayActive && (
        <WorldHUD
          save={save}
          outfit={currentOutfit}
          hudState={hudState}
          inArenaRoom={Boolean(activeArenaOverride)}
          isSpectator={isSpectator}
          arenaRoundBanner={
            activeArenaOverride
              ? activeArenaOverride.mode === '20p'
                ? `⚔ RD ${activeArenaOverride.currentRound}/${activeArenaOverride.totalRounds} · 20P`
                : `⚔ RD ${activeArenaOverride.currentRound}/${activeArenaOverride.totalRounds} · A ${activeArenaOverride.teamAScore}-${activeArenaOverride.teamBScore} B`
              : null
          }
          onOpenArenaLeaderboard={activeArenaOverride ? handleOpenArenaLeaderboard : undefined}
          onOpenMap={() => setMapOpen(true)}
          onOpenProfile={() => setProfileOpen(true)}
          onOpenAdmin={isAdmin ? () => setAdminOpen(true) : undefined}
          virtualInputRef={virtualInputRef}
          onInteract={() => gameApiRef.current.interact()}
          onDismissDialogue={() => gameApiRef.current.dismissDialogue()}
          onDialogueAction={(actionId) => gameApiRef.current.dialogueAction(actionId)}
          onOpenBag={handleOpenBag}
          onOpenChat={() => {
            setChatDefaultTab('global');
            setChatOpen(true);
          }}
          onOpenInvite={() => setInviteOpen(true)}
          unreadChatCount={chat.unreadCount}
          onReturnToLobby={() => void handleExitWorld()}
        />
      )}

      {starterOpen && (
        <StarterPickerOverlay
          ritmons={ritmons}
          moves={moves}
          onPickStarter={(speciesId) => {
            chooseStarter(speciesId);
            setStarterOpen(false);
          }}
        />
      )}

      {shopMode && (
        <ItemShopOverlay
          save={save}
          items={items}
          ritmons={ritmons}
          mode={shopMode}
          inCave={inCave}
          onUseEscapeRope={handleUseEscapeRope}
          onBuy={buyItem}
          onUseHeal={useHealItemOutOfBattle}
          onUseExpPotion={useExpPotionOutOfBattle}
          onReorderTeam={reorderActiveTeam}
          onClose={() => setShopMode(null)}
        />
      )}

      {mapOpen && (
        <WorldMapOverlay
          save={save}
          currentMapKey={hudState.mapKey}
          tileX={hudState.tileX}
          tileY={hudState.tileY}
          onClose={() => setMapOpen(false)}
        />
      )}

      {profileModal}
      {adminModal}

      {inviteOpen && (
        <InvitePlayersModal
          token={token}
          areaName={hudState.areaName}
          onInvite={(targetUserId, displayName) => {
            chat.sendWorldInvite({
              targetUserId,
              mapKey: hudState.mapKey,
              areaName: hudState.areaName,
              x: hudState.tileX * 32 + 16,
              y: hudState.tileY * 32 + 16,
            });
            chat.pushNotification({
              id: `inv_sent_${Date.now()}`,
              kind: 'info',
              text: `📨 Invited ${displayName} to ${hudState.areaName}!`,
            });
          }}
          onClose={() => setInviteOpen(false)}
        />
      )}

      {chatModal}

      {healNurseTitle && (
        <HealCenterOverlay
          save={save}
          ritmons={ritmons}
          nurseTitle={healNurseTitle}
          onHealAll={healAllRitmons}
          onClose={() => setHealNurseTitle(null)}
        />
      )}

      {activeBattle && (activeBattle.pvpDuelId || chat.pvpLiveState) && (
        <BattleOverlay
          request={activeBattle}
          save={save}
          outfit={currentOutfit}
          ritmons={ritmons}
          moves={moves}
          typeChart={typeChart}
          vfxSheet={vfxSheet}
          items={items}
          livePvpView={chat.pvpLiveState}
          onSendPvpAction={chat.sendPvpAction}
          registerPvpTurnListener={chat.registerPvpTurnListener}
          onConsumeItem={consumeInventoryItem}
          onFinish={handleBattleFinish}
        />
      )}

      {activeBattle && !activeBattle.pvpDuelId && !chat.pvpLiveState && (
        <RealTimeArenaBattle
          request={activeBattle}
          save={save}
          ritmons={ritmons}
          typeChart={typeChart}
          items={items}
          onConsumeItem={consumeInventoryItem}
          onFinish={handleBattleFinish}
        />
      )}

      {!activeBattle && pendingEvolutions[0] && (() => {
        const evo = pendingEvolutions[0];
        const fromSp = ritmons.find((r) => r.id === evo.fromSpeciesId) ?? ritmons[0];
        const toSp = ritmons.find((r) => r.id === evo.toSpeciesId) ?? fromSp;
        if (!fromSp || !toSp) return null;
        return (
          <EvolutionOverlay
            evolution={evo}
            fromSpecies={fromSp}
            toSpecies={toSp}
            onContinue={dismissPendingEvolution}
          />
        );
      })()}

      {!activeBattle && pendingEvolutions.length === 0 && activeMoveLearn && activeMoveLearnInst && activeMoveLearnSp && (
        <MoveLearnOverlay
          pending={activeMoveLearn}
          ritmonInst={activeMoveLearnInst}
          species={activeMoveLearnSp}
          moves={moves}
          onReplaceMove={replaceRitmonMove}
          onSkip={skipPendingMoveLearn}
        />
      )}
    </main>
  );
}
