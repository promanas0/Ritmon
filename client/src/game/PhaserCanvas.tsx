import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import type {
  BattleRequest,
  Direction,
  LostGirlQuestStatus,
  PlayerSave,
  RitmonSpecies,
  VirtualInputState,
  WorldHudState,
} from '../types/game';
import type { LiveWorldPlayer } from '../state/useGlobalChat';
import { BootScene } from './scenes/BootScene';
import { WorldScene, type WorldSceneBridge } from './scenes/WorldScene';

interface PhaserCanvasProps {
  myUserId: string;
  save: PlayerSave;
  ritmons: RitmonSpecies[];
  overlayActive: boolean;
  virtualInputRef: React.MutableRefObject<VirtualInputState>;
  remotePlayersRef: React.MutableRefObject<LiveWorldPlayer[]>;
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
  }) => void;
  onHealPadUsed: () => void;
  onHudUpdate: (state: WorldHudState) => void;
  onSaveLocation: (mapKey: string, regionName: string, x: number, y: number, facing: Direction) => void;
  onOpenStarterPicker: () => void;
  onOpenShop: () => void;
  onOpenHealCenter: (nurseTitle: string) => void;
  onStartBattle: (req: BattleRequest) => void;
  onUpdateLostGirlQuest: (status: LostGirlQuestStatus, grantReward?: boolean) => void;
  onGameReady: (api: {
    interact: () => void;
    dismissDialogue: () => void;
    dialogueAction: (actionId: string) => void;
  }) => void;
}

export function PhaserCanvas({
  myUserId,
  save,
  ritmons,
  overlayActive,
  virtualInputRef,
  remotePlayersRef,
  onWorldMove,
  onHealPadUsed,
  onHudUpdate,
  onSaveLocation,
  onOpenStarterPicker,
  onOpenShop,
  onOpenHealCenter,
  onStartBattle,
  onUpdateLostGirlQuest,
  onGameReady,
}: PhaserCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const overlayRef = useRef(overlayActive);
  overlayRef.current = overlayActive;
  const ritmonsRef = useRef(ritmons);
  ritmonsRef.current = ritmons;

  useEffect(() => {
    const parent = mountRef.current;
    if (!parent) return;

    const bridge: WorldSceneBridge = {
      myUserId,
      getSave: () => saveRef.current,
      ritmons: ritmonsRef.current,
      virtualInput: virtualInputRef.current,
      isOverlayActive: () => overlayRef.current,
      getRemotePlayers: () => remotePlayersRef.current,
      onWorldMove,
      onHealPadUsed,
      onHudUpdate,
      onSaveLocation,
      onOpenStarterPicker,
      onOpenShop,
      onOpenHealCenter,
      onStartBattle,
      onUpdateLostGirlQuest,
    };

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: parent.clientWidth || window.innerWidth,
      height: parent.clientHeight || window.innerHeight,
      backgroundColor: '#13281d',
      pixelArt: true,
      roundPixels: true,
      antialias: false,
      powerPreference: 'high-performance',
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      physics: {
        default: 'arcade',
        arcade: {
          gravity: { x: 0, y: 0 },
          debug: false,
        },
      },
      scene: [BootScene, WorldScene],
    });

    game.registry.set('bridge', bridge);

    onGameReady({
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
    });

    return () => {
      game.destroy(true);
    };
  }, [
    myUserId,
    onGameReady,
    onHealPadUsed,
    onHudUpdate,
    onOpenHealCenter,
    onOpenShop,
    onOpenStarterPicker,
    onSaveLocation,
    onStartBattle,
    onUpdateLostGirlQuest,
    onWorldMove,
    remotePlayersRef,
    virtualInputRef,
  ]);

  return <div ref={mountRef} className="phaser-mount" aria-label="RITMON Open World Canvas" />;
}
