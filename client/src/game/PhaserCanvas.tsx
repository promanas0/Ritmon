import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import type {
  AxeQuestStatus,
  BattleRequest,
  Direction,
  FishQuestStatus,
  ForestHuntQuestStatus,
  GhostEscortQuestStatus,
  HoneyQuestStatus,
  JungleBoyQuestStatus,
  KingdomBossQuestStatus,
  LostGirlQuestStatus,
  MountainBrotherQuestStatus,
  PlayerSave,
  RitmonSpecies,
  RopeQuestStatus,
  TorchQuestStatus,
  VirtualInputState,
  WorldChestReward,
  WorldHudState,
} from '../types/game';
import type { HeadChatBubble, LiveWorldPlayer } from '../state/useGlobalChat';
import { BootScene } from './scenes/BootScene';
import { WorldScene, type WorldSceneBridge } from './scenes/WorldScene';

interface PhaserCanvasProps {
  myUserId: string;
  arenaTeam?: 'A' | 'B' | null;
  arenaSlot?: number | null;
  isSpectator?: boolean;
  eliminatedUserIds?: string[];
  save: PlayerSave;
  ritmons: RitmonSpecies[];
  overlayActive: boolean;
  virtualInputRef: React.MutableRefObject<VirtualInputState>;
  remotePlayersRef: React.MutableRefObject<LiveWorldPlayer[]>;
  chatBubblesRef?: React.MutableRefObject<Record<string, HeadChatBubble>>;
  onWorldMove: (payload: {
    mapKey: string;
    x: number;
    y: number;
    facing: Direction;
    moving: boolean;
    running: boolean;
    outfitId: string;
    level: number;
    displayName: string;
    team?: 'A' | 'B' | null;
  }) => void;
  onHealPadUsed: () => void;
  onAutoArenaFight: (opponent: LiveWorldPlayer) => void;
  onChallengeOverworldPvp: (opponent: LiveWorldPlayer) => void;
  onHudUpdate: (state: WorldHudState) => void;
  onSaveLocation: (mapKey: string, regionName: string, x: number, y: number, facing: Direction) => void;
  onOpenStarterPicker: () => void;
  onOpenShop: () => void;
  onOpenHealCenter: (nurseTitle: string) => void;
  onStartBattle: (req: BattleRequest) => void;
  onUpdateLostGirlQuest: (status: LostGirlQuestStatus, grantReward?: boolean) => void;
  onUpdateHoneyQuest: (status: HoneyQuestStatus, completeWithReward?: boolean) => void;
  onUpdateForestHuntQuest: (status: ForestHuntQuestStatus, grantReward?: boolean) => void;
  onUpdateMountainBrotherQuest: (status: MountainBrotherQuestStatus, grantReward?: boolean) => void;
  onClaimCaveTreasure: () => boolean;
  onUpdateAxeQuest: (status: AxeQuestStatus) => void;
  onUpdateRopeQuest: (status: RopeQuestStatus) => void;
  onUpdateTorchQuest: (status: TorchQuestStatus) => void;
  onUnlockVillage1Portal: () => void;
  onClaimWorldChest: (chestId: string, reward: WorldChestReward) => boolean;
  onUpdateGhostEscortQuest: (status: GhostEscortQuestStatus, grantReward?: boolean) => void;
  onUpdateFishQuest: (status: FishQuestStatus, grantReward?: boolean) => void;
  onCatchJungleFish: () => number;
  onUpdateJungleBoyQuest: (status: JungleBoyQuestStatus, grantReward?: boolean) => void;
  onUpdateKingdomBossQuest: (status: KingdomBossQuestStatus, grantReward?: boolean) => void;
  onGameReady: (api: {
    interact: () => void;
    dismissDialogue: () => void;
    dialogueAction: (actionId: string) => void;
    teleportToMap: (mapKey: string, x: number, y: number, facing?: Direction) => void;
  }) => void;
}

