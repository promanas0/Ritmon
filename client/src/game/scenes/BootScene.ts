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
  'npc_anya_sad',
  'npc_woodcutter',
  'npc_forester',
  'npc_gravekeeper',
  'npc_torchmaker',
  'npc_fisherman',
  'npc_little_boy',
  'npc_king',
  'npc_king_seated',
  'npc_warlord',
  'npc_queen',
  'npc_princess',
  'npc_royal_guard',
  'npc_royal_mage',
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

// Outfits upgraded to crisp 64x64 high-detail pixel art!
const HD_64PX_OUTFITS = new Set(['dlicom_blue', 'dlicom_green', 'dlicom_purple', 'dlicom_orange']);

// Ritmons with full 4-direction 64x64 Nano Banana walk/fly spritesheets (4x4: Down, Left, Right, Up)
const RITMON_WALK_SHEETS = [
  'lilbloom',
  'firebud',
  'aquapup',
  'rocky',
  'electro',
  'wingy',
  'ghosty',
  'rexx',
] as const;

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    for (const outfit of DEFAULT_OUTFITS) {
      const fSize = HD_64PX_OUTFITS.has(outfit.id) ? 64 : 32;
      this.load.spritesheet(outfit.id, outfit.spriteSheet, {
        frameWidth: fSize,
        frameHeight: fSize,
      });
      this.load.spritesheet(`${outfit.id}_fishing`, `/sprites/characters/fishing/${outfit.id}_fishing.png`, {
        frameWidth: 64,
        frameHeight: 64,
      });
      this.load.spritesheet(`${outfit.id}_axe`, `/sprites/characters/axe/${outfit.id}_axe.png`, {
        frameWidth: 64,
        frameHeight: 64,
      });
    }

    for (const rid of RITMON_WALK_SHEETS) {
      this.load.spritesheet(`walk_${rid}`, `/sprites/ritmons/sheets/${rid}_walk.png`, {
        frameWidth: 64,
        frameHeight: 64,
      });
    }

    for (const npcKey of CUSTOM_NPCS) {
      this.load.image(npcKey, `/sprites/npcs/${npcKey}.png`);
    }

    this.load.image('icon_wild_honey', '/sprites/icons/wild_honey.png');
    this.load.image('icon_wood_axe', '/sprites/icons/wood_axe.png');
    this.load.image('icon_escape_rope', '/sprites/icons/escape_rope.png');
    this.load.image('icon_cave_torch', '/sprites/icons/cave_torch.png');
    this.load.image('icon_jungle_fish', '/sprites/icons/jungle_fish.png');
    this.load.image('icon_fishing_rod', '/sprites/icons/fishing_rod.png');
    this.load.image('fish_bobber_idle', '/sprites/fishing/bobber_idle.png');
    this.load.image('fish_bobber_splash', '/sprites/fishing/bobber_splash.png');
    this.load.image('axe_wood_burst', '/sprites/axe/wood_burst.png');
    this.load.spritesheet('fountain_water', '/sprites/vfx/fountain_water.png', {
      frameWidth: 96,
      frameHeight: 96,
    });

    for (const tsPath of ALL_TILESETS) {
      this.load.image(`tex_${tsPath}`, `/${tsPath}`);
    }

    // Performance optimization: preload ONLY essential quest & starter overworld sprites upfront (~10 tiny PNGs instead of 70)!
    // Any other wild Ritmon's overworld sprite loads lazily & caches on-demand in WorldScene!
    const ESSENTIAL_OW_IDS = new Set([
      'lilbloom',
      'firebud',
      'aquapup',
      'beefy',
      'rocky',
      'icey',
      'frosty',
      'ghosty',
      'void_boss',
      'guardian_earth',
      'guardian_fire',
      'guardian_water',
    ]);
    const bridge = this.registry.get('bridge') as WorldSceneBridge | undefined;
    for (const sp of bridge?.ritmons ?? []) {
      if (!ESSENTIAL_OW_IDS.has(sp.id)) continue;
      const url = `/${sp.overworldSprite.replace(/^public\//, '')}`;
      this.load.image(`ow_${sp.id}`, url);
    }
  }

  create(): void {
    // Soft layered 3-ring RPG ground contact shadow texture (used under Player, NPCs, Online Players & Partner Ritmons!)
    if (!this.textures.exists('char_shadow')) {
      const g = this.add.graphics();
      g.fillStyle(0x040914, 0.16);
      g.fillEllipse(24, 10, 44, 16);
      g.fillStyle(0x040914, 0.26);
      g.fillEllipse(24, 10, 34, 12);
      g.fillStyle(0x020612, 0.42);
      g.fillEllipse(24, 10, 22, 8);
      g.generateTexture('char_shadow', 48, 20);
      g.destroy();
    }

    // Crisp weathered stone grave sprite for Map 2 Forest Maze (guarded by Lv.10 Beefy!)
    if (!this.textures.exists('ancient_grave')) {
      const g = this.add.graphics();
      // Ground shadow
      g.fillStyle(0x090e1a, 0.45);
      g.fillEllipse(16, 35, 26, 8);
      // Stone base pedestal
      g.fillStyle(0x475569, 1);
      g.fillRoundedRect(4, 27, 24, 8, 2);
      g.fillStyle(0x64748b, 1);
      g.fillRect(5, 28, 22, 3);
      // Tall weathered headstone arch
      g.fillStyle(0x334155, 1);
      g.fillRoundedRect(6, 5, 20, 24, 7);
      g.fillStyle(0x94a3b8, 1);
      g.fillRoundedRect(8, 7, 16, 20, 5);
      // Engraved cross / ancient rune & moss accents
      g.fillStyle(0x475569, 1);
      g.fillRect(15, 11, 2, 10);
      g.fillRect(12, 14, 8, 2);
      g.fillStyle(0x22c55e, 1);
      g.fillRect(7, 24, 4, 3);
      g.fillRect(21, 23, 3, 4);
      g.fillStyle(0x16a34a, 1);
      g.fillRect(9, 8, 3, 2);
      g.generateTexture('ancient_grave', 32, 40);
      g.destroy();
    }

    // Giant Fallen Blocking Tree texture for Map 3 East Road (cut with Woodcutter's Axe!)
    if (!this.textures.exists('blocking_giant_tree')) {
      const g = this.add.graphics();
      g.fillStyle(0x090e1a, 0.42);
      g.fillEllipse(24, 52, 42, 12);
      // Thick dark trunk
      g.fillStyle(0x451a03, 1);
      g.fillRoundedRect(16, 26, 16, 26, 3);
      g.fillStyle(0x78350f, 1);
      g.fillRect(19, 28, 10, 22);
      // Dense thorny canopy layers
      g.fillStyle(0x14532d, 1);
      g.fillCircle(24, 24, 20);
      g.fillStyle(0x15803d, 1);
      g.fillCircle(16, 22, 13);
      g.fillCircle(32, 22, 13);
      g.fillCircle(24, 15, 14);
      g.fillStyle(0x22c55e, 1);
      g.fillCircle(20, 14, 7);
      g.fillCircle(28, 16, 6);
      g.generateTexture('blocking_giant_tree', 48, 56);
      g.destroy();
    }

    // Crisp pixel-art Golden Treasure Chest (closed & opened) for Map 4 Hidden Cave!
    if (!this.textures.exists('treasure_chest_closed')) {
      const g = this.add.graphics();
      g.fillStyle(0x090e1a, 0.45);
      g.fillEllipse(16, 29, 26, 8);
      g.fillStyle(0x451a03, 1);
      g.fillRoundedRect(3, 8, 26, 20, 3);
      g.fillStyle(0x92400e, 1);
      g.fillRect(5, 10, 22, 16);
      g.fillStyle(0xb45309, 1);
      g.fillRect(5, 10, 22, 6);
      g.fillStyle(0xfacc15, 1);
      g.fillRect(4, 15, 24, 3);
      g.fillRect(6, 9, 3, 18);
      g.fillRect(23, 9, 3, 18);
      g.fillStyle(0xfef08a, 1);
      g.fillRect(14, 14, 4, 5);
      g.generateTexture('treasure_chest_closed', 32, 32);
      g.destroy();
    }
    if (!this.textures.exists('treasure_chest_open')) {
      const g = this.add.graphics();
      g.fillStyle(0x090e1a, 0.4);
      g.fillEllipse(16, 29, 26, 8);
      g.fillStyle(0x451a03, 1);
      g.fillRoundedRect(3, 5, 26, 10, 3);
      g.fillStyle(0x78350f, 1);
      g.fillRect(5, 7, 22, 6);
      g.fillStyle(0x1e293b, 1);
      g.fillRect(5, 13, 22, 5);
      g.fillStyle(0x92400e, 1);
      g.fillRect(4, 17, 24, 11);
      g.fillStyle(0xfacc15, 1);
      g.fillRect(4, 16, 24, 2);
      g.fillRect(6, 17, 3, 10);
      g.fillRect(23, 17, 3, 10);
      g.generateTexture('treasure_chest_open', 32, 32);
      g.destroy();
    }

    // Swaying grass blade tuft overlay used ONLY when the player steps into a real map tall-grass tile!
    if (!this.textures.exists('sway_grass_tuft')) {
      const g = this.add.graphics();
      const xs = [5, 11, 16, 21, 27];
      for (const bx of xs) {
        g.fillStyle(0x14532d, 0.95);
        g.fillTriangle(bx - 3, 29, bx, 8, bx + 3, 29);
        g.fillStyle(0x22c55e, 0.95);
        g.fillTriangle(bx - 2, 28, bx, 10, bx + 2, 28);
        g.fillStyle(0x86efac, 1);
        g.fillRect(bx - 1, 11, 2, 3);
      }
      g.generateTexture('sway_grass_tuft', 32, 32);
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

    for (const rid of RITMON_WALK_SHEETS) {
      const sheetKey = `walk_${rid}`;
      if (!this.textures.exists(sheetKey)) continue;
      for (const dir of dirs) {
        const start = dir.row * 4;
        const wk = `${sheetKey}_${dir.key}`;
        if (!this.anims.exists(wk)) {
          this.anims.create({
            key: wk,
            frames: this.anims.generateFrameNumbers(sheetKey, { start, end: start + 3 }),
            frameRate: 8,
            repeat: -1,
          });
        }
        const ik = `idle_${rid}_${dir.key}`;
        if (!this.anims.exists(ik)) {
          this.anims.create({
            key: ik,
            frames: [{ key: sheetKey, frame: start }],
            frameRate: 1,
          });
        }
      }
    }

    if (!this.anims.exists('fountain_water_flow') && this.textures.exists('fountain_water')) {
      this.anims.create({
        key: 'fountain_water_flow',
        frames: this.anims.generateFrameNumbers('fountain_water', { start: 0, end: 3 }),
        frameRate: 8,
        repeat: -1,
      });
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
