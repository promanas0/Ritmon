import Phaser from 'phaser';
import { DEFAULT_OUTFITS } from '../../state/useGameStore';
import type { WorldSceneBridge } from './WorldScene';

const CUSTOM_NPCS = [
  'npc_blacksmith',
  'npc_innkeeper',
  'npc_shopkeeper',
  'npc_guide',
  'npc_nurse',
  'npc_professor',
  'npc_gardener',
  'npc_mystic',
  'npc_little_girl',
] as const;

// Preload ALL 9 project tileset PNGs upfront once so house exits & map transitions are 100% instant with ZERO blank screens!
const ALL_TILESETS = [
  'tilesets/base.png',
  'tilesets/image-1187b665a0b951873e1f9d6b4e40f6f07593a4d1ffd5a3e59783b93f9579b159.png',
  'tilesets/image-310976144b69bea6f47af1ee7681668a29126ef92680500a9f76a16ce2587fd6.png',
  'tilesets/image-46e75662668cb00c3658b2ac96e37660cc0ca326375dfc68cb2b8e5789ee1684.png',
  'tilesets/image-537badaa7397d8edb087162a828baa70a560d02e640d3747ee99720693af9c35.png',
  'tilesets/image-5f6dc193a5412d525895be13eb6560314f822fd169e538c8dd4c020bbaade253.png',
  'tilesets/image-800bc84d920b811a28f9068de21162b84f55dab5b7c6a244967b0b6199027c71.png',
  'tilesets/image-ae3dfaa489a3daaed25ca9fa7d708cf428784d2840f49057bdd2489dc655ad08.png',
  'tilesets/image-bd07f98aedc1acf867e1ac672e507a2ad8321ccf3063af8722c188d00ce3d90b.png',
] as const;

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    for (const outfit of DEFAULT_OUTFITS) {
      this.load.spritesheet(outfit.id, outfit.spriteSheet, {
        frameWidth: 32,
        frameHeight: 32,
      });
    }

    for (const npcKey of CUSTOM_NPCS) {
      this.load.image(npcKey, `/sprites/npcs/${npcKey}.png`);
    }

    for (const tsPath of ALL_TILESETS) {
      this.load.image(`tex_${tsPath}`, `/${tsPath}`);
    }

    // Preload tiny 32x32 overworld Ritmon sprites upfront so wild tall-grass pop-out ambushes always show instantly!
    const bridge = this.registry.get('bridge') as WorldSceneBridge | undefined;
    for (const sp of bridge?.ritmons ?? []) {
      const url = `/${sp.overworldSprite.replace(/^public\//, '')}`;
      this.load.image(`ow_${sp.id}`, url);
    }
  }

  create(): void {
    // Generate crisp Pokémon-style 32x32 BIG TALL GRASS patch tile texture for unmistakable wild grass zones!
    if (!this.textures.exists('tall_grass_patch')) {
      const g = this.add.graphics();
      // Deep shaded wild grass base
      g.fillStyle(0x14532d, 0.72);
      g.fillRoundedRect(1, 5, 30, 26, 5);
      // Layered lush tall grass blades (back row)
      const backBlades = [3, 9, 15, 21, 27];
      for (const bx of backBlades) {
        g.fillStyle(0x166534, 1);
        g.fillTriangle(bx - 3, 24, bx, 4, bx + 3, 24);
        g.fillStyle(0x22c55e, 1);
        g.fillTriangle(bx - 2, 23, bx, 6, bx + 2, 23);
      }
      // Front bright emerald blades with crisp pixel tips
      const frontBlades = [5, 11, 17, 23, 28];
      for (const bx of frontBlades) {
        g.fillStyle(0x15803d, 1);
        g.fillTriangle(bx - 3, 30, bx - 1, 10, bx + 3, 30);
        g.fillStyle(0x4ade80, 1);
        g.fillTriangle(bx - 2, 29, bx - 1, 12, bx + 2, 29);
        g.fillStyle(0x86efac, 1);
        g.fillRect(bx - 1, 12, 2, 3);
      }
      g.generateTexture('tall_grass_patch', 32, 32);
      g.destroy();
    }

    const dirs = [
      { key: 'down', row: 0 },
      { key: 'left', row: 1 },
      { key: 'right', row: 2 },
      { key: 'up', row: 3 },
    ];

    for (const outfit of DEFAULT_OUTFITS) {
      for (const dir of dirs) {
        const start = dir.row * 4;
        const walkKey = `${outfit.id}_walk_${dir.key}`;
        if (!this.anims.exists(walkKey)) {
          this.anims.create({
            key: walkKey,
            frames: this.anims.generateFrameNumbers(outfit.id, { start, end: start + 3 }),
            frameRate: 8,
            repeat: -1,
          });
        }
        const runKey = `${outfit.id}_run_${dir.key}`;
        if (!this.anims.exists(runKey)) {
          this.anims.create({
            key: runKey,
            frames: this.anims.generateFrameNumbers(outfit.id, { start, end: start + 3 }),
            frameRate: 13,
            repeat: -1,
          });
        }
        const idleKey = `${outfit.id}_idle_${dir.key}`;
        if (!this.anims.exists(idleKey)) {
          this.anims.create({
            key: idleKey,
            frames: [{ key: outfit.id, frame: start }],
            frameRate: 1,
          });
        }
      }
    }

    const bridge = this.registry.get('bridge') as WorldSceneBridge;
    const save = bridge.getSave();
    this.scene.start('WorldScene', {
      mapKey: save.currentMap || 'pehla_lab',
      spawnX: save.posX,
      spawnY: save.posY,
      facing: save.facing,
    });
  }
}