export function PhaserCanvas(props: PhaserCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  // Keep latest props in a ref so React state/socket/HUD updates NEVER destroy & recreate Phaser.Game!
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const parent = mountRef.current;
    if (!parent) return;

    const bridge: WorldSceneBridge = {
      get myUserId() {
        return propsRef.current.myUserId;
      },
      get arenaTeam() {
        return propsRef.current.arenaTeam;
      },
      get arenaSlot() {
        return propsRef.current.arenaSlot;
      },
      get isSpectator() {
        return Boolean(propsRef.current.isSpectator);
      },
      get eliminatedUserIds() {
        return propsRef.current.eliminatedUserIds ?? [];
      },
      getSave: () => propsRef.current.save,
      get ritmons() {
        return propsRef.current.ritmons;
      },
      get virtualInput() {
        return propsRef.current.virtualInputRef.current;
      },
      isOverlayActive: () => propsRef.current.overlayActive,
      getRemotePlayers: () => propsRef.current.remotePlayersRef.current,
      getChatBubbles: () => propsRef.current.chatBubblesRef?.current ?? {},
      onWorldMove: (payload) => propsRef.current.onWorldMove(payload),
      onHealPadUsed: () => propsRef.current.onHealPadUsed(),
      onAutoArenaFight: (opp) => propsRef.current.onAutoArenaFight(opp),
      onChallengeOverworldPvp: (opp) => propsRef.current.onChallengeOverworldPvp(opp),
      onHudUpdate: (state) => propsRef.current.onHudUpdate(state),
      onSaveLocation: (mapKey, regionName, x, y, facing) =>
        propsRef.current.onSaveLocation(mapKey, regionName, x, y, facing),
      onOpenStarterPicker: () => propsRef.current.onOpenStarterPicker(),
      onOpenShop: () => propsRef.current.onOpenShop(),
      onOpenHealCenter: (title) => propsRef.current.onOpenHealCenter(title),
      onStartBattle: (req) => propsRef.current.onStartBattle(req),
      onUpdateLostGirlQuest: (status, grantReward) =>
        propsRef.current.onUpdateLostGirlQuest(status, grantReward),
      onUpdateHoneyQuest: (status, completeWithReward) =>
        propsRef.current.onUpdateHoneyQuest(status, completeWithReward),
      onUpdateForestHuntQuest: (status, grantReward) =>
        propsRef.current.onUpdateForestHuntQuest(status, grantReward),
      onUpdateMountainBrotherQuest: (status, grantReward) =>
        propsRef.current.onUpdateMountainBrotherQuest(status, grantReward),
      onClaimCaveTreasure: () => propsRef.current.onClaimCaveTreasure(),
      onUpdateAxeQuest: (status) => propsRef.current.onUpdateAxeQuest(status),
      onUpdateRopeQuest: (status) => propsRef.current.onUpdateRopeQuest(status),
      onUpdateTorchQuest: (status) => propsRef.current.onUpdateTorchQuest(status),
      onUnlockVillage1Portal: () => propsRef.current.onUnlockVillage1Portal(),
      onClaimWorldChest: (chestId, reward) => propsRef.current.onClaimWorldChest(chestId, reward),
      onUpdateGhostEscortQuest: (status, grantReward) =>
        propsRef.current.onUpdateGhostEscortQuest(status, grantReward),
      onUpdateFishQuest: (status, grantReward) => propsRef.current.onUpdateFishQuest(status, grantReward),
      onCatchJungleFish: () => propsRef.current.onCatchJungleFish(),
      onUpdateJungleBoyQuest: (status, grantReward) =>
        propsRef.current.onUpdateJungleBoyQuest(status, grantReward),
      onUpdateKingdomBossQuest: (status, grantReward) =>
        propsRef.current.onUpdateKingdomBossQuest(status, grantReward),
    };

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: parent.clientWidth || window.innerWidth,
      height: parent.clientHeight || window.innerHeight,
      backgroundColor: '#13281d',
      pixelArt: false,
      roundPixels: false,
      antialias: true,
      antialiasGL: true,
      powerPreference: 'high-performance',
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { x: 0, y: 0 },
          fixedStep: false,
          debug: false,
        },
      },
      fps: {
        smoothStep: true,
      },
      scene: [BootScene, WorldScene],
    });

    game.registry.set('bridge', bridge);

    propsRef.current.onGameReady({
      interact: () => {
        const scene = game.scene.getScene('WorldScene');
        if (scene?.scene.isActive()) scene.events.emit('trigger-interact');
      },
      dismissDialogue: () => {
        const scene = game.scene.getScene('WorldScene');
        if (scene?.scene.isActive()) scene.events.emit('dismiss-dialogue');
      },
      dialogueAction: (actionId: string) => {
        const scene = game.scene.getScene('WorldScene');
        if (scene?.scene.isActive()) scene.events.emit('dialogue-action', actionId);
      },
      teleportToMap: (mapKey: string, x: number, y: number, facing?: Direction) => {
        const scene = game.scene.getScene('WorldScene');
        if (scene?.scene.isActive()) scene.events.emit('teleport-map', { mapKey, x, y, facing });
      },
    });

    return () => {
      game.destroy(true);
    };
  }, []);

  return <div ref={mountRef} className="phaser-mount" aria-label="RITMON Open World Canvas" />;
}
