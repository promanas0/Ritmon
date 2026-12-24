import Phaser from 'phaser';
import type {
  ActiveDialogueState,
  BattleRequest,
  Direction,
  InteractableTarget,
  LostGirlQuestStatus,
  PlayerSave,
  RitmonSpecies,
  VirtualInputState,
  WorldHudState,
} from '../../types/game';
import { GREEN_VALLEY_MAP, type WorldInteractable } from '../world/mapRegistry';
import { getMapDescriptor, type MapDescriptor, type PortalZone } from '../world/worldGraph';
import {
  buildTrainerBattleRequest,
  MAP_ENCOUNTER_POOLS,
  MAP_TRAINERS,
  rollGrassEncounter,
  type TrainerNpcDef,
} from '../world/worldEncounters';
import { soundFx } from '../audio/soundFx';
import type { LiveWorldPlayer } from '../../state/useGlobalChat';

export interface WorldSceneBridge {
  myUserId: string;
  arenaTeam?: 'A' | 'B' | null;
  arenaSlot?: number | null;
  getSave: () => PlayerSave;
  ritmons: RitmonSpecies[];
  virtualInput: VirtualInputState;
  isOverlayActive: () => boolean;
  getRemotePlayers?: () => LiveWorldPlayer[];
  onWorldMove?: (payload: {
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
  onHealPadUsed?: () => void;
  onAutoArenaFight?: (opponent: LiveWorldPlayer) => void;
  onChallengeOverworldPvp?: (opponent: LiveWorldPlayer) => void;
  onHudUpdate: (state: WorldHudState) => void;
  onSaveLocation: (mapKey: string, regionName: string, x: number, y: number, facing: Direction) => void;
  onOpenStarterPicker: () => void;
  onOpenShop: () => void;
  onOpenHealCenter: (nurseTitle: string) => void;
  onStartBattle: (req: BattleRequest) => void;
  onUpdateLostGirlQuest: (status: LostGirlQuestStatus, grantReward?: boolean) => void;
}

interface WorldSceneInitData {
  mapKey: string;
  spawnX: number;
  spawnY: number;
  facing: Direction;
}

interface TiledJsonStub {
  tilesets: { name: string; image: string }[];
  layers: { name: string; type: string; objects?: TiledObj[] }[];
}

interface TiledObj {
  name?: string;
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  properties?: { name: string; value: string | number | boolean }[];
}

const NON_SOLID_TYPES = new Set([
  'exit',
  'portal',
  'entrance',
  'door',
  'maptransition',
  'cavetransition',
  'zone',
  'landmark',
  'secret',
  'rare_ritmon_zone',
]);

const CAVE_MAP_KEYS = new Set(['pehla6', 'pehla10', 'pehla11']);

// First Village (pehla) Lost Daughter Quest coordinates
const FATHER_TILE = { x: 64, y: 21 };
const GIRL_HOUSE_TILE = { x: 20, y: 12 }; // Tucked beside House 1!
const GIRL_REUNITED_TILE = { x: 64, y: 20 };

// Pure JS JSON cache so map/house exits NEVER call Phaser Loader during transitions (ZERO blank-screen race!)
const MAP_JSON_CACHE = new Map<string, TiledJsonStub>();

// Visible BIG TALL GRASS patches (tile rects { x, y, w, h }) — ONLY tall grass spawns wild Ritmons, NEVER short lawn grass!
const MAP_TALL_GRASS_PATCHES: Record<string, { x: number; y: number; w: number; h: number }[]> = {
  pehla: [
    { x: 6, y: 18, w: 6, h: 6 },   // West Meadow Tall Grass
    { x: 20, y: 34, w: 9, h: 5 },  // South Village Tall Grass
    { x: 32, y: 35, w: 7, h: 5 },  // South-Central Wild Grass
    { x: 52, y: 26, w: 8, h: 6 },  // Southeast Tall Grass Patch
    { x: 56, y: 9, w: 6, h: 6 },   // Northeast Wild Grass Patch
  ],
  pehla2: [
    { x: 8, y: 16, w: 7, h: 6 },
    { x: 18, y: 8, w: 8, h: 5 },
    { x: 25, y: 26, w: 8, h: 6 },
    { x: 42, y: 12, w: 7, h: 6 },
    { x: 52, y: 24, w: 8, h: 6 },
  ],
  pehla3: [
    { x: 58, y: 9, w: 7, h: 5 },
    { x: 66, y: 29, w: 7, h: 6 },
  ],
  pehla4: [
    { x: 16, y: 20, w: 7, h: 5 },
    { x: 32, y: 14, w: 7, h: 5 },
    { x: 52, y: 25, w: 7, h: 5 },
  ],
  pehla5: [
    { x: 18, y: 26, w: 8, h: 6 },
    { x: 30, y: 34, w: 8, h: 5 },
    { x: 52, y: 28, w: 8, h: 6 },
  ],
  pehla7: [
    { x: 22, y: 34, w: 7, h: 5 },
    { x: 56, y: 32, w: 7, h: 5 },
  ],
  pehla8: [
    { x: 54, y: 34, w: 7, h: 5 },
    { x: 64, y: 12, w: 6, h: 5 },
  ],
  pehla9: [
    { x: 22, y: 32, w: 8, h: 6 },
    { x: 66, y: 32, w: 8, h: 6 },
  ],
};

// Synchronous defeated-trainer cache so a defeated trainer NEVER re-challenges even on the exact frame battle closes!
const SESSION_DEFEATED_TRAINERS = new Set<string>();

export function markTrainerDefeatedSync(trainerId: string): void {
  SESSION_DEFEATED_TRAINERS.add(trainerId);
}

function isTrainerDefeated(tr: TrainerNpcDef, save: PlayerSave): boolean {
  if (SESSION_DEFEATED_TRAINERS.has(tr.id)) return true;
  if (save.defeatedTrainers.includes(tr.id)) return true;
  if (tr.isFirstRival && save.firstRivalDefeated) return true;
  return false;
}

function portraitForKey(key: string): string {
  if (key.startsWith('npc_')) return `/sprites/npcs/${key}.png`;
  return `/sprites/characters/portraits/${key}_portrait.png`;
}

export class WorldScene extends Phaser.Scene {
  private descriptor!: MapDescriptor;
  private initData!: WorldSceneInitData;
  private player?: Phaser.Physics.Arcade.Sprite;
  private playerLabel?: Phaser.GameObjects.Text;
  private groundLayer?: Phaser.Tilemaps.TilemapLayer;
  private groundDetailsLayer?: Phaser.Tilemaps.TilemapLayer;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
  };
  private facing: Direction = 'down';
  private outfitId = 'dlicom_blue';
  private interactables: WorldInteractable[] = [];
  private trainers: { def: TrainerNpcDef; x: number; y: number; pip: Phaser.GameObjects.Text }[] = [];
  private portals: PortalZone[] = [];
  private nearby: InteractableTarget | null = null;
  private activeDialogue: ActiveDialogueState | null = null;
  private highlightRing?: Phaser.GameObjects.Arc;
  private mapReady = false;
  private sceneShutdown = false;
  private isTransitioning = false;
  private encounterLock = false;
  private portalLockUntil = 0;
  private battleCooldownUntil = 0;
  private blockCooldownUntil = 0;
  private rivalTriggeredThisVisit = false;
  private lastHudPush = 0;
  private lastHudSig = '';
  private lastSavePush = 0;

  // Lost Girl Escort Quest objects (pehla)
  private girlSprite?: Phaser.GameObjects.Image;
  private girlShadow?: Phaser.GameObjects.Ellipse;
  private girlLabel?: Phaser.GameObjects.Text;
  private girlPip?: Phaser.GameObjects.Text;
  private fatherPip?: Phaser.GameObjects.Text;
  private followTrail: { x: number; y: number }[] = [];

  // Hidden tall grass tiles & rustle tracking (ONLY big tall grass patches!)
  private tallGrassTileKeys = new Set<string>();
  private tallGrassSprites = new Map<string, Phaser.GameObjects.Image>();
  private prevPlayerX = 0;
  private prevPlayerY = 0;
  private grassStepDist = 0;
  private nextEncounterThreshold = 240;
  private lastRustleAt = 0;

  // Arena Side Heal Platforms (glowing pads on arena_1v1 / 2v2 / 4v4 / 20p)
  private healPads: { id: string; x: number; y: number; w: number; h: number }[] = [];
  private healPadCooldownUntil = 0;

  // Live 12-Player Open-World Multiplayer Remote Sprites
  private remoteSprites = new Map<
    string,
    {
      sprite: Phaser.GameObjects.Sprite;
      shadow: Phaser.GameObjects.Ellipse;
      label: Phaser.GameObjects.Text;
      outfitId: string;
    }
  >();
  private lastMoveEmitAt = 0;
  private wasMovingLastEmit = false;
  private pvpCooldownUntil = 0;
  private nearbyPvpPlayer: LiveWorldPlayer | null = null;

  constructor() {
    super({ key: 'WorldScene' });
  }

  private getBridge(): WorldSceneBridge {
    return this.registry.get('bridge') as WorldSceneBridge;
  }

  init(data: WorldSceneInitData): void {
    const save = this.getBridge().getSave();
    this.initData = {
      mapKey: data?.mapKey || save.currentMap || 'pehla_lab',
      spawnX: data?.spawnX ?? save.posX,
      spawnY: data?.spawnY ?? save.posY,
      facing: data?.facing ?? save.facing ?? 'down',
    };
    this.descriptor = getMapDescriptor(this.initData.mapKey);
    this.outfitId = save.outfitId;
    this.facing = this.initData.facing;
    this.mapReady = false;
    this.sceneShutdown = false;
    this.isTransitioning = false;
    this.encounterLock = false;
    this.rivalTriggeredThisVisit = false;
    this.nearby = null;
    this.activeDialogue = null;
    this.interactables = [];
    this.trainers = [];
    this.portals = [];
    this.groundLayer = undefined;
    this.groundDetailsLayer = undefined;
    this.girlSprite = undefined;
    this.girlShadow = undefined;
    this.girlLabel = undefined;
    this.girlPip = undefined;
    this.fatherPip = undefined;
    this.followTrail = [];
    this.tallGrassTileKeys.clear();
    this.tallGrassSprites.clear();
    this.healPads = [];
    this.healPadCooldownUntil = 0;
    this.remoteSprites.clear();
    this.lastMoveEmitAt = 0;
    this.wasMovingLastEmit = false;
    this.pvpCooldownUntil = 0;
    this.nearbyPvpPlayer = null;
    this.grassStepDist = 0;
    this.nextEncounterThreshold = this.rollThreshold();
    this.lastRustleAt = 0;
    this.lastHudSig = '';
  }

  private rollThreshold(): number {
    // 5–10 tiles (160–320 px) walking inside BIG TALL GRASS patches
    return 165 + Math.floor(Math.random() * 155);
  }

  private hasAliveTeamMember(save: PlayerSave): boolean {
    const team = save.activeTeamIds
      .map((id) => save.collection.find((c) => c.instanceId === id))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    const list = team.length ? team : save.collection;
    return list.some((c) => c.currentHp > 0);
  }

  create(): void {
    this.sceneShutdown = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.sceneShutdown = true;
    });
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.sceneShutdown = true;
    });
    this.events.off('trigger-interact', this.handleInteract, this);
    this.events.off('dismiss-dialogue', this.dismissDialogue, this);
    this.events.off('dialogue-action', this.handleDialogueAction, this);
    this.events.off('teleport-map', this.handleTeleportMap, this);
    this.events.on('trigger-interact', this.handleInteract, this);
    this.events.on('dismiss-dialogue', this.dismissDialogue, this);
    this.events.on('dialogue-action', this.handleDialogueAction, this);
    this.events.on('teleport-map', this.handleTeleportMap, this);
    this.ensureMapLoadedAndBuild();
  }

  private handleTeleportMap(target: { mapKey: string; x: number; y: number; facing?: Direction }): void {
    if (this.sceneShutdown || !target?.mapKey) return;
    this.scene.restart({
      mapKey: target.mapKey,
      spawnX: target.x,
      spawnY: target.y,
      facing: target.facing ?? 'down',
    });
  }

  /** Pure JS fetch & cache for map JSON (all 9 tileset PNGs are ALREADY preloaded in BootScene!). */
  private async fetchMapJson(targetKey: string): Promise<TiledJsonStub | null> {
    const desc = getMapDescriptor(targetKey);
    const cached = MAP_JSON_CACHE.get(desc.key);
    if (cached) return cached;

    try {
      const res = await fetch(desc.jsonUrl);
      if (!res.ok) return null;
      const json = (await res.json()) as TiledJsonStub;
      MAP_JSON_CACHE.set(desc.key, json);
      return json;
    } catch {
      return null;
    }
  }

  private ensureMapLoadedAndBuild(): void {
    const cacheKey = `map_${this.descriptor.key}`;
    const alreadyCached = MAP_JSON_CACHE.get(this.descriptor.key);

    const mountMap = (mapJson: TiledJsonStub) => {
      if (this.sceneShutdown) return;
      if (!this.cache.tilemap.exists(cacheKey)) {
        this.cache.tilemap.add(cacheKey, { format: Phaser.Tilemaps.Formats.TILED_JSON, data: mapJson });
      }
      this.buildWorld(cacheKey, mapJson);

      // Silently prefetch neighbor map JSONs in pure JS background (NEVER touching Phaser Loader!)
      this.time.delayedCall(350, () => {
        if (this.sceneShutdown) return;
        const seen = new Set<string>();
        for (const p of this.portals) {
          if (seen.has(p.targetMap)) continue;
          seen.add(p.targetMap);
          void this.fetchMapJson(p.targetMap);
        }
      });
    };

    // Synchronous instant mount if already cached (ZERO black frame when exiting houses!)
    if (alreadyCached) {
      mountMap(alreadyCached);
      return;
    }

    void this.fetchMapJson(this.descriptor.key).then((json) => {
      if (json && !this.sceneShutdown) mountMap(json);
    });
  }

  private buildWorld(cacheKey: string, mapJson: TiledJsonStub): void {
    const bridge = this.getBridge();
    const save = bridge.getSave();
    const map = this.make.tilemap({ key: cacheKey });

    const tilesets: Phaser.Tilemaps.Tileset[] = [];
    for (const ts of mapJson.tilesets) {
      const added = map.addTilesetImage(ts.name, `tex_${ts.image}`);
      if (added) tilesets.push(added);
    }

    let depth = 0;
    for (const l of mapJson.layers) {
      if (l.type !== 'tilelayer') continue;
      const layer = map.createLayer(l.name, tilesets, 0, 0);
      if (!layer) continue;
      const lname = l.name.toLowerCase();
      if (lname === 'ground') this.groundLayer = layer;
      if (lname === 'grounddetails' || lname === 'decorations' || lname === 'foliage') {
        if (!this.groundDetailsLayer) this.groundDetailsLayer = layer;
      }
      layer.setDepth(lname === 'overhead' ? 15 : depth++);
    }

    this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

    // Static Collisions
    const colliders = this.physics.add.staticGroup();
    const colLayer = map.getObjectLayer('Collisions');
    if (colLayer) {
      for (const obj of colLayer.objects) {
        const typeStr = (obj.type ?? '').toLowerCase();
        if (NON_SOLID_TYPES.has(typeStr)) continue;
        const w = obj.width ?? 0;
        const h = obj.height ?? 0;
        if (w <= 0 || h <= 0) continue;
        const rect = this.add.rectangle((obj.x ?? 0) + w / 2, (obj.y ?? 0) + h / 2, w, h);
        rect.setVisible(false);
        this.physics.add.existing(rect, true);
        colliders.add(rect);
      }
    }

    // Portals
    this.portals = [...this.descriptor.portals];
    const transLayer = mapJson.layers.find((l) => l.type === 'objectgroup' && l.name === 'Transitions');
    if (transLayer?.objects) {
      for (const o of transLayer.objects) {
        if ((o.type ?? '').toLowerCase() !== 'portal') continue;
        const prop = (name: string) => o.properties?.find((p) => p.name === name)?.value;
        const targetMap = String(prop('targetMap') ?? '').replace(/\.tmx$/i, '');
        if (!targetMap) continue;
        const tx = Number(prop('targetTileX') ?? 10);
        const ty = Number(prop('targetTileY') ?? 10);
        const dir = String(prop('direction') ?? 'south');
        const targetFacing: Direction =
          dir === 'north' ? 'up' : dir === 'west' ? 'left' : dir === 'east' ? 'right' : 'down';
        this.portals.push({
          id: o.name || `portal_${targetMap}`,
          x: (o.x ?? 0) / 32,
          y: (o.y ?? 0) / 32,
          w: Math.max(1, (o.width ?? 32) / 32),
          h: Math.max(1, (o.height ?? 32) / 32),
          targetMap,
          targetTileX: tx,
          targetTileY: ty,
          targetFacing,
        });
      }
    }

    for (const p of this.portals) {
      const px = (p.x + p.w / 2) * 32;
      const py = (p.y + p.h / 2) * 32;
      const pad = this.add.rectangle(px, py, p.w * 32, Math.max(12, p.h * 32), 0x38bdf8, 0.16);
      pad.setStrokeStyle(1, 0xfde047, 0.55);
      pad.setDepth(4);

      // Interior exit rugs also show a handy [E / ✕] Exit option just in case!
      if (this.descriptor.isInterior) {
        const targetDesc = getMapDescriptor(p.targetMap);
        this.interactables.push({
          id: `exit_${p.id}`,
          label: `Exit to ${targetDesc.areaName}`,
          kind: 'exit',
          title: targetDesc.areaName,
          body: '',
          targetMap: p.targetMap,
          x: px,
          y: py - 10,
          radius: 46,
        });
      }
    }

    // Render unmistakable BIG TALL GRASS patches on outdoor maps (ONLY these big grass patches spawn wild Ritmons!)
    const solidRects: Phaser.Geom.Rectangle[] = [];
    if (colLayer) {
      for (const obj of colLayer.objects) {
        if (NON_SOLID_TYPES.has((obj.type ?? '').toLowerCase())) continue;
        if ((obj.width ?? 0) > 0 && (obj.height ?? 0) > 0) {
          solidRects.push(new Phaser.Geom.Rectangle(obj.x ?? 0, obj.y ?? 0, obj.width ?? 0, obj.height ?? 0));
        }
      }
    }
    const tallPatches = MAP_TALL_GRASS_PATCHES[this.descriptor.key] ?? [];
    if (tallPatches.length > 0 && this.textures.exists('tall_grass_patch')) {
      for (const patch of tallPatches) {
        for (let ty = patch.y; ty < patch.y + patch.h; ty++) {
          for (let tx = patch.x; tx < patch.x + patch.w; tx++) {
            const cx = tx * 32 + 16;
            const cy = ty * 32 + 16;
            // Skip tiles blocked by buildings/trees/fences/roads
            if (solidRects.some((r) => r.contains(cx, cy))) continue;
            const gTile = this.groundLayer?.getTileAt(tx, ty);
            if (gTile?.tileset && !gTile.tileset.name.toLowerCase().includes('basechip')) continue;
            const key = `${tx},${ty}`;
            this.tallGrassTileKeys.add(key);
            const spr = this.add.image(cx, cy, 'tall_grass_patch').setDepth(4.5);
            this.tallGrassSprites.set(key, spr);
          }
        }
      }
    }

    // Arena Side Heal Platforms (loaded from HealPads object layer on all 4 Battle Arenas!)
    const healLayer = mapJson.layers.find((l) => l.type === 'objectgroup' && l.name === 'HealPads');
    if (healLayer?.objects) {
      for (const h of healLayer.objects) {
        const x = h.x ?? 0;
        const y = h.y ?? 0;
        const w = Math.max(64, h.width ?? 96);
        const hgt = Math.max(64, h.height ?? 96);
        const cx = x + w / 2;
        const cy = y + hgt / 2;
        this.healPads.push({ id: h.name || `heal_${cx}_${cy}`, x, y, w, h: hgt });

        // Glowing Emerald Sanctuary Ring + Cross Emblem + Floating Label
        const outerRing = this.add.ellipse(cx, cy, w * 0.88, hgt * 0.88, 0x22c55e, 0.22).setDepth(4.2);
        outerRing.setStrokeStyle(2.5, 0x4ade80, 0.9);
        this.tweens.add({
          targets: outerRing,
          scaleX: 1.08,
          scaleY: 1.08,
          alpha: 0.42,
          duration: 950,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });

        const innerCrossV = this.add.rectangle(cx, cy, 8, 28, 0x86efac, 0.92).setDepth(4.4);
        const innerCrossH = this.add.rectangle(cx, cy, 28, 8, 0x86efac, 0.92).setDepth(4.4);
        this.tweens.add({
          targets: [innerCrossV, innerCrossH],
          alpha: 0.55,
          duration: 750,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });

        this.add
          .text(cx, cy - hgt / 2 - 8, '💚 HEAL PAD', {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#86efac',
            backgroundColor: '#052e16',
            padding: { x: 4, y: 2 },
            stroke: '#000000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setDepth(16);
      }
    }

    // Green Valley Landmarks + Guide Aria + Shopkeeper + LOST DAUGHTER QUEST (Father Ramesh + Little Girl Meera!)
    if (this.descriptor.key === 'pehla') {
      this.interactables.push(
        ...GREEN_VALLEY_MAP.interactables.filter((i) => i.kind === 'sign' || i.kind === 'landmark')
      );
      for (const npc of GREEN_VALLEY_MAP.npcs) {
        this.spawnNpc(
          colliders,
          npc.id,
          npc.name,
          `${npc.name} · ${npc.title}`,
          npc.outfitId,
          npc.tileX * 32 + 16,
          npc.tileY * 32 + 16,
          npc.dialogue,
          'npc'
        );
      }
      this.spawnNpc(
        colliders,
        'gv_merchant',
        'Item Trader',
        'Merchant Kael · Traveling Shop',
        'npc_shopkeeper',
        31 * 32 + 16,
        21 * 32 + 16,
        'Heal Bottles (100 coins / +50 HP, 500 coins / +120 HP) aur Rit Orbs chahiye?',
        'shop'
      );

      // 1. Worried Father Ramesh standing before the East Road Exit!
      const fx = FATHER_TILE.x * 32 + 16;
      const fy = FATHER_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, fx, fy, 'npc_blacksmith');
      this.add
        .text(fx, fy - 27, 'Father Ramesh', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fde047',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);

      this.fatherPip = this.add
        .text(fx, fy - 40, save.lostGirlQuest === 'completed' ? '✔' : '!', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: save.lostGirlQuest === 'completed' ? '#4ade80' : '#facc15',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: this.fatherPip, y: fy - 45, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

      this.interactables.push({
        id: 'quest_father_ramesh',
        label: save.lostGirlQuest === 'escorting' ? 'Return Meera to Father Ramesh!' : 'Talk to Father Ramesh',
        kind: 'quest_father',
        title: 'Father Ramesh · Village Father',
        portrait: '/sprites/npcs/npc_blacksmith.png',
        body: '',
        x: fx,
        y: fy,
        radius: 66,
      });

      // 2. Little Girl Meera (beside House 1, following player, or happily reunited beside Papa!)
      const startGirlX =
        save.lostGirlQuest === 'completed'
          ? GIRL_REUNITED_TILE.x * 32 + 16
          : save.lostGirlQuest === 'escorting'
            ? Phaser.Math.Clamp(this.initData.spawnX - 28, 32, map.widthInPixels - 32)
            : GIRL_HOUSE_TILE.x * 32 + 16;
      const startGirlY =
        save.lostGirlQuest === 'completed'
          ? GIRL_REUNITED_TILE.y * 32 + 16
          : save.lostGirlQuest === 'escorting'
            ? Phaser.Math.Clamp(this.initData.spawnY + 6, 32, map.heightInPixels - 32)
            : GIRL_HOUSE_TILE.y * 32 + 16;

      this.girlShadow = this.add.ellipse(startGirlX, startGirlY + 12, 18, 7, 0x000000, 0.35).setDepth(4);
      this.girlSprite = this.add
        .image(startGirlX, startGirlY + 14, 'npc_little_girl')
        .setOrigin(0.5, 1)
        .setScale(0.84)
        .setDepth(5.5);
      this.tweens.add({
        targets: this.girlSprite,
        scaleY: 0.89,
        duration: 720,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      this.girlLabel = this.add
        .text(startGirlX, startGirlY - 24, 'Meera', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fda4af',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);

      this.girlPip = this.add
        .text(
          startGirlX,
          startGirlY - 36,
          save.lostGirlQuest === 'completed' ? '♥' : save.lostGirlQuest === 'escorting' ? '♥ Follow' : '?',
          {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '11px',
            fontStyle: 'bold',
            color: save.lostGirlQuest === 'completed' || save.lostGirlQuest === 'escorting' ? '#f472b6' : '#fde047',
            stroke: '#090e1a',
            strokeThickness: 3,
          }
        )
        .setOrigin(0.5)
        .setDepth(16);

      this.interactables.push({
        id: 'quest_girl_meera',
        label: 'Talk to Little Girl Meera',
        kind: 'quest_girl',
        title: 'Meera · Lost Little Girl',
        portrait: '/sprites/npcs/npc_little_girl.png',
        body: '',
        x: startGirlX,
        y: startGirlY,
        radius: 62,
      });
    }

    // Interior NPCs
    const markersLayer = mapJson.layers.find((l) => l.type === 'objectgroup' && l.name === 'Markers');
    if (markersLayer?.objects) {
      let residentIdx = 0;
      const residentPool = ['npc_gardener', 'npc_blacksmith', 'npc_innkeeper', 'npc_mystic'];
      for (const m of markersLayer.objects) {
        if ((m.type ?? '').toLowerCase() !== 'npc_spot') continue;
        const role = String(m.properties?.find((p) => p.name === 'role')?.value ?? 'resident');
        const shortName = (m.name || 'NPC').replace(/^NPC_/, '');
        const nx = m.x ?? 160;
        const ny = m.y ?? 160;

        if (role === 'professor') {
          this.spawnNpc(
            colliders,
            'prof',
            'Professor',
            'Professor Elmwood · Ritmon Lab',
            'npc_professor',
            nx,
            ny,
            save.starterChosen
              ? 'Take great care of your starter Ritmon! Step outside and test your skills in battle!'
              : 'Welcome! Choose one of the three starter Ritmons to begin your journey!',
            'starter'
          );
        } else if (role === 'shopkeeper') {
          this.spawnNpc(
            colliders,
            'shopkeeper',
            'Shopkeeper',
            'Merchant Kael · Item Shop',
            'npc_shopkeeper',
            nx,
            ny,
            'Welcome! Buy Heal Bottles (+50 HP for 100 coins, +120 HP for 500 coins) and Rit Orbs.',
            'shop'
          );
          this.interactables.push({
            id: 'shop_counter_front',
            label: 'Open Item Shop',
            kind: 'shop',
            title: 'Ritmon Item Shop',
            portrait: '/sprites/npcs/npc_shopkeeper.png',
            body: '',
            x: nx,
            y: ny + 64,
            radius: 64,
          });
        } else if (role === 'nurse' || role === 'innkeeper') {
          const title = role === 'nurse' ? 'Nurse Mira · Healing Centre' : 'Innkeeper · Free Rest & Heal';
          this.spawnNpc(
            colliders,
            role,
            role === 'nurse' ? 'Nurse Mira' : 'Innkeeper',
            title,
            role === 'nurse' ? 'npc_nurse' : 'npc_innkeeper',
            nx,
            ny,
            'Apne Ritmons mujhe do — mai sabka HP 100% full kar dunga!',
            'heal'
          );
          this.interactables.push({
            id: `${role}_counter_front`,
            label: role === 'nurse' ? 'Heal All Ritmons (Nurse Mira)' : 'Rest & Heal Ritmons',
            kind: 'heal',
            title,
            portrait: role === 'nurse' ? '/sprites/npcs/npc_nurse.png' : '/sprites/npcs/npc_innkeeper.png',
            body: '',
            x: nx,
            y: ny + 96,
            radius: 76,
          });
        } else {
          const spriteKey = residentPool[residentIdx % residentPool.length];
          residentIdx++;
          this.spawnNpc(
            colliders,
            m.name || role,
            shortName,
            `${shortName}`,
            spriteKey,
            nx,
            ny,
            'Good luck on your Ritmon journey! Walk in the tall grass to find hidden wild Ritmons and level up!',
            'npc'
          );
        }
      }
    }

    // Spawn Battle Trainer NPCs (mandatory roadblock duelists!)
    for (const tr of MAP_TRAINERS[this.descriptor.key] ?? []) {
      const tx = tr.tileX * 32 + 16;
      const ty = tr.tileY * 32 + 16;
      const defeated = isTrainerDefeated(tr, save);

      this.placeCharacterVisual(colliders, tx, ty, tr.outfitId);

      const labelY = tr.outfitId.startsWith('npc_') ? ty - 27 : ty - 22;
      this.add
        .text(tx, labelY, tr.name, {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: defeated ? '#86efac' : '#fda4af',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);

      const pip = this.add
        .text(tx, labelY - 13, defeated ? '✔' : '⚔', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: defeated ? '#4ade80' : '#f43f5e',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);

      this.tweens.add({ targets: pip, y: labelY - 18, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.trainers.push({ def: tr, x: tx, y: ty, pip });

      this.interactables.push({
        id: `trainer_${tr.id}`,
        label: defeated ? `Talk to ${tr.name}` : `Battle ${tr.name} ⚔`,
        kind: 'trainer',
        trainerId: tr.id,
        title: `${tr.name} · ${tr.title}`,
        portrait: portraitForKey(tr.outfitId),
        body: defeated ? tr.defeatedLine : tr.introLine,
        x: tx,
        y: ty,
        radius: 62,
      });
    }

    // Spawn Player (for Battle Arenas, place each player at their EXACT distinct Team/Slot spawn from Tiled Spawns layer!)
    let spawnX = this.initData.spawnX;
    let spawnY = this.initData.spawnY;
    if (this.descriptor.key.startsWith('arena_')) {
      const spawnsLayer = mapJson.layers.find((l) => l.type === 'objectgroup' && l.name === 'Spawns');
      const objs = spawnsLayer?.objects ?? [];
      if (objs.length > 0) {
        const wantTeam = bridge.arenaTeam ?? 'A';
        const wantSlot = Math.max(1, bridge.arenaSlot ?? 1);
        const exactName = `Team${wantTeam}_${wantSlot}`;
        const picked =
          objs.find((o) => (o.name ?? '').toLowerCase() === exactName.toLowerCase()) ??
          objs[(wantSlot - 1 + (wantTeam === 'B' ? 1 : 0)) % objs.length];
        if (picked && typeof picked.x === 'number' && typeof picked.y === 'number') {
          spawnX = picked.x;
          spawnY = picked.y;
          this.facing = wantTeam === 'B' ? 'left' : 'right';
        }
      }
    }
    const safeX = Phaser.Math.Clamp(spawnX, 24, map.widthInPixels - 24);
    const safeY = Phaser.Math.Clamp(spawnY, 24, map.heightInPixels - 24);
    this.prevPlayerX = safeX;
    this.prevPlayerY = safeY;
    this.followTrail = [{ x: safeX, y: safeY }];

    this.player = this.physics.add.sprite(safeX, safeY, this.outfitId, 0);
    this.player.setDepth(6);
    this.player.setCollideWorldBounds(true);
    this.player.body?.setSize(18, 12);
    this.player.body?.setOffset(7, 19);
    this.player.play(`${this.outfitId}_idle_${this.facing}`);

    this.physics.add.collider(this.player, colliders);

    this.playerLabel = this.add
      .text(safeX, safeY - 22, save.displayName, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#090e1a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(16);

    this.highlightRing = this.add.circle(0, 0, 14, 0xfacc15, 0.16);
    this.highlightRing.setStrokeStyle(2, 0xfacc15, 0.8);
    this.highlightRing.setDepth(4);
    this.highlightRing.setVisible(false);

    // Camera Follow + silky fast fade in
    const cam = this.cameras.main;
    cam.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
    cam.startFollow(this.player, true, 0.14, 0.14);
    this.updateCameraZoom();
    this.scale.off('resize', this.updateCameraZoom, this);
    this.scale.on('resize', this.updateCameraZoom, this);
    cam.resetFX();
    cam.fadeIn(110, 11, 18, 32);

    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        SHIFT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
        E: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
        SPACE: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      };
    }

    this.portalLockUntil = this.time.now + 550;
    this.battleCooldownUntil = this.time.now + 1400;
    this.blockCooldownUntil = this.time.now + 600;
    this.mapReady = true;
    bridge.onSaveLocation(this.descriptor.key, this.descriptor.areaName, safeX, safeY, this.facing);
    this.pushHudState(false);

    // Story trigger 1: New player inside pehla_lab automatically gets Starter Picker!
    if (this.descriptor.key === 'pehla_lab' && !save.starterChosen) {
      this.time.delayedCall(350, () => {
        if (!this.getBridge().getSave().starterChosen) {
          this.getBridge().onOpenStarterPicker();
        }
      });
    }

    // Story trigger 2: Exiting Lab for the first time triggers Rival Kai Challenge Dialogue!
    if (
      this.descriptor.key === 'pehla' &&
      save.starterChosen &&
      !save.firstRivalDefeated &&
      !this.rivalTriggeredThisVisit
    ) {
      const distToLabDoor = Phaser.Math.Distance.Between(safeX, safeY, 49 * 32 + 16, 13 * 32 + 16);
      if (distToLabDoor < 140) {
        this.rivalTriggeredThisVisit = true;
        const rival = (MAP_TRAINERS.pehla ?? []).find((t) => t.isFirstRival);
        if (rival) {
          this.time.delayedCall(420, () => this.openTrainerChallenge(rival, true));
        }
      }
    }
  }

  private openDialogue(dialogue: ActiveDialogueState): void {
    this.activeDialogue = dialogue;
    this.player?.setVelocity(0, 0);
    this.player?.play(`${this.outfitId}_idle_${this.facing}`, true);
    this.pushHudState(false);
  }

  private openTrainerChallenge(tr: TrainerNpcDef, mandatory = false): void {
    soundFx.playAmbush(true);
    this.openDialogue({
      title: `${tr.name} · ${tr.title}`,
      body: tr.introLine,
      tag: mandatory ? 'MANDATORY BATTLE' : 'TRAINER CHALLENGE',
      portrait: portraitForKey(tr.outfitId),
      actions: mandatory
        ? [{ id: `start_trainer:${tr.id}`, label: '⚔ Accept Battle', variant: 'battle' }]
        : [
            { id: `start_trainer:${tr.id}`, label: '⚔ Accept Battle', variant: 'battle' },
            { id: 'close', label: '✖ Step Back', variant: 'neutral' },
          ],
    });
  }

  private openFatherDialogue(blockedRoad = false): void {
    const save = this.getBridge().getSave();
    const q = save.lostGirlQuest;

    if (q === 'completed') {
      soundFx.playUiConfirm();
      this.openDialogue({
        title: 'Father Ramesh · Village Father',
        body: 'Shukriya hero! Meri beti Meera bilkul safe hai. East Road ab hamesha ke liye khula hai — Mystic Forest (pehla2) me jao!',
        tag: 'MISSION COMPLETED',
        portrait: '/sprites/npcs/npc_blacksmith.png',
        actions: [{ id: 'close', label: '✔ Continue', variant: 'accept' }],
      });
      return;
    }

    if (q === 'escorting') {
      this.completeLostGirlReunion();
      return;
    }

    if (q === 'accepted') {
      soundFx.playUiConfirm();
      this.openDialogue({
        title: 'Father Ramesh · Worried Father',
        body: blockedRoad
          ? 'Ruko! Jab tak meri beti Meera wapas nahi mil jati, East Road par aage nahi ja sakte! Gaon ke gharon ke side me dhoondo — woh wahin kahin hogi!'
          : 'Kya meri beti Meera mili? Gaon ke north-west ghar (House 1) ke side me dhoondo aur use mere paas le aao!',
        tag: 'MISSION ACTIVE',
        portrait: '/sprites/npcs/npc_blacksmith.png',
        actions: [{ id: 'close', label: '✔ Okay, Finding Meera!', variant: 'gold' }],
      });
      return;
    }

    // not_started -> Offer the Village Mission with Accept button!
    soundFx.playAmbush(false);
    this.openDialogue({
      title: 'Father Ramesh · Worried Father',
      body: 'Ruko adventurer! Mai apni chhoti beti Meera ko dhoond nahi pa raha hu — woh gaon me kahin kho gayi hai! Please use dhoond kar mere paas le aao, uske baad hi aap East Road se aage ja paoge!',
      tag: 'VILLAGE MISSION',
      portrait: '/sprites/npcs/npc_blacksmith.png',
      actions: [
        { id: 'accept_lost_girl', label: '✔ Accept Mission', variant: 'accept' },
        { id: 'close', label: '✖ Later', variant: 'neutral' },
      ],
    });
  }

  private openGirlDialogue(): void {
    const save = this.getBridge().getSave();
    const q = save.lostGirlQuest;
    soundFx.playUiConfirm();

    if (q === 'completed') {
      this.openDialogue({
        title: 'Meera · Happy Daughter',
        body: 'Thank you bhaiya/didi!! Aapne mujhe Papa se mila diya! Ab mai kabhi akeli door nahi jaungi!',
        tag: 'REUNITED',
        portrait: '/sprites/npcs/npc_little_girl.png',
        actions: [{ id: 'close', label: '♥ Take Care!', variant: 'accept' }],
      });
      return;
    }

    if (q === 'escorting') {
      this.openDialogue({
        title: 'Meera · Following You',
        body: 'Mai aapke peeche-peeche chal rahi hu! Chalo East Road par Papa Ramesh ke paas chalte hain!',
        tag: 'ESCORTING',
        portrait: '/sprites/npcs/npc_little_girl.png',
        actions: [{ id: 'close', label: '✔ Let’s Go!', variant: 'accept' }],
      });
      return;
    }

    if (q === 'accepted') {
      this.openDialogue({
        title: 'Meera · Lost Little Girl',
        body: 'Kya Papa ne aapko bheja hai?! Yay!! Mai ghum ho gayi thi! Chalo mai aapke peeche-peeche aati hu — mujhe Papa ke paas le chalo!',
        tag: 'MISSION UPDATE',
        portrait: '/sprites/npcs/npc_little_girl.png',
        actions: [{ id: 'escort_lost_girl', label: '✔ Lead Meera to Papa', variant: 'accept' }],
      });
      return;
    }

    // Before talking to Papa!
    this.openDialogue({
      title: 'Meera · Lost Little Girl',
      body: '*Sniff...* Mai ghum ho gayi hu! Mujhe mere Papa nahi mil rahe... Agar aapko East Road par mere Papa milein toh pehle unse baat kar lo!',
      tag: 'LOST CHILD',
      portrait: '/sprites/npcs/npc_little_girl.png',
      actions: [{ id: 'close', label: '✔ Okay, I’ll find Papa!', variant: 'gold' }],
    });
  }

  private completeLostGirlReunion(): void {
    const bridge = this.getBridge();
    bridge.onUpdateLostGirlQuest('completed', true);
    soundFx.playQuestComplete();

    const rx = GIRL_REUNITED_TILE.x * 32 + 16;
    const ry = GIRL_REUNITED_TILE.y * 32 + 16;
    this.girlSprite?.setPosition(rx, ry + 14);
    this.girlShadow?.setPosition(rx, ry + 12);
    this.girlLabel?.setPosition(rx, ry - 24);
    this.girlPip?.setPosition(rx, ry - 36).setText('♥').setColor('#f472b6');
    this.fatherPip?.setText('✔').setColor('#4ade80');

    const girlInteract = this.interactables.find((i) => i.id === 'quest_girl_meera');
    if (girlInteract) {
      girlInteract.x = rx;
      girlInteract.y = ry;
    }

    this.openDialogue({
      title: 'Father Ramesh · Mission Complete!',
      body: 'Meera!! Tum safe wapas aa gayi!! Bahut bahut shukriya hero! Yeh lo apna inaam (+200 Coins & +80 XP). Ab East Road bilkul khula hai — aage Mystic Forest (pehla2) me jao!',
      tag: 'MISSION COMPLETE',
      portrait: '/sprites/npcs/npc_blacksmith.png',
      actions: [{ id: 'close', label: '🎉 Claim Reward & Continue', variant: 'accept' }],
    });
  }

  public handleDialogueAction(actionId: string): void {
    const bridge = this.getBridge();
    const save = bridge.getSave();

    if (actionId === 'close') {
      soundFx.playUiConfirm();
      this.dismissDialogue();
      return;
    }

    if (actionId === 'accept_lost_girl') {
      soundFx.playQuestComplete();
      bridge.onUpdateLostGirlQuest('accepted', false);
      this.dismissDialogue();
      return;
    }

    if (actionId === 'escort_lost_girl') {
      soundFx.playQuestComplete();
      bridge.onUpdateLostGirlQuest('escorting', false);
      this.girlPip?.setText('♥ Follow').setColor('#f472b6');
      if (this.player) {
        this.followTrail = [{ x: this.player.x, y: this.player.y }];
      }
      this.dismissDialogue();
      return;
    }

    if (actionId.startsWith('start_trainer:')) {
      const trainerId = actionId.slice('start_trainer:'.length);
      const tr = this.trainers.find((t) => t.def.id === trainerId);
      this.dismissDialogue();
      if (!tr) return;
      if (!this.hasAliveTeamMember(save)) {
        this.openDialogue({
          title: 'Team Needs Healing!',
          body: 'Aapke saare Ritmons ka HP 0 hai! Pehle Bag se Heal Bottle piyo ya Green Valley Inn / Nurse Mira ke paas jaake heal karao.',
          tag: 'LOW HP',
          portrait: '/sprites/icons/heal_heart.png',
          actions: [{ id: 'close', label: '✔ Okay', variant: 'gold' }],
        });
        return;
      }
      bridge.onStartBattle(buildTrainerBattleRequest(tr.def, save.collection[0]?.speciesId, this.descriptor.key));
      return;
    }

    this.dismissDialogue();
  }

  private placeCharacterVisual(
    colliders: Phaser.Physics.Arcade.StaticGroup,
    x: number,
    y: number,
    textureKey: string
  ): void {
    this.add.ellipse(x, y + 13, 22, 8, 0x000000, 0.36).setDepth(4);
    const isCustomNpc = textureKey.startsWith('npc_') && this.textures.exists(textureKey);

    if (isCustomNpc) {
      const hitRect = this.add.rectangle(x, y + 8, 20, 14);
      hitRect.setVisible(false);
      this.physics.add.existing(hitRect, true);
      colliders.add(hitRect);

      const img = this.add.image(x, y + 14, textureKey).setOrigin(0.5, 1).setScale(0.86).setDepth(5);
      this.tweens.add({
        targets: img,
        scaleY: 0.9,
        duration: 900 + Math.floor(Math.random() * 260),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    } else {
      const fallbackKey = this.textures.exists(textureKey) ? textureKey : 'dlicom_green';
      const spr = this.physics.add.staticSprite(x, y, fallbackKey, 0);
      spr.setDepth(5);
      spr.body?.setSize(20, 14);
      spr.body?.setOffset(6, 17);
      spr.refreshBody();
      colliders.add(spr);
    }
  }

  private spawnNpc(
    colliders: Phaser.Physics.Arcade.StaticGroup,
    id: string,
    shortName: string,
    title: string,
    spriteKey: string,
    x: number,
    y: number,
    dialogue: string,
    kind: WorldInteractable['kind']
  ): void {
    this.placeCharacterVisual(colliders, x, y, spriteKey);

    const labelY = spriteKey.startsWith('npc_') ? y - 27 : y - 22;
    this.add
      .text(x, labelY, shortName, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: kind === 'heal' ? '#86efac' : kind === 'shop' ? '#fde047' : '#bae6fd',
        stroke: '#090e1a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(16);

    const pipChar = kind === 'heal' ? '+' : kind === 'shop' ? '$' : '!';
    const pip = this.add
      .text(x, labelY - 13, pipChar, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: kind === 'heal' ? '#4ade80' : '#facc15',
        stroke: '#090e1a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(16);

    this.tweens.add({ targets: pip, y: labelY - 18, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const label =
      kind === 'shop'
        ? `Open ${shortName} (Shop)`
        : kind === 'heal'
          ? `Heal Ritmons (${shortName})`
          : `Talk to ${shortName}`;

    this.interactables.push({
      id: `npc_${id}`,
      label,
      kind,
      title,
      portrait: portraitForKey(spriteKey),
      body: dialogue,
      x,
      y,
      radius: 62,
    });
  }

  /** ONLY BIG TALL GRASS patches (and deep cave floors) spawn wild Ritmons — short plain lawn grass is 100% SAFE! */
  private isWildGrassAt(worldX: number, worldY: number): boolean {
    if (this.descriptor.isInterior) return false;
    if (!MAP_ENCOUNTER_POOLS[this.descriptor.key]) return false;

    const tx = Math.floor(worldX / 32);
    const ty = Math.floor((worldY + 10) / 32);

    // 1. Dedicated visible BIG TALL GRASS patches
    if (this.tallGrassTileKeys.has(`${tx},${ty}`)) {
      return true;
    }

    // 2. Existing tall grass / dense bush tiles on GroundDetails (base.png localId 48..55 ONLY — never plain grass!)
    const detTile = this.groundDetailsLayer?.getTileAt(tx, ty);
    if (detTile && detTile.tileset && detTile.index > 0) {
      const lid = detTile.index - detTile.tileset.firstgid;
      if (lid >= 48 && lid <= 55) return true;
    }

    // 3. Underground cave maps (pehla6/10/11)
    if (CAVE_MAP_KEYS.has(this.descriptor.key)) {
      const gTile = this.groundLayer?.getTileAt(tx, ty);
      if (gTile && gTile.tileset) {
        const tsName = gTile.tileset.name.toLowerCase();
        const localId = gTile.index - gTile.tileset.firstgid;
        return tsName.includes('cave') && localId <= 5;
      }
    }

    return false;
  }

  private spawnGrassRustle(x: number, y: number): void {
    const isCave = CAVE_MAP_KEYS.has(this.descriptor.key);
    const feetY = y + 11;
    soundFx.playGrassRustle();

    // Physically sway the BIG TALL GRASS patch sprite right under the player's feet!
    const tx = Math.floor(x / 32);
    const ty = Math.floor((y + 10) / 32);
    const patchSpr = this.tallGrassSprites.get(`${tx},${ty}`);
    if (patchSpr && !this.tweens.isTweening(patchSpr)) {
      this.tweens.add({
        targets: patchSpr,
        angle: { from: -9, to: 9 },
        scaleY: 0.86,
        duration: 110,
        yoyo: true,
        repeat: 1,
        onComplete: () => {
          patchSpr.setAngle(0).setScale(1);
        },
      });
    }

    const ring = this.add.ellipse(x, feetY, 16, 6, isCave ? 0x818cf8 : 0x4ade80, 0.38).setDepth(7);
    this.tweens.add({
      targets: ring,
      scaleX: 1.75,
      scaleY: 1.5,
      alpha: 0,
      duration: 280,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    });

    const palette = isCave ? [0x38bdf8, 0xa855f7, 0x818cf8] : [0x22c55e, 0x4ade80, 0x86efac, 0x16a34a];
    for (let i = 0; i < 4; i++) {
      const color = palette[i % palette.length];
      const ox = (Math.random() - 0.5) * 18;
      const blade = this.add.rectangle(x + ox, feetY, isCave ? 3 : 4, isCave ? 3 : 7, color, 0.95).setDepth(8);
      blade.setAngle((Math.random() - 0.5) * 35);
      const driftX = ox * 1.45 + (Math.random() - 0.5) * 14;
      const liftY = -8 - Math.random() * 10;
      this.tweens.add({
        targets: blade,
        x: x + driftX,
        y: feetY + liftY,
        angle: blade.angle + (driftX >= 0 ? 45 : -45),
        alpha: 0,
        duration: 340 + Math.floor(Math.random() * 120),
        ease: 'Cubic.easeOut',
        onComplete: () => blade.destroy(),
      });
    }
  }

  private triggerHiddenGrassAmbush(): void {
    if (!this.player || this.encounterLock) return;
    const bridge = this.getBridge();
    const save = bridge.getSave();
    if (!this.hasAliveTeamMember(save)) return;

    const encounter = rollGrassEncounter(this.descriptor.key, bridge.ritmons);
    if (!encounter) return;

    this.encounterLock = true;
    this.player.setVelocity(0, 0);
    this.player.play(`${this.outfitId}_idle_${this.facing}`, true);
    soundFx.playAmbush(encounter.fierce);

    const px = this.player.x;
    const py = this.player.y;

    this.spawnGrassRustle(px, py);
    this.spawnGrassRustle(px - 8, py - 4);
    this.spawnGrassRustle(px + 8, py - 4);
    this.cameras.main.flash(260, 255, 255, 255, false);
    this.cameras.main.shake(220, 0.005);

    const alertText = this.add
      .text(px, py - 38, encounter.fierce ? '‼ FIERCE AMBUSH ‼' : '! WILD RITMON !', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: encounter.fierce ? '#fda4af' : '#fde047',
        backgroundColor: '#090e1a',
        padding: { x: 6, y: 3 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(24);

    const owKey = `ow_${encounter.speciesId}`;
    let popSprite: Phaser.GameObjects.Image | undefined;
    if (this.textures.exists(owKey)) {
      popSprite = this.add.image(px, py - 8, owKey).setScale(0.3).setDepth(22);
      this.tweens.add({
        targets: popSprite,
        y: py - 24,
        scale: 1.35,
        duration: 360,
        ease: 'Back.easeOut',
      });
    }

    const nameTag = this.add
      .text(px, py + 24, `${encounter.speciesName} Lv.${encounter.level}`, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: encounter.fierce ? '#9f1239' : '#15803d',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(24);

    this.time.delayedCall(760, () => {
      alertText.destroy();
      popSprite?.destroy();
      nameTag.destroy();
      this.encounterLock = false;
      this.battleCooldownUntil = this.time.now + 2400;
      if (!this.sceneShutdown) {
        bridge.onStartBattle(encounter.request);
      }
    });
  }

  private updateCameraZoom(): void {
    const w = this.scale.width;
    const baseZoom = w < 640 ? 1.7 : w < 1024 ? 2.0 : 2.35;
    this.cameras.main.setZoom(this.descriptor.isInterior ? Math.min(2.8, baseZoom + 0.35) : baseZoom);
  }

  private triggerPortal(portal: PortalZone): void {
    if (this.isTransitioning) return;
    const bridge = this.getBridge();
    const save = bridge.getSave();

    if (this.descriptor.key === 'pehla_lab' && !save.starterChosen) {
      this.portalLockUntil = this.time.now + 1200;
      bridge.onOpenStarterPicker();
      return;
    }

    // Block exiting pehla -> pehla2 until Scout Leo is defeated AND Father Ramesh's Lost Daughter quest is completed!
    if (this.descriptor.key === 'pehla' && portal.targetMap === 'pehla2') {
      const leo = this.trainers.find((t) => t.def.id === 'trainer_scout_leo');
      if (leo && !isTrainerDefeated(leo.def, save)) {
        if (this.player) this.player.x = Math.min(this.player.x, 56.8 * 32);
        this.portalLockUntil = this.time.now + 900;
        this.openTrainerChallenge(leo.def, false);
        return;
      }
      if (save.lostGirlQuest !== 'completed') {
        if (this.player) this.player.x = Math.min(this.player.x, 62.6 * 32);
        this.portalLockUntil = this.time.now + 900;
        this.openFatherDialogue(true);
        return;
      }
    }

    this.isTransitioning = true;
    this.player?.setVelocity(0, 0);
    this.player?.play(`${this.outfitId}_idle_${this.facing}`, true);

    // Fetch target JSON cleanly (all tilesets are already preloaded in BootScene!) and restart IMMEDIATELY — zero black screen!
    const doRestart = () => {
      if (this.sceneShutdown) return;
      this.cameras.main.resetFX();
      this.scene.restart({
        mapKey: portal.targetMap,
        spawnX: portal.targetTileX * 32 + 16,
        spawnY: portal.targetTileY * 32 + 16,
        facing: portal.targetFacing,
      });
    };

    if (MAP_JSON_CACHE.has(getMapDescriptor(portal.targetMap).key)) {
      this.time.delayedCall(25, doRestart);
    } else {
      void this.fetchMapJson(portal.targetMap).then((json) => {
        if (this.sceneShutdown) return;
        if (!json) {
          this.isTransitioning = false;
          this.portalLockUntil = this.time.now + 700;
          return;
        }
        doRestart();
      });
    }
  }

  public handleInteract(): void {
    const bridge = this.getBridge();
    if (!this.mapReady || this.isTransitioning || this.encounterLock || bridge.isOverlayActive()) return;
    if (this.activeDialogue) {
      // If dialogue has only one simple close button, E dismisses it; if it has mission/battle buttons, keep clickable!
      const hasSpecialAction = this.activeDialogue.actions?.some((a) => a.id !== 'close');
      if (!hasSpecialAction) this.dismissDialogue();
      return;
    }
    if (!this.nearby) return;

    const save = bridge.getSave();

    if (this.nearby.kind === 'pvp_player' && this.nearbyPvpPlayer) {
      soundFx.playUiConfirm();
      bridge.onChallengeOverworldPvp?.(this.nearbyPvpPlayer);
      return;
    }
    if (this.nearby.kind === 'exit' && this.nearby.targetMap) {
      const matched = this.portals.find((p) => p.targetMap === this.nearby?.targetMap);
      if (matched) {
        this.triggerPortal(matched);
        return;
      }
    }
    if (this.nearby.kind === 'starter' && !save.starterChosen) {
      bridge.onOpenStarterPicker();
      return;
    }
    if (this.nearby.kind === 'shop') {
      soundFx.playUiConfirm();
      bridge.onOpenShop();
      return;
    }
    if (this.nearby.kind === 'heal') {
      soundFx.playUiConfirm();
      bridge.onOpenHealCenter(this.nearby.title);
      return;
    }
    if (this.nearby.kind === 'quest_father') {
      this.openFatherDialogue(false);
      return;
    }
    if (this.nearby.kind === 'quest_girl') {
      this.openGirlDialogue();
      return;
    }
    if (this.nearby.kind === 'trainer' && this.nearby.trainerId) {
      const tr = this.trainers.find((t) => t.def.id === this.nearby?.trainerId);
      if (tr) {
        if (!isTrainerDefeated(tr.def, save) && save.collection.length > 0) {
          this.openTrainerChallenge(tr.def, false);
          return;
        }
        // Defeated trainer NEVER challenges again — only speaks friendly line!
        soundFx.playUiConfirm();
        this.openDialogue({
          title: `${tr.def.name} · ${tr.def.title}`,
          body: tr.def.defeatedLine,
          tag: 'DEFEATED ✔',
          portrait: portraitForKey(tr.def.outfitId),
          actions: [{ id: 'close', label: '✔ Nice Fight!', variant: 'accept' }],
        });
        return;
      }
    }

    soundFx.playUiConfirm();
    this.openDialogue({
      title: this.nearby.title,
      body: this.nearby.body,
      tag: this.nearby.kind.toUpperCase(),
      portrait: this.nearby.portrait,
      actions: [{ id: 'close', label: '✔ Got It', variant: 'accept' }],
    });
  }

  public dismissDialogue(): void {
    if (!this.activeDialogue) return;
    this.activeDialogue = null;
    this.blockCooldownUntil = this.time.now + 700;
    this.pushHudState(false);
  }

  update(time: number): void {
    if (!this.mapReady || !this.player || !this.playerLabel || this.isTransitioning) return;
    const bridge = this.getBridge();
    const save = bridge.getSave();

    if (this.encounterLock || bridge.isOverlayActive()) {
      this.player.setVelocity(0, 0);
      this.player.play(`${this.outfitId}_idle_${this.facing}`, true);
      if (bridge.isOverlayActive()) {
        this.battleCooldownUntil = time + 1600;
        this.blockCooldownUntil = time + 1100;
      }
      return;
    }

    for (const tr of this.trainers) {
      if (isTrainerDefeated(tr.def, save) && tr.pip.text !== '✔') {
        tr.pip.setText('✔').setColor('#4ade80');
        const inter = this.interactables.find((i) => i.id === `trainer_${tr.def.id}`);
        if (inter) {
          inter.label = `Talk to ${tr.def.name}`;
          inter.body = tr.def.defeatedLine;
        }
      }
    }

    if (
      (this.wasd && Phaser.Input.Keyboard.JustDown(this.wasd.E)) ||
      (this.wasd && Phaser.Input.Keyboard.JustDown(this.wasd.SPACE))
    ) {
      this.handleInteract();
    }

    if (this.activeDialogue) {
      this.player.setVelocity(0, 0);
      return;
    }

    let vx = 0;
    let vy = 0;
    if (this.cursors?.left.isDown || this.wasd?.A.isDown) vx -= 1;
    if (this.cursors?.right.isDown || this.wasd?.D.isDown) vx += 1;
    if (this.cursors?.up.isDown || this.wasd?.W.isDown) vy -= 1;
    if (this.cursors?.down.isDown || this.wasd?.S.isDown) vy += 1;

    if (vx === 0 && vy === 0 && (Math.abs(bridge.virtualInput.dx) > 0.1 || Math.abs(bridge.virtualInput.dy) > 0.1)) {
      vx = bridge.virtualInput.dx;
      vy = bridge.virtualInput.dy;
    }

    const isRunning = Boolean(this.wasd?.SHIFT.isDown || bridge.virtualInput.running);
    const speed = isRunning ? 200 : 126;

    if (vx !== 0 || vy !== 0) {
      const len = Math.hypot(vx, vy);
      const nx = vx / len;
      const ny = vy / len;
      this.player.setVelocity(nx * speed, ny * speed);

      if (Math.abs(nx) > Math.abs(ny)) {
        this.facing = nx < 0 ? 'left' : 'right';
      } else {
        this.facing = ny < 0 ? 'up' : 'down';
      }

      this.player.play(`${this.outfitId}_${isRunning ? 'run' : 'walk'}_${this.facing}`, true);
    } else {
      this.player.setVelocity(0, 0);
      this.player.play(`${this.outfitId}_idle_${this.facing}`, true);
    }

    this.playerLabel.setPosition(this.player.x, this.player.y - 22);

    // 0. LIVE 12-PLAYER MULTIPLAYER SYNC (emit our movement + render other online trainers on this map!)
    const isMovingNow = vx !== 0 || vy !== 0;
    if (
      bridge.onWorldMove &&
      (this.lastMoveEmitAt === 0 ||
        (isMovingNow && time - this.lastMoveEmitAt >= 85) ||
        (!isMovingNow && this.wasMovingLastEmit))
    ) {
      this.lastMoveEmitAt = time;
      this.wasMovingLastEmit = isMovingNow;
      bridge.onWorldMove({
        mapKey: this.descriptor.key,
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        facing: this.facing,
        moving: isMovingNow,
        running: isRunning,
        outfitId: this.outfitId,
        level: save.level,
        displayName: save.displayName,
        team: bridge.arenaTeam ?? null,
      });
    }
    this.syncRemotePlayers();

    // 0-ARENA-PVP: Inside any Battle Arena, walking close to an opposing player AUTO-STARTS a PvP Duel!
    if (this.descriptor.key.startsWith('arena_') && time >= this.pvpCooldownUntil && save.collection.length > 0) {
      const remotes = bridge.getRemotePlayers?.() ?? [];
      for (const rp of remotes) {
        if (!rp.userId || rp.userId === bridge.myUserId || rp.mapKey !== this.descriptor.key) continue;
        if (bridge.arenaTeam && rp.team && rp.team === bridge.arenaTeam) continue;
        const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, rp.x, rp.y);
        if (d <= 62) {
          this.pvpCooldownUntil = time + 9000;
          this.player.setVelocity(0, 0);
          soundFx.playAmbush(true);
          this.cameras.main.flash(220, 255, 255, 255, false);
          const duelTxt = this.add
            .text(this.player.x, this.player.y - 38, `⚔ AUTO DUEL vs ${rp.displayName}!`, {
              fontFamily: 'Segoe UI, sans-serif',
              fontSize: '12px',
              fontStyle: 'bold',
              color: '#fda4af',
              backgroundColor: '#4c0519',
              padding: { x: 6, y: 3 },
            })
            .setOrigin(0.5)
            .setDepth(26);
          this.time.delayedCall(900, () => duelTxt.destroy());
          bridge.onAutoArenaFight?.(rp);
          return;
        }
      }
    }

    // 0-HEAL. ARENA SIDE HEAL PLATFORMS (step on any green Heal Pad to restore entire Ritmon team to 100% HP!)
    if (this.healPads.length > 0 && time >= this.healPadCooldownUntil) {
      const px = this.player.x;
      const py = this.player.y + 8;
      for (const pad of this.healPads) {
        if (px >= pad.x && px <= pad.x + pad.w && py >= pad.y && py <= pad.y + pad.h) {
          this.healPadCooldownUntil = time + 2800;
          soundFx.playHeal();
          bridge.onHealPadUsed?.();

          const healTxt = this.add
            .text(this.player.x, this.player.y - 34, '💚 FULL HP HEALED!', {
              fontFamily: 'Segoe UI, sans-serif',
              fontSize: '12px',
              fontStyle: 'bold',
              color: '#86efac',
              backgroundColor: '#052e16',
              padding: { x: 6, y: 3 },
              stroke: '#000000',
              strokeThickness: 2,
            })
            .setOrigin(0.5)
            .setDepth(26);
          this.tweens.add({
            targets: healTxt,
            y: this.player.y - 72,
            alpha: 0,
            duration: 1100,
            ease: 'Cubic.easeOut',
            onComplete: () => healTxt.destroy(),
          });

          for (let i = 0; i < 8; i++) {
            const ang = (Math.PI * 2 * i) / 8;
            const orb = this.add.circle(this.player.x, this.player.y, 4, 0x4ade80, 0.95).setDepth(24);
            this.tweens.add({
              targets: orb,
              x: this.player.x + Math.cos(ang) * 34,
              y: this.player.y + Math.sin(ang) * 34 - 16,
              alpha: 0,
              duration: 620,
              ease: 'Quad.easeOut',
              onComplete: () => orb.destroy(),
            });
          }
          break;
        }
      }
    }

    // 0A. Little Girl Meera Escort Following Logic (smoothly trails right behind player!)
    if (this.descriptor.key === 'pehla' && save.lostGirlQuest === 'escorting' && this.girlSprite) {
      const lastPt = this.followTrail[this.followTrail.length - 1];
      if (!lastPt || Phaser.Math.Distance.Between(lastPt.x, lastPt.y, this.player.x, this.player.y) >= 10) {
        this.followTrail.push({ x: this.player.x, y: this.player.y });
        if (this.followTrail.length > 24) this.followTrail.shift();
      }
      const targetPt = this.followTrail.length >= 4 ? this.followTrail[this.followTrail.length - 4] : this.followTrail[0];
      if (targetPt) {
        const gx = Phaser.Math.Linear(this.girlSprite.x, targetPt.x, 0.16);
        const gy = Phaser.Math.Linear(this.girlSprite.y - 14, targetPt.y, 0.16);
        this.girlSprite.setPosition(gx, gy + 14);
        this.girlShadow?.setPosition(gx, gy + 12);
        this.girlLabel?.setPosition(gx, gy - 24);
        this.girlPip?.setPosition(gx, gy - 36);
        const girlInteract = this.interactables.find((i) => i.id === 'quest_girl_meera');
        if (girlInteract) {
          girlInteract.x = gx;
          girlInteract.y = gy;
        }
      }

      // Auto-reunite when player brings Meera back near Father Ramesh!
      const distToFather = Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        FATHER_TILE.x * 32 + 16,
        FATHER_TILE.y * 32 + 16
      );
      if (distToFather <= 74) {
        this.completeLostGirlReunion();
        return;
      }
    }

    // 0B. Mandatory Battle Roadblocks & Father Ramesh East-Road Gatekeeper!
    if (time >= this.blockCooldownUntil) {
      // Scout Leo blocks East Road in pehla until defeated!
      if (this.descriptor.key === 'pehla') {
        const inEastRoadY = this.player.y >= 18 * 32 && this.player.y <= 25 * 32;
        const leo = this.trainers.find((t) => t.def.id === 'trainer_scout_leo');
        if (inEastRoadY && this.player.x >= 57.6 * 32 && leo && !isTrainerDefeated(leo.def, save)) {
          this.player.x = 56.9 * 32;
          this.player.setVelocity(0, 0);
          this.openTrainerChallenge(leo.def, false);
          return;
        }
        // Father Ramesh blocks East Exit past tileX=63 until Lost Daughter Meera is brought back!
        if (inEastRoadY && this.player.x >= 63.3 * 32 && save.lostGirlQuest !== 'completed') {
          this.player.x = 62.6 * 32;
          this.player.setVelocity(0, 0);
          this.openFatherDialogue(true);
          return;
        }
      }

      // Any undefeated trainer in any map intercepts you if you walk straight into their challenge zone!
      if (save.collection.length > 0) {
        for (const tr of this.trainers) {
          if (isTrainerDefeated(tr.def, save)) continue;
          const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, tr.x, tr.y);
          if (d <= 54) {
            const angle = Math.atan2(this.player.y - tr.y, this.player.x - tr.x);
            this.player.x = tr.x + Math.cos(angle) * 62;
            this.player.y = tr.y + Math.sin(angle) * 62;
            this.player.setVelocity(0, 0);
            this.openTrainerChallenge(tr.def, false);
            return;
          }
        }
      }
    }

    // 1. AUTOMATIC Walk-In Portals (House Doors, Road Exits, Interior Mats with generous doorway forgiveness!)
    if (time >= this.portalLockUntil) {
      const feetX = this.player.x;
      const feetY = this.player.y + 13;
      const padX = this.descriptor.isInterior ? 10 : 4;
      const padTop = this.descriptor.isInterior ? 14 : 4;
      for (const p of this.portals) {
        if (
          feetX >= p.x * 32 - padX &&
          feetX <= (p.x + p.w) * 32 + padX &&
          feetY >= p.y * 32 - padTop &&
          feetY <= (p.y + p.h) * 32 + 8
        ) {
          this.triggerPortal(p);
          return;
        }
      }
    }

    // 2. Hidden Tall Grass Rustling + Wild Ritmon Ambush!
    const movedDist = Phaser.Math.Distance.Between(this.prevPlayerX, this.prevPlayerY, this.player.x, this.player.y);
    this.prevPlayerX = this.player.x;
    this.prevPlayerY = this.player.y;

    if (movedDist > 0.5 && this.isWildGrassAt(this.player.x, this.player.y)) {
      if (time - this.lastRustleAt >= (isRunning ? 105 : 155)) {
        this.lastRustleAt = time;
        this.spawnGrassRustle(this.player.x, this.player.y);
      }

      if (time >= this.battleCooldownUntil && save.collection.length > 0) {
        this.grassStepDist += movedDist;
        if (this.grassStepDist >= this.nextEncounterThreshold) {
          this.grassStepDist = 0;
          this.nextEncounterThreshold = this.rollThreshold();
          this.triggerHiddenGrassAmbush();
          return;
        }
      }
    }

    // 3. Proximity Interactables + Main-Map Online Player PvP Option!
    let closest: InteractableTarget | null = null;
    let bestDist = Infinity;
    for (const item of this.interactables) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, item.x, item.y);
      if (d <= item.radius && d < bestDist) {
        bestDist = d;
        closest = item;
      }
    }

    this.nearbyPvpPlayer = null;
    if (!this.descriptor.key.startsWith('arena_') && !this.descriptor.isInterior) {
      const remotes = bridge.getRemotePlayers?.() ?? [];
      for (const rp of remotes) {
        if (!rp.userId || rp.userId === bridge.myUserId || rp.mapKey !== this.descriptor.key) continue;
        const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, rp.x, rp.y);
        if (d <= 76 && d < bestDist) {
          bestDist = d;
          this.nearbyPvpPlayer = rp;
          closest = {
            id: `pvp_${rp.userId}`,
            label: `⚔ PvP Challenge: ${rp.displayName}`,
            kind: 'pvp_player',
            title: rp.displayName,
            body: '',
          };
        }
      }
    }

    const prevId = this.nearby?.id ?? null;
    this.nearby = closest;
    if (this.highlightRing) {
      if (closest && this.nearbyPvpPlayer) {
        this.highlightRing.setPosition(this.nearbyPvpPlayer.x, this.nearbyPvpPlayer.y);
        this.highlightRing.setVisible(true);
      } else if (closest && 'x' in closest && 'y' in closest) {
        this.highlightRing.setPosition((closest as WorldInteractable).x, (closest as WorldInteractable).y);
        this.highlightRing.setVisible(true);
      } else {
        this.highlightRing.setVisible(false);
      }
    }

    if (prevId !== (closest?.id ?? null) || time - this.lastHudPush > 120) {
      this.lastHudPush = time;
      this.pushHudState(isRunning);
    }
    if (time - this.lastSavePush > 2400) {
      this.lastSavePush = time;
      bridge.onSaveLocation(this.descriptor.key, this.descriptor.areaName, this.player.x, this.player.y, this.facing);
    }
  }

  private pushHudState(isRunning: boolean): void {
    if (!this.player) return;
    const tx = Math.floor(this.player.x / 32);
    const ty = Math.floor(this.player.y / 32);
    const sig = `${this.descriptor.key}|${tx}|${ty}|${isRunning}|${this.nearby?.id ?? ''}|${this.activeDialogue?.title ?? ''}|${this.activeDialogue?.body ?? ''}`;
    if (sig === this.lastHudSig) return;
    this.lastHudSig = sig;
    const bridge = this.getBridge();
    bridge.onHudUpdate({
      mapKey: this.descriptor.key,
      regionName: this.descriptor.regionName,
      areaName: this.descriptor.areaName,
      tileX: tx,
      tileY: ty,
      facing: this.facing,
      isRunning,
      nearbyInteractable: this.nearby,
      activeDialogue: this.activeDialogue,
    });
  }

  private syncRemotePlayers(): void {
    const bridge = this.getBridge();
    const list = bridge.getRemotePlayers?.() ?? [];
    const visibleIds = new Set<string>();

    for (const p of list) {
      if (!p.userId || p.userId === bridge.myUserId) continue;
      if (p.mapKey !== this.descriptor.key) continue;
      visibleIds.add(p.userId);

      const safeOutfit = this.textures.exists(p.outfitId) ? p.outfitId : 'dlicom_blue';
      let entry = this.remoteSprites.get(p.userId);
      if (!entry) {
        const shadow = this.add.ellipse(p.x, p.y + 13, 20, 8, 0x000000, 0.35).setDepth(5);
        const sprite = this.add.sprite(p.x, p.y, safeOutfit, 0).setDepth(5.8);
        const label = this.add
          .text(p.x, p.y - 24, `${p.displayName} Lv.${p.level}`, {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#7dd3fc',
            backgroundColor: 'rgba(9,14,26,0.75)',
            padding: { x: 4, y: 1 },
            stroke: '#000000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setDepth(16);
        entry = { sprite, shadow, label, outfitId: safeOutfit };
        this.remoteSprites.set(p.userId, entry);
      }

      if (entry.outfitId !== safeOutfit) {
        entry.outfitId = safeOutfit;
        entry.sprite.setTexture(safeOutfit);
      }

      const nx = Phaser.Math.Linear(entry.sprite.x, p.x, 0.24);
      const ny = Phaser.Math.Linear(entry.sprite.y, p.y, 0.24);
      entry.sprite.setPosition(nx, ny);
      entry.shadow.setPosition(nx, ny + 13);
      const teamPrefix = p.team ? `[${p.team}] ` : '';
      const tagColor = p.team === 'A' ? '#38bdf8' : p.team === 'B' ? '#fb7185' : '#7dd3fc';
      entry.label.setPosition(nx, ny - 24);
      entry.label.setColor(tagColor);
      entry.label.setText(`${teamPrefix}${p.displayName} Lv.${p.level}`);

      const animKey = `${safeOutfit}_${p.moving ? (p.running ? 'run' : 'walk') : 'idle'}_${p.facing || 'down'}`;
      if (this.anims.exists(animKey)) {
        entry.sprite.play(animKey, true);
      }
    }

    for (const [uid, entry] of this.remoteSprites.entries()) {
      if (!visibleIds.has(uid)) {
        entry.sprite.destroy();
        entry.shadow.destroy();
        entry.label.destroy();
        this.remoteSprites.delete(uid);
      }
    }
  }
}
