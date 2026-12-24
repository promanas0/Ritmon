import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppScreen, BattleRequest, BattleResult, VirtualInputState, WorldHudState } from './types/game';
import { useGameStore } from './state/useGameStore';
import { AuthScreen } from './components/AuthScreen';
import { MainLobby } from './components/MainLobby';
import { CharactersPage } from './components/pages/CharactersPage';
import { RitmonsPage } from './components/pages/RitmonsPage';
import { BattleRoomsPage, FriendsPage, SettingsPage } from './components/pages/LobbySubPages';
import { PhaserCanvas } from './game/PhaserCanvas';
import { markTrainerDefeatedSync } from './game/scenes/WorldScene';
import { WorldHUD } from './components/WorldHUD';
import { StarterPickerOverlay } from './components/world/StarterPickerOverlay';
import { ItemShopOverlay } from './components/world/ItemShopOverlay';
import { HealCenterOverlay } from './components/world/HealCenterOverlay';
import { BattleOverlay } from './components/world/BattleOverlay';
import { MoveLearnOverlay } from './components/world/MoveLearnOverlay';
import { GlobalChatPanel } from './components/world/GlobalChatPanel';
import { useGlobalChat } from './state/useGlobalChat';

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
  // Removed startup loading screen — opens directly to Auth or Lobby!
  const [screen, setScreen] = useState<AppScreen>('auth');
  const [hudState, setHudState] = useState<WorldHudState>(INITIAL_HUD);
  const [activeArenaOverride, setActiveArenaOverride] = useState<{
    mapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p';
    x: number;
    y: number;
    facing: 'up' | 'down' | 'left' | 'right';
  } | null>(null);
  const [starterOpen, setStarterOpen] = useState(false);
  const [shopMode, setShopMode] = useState<'shop' | 'bag' | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [healNurseTitle, setHealNurseTitle] = useState<string | null>(null);
  const [activeBattle, setActiveBattle] = useState<BattleRequest | null>(null);

  const virtualInputRef = useRef<VirtualInputState>({ dx: 0, dy: 0, running: false });
  const gameApiRef = useRef<{
    interact: () => void;
    dismissDialogue: () => void;
    dialogueAction: (actionId: string) => void;
  }>({
    interact: () => {},
    dismissDialogue: () => {},
    dialogueAction: () => {},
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
    outfits,
    currentOutfit,
    authSubmit,
    logout,
    setOutfit,
    setDisplayName,
    chooseStarter,
    toggleActiveTeam,
    buyItem,
    consumeInventoryItem,
    useHealItemOutOfBattle,
    healAllRitmons,
    replaceRitmonMove,
    skipPendingMoveLearn,
    applyBattleResult,
    setLostGirlQuest,
    updateHud,
    resetHud,
    saveWorldLocation,
  } = useGameStore();

  const chat = useGlobalChat(token, chatOpen);

  const leadPartner = useMemo(() => {
    const firstId = save.activeTeamIds[0];
    const owned = save.collection.find((c) => c.instanceId === firstId);
    return owned ? ritmons.find((r) => r.id === owned.speciesId) : undefined;
  }, [save.activeTeamIds, save.collection, ritmons]);

  // Auto-enter Lobby immediately once existing session token is verified (no loading screen!)
  useEffect(() => {
    if (authChecked && user && screen === 'auth') {
      setScreen('lobby');
    }
  }, [authChecked, user, screen]);

  const handleAuthSuccess = useCallback(() => setScreen('lobby'), []);

  const handleLogout = useCallback(() => {
    chat.leaveWorld();
    logout();
    setActiveArenaOverride(null);
    setStarterOpen(false);
    setShopMode(null);
    setChatOpen(false);
    setHealNurseTitle(null);
    setActiveBattle(null);
    setScreen('auth');
  }, [chat, logout]);

  const VILLAGE1_MAPS = useMemo(
    () => new Set(['pehla', 'pehla_house01', 'pehla_house02', 'pehla_lab', 'pehla_inn', 'pehla_house05']),
    []
  );

  const handlePlay = useCallback(() => {
    // Main PLAY button ALWAYS enters the Main Open-World Map (NEVER a temporary Battle Arena!)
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
        }
        setScreen('world');
      }
    );
    window.setTimeout(() => {
      setScreen((prev) => (prev === 'lobby' ? 'world' : prev));
    }, 450);
  }, [VILLAGE1_MAPS, chat, save, saveWorldLocation]);

  const handleReturnToLobby = useCallback(() => {
    chat.leaveWorld();
    setActiveArenaOverride(null);
    virtualInputRef.current = { dx: 0, dy: 0, running: false };
    setStarterOpen(false);
    setShopMode(null);
    setChatOpen(false);
    setHealNurseTitle(null);
    setActiveBattle(null);
    setScreen('lobby');
  }, [chat]);

  const handleGameReady = useCallback(
    (api: { interact: () => void; dismissDialogue: () => void; dialogueAction: (actionId: string) => void }) => {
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
    },
    [applyBattleResult]
  );

  const handleEnterArena = useCallback(
    (arenaMapKey: 'arena_1v1' | 'arena_2v2' | 'arena_4v4' | 'arena_20p') => {
      const spawns: Record<typeof arenaMapKey, { x: number; y: number; name: string }> = {
        arena_1v1: { x: 10 * 32 + 16, y: 12 * 32 + 16, name: '1v1 Duel Stadium' },
        arena_2v2: { x: 7 * 32 + 16, y: 17 * 32 + 16, name: '2v2 River Colosseum' },
        arena_4v4: { x: 6 * 32 + 16, y: 23 * 32 + 16, name: '4v4 Grand Colosseum' },
        arena_20p: { x: 48 * 32 + 16, y: 36 * 32 + 16, name: '20P Grand Emperor Colosseum' },
      };
      const sp = spawns[arenaMapKey];
      // Do NOT overwrite saved main-world map! Use temporary arena override so main PLAY always returns to open world!
      setActiveArenaOverride({ mapKey: arenaMapKey, x: sp.x, y: sp.y, facing: 'right' });
      chat.joinWorld({
        mapKey: arenaMapKey,
        x: sp.x,
        y: sp.y,
        facing: 'right',
        outfitId: save.outfitId,
        level: save.level,
        displayName: save.displayName,
        starterChosen: save.starterChosen,
      });
      setScreen('world');
    },
    [chat, save.displayName, save.level, save.outfitId, save.starterChosen]
  );

  const handleSaveWorldLocationSafe = useCallback(
    (mapKey: string, regionName: string, x: number, y: number, facing: 'up' | 'down' | 'left' | 'right') => {
      // Never persist temporary Battle Arena coordinates into the player's main open-world save!
      if (mapKey.startsWith('arena_')) return;
      saveWorldLocation(mapKey, regionName, x, y, facing);
    },
    [saveWorldLocation]
  );

  const activeMoveLearn = pendingMoveLearns[0] ?? null;
  const activeMoveLearnInst = activeMoveLearn
    ? save.collection.find((c) => c.instanceId === activeMoveLearn.instanceId)
    : undefined;
  const activeMoveLearnSp = activeMoveLearn ? ritmons.find((r) => r.id === activeMoveLearn.speciesId) : undefined;

  const overlayActive = Boolean(starterOpen || shopMode || chatOpen || healNurseTitle || activeBattle || activeMoveLearn);

  if (!user || screen === 'auth') {
    return <AuthScreen onSubmit={authSubmit} onSuccess={handleAuthSuccess} />;
  }

  if (screen === 'characters') {
    return (
      <CharactersPage
        save={save}
        outfits={outfits}
        currentOutfit={currentOutfit}
        partnerRitmon={leadPartner}
        onSelectOutfit={setOutfit}
        onChangeName={setDisplayName}
        onBack={() => setScreen('lobby')}
      />
    );
  }

  if (screen === 'ritmons') {
    return (
      <RitmonsPage
        save={save}
        ritmons={ritmons}
        moves={moves}
        onToggleTeam={toggleActiveTeam}
        onBack={() => setScreen('lobby')}
      />
    );
  }

  if (screen === 'battle_rooms') {
    return (
      <BattleRoomsPage
        user={user}
        token={token}
        save={save}
        onEnterArena={handleEnterArena}
        onBack={() => setScreen('lobby')}
      />
    );
  }

  if (screen === 'friends') {
    return <FriendsPage user={user} token={token} onBack={() => setScreen('lobby')} />;
  }

  if (screen === 'settings') {
    return (
      <SettingsPage
        user={user}
        save={save}
        onUpdateHud={updateHud}
        onResetHud={resetHud}
        onLogout={handleLogout}
        onBack={() => setScreen('lobby')}
      />
    );
  }

  if (screen === 'lobby') {
    return (
      <>
        <MainLobby
          user={user}
          save={save}
          currentOutfit={currentOutfit}
          ritmons={ritmons}
          onNavigate={setScreen}
          onOpenChat={() => setChatOpen(true)}
          unreadChatCount={chat.unreadCount}
          onLogout={handleLogout}
          onPlay={handlePlay}
        />
        {chatOpen && (
          <GlobalChatPanel
            token={token}
            myUserId={user.id}
            myPlayerCode={save.playerCode}
            messages={chat.messages}
            dmMessages={chat.dmMessages}
            onlineCount={chat.onlineCount}
            connected={chat.connected}
            errorMsg={chat.errorMsg}
            onSendGlobal={chat.sendMessage}
            onLoadDm={chat.loadDirectThread}
            onSendDm={chat.sendDirectMessage}
            onClose={() => setChatOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <main className="world-container">
      <PhaserCanvas
        myUserId={user.id}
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
        onWorldMove={chat.emitWorldMove}
        onHealPadUsed={healAllRitmons}
        onHudUpdate={setHudState}
        onSaveLocation={handleSaveWorldLocationSafe}
        onOpenStarterPicker={handleOpenStarterPicker}
        onOpenShop={handleOpenShop}
        onOpenHealCenter={handleOpenHealCenter}
        onStartBattle={handleStartBattle}
        onUpdateLostGirlQuest={setLostGirlQuest}
        onGameReady={handleGameReady}
      />

      {!overlayActive && (
        <WorldHUD
          save={save}
          outfit={currentOutfit}
          hudState={hudState}
          worldServerInfo={chat.worldServerInfo}
          virtualInputRef={virtualInputRef}
          onInteract={() => gameApiRef.current.interact()}
          onDismissDialogue={() => gameApiRef.current.dismissDialogue()}
          onDialogueAction={(actionId) => gameApiRef.current.dialogueAction(actionId)}
          onOpenBag={handleOpenBag}
          onOpenChat={() => setChatOpen(true)}
          unreadChatCount={chat.unreadCount}
          onReturnToLobby={handleReturnToLobby}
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
          onBuy={buyItem}
          onUseHeal={useHealItemOutOfBattle}
          onClose={() => setShopMode(null)}
        />
      )}

      {chatOpen && (
        <GlobalChatPanel
          token={token}
          myUserId={user.id}
          myPlayerCode={save.playerCode}
          messages={chat.messages}
          dmMessages={chat.dmMessages}
          onlineCount={chat.onlineCount}
          connected={chat.connected}
          errorMsg={chat.errorMsg}
          currentLocation={{
            mapKey: hudState.mapKey,
            areaName: hudState.areaName,
            tileX: hudState.tileX,
            tileY: hudState.tileY,
          }}
          onSendGlobal={chat.sendMessage}
          onLoadDm={chat.loadDirectThread}
          onSendDm={chat.sendDirectMessage}
          onClose={() => setChatOpen(false)}
        />
      )}

      {healNurseTitle && (
        <HealCenterOverlay
          save={save}
          ritmons={ritmons}
          nurseTitle={healNurseTitle}
          onHealAll={healAllRitmons}
          onClose={() => setHealNurseTitle(null)}
        />
      )}

      {activeBattle && (
        <BattleOverlay
          request={activeBattle}
          save={save}
          outfit={currentOutfit}
          ritmons={ritmons}
          moves={moves}
          typeChart={typeChart}
          vfxSheet={vfxSheet}
          items={items}
          onConsumeItem={consumeInventoryItem}
          onFinish={handleBattleFinish}
        />
      )}

      {!activeBattle && activeMoveLearn && activeMoveLearnInst && activeMoveLearnSp && (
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
