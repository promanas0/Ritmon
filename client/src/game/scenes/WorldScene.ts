import Phaser from 'phaser';
import type {
  ActiveDialogueState,
  AxeQuestStatus,
  BattleRequest,
  Direction,
  FishQuestStatus,
  ForestHuntQuestStatus,
  GhostEscortQuestStatus,
  HoneyQuestStatus,
  InteractableTarget,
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
import type { HeadChatBubble, LiveWorldPlayer } from '../../state/useGlobalChat';

export interface WorldSceneBridge {
  myUserId: string;
  arenaTeam?: 'A' | 'B' | null;
  arenaSlot?: number | null;
  isSpectator?: boolean;
  eliminatedUserIds?: string[];
  getSave: () => PlayerSave;
  ritmons: RitmonSpecies[];
  virtualInput: VirtualInputState;
  isOverlayActive: () => boolean;
  getRemotePlayers?: () => LiveWorldPlayer[];
  getChatBubbles?: () => Record<string, HeadChatBubble>;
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
  onUpdateHoneyQuest: (status: HoneyQuestStatus, completeWithReward?: boolean) => void;
  onUpdateForestHuntQuest: (status: ForestHuntQuestStatus, grantReward?: boolean) => void;
  onUpdateMountainBrotherQuest: (status: MountainBrotherQuestStatus, grantReward?: boolean) => void;
  onClaimCaveTreasure?: () => boolean;
  onUpdateAxeQuest?: (status: AxeQuestStatus) => void;
  onUpdateRopeQuest?: (status: RopeQuestStatus) => void;
  onUpdateTorchQuest?: (status: TorchQuestStatus) => void;
  onUnlockVillage1Portal?: () => void;
  onClaimWorldChest?: (chestId: string, reward: WorldChestReward) => boolean;
  onUpdateGhostEscortQuest?: (status: GhostEscortQuestStatus, grantReward?: boolean) => void;
  onUpdateFishQuest?: (status: FishQuestStatus, grantReward?: boolean) => void;
  onCatchJungleFish?: () => number;
  onUpdateJungleBoyQuest?: (status: JungleBoyQuestStatus, grantReward?: boolean) => void;
  onUpdateKingdomBossQuest?: (status: KingdomBossQuestStatus, grantReward?: boolean) => void;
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

// Flying / Hovering Ritmons visibly fly/float behind the player with a ground shadow below!
const FLYING_RITMON_IDS = new Set([
  'wingy',
  'beefy',
  'beefy_evo',
  'ghosty',
  'ghosty_evo',
  'void',
  'void_evo',
  'candy',
  'jelly',
  'tentak',
  'tentakra',
  'spritewing',
  'phoenixblaze',
  'vampress',
  'ghostblade',
  'drago',
  'dracor',
  'void_boss',
  'guardian_water',
]);

// First Village (pehla) Lost Daughter Quest coordinates
const FATHER_TILE = { x: 64, y: 21 };
const GIRL_HOUSE_TILE = { x: 20, y: 12 }; // Tucked beside House 1!
const GIRL_REUNITED_TILE = { x: 64, y: 20 };

// Map 2 (pehla2) Forest 5-Ritmon Hunt Quest NPC
const FOREST_RANGER_TILE = { x: 8, y: 20 };

// Map 4 (pehla4) Rescue Trapped Brother Quest coordinates
const BROTHER_SAM_TILE = { x: 6, y: 22 };      // Worried little brother right at Map 4 start!
const BROTHER_LEO_TILE = { x: 74, y: 27 };     // Trapped older brother at far East end of Map 4!
const BROTHER_REUNITED_TILE = { x: 7, y: 22 }; // Reunited beside Sam at Map 4 start!

// Map 3 (pehla3) & Map 2 (pehla2) "Anya's Wild Honey" Quest coordinates + Map 3 Side Treasure Hint NPC
const FARMER_TILE = { x: 42, y: 40 };  // Standing right beside Thatched Farmhouse (pehla3_house05) on pehla3!
const TREASURE_HINT_NPC_TILE = { x: 46, y: 24 }; // Standing on the side of Map 3 telling players about Map 4 Cave Treasure Box!
const BEEFY_TILE = { x: 60.5, y: 37.5 }; // Lv.10 Beefy directly in front of the REAL 2x2 Stone Grave Monument (60..61, 35..36) in pehla2 SE Secret Glade!

// New Story Missions:
// - Map 3 Blocking Tree + Forester Bram <-> Map 1 Woodcutter Garin (beside log/stump at 9,17)
const MAP3_FORESTER_TILE = { x: 75, y: 23 };
const MAP3_BLOCK_TREE_X = 78;
const MAP1_WOODCUTTER_TILE = { x: 10, y: 17 };
// - Map 4 Mountain Grave + Gravekeeper Silas <-> Map 4 Cave Ghost Boss (Escape Rope!)
const MAP4_GRAVE_TILE = { x: 20, y: 15.8 };
const MAP4_GRAVEKEEPER_TILE = { x: 20, y: 17.1 };
const MAP4_CAVE_GHOST_POS = { x: 240, y: 204 };
// - Map 5 Cave Gate Scout + Stone Pillar Portal (58,40) <-> Map 1 Torchmaker Orin (beside big log at 15..16,39)
const MAP5_GATE_SCOUT_TILE = { x: 40, y: 23 };
const MAP5_STONE_PORTAL_TILE = { x: 58, y: 40 };
const MAP1_TORCHMAKER_TILE = { x: 16, y: 38 };
const MAP1_RETURN_PORTAL_TILE = { x: 36, y: 34 };

// Map 5 (pehla5) Optional Fisherman Quest (last of 4 ponds: NE Mystic Pool) + Entrance Little Boy Catch-a-Ritmon Quest
const MAP5_LITTLE_BOY_TILE = { x: 5, y: 26 };
const MAP5_FISHERMAN_TILE = { x: 71, y: 20 };

// Map 6 (pehla6) Two Lit Spots (Grave Lost Ghost Mission + Empty Lit Chest) & Map 7 (pehla7) Master Vance + 5 Stone Chests
const MAP6_GRAVE_GHOST_TILE = { x: 12.5, y: 9.5 };
const MAP6_LIT_CHEST_TILE = { x: 69, y: 48 };
const MAP7_MASTER_VANCE_TILE = { x: 40, y: 50 };

interface WorldChestDef {
  id: string;
  mapKey: string;
  tx: number;
  ty: number;
  title: string;
  summary: string;
  portrait: string;
  reward: WorldChestReward;
}

const WORLD_CHESTS: WorldChestDef[] = [
  // Map 6 Empty Lit Pillar Room Chest
  {
    id: 'pehla6_lit_chest',
    mapKey: 'pehla6',
    tx: MAP6_LIT_CHEST_TILE.x,
    ty: MAP6_LIT_CHEST_TILE.y,
    title: 'Glowing Cave Treasure Chest',
    summary: '+450 Coins, +2x Super Heal Bottle, and +2x EXP Potion',
    portrait: '/sprites/icons/potion_super.png',
    reward: { coins: 450, items: { potion_super: 2, exp_potion: 2 } },
  },
  // Map 7 — 5 Ancient Stone Chests (matching the 5 stone ruin chest spots!)
  {
    id: 'pehla7_chest_nw',
    mapKey: 'pehla7',
    tx: 12,
    ty: 11,
    title: 'NW Sanctuary Stone Chest',
    summary: '+500 Coins and +180 Trainer XP',
    portrait: '/sprites/icons/high_exp_potion.png',
    reward: { coins: 500, xp: 180 },
  },
  {
    id: 'pehla7_chest_ne',
    mapKey: 'pehla7',
    tx: 71,
    ty: 16,
    title: 'NE Ruins Stone Chest',
    summary: '+3x Heal Bottle and +2x Super Heal Bottle',
    portrait: '/sprites/icons/potion_super.png',
    reward: { items: { potion_small: 3, potion_super: 2 } },
  },
  {
    id: 'pehla7_chest_east',
    mapKey: 'pehla7',
    tx: 76,
    ty: 28,
    title: 'East Broken Hall Stone Chest',
    summary: '+2x Escape Rope (escape any cave instantly!)',
    portrait: '/sprites/icons/escape_rope.png',
    reward: { items: { escape_rope: 2 } },
  },
  {
    id: 'pehla7_chest_west',
    mapKey: 'pehla7',
    tx: 9,
    ty: 30,
    title: 'West Watchhouse Stone Chest',
    summary: '+650 Coins and +220 Trainer XP',
    portrait: '/sprites/icons/high_exp_potion.png',
    reward: { coins: 650, xp: 220 },
  },
  {
    id: 'pehla7_chest_sw',
    mapKey: 'pehla7',
    tx: 9,
    ty: 45,
    title: 'SW Cloister Stone Chest',
    summary: '+4x Heal Bottle and +2x Super Heal Bottle',
    portrait: '/sprites/icons/potion_small.png',
    reward: { items: { potion_small: 4, potion_super: 2 } },
  },
];

// Pure JS JSON cache so map/house exits NEVER call Phaser Loader during transitions (ZERO blank-screen race!)
const MAP_JSON_CACHE = new Map<string, TiledJsonStub>();

// Forward outdoor progression order (so mandatory battle trainers on each map MUST be defeated before moving ahead!)
const MAP_ORDER: Record<string, number> = {
  pehla: 1,
  pehla2: 2,
  pehla3: 3,
  pehla4: 4,
  pehla4_5: 4.5,
  pehla5: 5,
  pehla6: 6,
  pehla7: 7,
  pehla8: 8,
  pehla9: 9,
  pehla10: 10,
  pehla11: 11,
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
  private playerShadow?: Phaser.GameObjects.Image;
  private playerLabel?: Phaser.GameObjects.Text;
  private groundLayer?: Phaser.Tilemaps.TilemapLayer;
  private detailLayers: Phaser.Tilemaps.TilemapLayer[] = [];
  private waterLayers: Phaser.Tilemaps.TilemapLayer[] = [];
  private lastGrassTileKey = '';
  private swayingGrassTiles = new Set<string>();
  private honeyBossObjects: Phaser.GameObjects.GameObject[] = [];
  private anyaPip?: Phaser.GameObjects.Text;
  private farmerPip?: Phaser.GameObjects.Text;
  private forestRangerPip?: Phaser.GameObjects.Text;
  // Map 4 Rescue Brother Quest objects
  private samPip?: Phaser.GameObjects.Text;
  private leoSprite?: Phaser.GameObjects.Sprite;
  private leoShadow?: Phaser.GameObjects.Ellipse;
  private leoLabel?: Phaser.GameObjects.Text;
  private leoPip?: Phaser.GameObjects.Text;
  private leoSurroundMonsters: Phaser.GameObjects.GameObject[] = [];
  private leoFollowTrail: { x: number; y: number }[] = [];
  // Map 4 Hidden Cave Treasure Box visuals
  private caveChestSprite?: Phaser.GameObjects.Image;
  private caveChestPip?: Phaser.GameObjects.Text;
  // Map 3 Blocking Tree, Map 4 Cave Ghost & Giant Cave Darkness Overlay
  private blockingTreeObjects: Phaser.GameObjects.GameObject[] = [];
  private caveGhostObjects: Phaser.GameObjects.GameObject[] = [];
  // World Treasure Chests (Map 6 lit spot + Map 7 5 stone chests)
  private worldChestVisuals = new Map<
    string,
    { sprite: Phaser.GameObjects.Image; pip: Phaser.GameObjects.Text; glow?: Phaser.GameObjects.Arc }
  >();
  // Map 6 & Map 7 Lost Ghost Escort Mission visuals
  private map6GhostBossObjects: Phaser.GameObjects.GameObject[] = [];
  private ghostFollowerSprite?: Phaser.GameObjects.Image;
  private ghostFollowerAura?: Phaser.GameObjects.Arc;
  private ghostFollowerLabel?: Phaser.GameObjects.Text;
  private ghostFollowTrail: { x: number; y: number }[] = [];
  private masterVancePip?: Phaser.GameObjects.Text;
  // Map 5 Optional Fisherman + 3 Fish & Interactive Nano Banana Fishing Rod System (any River / Pond / Lake!)
  private fishermanPip?: Phaser.GameObjects.Text;
  private nearbyWaterTarget: { x: number; y: number; dir: Direction } | null = null;
  private fishingState: {
    phase: 'casting' | 'waiting' | 'bite';
    dir: Direction;
    waterX: number;
    waterY: number;
    castTimers: Phaser.Time.TimerEvent[];
    biteTimer?: Phaser.Time.TimerEvent;
    escapeTimer?: Phaser.Time.TimerEvent;
    splashTimer?: Phaser.Time.TimerEvent;
    shakeTween?: Phaser.Tweens.Tween;
    objects: Phaser.GameObjects.GameObject[];
    heroFishSprite?: Phaser.GameObjects.Sprite;
    lineGfx?: Phaser.GameObjects.Graphics;
    bobberImg?: Phaser.GameObjects.Image;
    statusText?: Phaser.GameObjects.Text;
  } | null = null;
  private boySprite?: Phaser.GameObjects.Image;
  private boyShadow?: Phaser.GameObjects.Ellipse;
  private boyLabel?: Phaser.GameObjects.Text;
  private boyPip?: Phaser.GameObjects.Text;
  private boyPartnerSprite?: Phaser.GameObjects.Image;
  private boyFollowTrail: { x: number; y: number }[] = [];
  private boyCaughtPromptShown = false;
  private darkOverlayImg?: Phaser.GameObjects.Image;
  private darkOverlayTex?: Phaser.Textures.CanvasTexture;
  private lastDarknessW = 0;
  private lastDarknessH = 0;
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

  // Crownvale Royal Castle 2F Boss Quest objects (pehla4_5_kingdom_f2)
  private kingSprite?: Phaser.GameObjects.Image;
  private kingShadow?: Phaser.GameObjects.Ellipse;
  private kingLabel?: Phaser.GameObjects.Text;
  private kingPip?: Phaser.GameObjects.Text;
  private kingCutsceneActive = false;
  private kingCutsceneTriggered = false;
  private voidBossObjects: Phaser.GameObjects.GameObject[] = [];
  private voidBossSprite?: Phaser.GameObjects.Image;
  private voidBossRoaring = false;
  private voidRevealTriggered = false;
  private bedGuardianObjects: Phaser.GameObjects.GameObject[] = [];
  private bedGuardiansRoaring = false;
  private royalFamilyObjects: Phaser.GameObjects.GameObject[] = [];
  private guardiansRescuedAnnounced = false;

  // Lost Girl Escort Quest objects (pehla)
  private girlSprite?: Phaser.GameObjects.Image;
  private girlShadow?: Phaser.GameObjects.Ellipse;
  private girlLabel?: Phaser.GameObjects.Text;
  private girlPip?: Phaser.GameObjects.Text;
  private fatherPip?: Phaser.GameObjects.Text;
  private followTrail: { x: number; y: number }[] = [];

  // Overworld Partner Ritmon Followers: ALL 3 active team Ritmons wander organically around you & run with you!
  private solidRects: { x: number; y: number; w: number; h: number }[] = [];
  private mapWorldW = 2048;
  private mapWorldH = 2048;
  private partnerTrail: { x: number; y: number }[] = [];
  private partnerFollowers: {
    sprite?: Phaser.GameObjects.Sprite;
    shadow?: Phaser.GameObjects.Image;
    speciesId: string | null;
    facing: Direction;
    walkPhase: number;
    wanderAngle: number;
    wanderRadius: number;
    retargetAt: number;
    idlePauseUntil: number;
    speedMult: number;
  }[] = [
    { speciesId: null, facing: 'down', walkPhase: 0, wanderAngle: 2.3, wanderRadius: 34, retargetAt: 0, idlePauseUntil: 0, speedMult: 0.17 },
    { speciesId: null, facing: 'down', walkPhase: 1.7, wanderAngle: -2.2, wanderRadius: 44, retargetAt: 0, idlePauseUntil: 0, speedMult: 0.14 },
    { speciesId: null, facing: 'down', walkPhase: 3.4, wanderAngle: 3.0, wanderRadius: 52, retargetAt: 0, idlePauseUntil: 0, speedMult: 0.12 },
  ];
  private partnerLoadingIds = new Set<string>();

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
      shadow: Phaser.GameObjects.Image;
      label: Phaser.GameObjects.Text;
      outfitId: string;
    }
  >();
  private lastMoveEmitAt = 0;
  private wasMovingLastEmit = false;
  private pvpCooldownUntil = 0;
  private nearbyPvpPlayer: LiveWorldPlayer | null = null;

  // Floating RPG Speech Bubbles above player & online players' heads when chatting!
  private speechBubbles = new Map<
    string,
    { container: Phaser.GameObjects.Container; bubbleId: string; text: string; expiresAt: number }
  >();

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
    this.playerShadow = undefined;
    this.activeDialogue = null;
    this.interactables = [];
    this.trainers = [];
    this.portals = [];
    this.groundLayer = undefined;
    this.detailLayers = [];
    this.waterLayers = [];
    this.lastGrassTileKey = '';
    this.swayingGrassTiles.clear();
    this.honeyBossObjects = [];
    this.anyaPip = undefined;
    this.farmerPip = undefined;
    this.forestRangerPip = undefined;
    this.samPip = undefined;
    this.leoSprite = undefined;
    this.leoShadow = undefined;
    this.leoLabel = undefined;
    this.leoPip = undefined;
    this.leoSurroundMonsters = [];
    this.leoFollowTrail = [];
    this.caveChestSprite = undefined;
    this.caveChestPip = undefined;
    this.blockingTreeObjects = [];
    this.caveGhostObjects = [];
    this.worldChestVisuals.clear();
    this.map6GhostBossObjects = [];
    this.ghostFollowerSprite = undefined;
    this.kingSprite = undefined;
    this.kingShadow = undefined;
    this.kingLabel = undefined;
    this.kingPip = undefined;
    this.kingCutsceneActive = false;
    this.kingCutsceneTriggered = false;
    this.voidBossObjects = [];
    this.voidBossSprite = undefined;
    this.voidBossRoaring = false;
    this.voidRevealTriggered = false;
    this.bedGuardianObjects = [];
    this.bedGuardiansRoaring = false;
    this.royalFamilyObjects = [];
    this.guardiansRescuedAnnounced = false;
    this.ghostFollowerAura = undefined;
    this.ghostFollowerLabel = undefined;
    this.ghostFollowTrail = [];
    this.masterVancePip = undefined;
    this.fishermanPip = undefined;
    this.nearbyWaterTarget = null;
    this.fishingState = null;
    this.boySprite = undefined;
    this.boyShadow = undefined;
    this.boyLabel = undefined;
    this.boyPip = undefined;
    this.boyPartnerSprite = undefined;
    this.boyFollowTrail = [];
    this.boyCaughtPromptShown = false;
    this.darkOverlayImg = undefined;
    this.darkOverlayTex = undefined;
    this.lastDarknessW = 0;
    this.lastDarknessH = 0;
    this.girlSprite = undefined;
    this.girlShadow = undefined;
    this.girlLabel = undefined;
    this.girlPip = undefined;
    this.fatherPip = undefined;
    this.followTrail = [];
    this.solidRects = [];
    this.partnerTrail = [];
    this.partnerFollowers = [
      { speciesId: null, facing: 'down', walkPhase: 0, wanderAngle: 2.3, wanderRadius: 34, retargetAt: 0, idlePauseUntil: 0, speedMult: 0.17 },
      { speciesId: null, facing: 'down', walkPhase: 1.7, wanderAngle: -2.2, wanderRadius: 44, retargetAt: 0, idlePauseUntil: 0, speedMult: 0.14 },
      { speciesId: null, facing: 'down', walkPhase: 3.4, wanderAngle: 3.0, wanderRadius: 52, retargetAt: 0, idlePauseUntil: 0, speedMult: 0.12 },
    ];
    this.partnerLoadingIds.clear();
    this.tallGrassTileKeys.clear();
    this.tallGrassSprites.clear();
    this.healPads = [];
    this.healPadCooldownUntil = 0;
    this.remoteSprites.clear();
    this.speechBubbles.clear();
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
      this.cancelFishing(false);
      for (const b of this.speechBubbles.values()) b.container.destroy();
      this.speechBubbles.clear();
      this.darkOverlayImg?.destroy();
      this.darkOverlayImg = undefined;
      this.darkOverlayTex = undefined;
      if (this.textures.exists('giant_cave_darkness_rt')) {
        this.textures.remove('giant_cave_darkness_rt');
      }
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

  /** Exact display scale for both upgraded 64x64 Dlicom pixel heroes and 32x32 legacy outfits. */
  private charScale(texKey: string): number {
    if (!this.textures.exists(texKey)) return 1.2;
    const frame = this.textures.get(texKey).get(0);
    const fw = frame?.width ?? 32;
    return fw >= 56 ? 0.64 : 1.2;
  }

  /** Exact display scale for overworld Ritmon PNGs (64x64 crisp or legacy 32x32). */
  private owScale(texKey: string, targetPx: number): number {
    if (!this.textures.exists(texKey)) return 1;
    const src = this.textures.get(texKey).getSourceImage() as { width?: number } | null;
    const w = src?.width && src.width > 0 ? src.width : 32;
    return targetPx / w;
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
      if (lname === 'water' || lname === 'river' || lname === 'ponds' || lname === 'lake') {
        this.waterLayers.push(layer);
      }
      if (
        lname === 'grounddetails' ||
        lname === 'templeandgrounddetails' ||
        lname === 'decorations' ||
        lname === 'foliage'
      ) {
        this.detailLayers.push(layer);
      }
      layer.setDepth(lname === 'overhead' ? 15 : depth++);
    }

    this.mapWorldW = map.widthInPixels;
    this.mapWorldH = map.heightInPixels;
    this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

    // Static Collisions (also stored in solidRects so wandering partner Ritmons NEVER clip through trees/houses!)
    this.solidRects = [];
    const colliders = this.physics.add.staticGroup();
    const colLayer = map.getObjectLayer('Collisions');
    if (colLayer) {
      for (const obj of colLayer.objects) {
        const typeStr = (obj.type ?? '').toLowerCase();
        if (NON_SOLID_TYPES.has(typeStr)) continue;
        const w = obj.width ?? 0;
        const h = obj.height ?? 0;
        if (w <= 0 || h <= 0) continue;
        const ox = obj.x ?? 0;
        const oy = obj.y ?? 0;
        this.solidRects.push({ x: ox, y: oy, w, h });
        const rect = this.add.rectangle(ox + w / 2, oy + h / 2, w, h);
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

    // Real map tall-grass tiles already exist in the Tiled layers (ritmon_river 16..19, ritmon_jungle 7, base 48..49)!
    // No synthetic stamped grass patches are added — stepping on real map tall grass animates & spawns wild Ritmons!

    // Map 2 (pehla2 — Forest Maze): Lv.10 Beefy hovering right in front of the REAL 2x2 Stone Grave (60..61, 35..36)!
    if (this.descriptor.key === 'pehla2') {
      const honeyDefeated =
        save.honeyQuest === 'got_honey' ||
        save.honeyQuest === 'completed' ||
        save.defeatedTrainers.includes('quest_honey_beefy') ||
        SESSION_DEFEATED_TRAINERS.has('quest_honey_beefy');

      if (!honeyDefeated) {
        const bx = BEEFY_TILE.x * 32;
        const by = BEEFY_TILE.y * 32;
        const shadow = this.add.ellipse(bx, by + 12, 22, 8, 0x000000, 0.36).setDepth(4.8);
        const aura = this.add.circle(bx, by, 18, 0xfacc15, 0.22).setDepth(4.9);
        this.tweens.add({ targets: aura, scale: 1.28, alpha: 0.38, duration: 750, yoyo: true, repeat: -1 });

        const beefyKey = this.textures.exists('ow_beefy') ? 'ow_beefy' : 'icon_wild_honey';
        const beefySpr = this.add
          .image(bx, by - 2, beefyKey)
          .setScale(this.owScale(beefyKey, 42))
          .setDepth(5.8);
        this.tweens.add({ targets: beefySpr, y: by - 8, duration: 550, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

        const label = this.add
          .text(bx, by - 26, '🍯 Beefy · LV.10', {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#fde047',
            backgroundColor: '#422006',
            padding: { x: 4, y: 1 },
            stroke: '#000000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setDepth(16);

        this.honeyBossObjects.push(shadow, aura, beefySpr, label);

        this.interactables.push({
          id: 'quest_honey_beefy_spot',
          label: 'Battle Lv.10 Beefy (Wild Honey)',
          kind: 'quest_honey_boss',
          title: 'Wild Beefy · LV.10',
          portrait: '/sprites/ritmons/battle/beefy.png',
          body: '',
          x: bx,
          y: by,
          radius: 66,
        });
      }
      // Map 2 (pehla2) Forest 5-Ritmon Hunt Mission NPC (Ranger Kael near west entrance!)
      const rx = FOREST_RANGER_TILE.x * 32 + 16;
      const ry = FOREST_RANGER_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, rx, ry, 'npc_guide');
      this.add
        .text(rx, ry - 27, 'Ranger Kael', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#86efac',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.forestRangerPip = this.add
        .text(rx, ry - 40, save.forestHuntQuest === 'completed' ? '✔' : '!', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: save.forestHuntQuest === 'completed' ? '#4ade80' : '#facc15',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: this.forestRangerPip, y: ry - 45, duration: 620, yoyo: true, repeat: -1 });
      this.interactables.push({
        id: 'quest_forest_ranger_kael',
        label: 'Talk to Ranger Kael (Forest Mission)',
        kind: 'quest_forest_ranger',
        title: 'Ranger Kael · Forest Warden',
        portrait: '/sprites/npcs/npc_guide.png',
        body: '',
        x: rx,
        y: ry,
        radius: 66,
      });
    }

    // Map 4 (pehla4 — Mountain Pass): Rescue Trapped Brother Quest (Sam at West Entrance + Trapped Leo surrounded by 3 wild Ritmons at Far East End!)
    if (this.descriptor.key === 'pehla4') {
      const sx = BROTHER_SAM_TILE.x * 32 + 16;
      const sy = BROTHER_SAM_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, sx, sy, 'dlicom_blue');
      this.add
        .text(sx, sy - 24, 'Sam', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fde047',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.samPip = this.add
        .text(sx, sy - 37, save.mountainBrotherQuest === 'completed' ? '✔' : '!', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: save.mountainBrotherQuest === 'completed' ? '#4ade80' : '#facc15',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: this.samPip, y: sy - 42, duration: 600, yoyo: true, repeat: -1 });
      this.interactables.push({
        id: 'quest_brother_sam',
        label: save.mountainBrotherQuest === 'escorting' ? 'Return Leo to Sam!' : 'Talk to Sam',
        kind: 'quest_brother_sam',
        title: 'Sam · Worried Little Brother',
        portrait: '/sprites/characters/portraits/dlicom_blue_portrait.png',
        body: '',
        x: sx,
        y: sy,
        radius: 66,
      });

      // Older Brother Leo (trapped at East End, following player during escort, or reunited with Sam!)
      const startLeoX =
        save.mountainBrotherQuest === 'completed'
          ? BROTHER_REUNITED_TILE.x * 32 + 16
          : save.mountainBrotherQuest === 'escorting'
            ? Phaser.Math.Clamp(this.initData.spawnX - 28, 32, map.widthInPixels - 32)
            : BROTHER_LEO_TILE.x * 32 + 16;
      const startLeoY =
        save.mountainBrotherQuest === 'completed'
          ? BROTHER_REUNITED_TILE.y * 32 + 16
          : save.mountainBrotherQuest === 'escorting'
            ? Phaser.Math.Clamp(this.initData.spawnY + 6, 32, map.heightInPixels - 32)
            : BROTHER_LEO_TILE.y * 32 + 16;

      this.leoShadow = this.add.ellipse(startLeoX, startLeoY + 15, 22, 9, 0x000000, 0.36).setDepth(4.5);
      this.leoSprite = this.add.sprite(startLeoX, startLeoY, 'dlicom_green', 0).setScale(this.charScale('dlicom_green')).setDepth(5.6);
      this.leoLabel = this.add
        .text(startLeoX, startLeoY - 23, 'Brother Leo', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#86efac',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.leoPip = this.add
        .text(
          startLeoX,
          startLeoY - 36,
          save.mountainBrotherQuest === 'completed'
            ? '♥'
            : save.mountainBrotherQuest === 'escorting'
              ? 'Follow'
              : 'HELP!',
          {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: save.mountainBrotherQuest === 'completed' ? '#4ade80' : '#fda4af',
            stroke: '#090e1a',
            strokeThickness: 3,
          }
        )
        .setOrigin(0.5)
        .setDepth(16);

      this.interactables.push({
        id: 'quest_brother_leo',
        label: 'Rescue Brother Leo',
        kind: 'quest_brother_leo',
        title: 'Leo · Trapped Older Brother',
        portrait: '/sprites/characters/portraits/dlicom_green_portrait.png',
        body: '',
        x: startLeoX,
        y: startLeoY,
        radius: 78,
      });

      // 3 Wild Ritmons surrounding Brother Leo until defeated!
      const ambushDefeated =
        save.mountainBrotherQuest === 'escorting' ||
        save.mountainBrotherQuest === 'completed' ||
        save.defeatedTrainers.includes('quest_map4_brothers_ambush') ||
        SESSION_DEFEATED_TRAINERS.has('quest_map4_brothers_ambush');

      if (!ambushDefeated) {
        const ring = [
          { key: 'ow_rocky', dx: -40, dy: 4, tag: 'Rocky Lv.10' },
          { key: 'ow_icey', dx: 40, dy: 4, tag: 'Icey Lv.11' },
          { key: 'ow_frosty', dx: 0, dy: 38, tag: 'Frosty Lv.11' },
        ];
        for (const m of ring) {
          const mx = BROTHER_LEO_TILE.x * 32 + 16 + m.dx;
          const my = BROTHER_LEO_TILE.y * 32 + 16 + m.dy;
          const sh = this.add.ellipse(mx, my + 10, 20, 7, 0x000000, 0.36).setDepth(4.8);
          const monKey = this.textures.exists(m.key) ? m.key : 'ow_rocky';
          const spr = this.add
            .image(mx, my - 2, monKey)
            .setScale(this.owScale(monKey, 38))
            .setDepth(5.7);
          this.tweens.add({ targets: spr, y: my - 7, duration: 520, yoyo: true, repeat: -1 });
          const lbl = this.add
            .text(mx, my - 21, m.tag, {
              fontFamily: 'Segoe UI, sans-serif',
              fontSize: '9px',
              fontStyle: 'bold',
              color: '#fda4af',
              backgroundColor: '#4c0519',
              padding: { x: 3, y: 1 },
            })
            .setOrigin(0.5)
            .setDepth(16);
          this.leoSurroundMonsters.push(sh, spr, lbl);
        }
      }
    }
    // Map 3 (pehla3 — Item Shop Village): Farmer Thomas standing beside Thatched Farmhouse!
    if (this.descriptor.key === 'pehla3') {
      const fx = FARMER_TILE.x * 32 + 16;
      const fy = FARMER_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, fx, fy, 'npc_gardener');
      this.add
        .text(fx, fy - 27, 'Farmer Thomas', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fde047',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);

      this.farmerPip = this.add
        .text(fx, fy - 40, save.honeyQuest === 'completed' ? '✔' : '!', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: save.honeyQuest === 'completed' ? '#4ade80' : '#facc15',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: this.farmerPip, y: fy - 45, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

      this.interactables.push({
        id: 'quest_farmer_thomas',
        label: 'Talk to Farmer Thomas',
        kind: 'quest_farmer',
        title: 'Farmer Thomas · Village Farmer',
        portrait: '/sprites/npcs/npc_gardener.png',
        body: '',
        x: fx,
        y: fy,
        radius: 66,
      });

      // Explorer Rowan standing on the side of Map 3 telling players about the Map 4 Cave Treasure Box!
      const rx = TREASURE_HINT_NPC_TILE.x * 32 + 16;
      const ry = TREASURE_HINT_NPC_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, rx, ry, 'npc_mystic');
      this.add
        .text(rx, ry - 27, 'Explorer Rowan', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#7dd3fc',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      const rowanPip = this.add
        .text(rx, ry - 40, save.caveTreasureClaimed ? '✔' : '💎', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: save.caveTreasureClaimed ? '#4ade80' : '#facc15',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: rowanPip, y: ry - 45, duration: 640, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

      this.interactables.push({
        id: 'quest_map3_treasure_hint',
        label: 'Talk to Explorer Rowan',
        kind: 'quest_treasure_hint',
        title: 'Explorer Rowan · Treasure Seeker',
        portrait: '/sprites/npcs/npc_mystic.png',
        body: '',
        x: rx,
        y: ry,
        radius: 66,
      });

      // Map 3 Blocking Tree Mission: Forester Bram + Giant Blocking Tree on East Road to Map 4!
      const brx = MAP3_FORESTER_TILE.x * 32 + 16;
      const bry = MAP3_FORESTER_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, brx, bry, 'npc_forester');
      this.add
        .text(brx, bry - 27, 'Forester Bram', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#86efac',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      const bramPip = this.add
        .text(brx, bry - 40, save.axeQuest === 'completed' ? '✔' : '🪓', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: save.axeQuest === 'completed' ? '#4ade80' : '#facc15',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: bramPip, y: bry - 45, duration: 640, yoyo: true, repeat: -1 });

      this.interactables.push({
        id: 'quest_map3_forester',
        label: 'Talk to Forester Bram',
        kind: 'quest_forester',
        title: 'Forester Bram · Road Warden',
        portrait: '/sprites/npcs/npc_forester.png',
        body: '',
        x: brx,
        y: bry,
        radius: 66,
      });

      if (save.axeQuest !== 'completed') {
        const treeX = MAP3_BLOCK_TREE_X * 32 + 16;
        for (const ty of [21.5, 23.2, 24.9]) {
          const tImg = this.add
            .image(treeX, ty * 32 + 16, 'blocking_giant_tree')
            .setScale(1.18)
            .setDepth(7.5);
          this.blockingTreeObjects.push(tImg);
        }
        const treeTag = this.add
          .text(treeX, 20.6 * 32, '🪓 BLOCKING TREE', {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#fde047',
            backgroundColor: '#14532d',
            padding: { x: 5, y: 2 },
            stroke: '#000000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setDepth(16);
        this.blockingTreeObjects.push(treeTag);

        this.interactables.push({
          id: 'quest_map3_blocking_tree',
          label: save.axeQuest === 'got_axe' || (save.inventory.wood_axe ?? 0) > 0 ? '🪓 Cut Blocking Tree!' : 'Inspect Blocking Tree',
          kind: 'quest_blocking_tree',
          title: 'Giant Blocking Tree',
          portrait: '/sprites/icons/wood_axe.png',
          body: '',
          x: treeX - 24,
          y: 23 * 32 + 16,
          radius: 76,
        });
      }
    }

    // Map 4 (pehla4): Ancient Mountain Grave + Gravekeeper Silas (Escape Rope Quest!)
    if (this.descriptor.key === 'pehla4') {
      const gx = MAP4_GRAVE_TILE.x * 32 + 16;
      const gy = MAP4_GRAVE_TILE.y * 32 + 16;
      this.add.image(gx, gy, 'ancient_grave').setScale(1.18).setDepth(5.4);
      const sx = MAP4_GRAVEKEEPER_TILE.x * 32 + 16;
      const sy = MAP4_GRAVEKEEPER_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, sx, sy, 'npc_gravekeeper');
      this.add
        .text(sx, sy - 27, 'Gravekeeper Silas', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#c4b5fd',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      const silasPip = this.add
        .text(sx, sy - 40, save.ropeQuest === 'completed' ? '✔' : '👻', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: save.ropeQuest === 'completed' ? '#4ade80' : '#c084fc',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: silasPip, y: sy - 45, duration: 640, yoyo: true, repeat: -1 });

      this.interactables.push({
        id: 'quest_map4_gravekeeper',
        label: 'Talk to Gravekeeper Silas',
        kind: 'quest_gravekeeper',
        title: 'Gravekeeper Silas · Mountain Shrine',
        portrait: '/sprites/npcs/npc_gravekeeper.png',
        body: '',
        x: sx,
        y: sy,
        radius: 68,
      });
    }

    // Map 5 (pehla5): Cave Gate Scout Daren (Torch Mission!) + Ancient Stone Pillar Warp Portal to Village 1!
    if (this.descriptor.key === 'pehla5') {
      const dx = MAP5_GATE_SCOUT_TILE.x * 32 + 16;
      const dy = MAP5_GATE_SCOUT_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, dx, dy, 'npc_guide');
      this.add
        .text(dx, dy - 27, 'Scout Daren', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fdba74',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      const darenPip = this.add
        .text(dx, dy - 40, save.hasTorch ? '✔' : '🔥', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: save.hasTorch ? '#4ade80' : '#fb923c',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: darenPip, y: dy - 45, duration: 600, yoyo: true, repeat: -1 });

      this.interactables.push({
        id: 'quest_map5_gate_scout',
        label: 'Talk to Cave Scout Daren',
        kind: 'quest_cave_gate_scout',
        title: 'Scout Daren · Dark Cave Warning',
        portrait: '/sprites/npcs/npc_guide.png',
        body: '',
        x: dx,
        y: dy,
        radius: 68,
      });

      // Glowing Ancient Warp Portal right in the middle of the Stone Block & Pillars (58, 40)!
      const px = MAP5_STONE_PORTAL_TILE.x * 32 + 16;
      const py = MAP5_STONE_PORTAL_TILE.y * 32 + 16;
      const outer = this.add.ellipse(px, py, 54, 42, 0x38bdf8, 0.25).setDepth(4.5);
      outer.setStrokeStyle(3, 0xa855f7, 0.95);
      const inner = this.add.ellipse(px, py, 30, 22, 0xc084fc, 0.55).setDepth(4.6);
      this.tweens.add({ targets: outer, scaleX: 1.16, scaleY: 1.16, alpha: 0.52, duration: 850, yoyo: true, repeat: -1 });
      this.tweens.add({ targets: inner, angle: 360, duration: 2400, repeat: -1 });
      this.add
        .text(px, py - 30, '🌀 PORTAL → VILLAGE 1', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#bae6fd',
          backgroundColor: '#1e1b4b',
          padding: { x: 5, y: 2 },
          stroke: '#000000',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(16);

      this.interactables.push({
        id: 'map5_ancient_portal',
        label: '🌀 Step Into Portal → Green Valley (Map 1)',
        kind: 'ancient_portal',
        title: 'Ancient Stone Pillar Portal',
        portrait: '/sprites/icons/cave_torch.png',
        body: '',
        targetMap: 'pehla',
        x: px,
        y: py,
        radius: 56,
      });

      // Map 5 Entrance: Little Boy Toby (Follows player into the jungle to catch a Ritmon for him!)
      const boyStartX =
        save.jungleBoyQuest === 'following' || save.jungleBoyQuest === 'caught'
          ? Phaser.Math.Clamp(this.initData.spawnX - 24, 32, map.widthInPixels - 32)
          : MAP5_LITTLE_BOY_TILE.x * 32 + 16;
      const boyStartY =
        save.jungleBoyQuest === 'following' || save.jungleBoyQuest === 'caught'
          ? Phaser.Math.Clamp(this.initData.spawnY + 8, 32, map.heightInPixels - 32)
          : MAP5_LITTLE_BOY_TILE.y * 32 + 16;

      this.boyShadow = this.add.ellipse(boyStartX, boyStartY + 13, 20, 8, 0x000000, 0.36).setDepth(4.5);
      this.boySprite = this.add.image(boyStartX, boyStartY + 15, 'npc_little_boy').setOrigin(0.5, 1).setScale(1.04).setDepth(5.6);
      this.boyLabel = this.add
        .text(boyStartX, boyStartY - 26, 'Little Boy Toby', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#86efac',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.boyPip = this.add
        .text(
          boyStartX,
          boyStartY - 39,
          save.jungleBoyQuest === 'completed'
            ? '♥'
            : save.jungleBoyQuest === 'caught'
              ? '🎉 GIVE!'
              : save.jungleBoyQuest === 'following'
                ? 'Follow'
                : '!',
          {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '11px',
            fontStyle: 'bold',
            color:
              save.jungleBoyQuest === 'completed'
                ? '#4ade80'
                : save.jungleBoyQuest === 'caught'
                  ? '#fde047'
                  : '#facc15',
            stroke: '#090e1a',
            strokeThickness: 3,
          }
        )
        .setOrigin(0.5)
        .setDepth(16);

      if (save.jungleBoyQuest === 'completed' && this.textures.exists('ow_lilbloom')) {
        this.boyPartnerSprite = this.add
          .image(boyStartX + 26, boyStartY + 4, 'ow_lilbloom')
          .setScale(this.owScale('ow_lilbloom', 34))
          .setDepth(5.6);
        this.tweens.add({ targets: this.boyPartnerSprite, y: boyStartY - 2, duration: 580, yoyo: true, repeat: -1 });
      }

      this.interactables.push({
        id: 'quest_map5_jungle_boy',
        label: save.jungleBoyQuest === 'caught' ? 'Give Ritmon to Little Boy Toby!' : 'Talk to Little Boy Toby',
        kind: 'quest_jungle_boy',
        title: 'Little Boy Toby · Young Explorer',
        portrait: '/sprites/npcs/npc_little_boy.png',
        body: '',
        x: boyStartX,
        y: boyStartY,
        radius: 68,
      });

      // Map 5 Pond #4 (Last Water Pond — NE Mystic Pool): Optional Fisherman Corin (Catch 3 Jungle Fish!)
      const fx = MAP5_FISHERMAN_TILE.x * 32 + 16;
      const fy = MAP5_FISHERMAN_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, fx, fy, 'npc_fisherman');
      this.add
        .text(fx, fy - 27, 'Fisherman Corin', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#7dd3fc',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.fishermanPip = this.add
        .text(fx, fy - 40, save.fishQuest === 'completed' ? '✔' : '🐟', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: save.fishQuest === 'completed' ? '#4ade80' : '#38bdf8',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: this.fishermanPip, y: fy - 45, duration: 640, yoyo: true, repeat: -1 });

      this.interactables.push({
        id: 'quest_map5_fisherman',
        label: 'Talk to Fisherman Corin (Optional Fishing Quest)',
        kind: 'quest_fisherman',
        title: 'Fisherman Corin · Jungle Angler',
        portrait: '/sprites/npcs/npc_fisherman.png',
        body: '',
        x: fx,
        y: fy,
        radius: 68,
      });
      // Fish stay hidden inside the water — stand anywhere along any river, pond, or lake with the Fishing Rod to cast!
    }

    // Map 6 (pehla6 — Giant Underground Cave): Grave Lit Spot (Lost Ghost Escort Mission) + Empty Lit Spot (Treasure Chest!)
    if (this.descriptor.key === 'pehla6') {
      const gx = MAP6_GRAVE_GHOST_TILE.x * 32 + 16;
      const gy = MAP6_GRAVE_GHOST_TILE.y * 32 + 16;
      // Glowing grave marker aura in NW Secret Lit Chamber
      const graveGlow = this.add.circle(gx, gy - 14, 28, 0xc084fc, 0.22).setDepth(4.6);
      this.tweens.add({ targets: graveGlow, scale: 1.22, alpha: 0.09, duration: 920, yoyo: true, repeat: -1 });
      this.add.image(gx, gy - 18, 'ancient_grave').setScale(1.12).setDepth(5.3);

      const ghostCalmed =
        save.ghostEscortQuest === 'escorting' ||
        save.ghostEscortQuest === 'completed' ||
        save.defeatedTrainers.includes('quest_map6_lost_ghost') ||
        SESSION_DEFEATED_TRAINERS.has('quest_map6_lost_ghost');

      if (!ghostCalmed) {
        const aura = this.add.circle(gx, gy + 10, 22, 0xa855f7, 0.28).setDepth(5.2);
        this.tweens.add({ targets: aura, scale: 1.28, alpha: 0.1, duration: 760, yoyo: true, repeat: -1 });
        const ghostKey = this.textures.exists('ow_ghosty') ? 'ow_ghosty' : 'npc_mystic';
        const ghostSpr = this.add
          .image(gx, gy + 6, ghostKey)
          .setScale(this.owScale(ghostKey, 44))
          .setDepth(6.1);
        this.tweens.add({ targets: ghostSpr, y: gy - 2, duration: 660, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const ghostTag = this.add
          .text(gx, gy - 20, '👻 Lost Ghosty · LV.16', {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#e9d5ff',
            backgroundColor: '#3b0764',
            padding: { x: 5, y: 2 },
            stroke: '#000000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setDepth(16);
        this.map6GhostBossObjects.push(aura, ghostSpr, ghostTag);

        this.interactables.push({
          id: 'quest_map6_lost_ghost_spot',
          label: '👻 Talk to Lost Ghosty at Grave',
          kind: 'quest_map6_ghost',
          title: 'Lost Ghosty · Cave Grave Spirit',
          portrait: '/sprites/ritmons/battle/ghosty.png',
          body: '',
          x: gx,
          y: gy + 10,
          radius: 74,
        });
      }
    }

    // Map 7 (pehla7 — Ancient Ruins): Master Vance waiting right in front of the South Gate for his Lost Ghost Ritmon!
    if (this.descriptor.key === 'pehla7') {
      const vx = MAP7_MASTER_VANCE_TILE.x * 32 + 16;
      const vy = MAP7_MASTER_VANCE_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, vx, vy, 'npc_mystic');
      this.add
        .text(vx, vy - 27, 'Master Vance', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#e9d5ff',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.masterVancePip = this.add
        .text(
          vx,
          vy - 40,
          save.ghostEscortQuest === 'completed' ? '♥' : save.ghostEscortQuest === 'escorting' ? '👻 HERE!' : '?',
          {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '12px',
            fontStyle: 'bold',
            color: save.ghostEscortQuest === 'completed' ? '#4ade80' : '#c084fc',
            stroke: '#090e1a',
            strokeThickness: 3,
          }
        )
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: this.masterVancePip, y: vy - 45, duration: 640, yoyo: true, repeat: -1 });

      if (save.ghostEscortQuest === 'completed' && this.textures.exists('ow_ghosty')) {
        const reunitedGhost = this.add.image(vx + 30, vy - 2, 'ow_ghosty').setScale(this.owScale('ow_ghosty', 38)).setDepth(5.8);
        this.tweens.add({ targets: reunitedGhost, y: vy - 9, duration: 650, yoyo: true, repeat: -1 });
      }

      this.interactables.push({
        id: 'quest_map7_ghost_master',
        label: save.ghostEscortQuest === 'escorting' ? 'Reunite Ghosty with Master Vance!' : 'Talk to Master Vance',
        kind: 'quest_map7_ghost_master',
        title: 'Master Vance · Ghost Tamer',
        portrait: '/sprites/npcs/npc_mystic.png',
        body: '',
        x: vx,
        y: vy,
        radius: 74,
      });
    }

    // Spawn ALL World Treasure Chests for this map (Map 6 Empty Lit Spot + Map 7's 5 Ancient Stone Chests!)
    for (const chest of WORLD_CHESTS) {
      if (chest.mapKey !== this.descriptor.key) continue;
      const cx = chest.tx * 32 + 16;
      const cy = chest.ty * 32 + 16;
      const claimed = save.claimedChests.includes(chest.id);
      let glow: Phaser.GameObjects.Arc | undefined;
      if (!claimed) {
        glow = this.add.circle(cx, cy, 22, 0xfacc15, 0.24).setDepth(5.2);
        this.tweens.add({ targets: glow, scale: 1.3, alpha: 0.08, duration: 860, yoyo: true, repeat: -1 });
      }
      const spr = this.add
        .image(cx, cy, claimed ? 'treasure_chest_open' : 'treasure_chest_closed')
        .setScale(1.14)
        .setDepth(6.2);
      const pip = this.add
        .text(cx, cy - 23, claimed ? '✔ OPENED' : '✨ CHEST', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '9px',
          fontStyle: 'bold',
          color: claimed ? '#86efac' : '#fde047',
          backgroundColor: '#090e1a',
          padding: { x: 4, y: 1 },
          stroke: '#000000',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(16);
      if (!claimed) {
        this.tweens.add({ targets: pip, y: cy - 28, duration: 620, yoyo: true, repeat: -1 });
      }
      this.worldChestVisuals.set(chest.id, { sprite: spr, pip, glow });
      this.interactables.push({
        id: `chest_${chest.id}`,
        label: claimed ? `Inspect ${chest.title} (Opened)` : `✨ Open ${chest.title}`,
        kind: 'world_chest',
        title: chest.title,
        portrait: chest.portrait,
        body: chest.id,
        x: cx,
        y: cy,
        radius: 66,
      });
    }

    // Spawn Following Lost Ghost Ritmon across Map 6 & Map 7 when escorting!
    if ((this.descriptor.key === 'pehla6' || this.descriptor.key === 'pehla7') && save.ghostEscortQuest === 'escorting') {
      this.spawnGhostFollower(
        Phaser.Math.Clamp(this.initData.spawnX - 24, 32, map.widthInPixels - 32),
        Phaser.Math.Clamp(this.initData.spawnY + 8, 32, map.heightInPixels - 32)
      );
    }

    // Crownvale Royal Castle Floor 2 (pehla4_5_kingdom_f2):
    // King Aldric (walks down to greet player -> sits on Throne), War Lord General, Court Mage,
    // The Void Ritmon Boss (roars on approach -> respawns to reveal Bedroom trap!),
    // & 3 Elemental Guardians (Earth, Fire, Water) guarding Queen & Princess beside the Royal Bed!
    if (this.descriptor.key === 'pehla4_5_kingdom_f2') {
      this.setupKingdomFloor2Actors(colliders, save);
    }

    // Map 4 Hidden Mountain Cave (pehla4_hiddencave): Secret Golden Treasure Chest (5x EXP Potion + 5x High EXP Potion!)
    if (this.descriptor.key === 'pehla4_hiddencave') {
      const cx = 11 * 32 + 32; // Exact center of Hidden_Cave_Treasure marker (352..416, 128..160)
      const cy = 4 * 32 + 16;
      const claimed = Boolean(save.caveTreasureClaimed);

      this.caveChestSprite = this.add
        .image(cx, cy, claimed ? 'treasure_chest_open' : 'treasure_chest_closed')
        .setScale(1.25)
        .setDepth(6.4);

      if (!claimed) {
        const glow = this.add.circle(cx, cy, 22, 0xfacc15, 0.2).setDepth(6.1);
        this.tweens.add({
          targets: glow,
          scale: 1.3,
          alpha: 0.06,
          duration: 850,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      this.caveChestPip = this.add
        .text(cx, cy - 26, claimed ? '✔ OPENED' : '✨ TREASURE BOX', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: claimed ? '#86efac' : '#fde047',
          backgroundColor: '#090e1a',
          padding: { x: 4, y: 1 },
          stroke: '#000000',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(16);

      if (!claimed) {
        this.tweens.add({
          targets: this.caveChestPip,
          y: cy - 31,
          duration: 620,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      this.interactables.push({
        id: 'map4_cave_treasure_box',
        label: claimed ? 'Inspect Empty Treasure Chest' : 'Open Cave Treasure Box ✨',
        kind: 'cave_treasure_box',
        title: 'Ancient Cave Treasure Box',
        portrait: '/sprites/icons/high_exp_potion.png',
        body: '',
        x: cx,
        y: cy + 20,
        radius: 64,
      });

      // Map 4 Hidden Cave Ghost Boss (Lv.14 Ghosty guarding the Escape Rope!)
      const ghostDefeated =
        save.ropeQuest === 'completed' ||
        save.defeatedTrainers.includes('quest_map4_cave_ghost') ||
        SESSION_DEFEATED_TRAINERS.has('quest_map4_cave_ghost');
      if (!ghostDefeated) {
        const ghx = MAP4_CAVE_GHOST_POS.x;
        const ghy = MAP4_CAVE_GHOST_POS.y;
        const aura = this.add.circle(ghx, ghy, 24, 0xa855f7, 0.24).setDepth(5.3);
        this.tweens.add({ targets: aura, scale: 1.25, alpha: 0.08, duration: 750, yoyo: true, repeat: -1 });
        const caveGhostKey = this.textures.exists('ow_ghosty') ? 'ow_ghosty' : 'npc_mystic';
        const ghostSpr = this.add
          .image(ghx, ghy - 4, caveGhostKey)
          .setScale(this.owScale(caveGhostKey, 44))
          .setDepth(6.2);
        this.tweens.add({ targets: ghostSpr, y: ghy - 12, duration: 680, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const ghostTag = this.add
          .text(ghx, ghy - 30, '👻 Ghosty Lv.14 (Escape Rope)', {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#e9d5ff',
            backgroundColor: '#3b0764',
            padding: { x: 5, y: 2 },
            stroke: '#000000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setDepth(16);
        this.caveGhostObjects.push(aura, ghostSpr, ghostTag);

        this.interactables.push({
          id: 'quest_map4_cave_ghost_spot',
          label: '⚔ Battle Cave Ghost (Lv.14 Ghosty)',
          kind: 'quest_cave_ghost',
          title: 'Haunting Cave Ghost · LV.14',
          portrait: '/sprites/ritmons/battle/ghosty.png',
          body: '',
          x: ghx,
          y: ghy,
          radius: 66,
        });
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
        'Need Heal Bottles (100 coins / +50 HP, 500 coins / +120 HP) or Rit Orbs for your journey?',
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

      this.girlShadow = this.add.ellipse(startGirlX, startGirlY + 13, 20, 8, 0x000000, 0.35).setDepth(4);
      this.girlSprite = this.add
        .image(startGirlX, startGirlY + 15, 'npc_little_girl')
        .setOrigin(0.5, 1)
        .setScale(1.0)
        .setDepth(5.5);
      this.tweens.add({
        targets: this.girlSprite,
        scaleY: 1.05,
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

      // 3. Woodcutter Garin beside the chopped log/tree stump & axe-bag at (9, 17) — gives Woodcutter's Axe!
      const wcx = MAP1_WOODCUTTER_TILE.x * 32 + 16;
      const wcy = MAP1_WOODCUTTER_TILE.y * 32 + 16;
      this.add.image(9 * 32 + 16, 17 * 32 + 8, 'icon_wood_axe').setScale(0.75).setDepth(5.6);
      this.placeCharacterVisual(colliders, wcx, wcy, 'npc_woodcutter');
      this.add
        .text(wcx, wcy - 27, 'Woodcutter Garin', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fca5a5',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      const wcPip = this.add
        .text(wcx, wcy - 40, save.axeQuest === 'accepted' ? '🪓' : save.axeQuest === 'got_axe' || save.axeQuest === 'completed' ? '✔' : '·', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: save.axeQuest === 'accepted' ? '#facc15' : '#4ade80',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: wcPip, y: wcy - 44, duration: 640, yoyo: true, repeat: -1 });
      this.interactables.push({
        id: 'quest_map1_woodcutter',
        label: 'Talk to Woodcutter Garin',
        kind: 'quest_woodcutter',
        title: 'Woodcutter Garin · Village Lumberjack',
        portrait: '/sprites/npcs/npc_woodcutter.png',
        body: '',
        x: wcx,
        y: wcy,
        radius: 66,
      });

      // 4. Torchmaker Orin beside the big fallen log at (15..16, 39) — gives Explorer's Torch for Giant Dark Caves!
      const tmx = MAP1_TORCHMAKER_TILE.x * 32 + 16;
      const tmy = MAP1_TORCHMAKER_TILE.y * 32 + 16;
      this.placeCharacterVisual(colliders, tmx, tmy, 'npc_torchmaker');
      this.add
        .text(tmx, tmy - 27, 'Torchmaker Orin', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#fdba74',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      const tmPip = this.add
        .text(tmx, tmy - 40, save.torchQuest === 'accepted' ? '🔥' : save.hasTorch ? '✔' : '·', {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: save.torchQuest === 'accepted' ? '#fb923c' : '#4ade80',
          stroke: '#090e1a',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(16);
      this.tweens.add({ targets: tmPip, y: tmy - 44, duration: 640, yoyo: true, repeat: -1 });
      this.interactables.push({
        id: 'quest_map1_torchmaker',
        label: 'Talk to Torchmaker Orin',
        kind: 'quest_torchmaker',
        title: 'Torchmaker Orin · Fire Keeper',
        portrait: '/sprites/npcs/npc_torchmaker.png',
        body: '',
        x: tmx,
        y: tmy,
        radius: 66,
      });

      // 5. Return Ancient Warp Portal back to Map 5 — HIDDEN until player actually travels through Map 5 Portal into Village 1!
      if (save.portalVillage1Unlocked) {
        const rpx = MAP1_RETURN_PORTAL_TILE.x * 32 + 16;
        const rpy = MAP1_RETURN_PORTAL_TILE.y * 32 + 16;
        const rOuter = this.add.ellipse(rpx, rpy, 48, 36, 0x38bdf8, 0.24).setDepth(4.5);
        rOuter.setStrokeStyle(2.5, 0xa855f7, 0.9);
        this.tweens.add({ targets: rOuter, scaleX: 1.15, scaleY: 1.15, alpha: 0.5, duration: 850, yoyo: true, repeat: -1 });
        this.add
          .text(rpx, rpy - 28, '🌀 PORTAL → MAP 5', {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#bae6fd',
            backgroundColor: '#1e1b4b',
            padding: { x: 5, y: 2 },
            stroke: '#000000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setDepth(16);
        this.interactables.push({
          id: 'map1_return_portal_map5',
          label: '🌀 Return Portal → Dense Jungle (Map 5)',
          kind: 'ancient_portal',
          title: 'Ancient Return Portal',
          portrait: '/sprites/icons/cave_torch.png',
          body: '',
          targetMap: 'pehla5',
          x: rpx,
          y: rpy,
          radius: 56,
        });
      }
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
            'Hand your Ritmons over to me — I will restore everyone to 100% full HP!',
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
        } else if (this.descriptor.key === 'pehla3_house05') {
          // Sad Little Girl Anya sitting inside Farmer Thomas's Farmhouse on Map 3!
          this.placeCharacterVisual(colliders, nx, ny, 'npc_anya_sad');
          this.add
            .text(nx, ny - 27, 'Anya', {
              fontFamily: 'Segoe UI, sans-serif',
              fontSize: '10px',
              fontStyle: 'bold',
              color: '#93c5fd',
              stroke: '#090e1a',
              strokeThickness: 3,
            })
            .setOrigin(0.5)
            .setDepth(16);
          this.anyaPip = this.add
            .text(nx, ny - 40, save.honeyQuest === 'completed' ? '♥' : '💧', {
              fontFamily: 'Segoe UI, sans-serif',
              fontSize: '12px',
              fontStyle: 'bold',
              color: save.honeyQuest === 'completed' ? '#f472b6' : '#38bdf8',
              stroke: '#090e1a',
              strokeThickness: 3,
            })
            .setOrigin(0.5)
            .setDepth(16);
          this.tweens.add({ targets: this.anyaPip, y: ny - 44, duration: 680, yoyo: true, repeat: -1 });
          this.interactables.push({
            id: 'quest_girl_anya',
            label: 'Talk to Anya',
            kind: 'quest_anya',
            title: 'Anya · Farmer’s Daughter',
            portrait: '/sprites/npcs/npc_anya_sad.png',
            body: '',
            x: nx,
            y: ny,
            radius: 68,
          });
        } else {
          // Skip custom-spawned Royal Castle 2F actors handled by setupKingdomFloor2Actors!
          if (
            this.descriptor.key === 'pehla4_5_kingdom_f2' &&
            (m.name === 'NPC_King_Aldric' || m.name === 'NPC_War_General' || m.name === 'NPC_Court_Mage')
          ) {
            continue;
          }
          // Use custom Kingdom Army Guard sprite in Castle 1F Guard Barracks!
          let spriteKey = residentPool[residentIdx % residentPool.length];
          let customBody =
            'Good luck on your Ritmon journey! Walk in the tall grass to find hidden wild Ritmons and level up!';
          if (this.descriptor.key === 'pehla4_5_kingdom_f1' && m.name === 'NPC_Guard_Captain') {
            spriteKey = this.textures.exists('npc_royal_guard') ? 'npc_royal_guard' : spriteKey;
            customBody =
              'Royal Guard Captain: Hold steady! The Void Ritmon seized the Upper Floor! Climb the North Ladder if you have the courage to aid King Aldric!';
          } else if (this.descriptor.key === 'pehla4_5_kingdom_f1' && m.name === 'NPC_Royal_Steward') {
            customBody =
              'Royal Steward: Welcome to Crownvale Castle! Take the golden ladder in the North Chamber up to Floor 2 — King Aldric urgently needs a brave trainer!';
          } else if (this.descriptor.key === 'pehla4_5_kingdom_f1' && m.name === 'NPC_Chief_Librarian') {
            customBody =
              'Chief Librarian: Ancient scrolls warn of The Void Ritmon and its three Elemental Guardians — Earth, Fire, and Water!';
          } else if (this.descriptor.key === 'pehla4_5_kingdom_f1' && m.name === 'NPC_Royal_Chef') {
            customBody =
              'Royal Chef: Once peace returns to the Throne Hall, I will prepare a royal banquet for the entire kingdom!';
          } else {
            residentIdx++;
          }
          this.spawnNpc(
            colliders,
            m.name || role,
            shortName.replace(/_/g, ' '),
            shortName.replace(/_/g, ' '),
            spriteKey,
            nx,
            ny,
            customBody,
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

    // Spawn Player: For Battle Arenas, ALWAYS respect exact server-assigned opposite/swapped spawn coordinates first!
    let spawnX = this.initData.spawnX;
    let spawnY = this.initData.spawnY;
    if (this.descriptor.key.startsWith('arena_') && (!spawnX || !spawnY)) {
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
    this.partnerTrail = [{ x: safeX, y: safeY }];

    const pScale = this.charScale(this.outfitId);
    const is64 = pScale < 0.9;
    this.playerShadow = this.add.image(safeX, safeY + 16, 'char_shadow').setScale(0.76, 0.72).setDepth(5.45);
    this.player = this.physics.add.sprite(safeX, safeY, this.outfitId, 0);
    this.player.setScale(pScale);
    this.player.setDepth(6);
    this.player.setCollideWorldBounds(true);
    this.player.body?.setSize(is64 ? 30 : 16, is64 ? 22 : 11);
    this.player.body?.setOffset(is64 ? 17 : 8, is64 ? 40 : 20);
    this.player.play(`${this.outfitId}_idle_${this.facing}`);

    this.physics.add.collider(this.player, colliders);

    this.playerLabel = this.add
      .text(safeX, safeY - 26, save.displayName, {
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

    // Camera Follow — 1:1 locked zero-lag follow (with fixedStep:false + integer zoom = ZERO vibration on 60/90/120Hz phones!)
    const cam = this.cameras.main;
    cam.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
    cam.roundPixels = false;
    cam.startFollow(this.player, false, 1, 1);
    this.updateCameraZoom();
    this.scale.off('resize', this.updateCameraZoom, this);
    this.scale.on('resize', this.updateCameraZoom, this);
    cam.resetFX();
    cam.fadeIn(110, 11, 18, 32);

    // Lightweight Ambient World Particles (Fireflies in Jungle/Forest/Ruins, Crystal Dust in Caves, Petals in Villages!)
    this.spawnAmbientAtmosphere();
    // Auto-animate EVERY Water Fountain across all maps with Nano Banana 4-frame sparkling water jets!
    this.spawnAnimatedFountains(map);

    if (this.input.keyboard) {
      // NEVER swallow Space, W, A, S, D, E or Arrows globally so Chat & Profile inputs work 100% smoothly!
      this.input.keyboard.disableGlobalCapture();
      this.cursors = {
        up: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP, false),
        down: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN, false),
        left: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT, false),
        right: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT, false),
        space: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false),
        shift: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT, false),
      };
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W, false),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A, false),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S, false),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D, false),
        SHIFT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT, false),
        E: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E, false),
        SPACE: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false),
      };
    }

    this.portalLockUntil = this.time.now + 550;
    this.battleCooldownUntil = this.time.now + 1400;
    this.blockCooldownUntil = this.time.now + 600;
    this.mapReady = true;
    bridge.onSaveLocation(this.descriptor.key, this.descriptor.areaName, safeX, safeY, this.facing);
    // Immediately announce our exact live map & coordinates to our 12P server channel!
    bridge.onWorldMove?.({
      mapKey: this.descriptor.key,
      x: Math.round(safeX),
      y: Math.round(safeY),
      facing: this.facing,
      moving: false,
      running: false,
      outfitId: this.outfitId,
      level: save.level,
      displayName: save.displayName,
      team: bridge.arenaTeam ?? null,
    });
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
        body: 'Thank you so much, hero! My daughter Meera is safe and sound. The East Road to the Forest Maze is open for you anytime!',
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
          ? 'Please wait! Until my little daughter Meera is found safely, I cannot let anyone pass East Road! Check beside the village houses — she must be hiding nearby!'
          : 'Have you found my daughter Meera yet? Check beside the northwest village house (House 1) and lead her back to me!',
        tag: 'MISSION ACTIVE',
        portrait: '/sprites/npcs/npc_blacksmith.png',
        actions: [{ id: 'close', label: '✔ I will find Meera!', variant: 'gold' }],
      });
      return;
    }

    soundFx.playAmbush(false);
    this.openDialogue({
      title: 'Father Ramesh · Worried Father',
      body: 'Wait, adventurer! I cannot find my little daughter Meera anywhere in the village! Please search the village houses and bring her safely back to me before heading down East Road.',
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
        body: 'Thank you so much for bringing me back to Papa! I promise I will never wander off alone again!',
        tag: 'REUNITED',
        portrait: '/sprites/npcs/npc_little_girl.png',
        actions: [{ id: 'close', label: '♥ Take Care!', variant: 'accept' }],
      });
      return;
    }

    if (q === 'escorting') {
      this.openDialogue({
        title: 'Meera · Following You',
        body: "I'm following right behind you! Let's hurry back to Papa Ramesh on East Road!",
        tag: 'ESCORTING',
        portrait: '/sprites/npcs/npc_little_girl.png',
        actions: [{ id: 'close', label: '✔ Let’s Go!', variant: 'accept' }],
      });
      return;
    }

    if (q === 'accepted') {
      this.openDialogue({
        title: 'Meera · Lost Little Girl',
        body: 'Did Papa send you to find me?! Yay! I got lost near the houses. I will follow right behind you — please take me back to Papa!',
        tag: 'MISSION UPDATE',
        portrait: '/sprites/npcs/npc_little_girl.png',
        actions: [{ id: 'escort_lost_girl', label: '✔ Lead Meera to Papa', variant: 'accept' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Meera · Lost Little Girl',
      body: "*Sniff...* I'm lost! I can't find my Papa anywhere... If you see my father standing by East Road, please talk to him first!",
      tag: 'LOST CHILD',
      portrait: '/sprites/npcs/npc_little_girl.png',
      actions: [{ id: 'close', label: '✔ I will find Papa!', variant: 'gold' }],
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
      body: 'Meera!! You are safe!! Thank you from the bottom of my heart, hero! Please accept this reward (+200 Coins & +80 XP). East Road to the Forest Maze is now open!',
      tag: 'MISSION COMPLETE',
      portrait: '/sprites/npcs/npc_blacksmith.png',
      actions: [{ id: 'close', label: '🎉 Claim Reward & Continue', variant: 'accept' }],
    });
  }

  // ==================== MAP 3 STORY MISSION: ANYA'S WILD HONEY (100% ENGLISH) ====================
  private openFarmerDialogue(): void {
    const save = this.getBridge().getSave();
    const q = save.honeyQuest;
    const hasHoney = (save.inventory.wild_honey ?? 0) > 0 || q === 'got_honey';
    soundFx.playUiConfirm();

    if (q === 'completed') {
      this.openDialogue({
        title: 'Farmer Thomas · Grateful Father',
        body: `Thank you again, ${save.displayName}! Anya stopped crying the moment she tasted your Wild Honey!`,
        tag: 'MISSION COMPLETE',
        portrait: '/sprites/npcs/npc_gardener.png',
        actions: [{ id: 'close', label: '✔ Glad to help!', variant: 'accept' }],
      });
      return;
    }

    if (hasHoney) {
      this.openDialogue({
        title: 'Farmer Thomas · Village Farmer',
        body: `Is that real golden Wild Honey?! You actually defeated the forest guardian! Go inside the farmhouse and give it to Anya — or hand it over right now!`,
        tag: 'DELIVER WILD HONEY',
        portrait: '/sprites/npcs/npc_gardener.png',
        actions: [
          { id: 'complete_honey_quest', label: '🍯 Give Wild Honey (+350 Coins, +120 XP)', variant: 'accept' },
          { id: 'close', label: 'I will give it to Anya directly', variant: 'neutral' },
        ],
      });
      return;
    }

    if (q === 'accepted' || q === 'talked_anya') {
      this.openDialogue({
        title: 'Farmer Thomas · Village Farmer',
        body:
          q === 'talked_anya'
            ? 'Anya told you that a Lv.10 Beefy is guarding the Wild Honey in front of the old grave inside the Forest Maze (Map 2)! Be careful — Wild Honey is not sold in any shop.'
            : 'Please step inside our farmhouse right beside me and talk to Anya. She knows where the Wild Honey can be found!',
        tag: 'MISSION ACTIVE',
        portrait: '/sprites/npcs/npc_gardener.png',
        actions: [{ id: 'close', label: '✔ On my way!', variant: 'gold' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Farmer Thomas · Village Farmer',
      body: 'Excuse me, traveler! My little daughter Anya has been sitting inside our house crying all day because she wants fresh Wild Honey. It is not sold in any shop — could you please talk to Anya inside and help bring her Wild Honey?',
      tag: 'VILLAGE MISSION',
      portrait: '/sprites/npcs/npc_gardener.png',
      actions: [
        { id: 'accept_honey_quest', label: '✔ Accept Mission', variant: 'accept' },
        { id: 'close', label: '✖ Not now', variant: 'neutral' },
      ],
    });
  }

  private openAnyaDialogue(): void {
    const bridge = this.getBridge();
    const save = bridge.getSave();
    const q = save.honeyQuest;
    const hasHoney = (save.inventory.wild_honey ?? 0) > 0 || q === 'got_honey';
    soundFx.playUiConfirm();

    if (q === 'completed') {
      this.openDialogue({
        title: 'Anya · Happy Little Girl',
        body: `Thank you so much, ${save.displayName}! This Wild Honey is the sweetest thing I have ever tasted!`,
        tag: 'HAPPY ♥',
        portrait: '/sprites/npcs/npc_anya_sad.png',
        actions: [{ id: 'close', label: '♥ Enjoy!', variant: 'accept' }],
      });
      return;
    }

    // BEFORE taking the mission from Farmer Thomas -> Anya tells the player to leave!
    if (q === 'not_started') {
      this.openDialogue({
        title: 'Anya · Crying Little Girl',
        body: '*Sniff...* Leave... Please leave me alone.',
        tag: 'CRYING',
        portrait: '/sprites/npcs/npc_anya_sad.png',
        actions: [{ id: 'close', label: 'Leave', variant: 'neutral' }],
      });
      return;
    }

    // Bringing Wild Honey back to Anya!
    if (hasHoney) {
      this.openDialogue({
        title: 'Anya · Farmer’s Daughter',
        body: `You really got the Wild Honey from Beefy?! Thank you so much, ${save.displayName}!`,
        tag: 'MISSION COMPLETE',
        portrait: '/sprites/icons/wild_honey.png',
        actions: [{ id: 'complete_honey_quest', label: '🍯 Give Wild Honey (+350 Coins, +120 XP)', variant: 'accept' }],
      });
      return;
    }

    // AFTER accepting mission from Farmer Thomas -> Anya names the forest monster (Beefy) & calls player by name!
    if (q === 'accepted') {
      bridge.onUpdateHoneyQuest('talked_anya', false);
    }
    this.openDialogue({
      title: 'Anya · Crying Little Girl',
      body: `*Sniff...* Inside the Forest Maze, right in front of the old grave, a Lv.10 Beefy has the Wild Honey! Please help me, ${save.displayName}!`,
      tag: 'HONEY CLUE',
      portrait: '/sprites/npcs/npc_anya_sad.png',
      actions: [{ id: 'close', label: '✔ I will defeat Beefy and bring the Wild Honey!', variant: 'accept' }],
    });
  }

  private openHoneyBossDialogue(): void {
    const save = this.getBridge().getSave();
    const q = save.honeyQuest;

    if (q === 'not_started') {
      soundFx.playUiConfirm();
      this.openDialogue({
        title: 'Wild Beefy · LV.10',
        body: 'BZZZZ! A fierce Lv.10 Beefy guards a glowing jar of Wild Honey in front of the old grave. Leave for now — perhaps someone in Item Shop Village needs this Wild Honey.',
        tag: 'FOREST GUARDIAN',
        portrait: '/sprites/ritmons/battle/beefy.png',
        actions: [{ id: 'close', label: 'Leave', variant: 'neutral' }],
      });
      return;
    }

    soundFx.playAmbush(true);
    this.openDialogue({
      title: 'Wild Beefy · LV.10 (Honey Guardian)',
      body: 'BZZZZ! The Lv.10 Beefy in front of the old forest grave refuses to give up its golden Wild Honey without a fight! Defeat it to claim the Wild Honey for Anya!',
      tag: 'MISSION BOSS · LV.10',
      portrait: '/sprites/ritmons/battle/beefy.png',
      actions: [
        { id: 'start_honey_boss', label: '⚔ Battle Lv.10 Beefy!', variant: 'battle' },
        { id: 'close', label: '✖ Step Back', variant: 'neutral' },
      ],
    });
  }

  // ==================== MAP 2 MISSION: DEFEAT 5 WILD FOREST RITMONS (1,000 COINS + 150 XP) ====================
  private openForestRangerDialogue(): void {
    const save = this.getBridge().getSave();
    const q = save.forestHuntQuest;
    const count = save.forestHuntCount;
    soundFx.playUiConfirm();

    if (q === 'completed') {
      this.openDialogue({
        title: 'Ranger Kael · Forest Warden',
        body: `Thanks again for calming the wild Ritmons in the Forest Maze, ${save.displayName}! Enjoy your 1,000 Coins reward!`,
        tag: 'MISSION COMPLETE',
        portrait: '/sprites/npcs/npc_guide.png',
        actions: [{ id: 'close', label: '✔ Happy to help!', variant: 'accept' }],
      });
      return;
    }

    if (q === 'accepted' && count >= 5) {
      this.openDialogue({
        title: 'Ranger Kael · Forest Mission Complete!',
        body: `Awesome work, ${save.displayName}! You defeated all 5 wild Forest Ritmons! Claim your reward of 1,000 Coins and +150 Trainer XP!`,
        tag: '5 / 5 DEFEATED!',
        portrait: '/sprites/npcs/npc_guide.png',
        actions: [{ id: 'claim_forest_hunt', label: '🎉 Claim 1,000 Coins & +150 XP', variant: 'accept' }],
      });
      return;
    }

    if (q === 'accepted') {
      this.openDialogue({
        title: 'Ranger Kael · Forest Hunt Active',
        body: `Progress: ${count} / 5 wild Forest Ritmons defeated! Walk through the tall grass patches in this forest and defeat ${5 - count} more wild Ritmon${5 - count === 1 ? '' : 's'} to earn 1,000 Coins!`,
        tag: `PROGRESS: ${count} / 5`,
        portrait: '/sprites/npcs/npc_guide.png',
        actions: [{ id: 'close', label: '✔ Keep Hunting!', variant: 'gold' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Ranger Kael · Forest Warden',
      body: 'Hey trainer! Wild Ritmons have been swarming the tall grass across this Forest Maze. Defeat 5 wild Ritmons inside this forest, and I will reward you with 1,000 Coins and +150 XP!',
      tag: 'FOREST MISSION',
      portrait: '/sprites/npcs/npc_guide.png',
      actions: [
        { id: 'accept_forest_hunt', label: '✔ Accept Mission (1,000 Coins)', variant: 'accept' },
        { id: 'close', label: '✖ Later', variant: 'neutral' },
      ],
    });
  }

  // ==================== MAP 4 MISSION: RESCUE TRAPPED BROTHER LEO FROM 3 WILD RITMONS ====================
  private openSamDialogue(): void {
    const save = this.getBridge().getSave();
    const q = save.mountainBrotherQuest;
    soundFx.playUiConfirm();

    if (q === 'completed') {
      this.openDialogue({
        title: 'Sam · Grateful Little Brother',
        body: `Thank you so much for saving my brother Leo from those 3 wild Ritmons, ${save.displayName}! You are a true hero!`,
        tag: 'MISSION COMPLETE',
        portrait: '/sprites/characters/portraits/dlicom_blue_portrait.png',
        actions: [{ id: 'close', label: '♥ Stay Safe!', variant: 'accept' }],
      });
      return;
    }

    if (q === 'escorting') {
      this.completeBrotherRescue();
      return;
    }

    if (q === 'accepted') {
      this.openDialogue({
        title: 'Sam · Worried Little Brother',
        body: 'Please hurry to the far East end of the Mountain Pass! Three wild Ritmons have surrounded my brother Leo and are teasing and trapping him! Defeat all 3 and bring him back to me!',
        tag: 'RESCUE ACTIVE',
        portrait: '/sprites/characters/portraits/dlicom_blue_portrait.png',
        actions: [{ id: 'close', label: '✔ I will rescue Leo!', variant: 'gold' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Sam · Worried Little Brother',
      body: 'Please help me!! Three wild Ritmons have surrounded my older brother Leo at the far end of this Mountain Pass and will not let him escape! Please defeat all 3 wild Ritmons and bring my brother safely back to me!',
      tag: 'MOUNTAIN MISSION',
      portrait: '/sprites/characters/portraits/dlicom_blue_portrait.png',
      actions: [
        { id: 'accept_mountain_brother', label: '✔ Accept Rescue Mission', variant: 'accept' },
        { id: 'close', label: '✖ Later', variant: 'neutral' },
      ],
    });
  }

  private openLeoDialogue(): void {
    const save = this.getBridge().getSave();
    const q = save.mountainBrotherQuest;

    if (q === 'completed') {
      soundFx.playUiConfirm();
      this.openDialogue({
        title: 'Brother Leo · Safe & Sound',
        body: `Thanks again for chasing off those 3 wild Ritmons, ${save.displayName}! I won't wander to the far cliffs alone again!`,
        tag: 'RESCUED ♥',
        portrait: '/sprites/characters/portraits/dlicom_green_portrait.png',
        actions: [{ id: 'close', label: '✔ Anytime!', variant: 'accept' }],
      });
      return;
    }

    if (q === 'escorting') {
      soundFx.playUiConfirm();
      this.openDialogue({
        title: 'Brother Leo · Following You',
        body: "I'm right behind you! Let's walk back to my little brother Sam at the Mountain Pass entrance!",
        tag: 'ESCORTING',
        portrait: '/sprites/characters/portraits/dlicom_green_portrait.png',
        actions: [{ id: 'close', label: '✔ Follow Me!', variant: 'accept' }],
      });
      return;
    }

    soundFx.playAmbush(true);
    this.openDialogue({
      title: 'Brother Leo · Cornered by 3 Ritmons!',
      body: 'Help!! These 3 wild Ritmons (Lv.10 Rocky, Lv.11 Icey, and Lv.11 Frosty) surrounded me and are messing with me! Please defeat all 3 so we can get back to my brother Sam!',
      tag: '3-RITMON AMBUSH',
      portrait: '/sprites/characters/portraits/dlicom_green_portrait.png',
      actions: [
        { id: 'start_brother_ambush', label: '⚔ Battle All 3 Wild Ritmons!', variant: 'battle' },
        { id: 'close', label: '✖ Step Back', variant: 'neutral' },
      ],
    });
  }

  private completeBrotherRescue(): void {
    const bridge = this.getBridge();
    bridge.onUpdateMountainBrotherQuest('completed', true);
    soundFx.playVictory();

    const rx = BROTHER_REUNITED_TILE.x * 32 + 16;
    const ry = BROTHER_REUNITED_TILE.y * 32 + 16;
    this.leoSprite?.setPosition(rx, ry);
    this.leoShadow?.setPosition(rx, ry + 13);
    this.leoLabel?.setPosition(rx, ry - 23);
    this.leoPip?.setPosition(rx, ry - 36).setText('♥').setColor('#4ade80');
    this.samPip?.setText('✔').setColor('#4ade80');

    this.openDialogue({
      title: 'Sam & Leo · Mission Complete!',
      body: 'Leo!! You made it back safely!! Thank you so much for defeating those 3 wild Ritmons and bringing my brother home! Here is your reward: +600 Coins & +200 Trainer XP!',
      tag: 'RESCUE COMPLETE',
      portrait: '/sprites/characters/portraits/dlicom_blue_portrait.png',
      actions: [{ id: 'close', label: '🎉 Claim Reward!', variant: 'accept' }],
    });
  }

  // ==================== MAP 3 TREASURE HINT NPC & MAP 4 CAVE TREASURE BOX (5x EXP + 5x HIGH EXP POTION) ====================
  private openTreasureHintDialogue(): void {
    const save = this.getBridge().getSave();
    soundFx.playUiConfirm();
    if (save.caveTreasureClaimed) {
      this.openDialogue({
        title: 'Explorer Rowan · Treasure Seeker',
        body: `You actually found the hidden Treasure Box inside the Mountain Pass cave, ${save.displayName}! Use those 5x EXP Potions and 5x High EXP Potions from your Bag to power up your Ritmons!`,
        tag: 'TREASURE FOUND ✔',
        portrait: '/sprites/npcs/npc_mystic.png',
        actions: [{ id: 'close', label: '✔ Thanks, Rowan!', variant: 'accept' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Explorer Rowan · Treasure Seeker',
      body: 'Psst! Listen closely, traveler! Inside the hidden cave on the 4th map (Mountain Pass), there is a secret Treasure Box containing 5x EXP Potions (+150 EXP each) and 5x High EXP Potions (+500 EXP each)! You cannot buy these rare potions in any Item Shop — go explore the cave and claim them!',
      tag: 'SECRET TREASURE RUMOR',
      portrait: '/sprites/npcs/npc_mystic.png',
      actions: [{ id: 'close', label: '✔ I will search the Map 4 Cave!', variant: 'gold' }],
    });
  }

  private openCaveTreasureBox(): void {
    const bridge = this.getBridge();
    const save = bridge.getSave();

    if (save.caveTreasureClaimed) {
      soundFx.playUiConfirm();
      this.openDialogue({
        title: 'Ancient Cave Treasure Box',
        body: 'The ancient Treasure Box is already empty. You have claimed the 5x EXP Potions and 5x High EXP Potions — check your Bag to use them on your Ritmons!',
        tag: 'ALREADY CLAIMED',
        portrait: '/sprites/icons/exp_potion.png',
        actions: [{ id: 'close', label: '✔ Close', variant: 'neutral' }],
      });
      return;
    }

    const ok = bridge.onClaimCaveTreasure?.();
    if (ok) {
      soundFx.playVictory();
      this.caveChestSprite?.setTexture('treasure_chest_open');
      this.caveChestPip?.setText('✔ OPENED').setColor('#86efac');
      const chestInter = this.interactables.find((i) => i.id === 'map4_cave_treasure_box');
      if (chestInter) chestInter.label = 'Inspect Empty Treasure Chest';

      this.openDialogue({
        title: '✨ Cave Treasure Box Opened!',
        body: 'You opened the hidden Mountain Cave Treasure Box and discovered rare non-shop items: 5x EXP Potion (+150 EXP each) and 5x High EXP Potion (+500 EXP each)! Open your Bag anytime to use them on your Ritmons!',
        tag: '+5 EXP POTION · +5 HIGH EXP POTION',
        portrait: '/sprites/icons/high_exp_potion.png',
        actions: [{ id: 'close', label: '🎉 Awesome! Put in Bag', variant: 'accept' }],
      });
    }
  }

  // ==================== MAP 3 BLOCKING TREE & WOODCUTTER'S AXE MISSION ====================
  private openForesterDialogue(): void {
    const save = this.getBridge().getSave();
    const hasAxe = save.axeQuest === 'got_axe' || (save.inventory.wood_axe ?? 0) > 0;
    soundFx.playUiConfirm();

    if (save.axeQuest === 'completed') {
      this.openDialogue({
        title: 'Forester Bram · Road Warden',
        body: 'Great job chopping through that massive fallen tree! The road to Mountain Pass (Map 4) is wide open now!',
        tag: 'ROAD CLEARED ✔',
        portrait: '/sprites/npcs/npc_forester.png',
        actions: [{ id: 'close', label: '✔ Onward!', variant: 'accept' }],
      });
      return;
    }

    if (hasAxe) {
      this.openDialogue({
        title: 'Forester Bram · Road Warden',
        body: 'You brought the Woodcutter’s Axe from Green Valley Village! Go ahead and chop down the blocking tree right now to open the road to Mountain Pass (Map 4)!',
        tag: 'READY TO CHOP',
        portrait: '/sprites/icons/wood_axe.png',
        actions: [
          { id: 'cut_blocking_tree', label: '🪓 Cut Blocking Tree!', variant: 'accept' },
          { id: 'close', label: 'Later', variant: 'neutral' },
        ],
      });
      return;
    }

    if (save.axeQuest === 'accepted') {
      this.openDialogue({
        title: 'Forester Bram · Road Warden',
        body: 'Still need the Woodcutter’s Axe! Return to Green Valley Village (Map 1) and speak with Woodcutter Garin — he stands near the tree stump and bag with an axe on top (west of House 1).',
        tag: 'MISSION ACTIVE',
        portrait: '/sprites/npcs/npc_forester.png',
        actions: [{ id: 'close', label: '✔ I will get the Axe!', variant: 'gold' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Forester Bram · Road Warden',
      body: 'Stop, traveler! A giant fallen tree is blocking the road to Mountain Pass (Map 4)! You need a heavy Woodcutter’s Axe to cut through it. Go to Green Valley Village (Map 1) and ask the Woodcutter near the chopped tree and log pile — he can lend you his Axe!',
      tag: 'ROADBLOCK MISSION',
      portrait: '/sprites/npcs/npc_forester.png',
      actions: [
        { id: 'accept_axe_quest', label: '✔ Accept Mission (Find Axe)', variant: 'accept' },
        { id: 'close', label: '✖ Later', variant: 'neutral' },
      ],
    });
  }

  private openBlockingTreeDialogue(): void {
    const save = this.getBridge().getSave();
    const hasAxe = save.axeQuest === 'got_axe' || (save.inventory.wood_axe ?? 0) > 0;
    soundFx.playUiConfirm();

    if (hasAxe) {
      this.openDialogue({
        title: 'Giant Blocking Tree',
        body: 'Your Woodcutter’s Axe is gleaming! Cut down this huge tree blocking the East Road to Mountain Pass (Map 4)?',
        tag: 'WOODCUTTER’S AXE READY',
        portrait: '/sprites/icons/wood_axe.png',
        actions: [
          { id: 'cut_blocking_tree', label: '🪓 Chop Down Tree!', variant: 'accept' },
          { id: 'close', label: 'Not yet', variant: 'neutral' },
        ],
      });
      return;
    }

    this.openDialogue({
      title: 'Giant Blocking Tree',
      body: 'A massive fallen tree blocks the entire road to Map 4! Talk to Forester Bram standing right in front of it — you will need the Woodcutter’s Axe from Village 1 to cut it down.',
      tag: 'PATH BLOCKED',
      portrait: '/sprites/icons/wood_axe.png',
      actions: [{ id: 'close', label: '✔ Talk to Forester Bram', variant: 'gold' }],
    });
  }

  /** Plays a dramatic 3-swing Nano Banana Woodcutter's Axe chop animation on the Map 3 Blocking Tree! */
  private playAxeChopBlockingTree(): void {
    if (!this.player || this.encounterLock || this.isTransitioning) return;
    const bridge = this.getBridge();
    this.encounterLock = true;
    this.facing = 'right';
    this.player.setVelocity(0, 0);

    const px = this.player.x;
    const py = this.player.y;
    const treeX = MAP3_BLOCK_TREE_X * 32 + 16;
    const treeY = 23.2 * 32 + 16;
    const axeKey = `${this.outfitId}_axe`;
    const dirRow = 2; // Facing right toward the blocking tree!

    let heroAxe: Phaser.GameObjects.Sprite | undefined;
    if (this.textures.exists(axeKey)) {
      this.player.setVisible(false);
      heroAxe = this.add.sprite(px, py, axeKey, dirRow * 3 + 0).setScale(1.2).setDepth(7.8);
    }

    const doSwing = (swingIdx: number) => {
      if (this.sceneShutdown) return;
      // Frame 0: Raised overhead windup
      heroAxe?.setFrame(dirRow * 3 + 0);
      this.time.delayedCall(150, () => {
        if (this.sceneShutdown) return;
        // Frame 1: Downward golden swoosh chop!
        heroAxe?.setFrame(dirRow * 3 + 1);
        soundFx.playHit(swingIdx === 2);
        this.cameras.main.shake(140, swingIdx === 2 ? 0.008 : 0.004);

        // Shake blocking tree & burst Nano Banana wood splinters!
        for (const obj of this.blockingTreeObjects) {
          this.tweens.add({ targets: obj, x: '+=5', duration: 48, yoyo: true, repeat: 2 });
        }
        if (this.textures.exists('axe_wood_burst')) {
          const burst = this.add
            .image(px + 34, py - 2, 'axe_wood_burst')
            .setScale(swingIdx === 2 ? 1.35 : 0.95)
            .setDepth(17);
          this.tweens.add({
            targets: burst,
            scale: swingIdx === 2 ? 1.8 : 1.3,
            alpha: 0,
            duration: 320,
            onComplete: () => burst.destroy(),
          });
        }

        // Frame 2: Follow-through impact!
        this.time.delayedCall(130, () => {
          if (this.sceneShutdown) return;
          heroAxe?.setFrame(dirRow * 3 + 2);
          if (swingIdx < 2) {
            this.time.delayedCall(140, () => doSwing(swingIdx + 1));
          } else {
            // Final 3rd chop shatters & clears the Blocking Tree!
            this.time.delayedCall(170, () => {
              if (this.sceneShutdown) return;
              soundFx.playVictory();
              heroAxe?.destroy();
              this.player?.setVisible(true);
              if (this.textures.exists('axe_wood_burst')) {
                for (const dy of [-28, 0, 28]) {
                  const bigBurst = this.add.image(treeX, treeY + dy, 'axe_wood_burst').setScale(1.4).setDepth(17);
                  this.tweens.add({
                    targets: bigBurst,
                    scale: 2.0,
                    alpha: 0,
                    duration: 480,
                    onComplete: () => bigBurst.destroy(),
                  });
                }
              }
              for (const obj of this.blockingTreeObjects) obj.destroy();
              this.blockingTreeObjects = [];
              this.interactables = this.interactables.filter((i) => i.id !== 'quest_map3_blocking_tree');
              bridge.onUpdateAxeQuest?.('completed');
              this.encounterLock = false;
              this.openDialogue({
                title: '🪓 Blocking Tree Chopped!',
                body: 'With 3 mighty swings of your Woodcutter’s Axe, the giant fallen tree splits apart! The road east to Mountain Pass (Map 4) is now open! (+250 Coins)',
                tag: 'ROAD CLEARED ✔',
                portrait: '/sprites/icons/wood_axe.png',
                actions: [{ id: 'close', label: '🎉 Head to Map 4!', variant: 'accept' }],
              });
            });
          }
        });
      });
    };

    doSwing(0);
  }

  private openWoodcutterDialogue(): void {
    const save = this.getBridge().getSave();
    soundFx.playUiConfirm();

    // BEFORE taking the mission on Map 3 -> tells the player to leave!
    if (save.axeQuest === 'not_started') {
      this.openDialogue({
        title: 'Woodcutter Garin',
        body: 'Leave! Don’t touch my axe or my timber pile. Leave me alone unless someone on the roads actually sends you for my Axe.',
        tag: 'BUSY',
        portrait: '/sprites/npcs/npc_woodcutter.png',
        actions: [{ id: 'close', label: 'Leave', variant: 'neutral' }],
      });
      return;
    }

    if (save.axeQuest === 'accepted') {
      this.openDialogue({
        title: 'Woodcutter Garin · Village Lumberjack',
        body: 'Forester Bram sent you because a giant tree blocked the road on Map 3?! Take my forged Woodcutter’s Axe right off the log bag — it will slice right through that tree!',
        tag: 'OBTAIN WOODCUTTER’S AXE',
        portrait: '/sprites/icons/wood_axe.png',
        actions: [{ id: 'claim_wood_axe', label: '🪓 Take Woodcutter’s Axe!', variant: 'accept' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Woodcutter Garin · Village Lumberjack',
      body: 'Take good care of my Woodcutter’s Axe! Return to the East Road on Map 3 (Item Shop Village) to chop down that blocking tree!',
      tag: 'AXE EQUIPPED ✔',
      portrait: '/sprites/npcs/npc_woodcutter.png',
      actions: [{ id: 'close', label: '✔ Thanks, Garin!', variant: 'accept' }],
    });
  }

  // ==================== MAP 4 GRAVEKEEPER + CAVE GHOST BOSS (ESCAPE ROPE!) ====================
  private openGravekeeperDialogue(): void {
    const save = this.getBridge().getSave();
    soundFx.playUiConfirm();

    if (save.ropeQuest === 'completed') {
      this.openDialogue({
        title: 'Gravekeeper Silas · Mountain Shrine',
        body: 'Peace has returned to the Mountain Cave! You now own the Escape Rope — use it from your Bag inside any cave to exit instantly, and you can now buy more Escape Ropes in every Item Shop!',
        tag: 'ESCAPE ROPE UNLOCKED ✔',
        portrait: '/sprites/icons/escape_rope.png',
        actions: [{ id: 'close', label: '✔ Thank you!', variant: 'accept' }],
      });
      return;
    }

    if (save.ropeQuest === 'accepted') {
      this.openDialogue({
        title: 'Gravekeeper Silas · Mountain Shrine',
        body: 'Enter the Hidden Mountain Cave right northeast of this grave (tile 22, 14) and defeat the haunting Lv.14 Ghosty! It will drop the Escape Rope and unlock Escape Ropes in all Item Shops!',
        tag: 'MISSION ACTIVE',
        portrait: '/sprites/npcs/npc_gravekeeper.png',
        actions: [{ id: 'close', label: '✔ Heading into the Cave!', variant: 'gold' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Gravekeeper Silas · Mountain Shrine',
      body: 'Traveler, beware... A restless Ghost Ritmon (Lv.14 Ghosty) is haunting the Hidden Cave here on Map 4! Defeat that Ghost inside the cave to claim the ancient Escape Rope — it lets you escape out of any cave instantly, and once you claim it, every Item Shop will start selling Escape Ropes!',
      tag: 'GHOST CAVE MISSION',
      portrait: '/sprites/npcs/npc_gravekeeper.png',
      actions: [
        { id: 'accept_rope_quest', label: '✔ Accept Ghost Mission', variant: 'accept' },
        { id: 'close', label: '✖ Later', variant: 'neutral' },
      ],
    });
  }

  private openCaveGhostDialogue(): void {
    soundFx.playAmbush(true);
    this.openDialogue({
      title: 'Haunting Cave Ghost · LV.14 Ghosty',
      body: 'WOOOOOOH...! A spooky Lv.14 Ghosty guards a glowing Escape Rope inside the Mountain Cave! Defeat it to claim the Escape Rope and unlock Escape Ropes in all Item Shops!',
      tag: 'CAVE GHOST BOSS · LV.14',
      portrait: '/sprites/ritmons/battle/ghosty.png',
      actions: [
        { id: 'start_cave_ghost', label: '⚔ Battle Lv.14 Ghosty!', variant: 'battle' },
        { id: 'close', label: '✖ Step Back', variant: 'neutral' },
      ],
    });
  }

  // ==================== MAP 5 CAVE GATE SCOUT + ANCIENT PORTAL + MAP 1 TORCHMAKER ====================
  private openCaveGateScoutDialogue(): void {
    const save = this.getBridge().getSave();
    soundFx.playUiConfirm();

    if (save.hasTorch) {
      this.openDialogue({
        title: 'Scout Daren · Gate Warden',
        body: 'Your Explorer’s Torch is blazing bright! You can now see clearly inside the Giant Underground Caves (Maps 6, 10, and 11). Good luck exploring!',
        tag: 'TORCH READY 🔥',
        portrait: '/sprites/icons/cave_torch.png',
        actions: [{ id: 'close', label: '🔥 Enter the Cave!', variant: 'accept' }],
      });
      return;
    }

    if (save.torchQuest === 'accepted') {
      this.openDialogue({
        title: 'Scout Daren · Gate Warden',
        body: 'To reach Green Valley Village (Map 1) quickly, head straight to the Ancient Stone Block surrounded by Stone Pillars (SE Jungle Ruins) and step into the glowing Portal in the middle! Then talk to Torchmaker Orin beside the big fallen log in Village 1 to get a Torch!',
        tag: 'TORCH MISSION ACTIVE',
        portrait: '/sprites/npcs/npc_guide.png',
        actions: [{ id: 'close', label: '✔ Find Stone Pillar Portal!', variant: 'gold' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Scout Daren · Dark Cave Warning',
      body: 'Wait! The Giant Underground Cave through this gate is completely pitch black — you won’t be able to see anything ahead without a Torch! Go back to Green Valley Village (Map 1) and get a Torch from the man standing beside the big fallen log. Shortcut: Head to the stone block surrounded by pillars in Map 5 and step into the Portal in the middle to warp directly to Village 1!',
      tag: 'DARK CAVE MISSION',
      portrait: '/sprites/npcs/npc_guide.png',
      actions: [
        { id: 'accept_torch_quest', label: '✔ Accept Torch Mission', variant: 'accept' },
        { id: 'close', label: '✖ Later', variant: 'neutral' },
      ],
    });
  }

  private openTorchmakerDialogue(): void {
    const save = this.getBridge().getSave();
    soundFx.playUiConfirm();

    // BEFORE taking the Torch mission on Map 5 -> tells player to leave this area!
    if (save.torchQuest === 'not_started') {
      this.openDialogue({
        title: 'Torchmaker Orin',
        body: 'Leave this area right now! I do not give my flame torches to strangers who have no business in the deep dark caves.',
        tag: 'LEAVE AREA',
        portrait: '/sprites/npcs/npc_torchmaker.png',
        actions: [{ id: 'close', label: 'Leave', variant: 'neutral' }],
      });
      return;
    }

    if (save.torchQuest === 'accepted' && !save.hasTorch) {
      this.openDialogue({
        title: 'Torchmaker Orin · Fire Keeper',
        body: 'Scout Daren at the Map 5 Mountain Gate sent you through the Ancient Pillar Portal?! Very well — take this ever-burning Explorer’s Torch! Its warm light will automatically illuminate every pitch-dark Giant Cave ahead!',
        tag: 'OBTAIN EXPLORER’S TORCH',
        portrait: '/sprites/icons/cave_torch.png',
        actions: [{ id: 'claim_cave_torch', label: '🔥 Claim Explorer’s Torch!', variant: 'accept' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Torchmaker Orin · Fire Keeper',
      body: 'Your Explorer’s Torch will keep burning forever inside the Giant Dark Caves (Maps 6, 10, and 11)! Step onto the glowing Return Portal in South Village to warp right back to Map 5!',
      tag: 'TORCH LIT 🔥',
      portrait: '/sprites/npcs/npc_torchmaker.png',
      actions: [{ id: 'close', label: '✔ Thanks, Orin!', variant: 'accept' }],
    });
  }

  private activateAncientPortal(targetMap: string): void {
    if (this.isTransitioning) return;
    soundFx.playSummon();
    this.cameras.main.flash(240, 56, 189, 248, false);
    this.isTransitioning = true;
    this.player?.setVelocity(0, 0);
    if (targetMap === 'pehla') {
      // Unlock the Village 1 return portal ONLY once the player actually arrives here via the Map 5 portal!
      this.getBridge().onUnlockVillage1Portal?.();
    }
    const dest =
      targetMap === 'pehla'
        ? { mapKey: 'pehla', spawnX: MAP1_RETURN_PORTAL_TILE.x * 32 + 16, spawnY: (MAP1_RETURN_PORTAL_TILE.y + 1.5) * 32, facing: 'down' as Direction }
        : { mapKey: 'pehla5', spawnX: MAP5_STONE_PORTAL_TILE.x * 32 + 16, spawnY: (MAP5_STONE_PORTAL_TILE.y + 1.8) * 32, facing: 'down' as Direction };
    this.time.delayedCall(180, () => {
      if (!this.sceneShutdown) this.scene.restart(dest);
    });
  }

  /** Dynamic pitch-black darkness overlay for GIANT caves ONLY (pehla6, pehla10, pehla11 — NOT small cave pehla4_hiddencave!) */
  private updateGiantCaveDarkness(time: number, hasTorch: boolean): void {
    if (!CAVE_MAP_KEYS.has(this.descriptor.key) || !this.player) return;
    const cam = this.cameras.main;
    const w = Math.max(320, Math.round(cam.width));
    const h = Math.max(200, Math.round(cam.height));

    if (!this.darkOverlayTex || this.lastDarknessW !== w || this.lastDarknessH !== h) {
      if (this.textures.exists('giant_cave_darkness_rt')) {
        this.textures.remove('giant_cave_darkness_rt');
      }
      this.darkOverlayTex = this.textures.createCanvas('giant_cave_darkness_rt', w, h) ?? undefined;
      this.lastDarknessW = w;
      this.lastDarknessH = h;
      this.darkOverlayImg?.destroy();
      if (this.darkOverlayTex) {
        this.darkOverlayImg = this.add
          .image(w / 2, h / 2, 'giant_cave_darkness_rt')
          .setScrollFactor(0)
          .setDepth(18)
          .setScale(1 / cam.zoom);
      }
    }

    if (!this.darkOverlayTex || !this.darkOverlayImg) return;
    this.darkOverlayImg.setPosition(w / 2, h / 2).setScale(1 / cam.zoom);

    const ctx = this.darkOverlayTex.getContext();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = hasTorch ? 'rgba(3, 6, 14, 0.92)' : 'rgba(2, 4, 10, 0.992)';
    ctx.fillRect(0, 0, w, h);

    // Exact screen pixel center of the player inside the zoomed viewport!
    const px = (this.player.x - cam.scrollX - cam.width / 2) * cam.zoom + cam.width / 2;
    const py = (this.player.y - cam.scrollY - cam.height / 2) * cam.zoom + cam.height / 2;
    const flicker = hasTorch ? Math.sin(time * 0.011) * 7 + Math.cos(time * 0.019) * 4 : 0;
    const outerR = hasTorch ? 225 + flicker : 46;
    const innerR = hasTorch ? 72 : 12;

    ctx.globalCompositeOperation = 'destination-out';
    const grad = ctx.createRadialGradient(px, py, innerR, px, py, outerR);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.55, hasTorch ? 'rgba(0,0,0,0.88)' : 'rgba(0,0,0,0.35)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle warm golden torchlight tint around player when Torch is lit!
    if (hasTorch) {
      ctx.globalCompositeOperation = 'source-over';
      const warm = ctx.createRadialGradient(px, py, 10, px, py, outerR * 0.85);
      warm.addColorStop(0, 'rgba(251, 146, 60, 0.14)');
      warm.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = warm;
      ctx.beginPath();
      ctx.arc(px, py, outerR * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Map 6 Two Lit Spots: punch soft mystical cave light halos at the Grave Spot & Empty Chest Spot!
    if (this.descriptor.key === 'pehla6') {
      const litSpots = [
        { wx: MAP6_GRAVE_GHOST_TILE.x * 32 + 16, wy: (MAP6_GRAVE_GHOST_TILE.y - 0.5) * 32 + 16, tint: 'rgba(192, 132, 252, 0.22)' },
        { wx: MAP6_LIT_CHEST_TILE.x * 32 + 16, wy: MAP6_LIT_CHEST_TILE.y * 32 + 16, tint: 'rgba(250, 204, 21, 0.22)' },
      ];
      for (const spot of litSpots) {
        const sx = (spot.wx - cam.scrollX - cam.width / 2) * cam.zoom + cam.width / 2;
        const sy = (spot.wy - cam.scrollY - cam.height / 2) * cam.zoom + cam.height / 2;
        const r = 115 * (cam.zoom / 2);
        if (sx + r < 0 || sy + r < 0 || sx - r > w || sy - r > h) continue;
        ctx.globalCompositeOperation = 'destination-out';
        const gHole = ctx.createRadialGradient(sx, sy, 14, sx, sy, r);
        gHole.addColorStop(0, 'rgba(0,0,0,0.92)');
        gHole.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gHole;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalCompositeOperation = 'source-over';
        const gTint = ctx.createRadialGradient(sx, sy, 6, sx, sy, r * 0.9);
        gTint.addColorStop(0, spot.tint);
        gTint.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gTint;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    this.darkOverlayTex.refresh();
  }

  private spawnGhostFollower(x: number, y: number): void {
    if (this.ghostFollowerSprite) return;
    this.ghostFollowerAura = this.add.circle(x, y, 18, 0xc084fc, 0.24).setDepth(5.2);
    const fGhostKey = this.textures.exists('ow_ghosty') ? 'ow_ghosty' : 'npc_mystic';
    this.ghostFollowerSprite = this.add
      .image(x, y - 4, fGhostKey)
      .setScale(this.owScale(fGhostKey, 38))
      .setDepth(5.9);
    this.ghostFollowerLabel = this.add
      .text(x, y - 28, '👻 Ghosty (Safe Aura)', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#e9d5ff',
        backgroundColor: '#3b0764',
        padding: { x: 4, y: 1 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(16);
  }

  private openWorldChest(chestId: string): void {
    const chest = WORLD_CHESTS.find((c) => c.id === chestId);
    if (!chest) return;
    const bridge = this.getBridge();
    const save = bridge.getSave();

    if (save.claimedChests.includes(chest.id)) {
      soundFx.playUiConfirm();
      this.openDialogue({
        title: chest.title,
        body: `This treasure chest is already empty. You claimed: ${chest.summary}.`,
        tag: 'ALREADY OPENED',
        portrait: chest.portrait,
        actions: [{ id: 'close', label: '✔ Close', variant: 'neutral' }],
      });
      return;
    }

    const ok = bridge.onClaimWorldChest?.(chest.id, chest.reward);
    if (ok) {
      soundFx.playVictory();
      const vis = this.worldChestVisuals.get(chest.id);
      if (vis) {
        vis.sprite.setTexture('treasure_chest_open');
        vis.pip.setText('✔ OPENED').setColor('#86efac');
        vis.glow?.destroy();
      }
      const inter = this.interactables.find((i) => i.id === `chest_${chest.id}`);
      if (inter) inter.label = `Inspect ${chest.title} (Opened)`;

      this.openDialogue({
        title: `✨ ${chest.title} Opened!`,
        body: `You opened the ancient chest and received: ${chest.summary}!`,
        tag: 'TREASURE FOUND',
        portrait: chest.portrait,
        actions: [{ id: 'close', label: '🎉 Collect Reward!', variant: 'accept' }],
      });
    }
  }

  private openMap6GhostDialogue(): void {
    soundFx.playAmbush(true);
    this.openDialogue({
      title: 'Lost Ghosty · Cave Grave Spirit',
      body: 'Woooooh... I got separated from my Master inside this giant dark cave! He must be waiting for me right outside the cave gate on Map 7 (Ancient Ruins). Calm my spirit in battle so I can follow you safely back to him — while I follow behind you, wild Ritmons will NOT dare to attack you!',
      tag: 'GHOST ESCORT MISSION · LV.16',
      portrait: '/sprites/ritmons/battle/ghosty.png',
      actions: [
        { id: 'start_map6_lost_ghost', label: '⚔ Calm Lv.16 Ghosty!', variant: 'battle' },
        { id: 'close', label: '✖ Step Back', variant: 'neutral' },
      ],
    });
  }

  private openMasterVanceDialogue(): void {
    const save = this.getBridge().getSave();
    soundFx.playUiConfirm();

    if (save.ghostEscortQuest === 'completed') {
      this.openDialogue({
        title: 'Master Vance · Ghost Tamer',
        body: `Thank you again for guiding my Ghosty safely out of the Giant Underground Cave, ${save.displayName}! We are never getting separated again!`,
        tag: 'REUNITED ♥',
        portrait: '/sprites/npcs/npc_mystic.png',
        actions: [{ id: 'close', label: '♥ Stay Safe!', variant: 'accept' }],
      });
      return;
    }

    if (save.ghostEscortQuest === 'escorting') {
      this.completeGhostReunion();
      return;
    }

    this.openDialogue({
      title: 'Master Vance · Ghost Tamer',
      body: 'Oh no... My partner Ghosty wandered off inside the Giant Underground Cave (Map 6) toward the glowing grave chamber in the northwest! If you find Ghosty and calm it in battle, it will follow right behind you — please lead it back here to the gate!',
      tag: 'MISSING GHOST RITMON',
      portrait: '/sprites/npcs/npc_mystic.png',
      actions: [{ id: 'close', label: '✔ I will find Ghosty in Map 6!', variant: 'gold' }],
    });
  }

  private completeGhostReunion(): void {
    const bridge = this.getBridge();
    bridge.onUpdateGhostEscortQuest?.('completed', true);
    soundFx.playVictory();

    const vx = MAP7_MASTER_VANCE_TILE.x * 32 + 16;
    const vy = MAP7_MASTER_VANCE_TILE.y * 32 + 16;
    this.ghostFollowerAura?.destroy();
    this.ghostFollowerAura = undefined;
    this.ghostFollowerLabel?.destroy();
    this.ghostFollowerLabel = undefined;
    if (this.ghostFollowerSprite) {
      this.ghostFollowerSprite.setPosition(vx + 30, vy - 2);
      this.tweens.add({ targets: this.ghostFollowerSprite, y: vy - 9, duration: 650, yoyo: true, repeat: -1 });
    }
    this.masterVancePip?.setText('♥').setColor('#4ade80');

    this.openDialogue({
      title: 'Master Vance · Reunited with Ghosty!',
      body: 'GHOSTY!! You came back!! Thank you so much for guiding my partner safely out of the dark cave! Please accept this reward: +600 Coins, +220 Trainer XP, and +2x Super Heal Bottles!',
      tag: 'MISSION COMPLETE',
      portrait: '/sprites/ritmons/battle/ghosty.png',
      actions: [{ id: 'close', label: '🎉 Claim Reward!', variant: 'accept' }],
    });
  }

  private openFishermanDialogue(): void {
    const save = this.getBridge().getSave();
    soundFx.playUiConfirm();

    if (save.fishQuest === 'completed') {
      this.openDialogue({
        title: 'Fisherman Corin · Jungle Angler',
        body: `Those 3 Jungle Fish were the finest catch of the season, ${save.displayName}! Thanks for lending a hand at Mystic Pool!`,
        tag: 'OPTIONAL QUEST COMPLETE ✔',
        portrait: '/sprites/npcs/npc_fisherman.png',
        actions: [{ id: 'close', label: '🐟 Happy Fishing!', variant: 'accept' }],
      });
      return;
    }

    if (save.fishQuest === 'accepted' && save.fishCaughtCount >= 3) {
      this.openDialogue({
        title: 'Fisherman Corin · Great Catch!',
        body: `Whoa! You caught all 3 shimmering Jungle Fish! Hand them over for +500 Coins and +160 Trainer XP!`,
        tag: '3 / 3 FISH CAUGHT!',
        portrait: '/sprites/icons/jungle_fish.png',
        actions: [{ id: 'complete_fish_quest', label: '🐟 Give 3 Fish (+500 Coins, +160 XP)', variant: 'accept' }],
      });
      return;
    }

    if (save.fishQuest === 'accepted') {
      this.openDialogue({
        title: 'Fisherman Corin · Fishing Active',
        body: `Caught ${save.fishCaughtCount} / 3 Fish! Stand beside ANY river, pond, or small lake and press A / E to cast your Fishing Rod. Wait until the bobber shakes with "!" — then press A / E again to reel in a Fish or battle a wild Water Ritmon!`,
        tag: `FISH CAUGHT: ${save.fishCaughtCount} / 3`,
        portrait: '/sprites/icons/fishing_rod.png',
        actions: [{ id: 'close', label: '🎣 Keep Fishing!', variant: 'gold' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Fisherman Corin · Optional Fishing Quest',
      body: 'Ahoy, traveler! Want a fun optional quest? Accept my challenge and I will give you my Fishing Rod! Cast your rod into ANY river, pond, or small lake using A / E — wait for the hook to shake, then press A / E again to pull up Fish or wild Water Ritmons! Bring me 3 Fish for +500 Coins & +160 XP!',
      tag: 'OPTIONAL QUEST · FREE FISHING ROD',
      portrait: '/sprites/npcs/npc_fisherman.png',
      actions: [
        { id: 'accept_fish_quest', label: '🎣 Accept Quest & Take Fishing Rod!', variant: 'accept' },
        { id: 'close', label: '✖ Skip for Now', variant: 'neutral' },
      ],
    });
  }

  private hasFishingRod(save: PlayerSave): boolean {
    return (save.inventory.fishing_rod ?? 0) > 0 || save.fishQuest === 'accepted' || save.fishQuest === 'completed';
  }

  private isOpenWaterTile(tx: number, ty: number): boolean {
    if (this.waterLayers.length === 0) return false;
    let hasWater = false;
    for (const wl of this.waterLayers) {
      const t = wl.getTileAt(tx, ty);
      if (t && t.index > 0) {
        hasWater = true;
        break;
      }
    }
    if (!hasWater) return false;
    // Do not treat wooden bridge planks overlaid on top of rivers/lakes as open water!
    for (const dl of this.detailLayers) {
      const dt = dl.getTileAt(tx, ty);
      if (!dt || !dt.tileset || dt.index <= 0) continue;
      const ts = dt.tileset.name.toLowerCase();
      const lid = dt.index - dt.tileset.firstgid;
      if (ts.includes('basechip') && lid >= 224 && lid <= 287) return false;
    }
    return true;
  }

  private findAdjacentWaterTarget(): { x: number; y: number; dir: Direction } | null {
    if (!this.player || this.waterLayers.length === 0) return null;
    const tx = Math.floor(this.player.x / 32);
    const ty = Math.floor((this.player.y + 8) / 32);
    const dirVec: Record<Direction, [number, number]> = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0],
    };
    const [fdx, fdy] = dirVec[this.facing];
    // Cast cleanly into ANY nearby open water tile (river, pond, or small lake) — prefer deeper water 2 tiles out if facing water!
    const checks: [number, number, Direction][] = [
      [fdx * 2, fdy * 2, this.facing],
      [fdx, fdy, this.facing],
      [fdx * 3, fdy * 3, this.facing],
      [0, 2, 'down'],
      [0, -2, 'up'],
      [2, 0, 'right'],
      [-2, 0, 'left'],
      [0, 1, 'down'],
      [0, -1, 'up'],
      [1, 0, 'right'],
      [-1, 0, 'left'],
      [1, 1, 'right'],
      [-1, 1, 'left'],
      [1, -1, 'right'],
      [-1, -1, 'left'],
      [2, 1, 'right'],
      [-2, 1, 'left'],
      [1, 2, 'down'],
      [-1, 2, 'down'],
    ];
    for (const [dx, dy, dir] of checks) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (this.isOpenWaterTile(nx, ny)) {
        // Avoid casting onto a distant pond separated by a wall if >1 tile away: ensure at least the tile before or this tile is adjacent to water
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        if (dist >= 2) {
          const midX = tx + Math.sign(dx);
          const midY = ty + Math.sign(dy);
          const nearWater =
            this.isOpenWaterTile(midX, midY) ||
            this.isOpenWaterTile(tx + Math.sign(dx), ty) ||
            this.isOpenWaterTile(tx, ty + Math.sign(dy));
          if (!nearWater && dist >= 3) continue;
        }
        return { x: nx * 32 + 16, y: ny * 32 + 16, dir };
      }
    }
    return null;
  }

  private getFishingRodTipOffset(dir: Direction, phase: 'hold' | 'bend'): { x: number; y: number } {
    // Exact Nano Banana rod tip pixel offsets (at 1.2x hero scale) for all 4 directions!
    if (dir === 'right') return phase === 'bend' ? { x: 30, y: -6 } : { x: 28, y: -18 };
    if (dir === 'left') return phase === 'bend' ? { x: -30, y: -6 } : { x: -28, y: -18 };
    if (dir === 'down') return phase === 'bend' ? { x: 24, y: 20 } : { x: 22, y: 18 };
    return phase === 'bend' ? { x: 14, y: -26 } : { x: 6, y: -32 };
  }

  private drawFishingLine(
    gfx: Phaser.GameObjects.Graphics | undefined,
    tipX: number,
    tipY: number,
    endX: number,
    endY: number,
    taut: boolean
  ): void {
    if (!gfx || !gfx.scene) return;
    gfx.clear();
    gfx.lineStyle(taut ? 2 : 1.5, taut ? 0xfef08a : 0xe0f2fe, taut ? 0.95 : 0.88);
    const ctrlX = (tipX + endX) / 2;
    const ctrlY = taut ? (tipY + endY) / 2 + 2 : Math.max(tipY, endY) - Math.abs(endY - tipY) * 0.15 + 8;
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(tipX, tipY),
      new Phaser.Math.Vector2(ctrlX, ctrlY),
      new Phaser.Math.Vector2(endX, endY)
    );
    curve.draw(gfx, 16);
  }

  private cancelFishing(showToast = false, toastMsg = '🎣 Reeled the line back in.'): void {
    const fs = this.fishingState;
    if (!fs) return;
    for (const tm of fs.castTimers) tm.remove(false);
    fs.biteTimer?.remove(false);
    fs.escapeTimer?.remove(false);
    fs.splashTimer?.remove(false);
    fs.shakeTween?.stop();
    for (const obj of fs.objects) {
      if (obj && obj.scene) obj.destroy();
    }
    this.fishingState = null;
    this.player?.setVisible(true);

    if (showToast && this.player && !this.sceneShutdown) {
      const t = this.add
        .text(this.player.x, this.player.y - 34, toastMsg, {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#e2e8f0',
          backgroundColor: '#0f172a',
          padding: { x: 6, y: 2 },
          stroke: '#000000',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(25);
      this.tweens.add({
        targets: t,
        y: this.player.y - 62,
        alpha: 0,
        duration: 950,
        onComplete: () => t.destroy(),
      });
    }
    this.pushHudState(false);
  }

  private startFishingCast(waterX: number, waterY: number, dir: Direction): void {
    if (!this.player || this.fishingState || this.encounterLock || this.isTransitioning) return;
    this.facing = dir;
    this.player.setVelocity(0, 0);
    this.player.play(`${this.outfitId}_idle_${this.facing}`, true);
    soundFx.playGrassRustle();

    const px = this.player.x;
    const py = this.player.y;
    const dirRow = dir === 'down' ? 0 : dir === 'left' ? 1 : dir === 'right' ? 2 : 3;
    const sheetKey = `${this.outfitId}_fishing`;
    const objects: Phaser.GameObjects.GameObject[] = [];

    // Hide base walking sprite & show dedicated 64x64 Nano Banana Fishing Hero Sprite (Windup -> Cast Swoosh -> Hold -> Bent Pull!)
    let heroFishSprite: Phaser.GameObjects.Sprite | undefined;
    if (this.textures.exists(sheetKey)) {
      this.player.setVisible(false);
      heroFishSprite = this.add
        .sprite(px, py, sheetKey, dirRow * 4 + 0) // Frame 0 = Windup backswing!
        .setScale(1.2)
        .setDepth(6.4);
      objects.push(heroFishSprite);
    }

    const lineGfx = this.add.graphics().setDepth(9.5);
    objects.push(lineGfx);

    const statusText = this.add
      .text(waterX, waterY - 26, '🎣 Casting rod...', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#bae6fd',
        backgroundColor: '#0c4a6e',
        padding: { x: 6, y: 2 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(24);
    objects.push(statusText);

    const stateObj: NonNullable<WorldScene['fishingState']> = {
      phase: 'casting',
      dir,
      waterX,
      waterY,
      castTimers: [],
      objects,
      heroFishSprite,
      lineGfx,
      statusText,
    };
    this.fishingState = stateObj;

    // PHASE 1 (0..160ms): Windup backswing -> PHASE 2 (160ms): Forward Cast Swoosh + Flying Bobber Arc into water!
    const tCast = this.time.delayedCall(160, () => {
      if (this.sceneShutdown || this.fishingState !== stateObj) return;
      stateObj.heroFishSprite?.setFrame(dirRow * 4 + 1); // Frame 1 = Forward cast swoosh!
      soundFx.playUiConfirm();

      const tipOff = this.getFishingRodTipOffset(dir, 'hold');
      const tipX = px + tipOff.x;
      const tipY = py + tipOff.y;

      // Nano Banana Bobber arcs smoothly from rod tip right into the river/pond water!
      const bobberKey = this.textures.exists('fish_bobber_idle') ? 'fish_bobber_idle' : 'icon_fishing_rod';
      const bobberImg = this.add.image(tipX, tipY, bobberKey).setScale(0.75).setDepth(10);
      stateObj.bobberImg = bobberImg;
      stateObj.objects.push(bobberImg);

      const arcObj = { t: 0 };
      this.tweens.add({
        targets: arcObj,
        t: 1,
        duration: 240,
        ease: 'Quad.easeOut',
        onUpdate: () => {
          if (this.sceneShutdown || this.fishingState !== stateObj) return;
          const u = arcObj.t;
          const bx = Phaser.Math.Linear(tipX, waterX, u);
          const by = Phaser.Math.Linear(tipY, waterY, u) - Math.sin(u * Math.PI) * 26;
          bobberImg.setPosition(bx, by).setScale(0.75 + u * 0.25);
          this.drawFishingLine(stateObj.lineGfx, tipX, tipY, bx, by - 4, false);
        },
        onComplete: () => {
          if (this.sceneShutdown || this.fishingState !== stateObj) return;
          // PHASE 3: Bobber splashes down -> Hero settles into Frame 2 (Steady Holding Rod)!
          stateObj.phase = 'waiting';
          stateObj.heroFishSprite?.setFrame(dirRow * 4 + 2);
          stateObj.statusText?.setText('🎣 Waiting for a bite...');

          // Landing water splash puff!
          if (this.textures.exists('fish_bobber_splash')) {
            const landSplash = this.add.image(waterX, waterY - 2, 'fish_bobber_splash').setScale(0.75).setDepth(11);
            this.tweens.add({
              targets: landSplash,
              scale: 1.05,
              alpha: 0,
              duration: 260,
              onComplete: () => landSplash.destroy(),
            });
          }
          const ripple = this.add.ellipse(waterX, waterY + 3, 28, 13, 0x38bdf8, 0.2).setDepth(7.5);
          ripple.setStrokeStyle(1.5, 0xbae6fd, 0.85);
          this.tweens.add({ targets: ripple, scaleX: 1.5, scaleY: 1.5, alpha: 0.05, duration: 920, repeat: -1 });
          stateObj.objects.push(ripple);

          // Gentle floating bobber idle motion
          stateObj.shakeTween = this.tweens.add({
            targets: bobberImg,
            y: waterY + 2.5,
            duration: 540,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
            onUpdate: () => {
              if (this.fishingState === stateObj) {
                this.drawFishingLine(stateObj.lineGfx, tipX, tipY, bobberImg.x, bobberImg.y - 4, false);
              }
            },
          });

          this.pushHudState(false);

          // Random suspenseful bite delay (1.3s – 2.65s) -> PHASE 4: BOBBER SPLASHES & SHAKES + ROD BENDS!
          const delayMs = 1300 + Math.floor(Math.random() * 1350);
          stateObj.biteTimer = this.time.delayedCall(delayMs, () => {
            if (this.sceneShutdown || this.fishingState !== stateObj) return;
            stateObj.phase = 'bite';
            soundFx.playAmbush(false);

            // Switch hero to Frame 3 = DRAMATICALLY BENT ROD WITH GOLDEN SPARKS!
            stateObj.heroFishSprite?.setFrame(dirRow * 4 + 3);
            const bendOff = this.getFishingRodTipOffset(dir, 'bend');
            const bendTipX = px + bendOff.x;
            const bendTipY = py + bendOff.y;

            // Swap bobber to Nano Banana Splash Crown & SHAKE violently!
            stateObj.shakeTween?.stop();
            if (this.textures.exists('fish_bobber_splash')) {
              bobberImg.setTexture('fish_bobber_splash').setScale(0.95);
            }
            stateObj.shakeTween = this.tweens.add({
              targets: bobberImg,
              x: { from: waterX - 6, to: waterX + 6 },
              y: { from: waterY - 5, to: waterY + 5 },
              duration: 55,
              yoyo: true,
              repeat: -1,
              onUpdate: () => {
                if (this.fishingState === stateObj) {
                  this.drawFishingLine(stateObj.lineGfx, bendTipX, bendTipY, bobberImg.x, bobberImg.y - 4, true);
                }
              },
            });

            // Extra water splash rings around shaking bobber!
            stateObj.splashTimer = this.time.addEvent({
              delay: 190,
              loop: true,
              callback: () => {
                if (this.sceneShutdown || this.fishingState !== stateObj) return;
                const ring = this.add.ellipse(waterX, waterY + 2, 22, 11, 0x7dd3fc, 0.45).setDepth(9);
                this.tweens.add({
                  targets: ring,
                  scaleX: 2.2,
                  scaleY: 2.0,
                  alpha: 0,
                  duration: 340,
                  onComplete: () => ring.destroy(),
                });
              },
            });

            stateObj.statusText
              ?.setText('❗ BITE! PRESS A / E !')
              .setColor('#fef08a')
              .setBackgroundColor('#9f1239')
              .setFontSize('12px');

            this.pushHudState(false);

            // 2.4 second reel window before the catch escapes!
            stateObj.escapeTimer = this.time.delayedCall(2400, () => {
              if (this.sceneShutdown || this.fishingState !== stateObj) return;
              this.cancelFishing(true, '💨 Too slow! The catch escaped — cast again!');
            });
          });
        },
      });
    });
    stateObj.castTimers.push(tCast);

    this.pushHudState(false);
  }

  private reelInFishingCatch(): void {
    const fs = this.fishingState;
    if (!fs || fs.phase !== 'bite' || !this.player) return;
    const { waterX, waterY } = fs;
    this.cancelFishing(false);

    const bridge = this.getBridge();
    const save = bridge.getSave();

    // Splash burst on reel-in!
    for (let i = 0; i < 6; i++) {
      const drop = this.add.circle(waterX, waterY, 3.5, 0xbae6fd, 0.95).setDepth(23);
      const ang = (Math.PI * 2 * i) / 6;
      this.tweens.add({
        targets: drop,
        x: waterX + Math.cos(ang) * 26,
        y: waterY + Math.sin(ang) * 20 - 12,
        alpha: 0,
        duration: 420,
        onComplete: () => drop.destroy(),
      });
    }

    // Roll: Fish (~55%, or ~60% during Fisherman Corin's quest) vs Wild Water Ritmon (~45% -> AUTO ATTACK!)
    const fishChance = save.fishQuest === 'accepted' && save.fishCaughtCount < 3 ? 0.6 : 0.55;
    const caughtFish = Math.random() < fishChance;

    if (caughtFish) {
      const newCount = bridge.onCatchJungleFish?.() ?? save.fishCaughtCount + 1;
      soundFx.playQuestComplete();

      if (this.textures.exists('icon_jungle_fish')) {
        const leap = this.add.image(waterX, waterY, 'icon_jungle_fish').setScale(1.25).setDepth(24);
        this.tweens.add({
          targets: leap,
          x: this.player.x,
          y: this.player.y - 34,
          alpha: 0,
          duration: 850,
          ease: 'Cubic.easeOut',
          onComplete: () => leap.destroy(),
        });
      }

      const labelText =
        save.fishQuest === 'accepted'
          ? `🐟 Caught a Fish! (${newCount}/3)`
          : `🐟 Caught a River Fish!`;
      const toast = this.add
        .text(waterX, waterY - 26, labelText, {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#bae6fd',
          backgroundColor: '#0c4a6e',
          padding: { x: 7, y: 3 },
          stroke: '#000000',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(25);
      this.tweens.add({
        targets: toast,
        y: waterY - 68,
        alpha: 0,
        duration: 1350,
        ease: 'Cubic.easeOut',
        onComplete: () => toast.destroy(),
      });

      if (save.fishQuest === 'accepted' && newCount >= 3) {
        this.openDialogue({
          title: '🐟 All 3 Fish Caught!',
          body: 'Awesome catch! You hooked all 3 Fish with your Fishing Rod! Bring them back to Fisherman Corin at Map 5 Pond #4 (NE Mystic Pool) to claim +500 Coins and +160 Trainer XP!',
          tag: '3 / 3 COMPLETE',
          portrait: '/sprites/icons/jungle_fish.png',
          actions: [{ id: 'close', label: '🎉 Return to Fisherman Corin!', variant: 'accept' }],
        });
      }
      return;
    }

    // WILD WATER RITMON HOOKED -> LEAPS OUT OF THE WATER AND AUTO-ATTACKS!
    if (!this.hasAliveTeamMember(save)) {
      this.openDialogue({
        title: '🌊 Wild Water Ritmon Appeared!',
        body: 'A fierce Water Ritmon splashed out of the river, but your active team has 0 HP! Heal your Ritmons first before fishing for battles!',
        tag: 'TEAM NEEDS HEALING',
        portrait: '/sprites/icons/heal_heart.png',
        actions: [{ id: 'close', label: '✔ Okay', variant: 'gold' }],
      });
      return;
    }

    const mapDepth = MAP_ORDER[this.descriptor.key] ?? 5;
    const minLv = Math.max(4, mapDepth * 2 + 1);
    const maxLv = Math.max(minLv + 3, mapDepth * 2 + 5);
    const level = minLv + Math.floor(Math.random() * (maxLv - minLv + 1));
    const waterPool =
      mapDepth >= 6
        ? ['aquapup', 'jelly', 'pengu', 'crabby', 'tentak', 'goofy', 'oceanlurker', 'nagaqueen']
        : ['aquapup', 'jelly', 'pengu', 'crabby', 'tentak', 'goofy'];
    const pickedId = waterPool[Math.floor(Math.random() * waterPool.length)];
    const sp = bridge.ritmons.find((r) => r.id === pickedId) ?? bridge.ritmons.find((r) => r.types.includes('Water')) ?? bridge.ritmons[2];
    if (!sp) return;

    this.encounterLock = true;
    this.player.setVelocity(0, 0);
    soundFx.playAmbush(true);
    this.cameras.main.flash(240, 56, 189, 248, false);
    this.cameras.main.shake(240, 0.006);

    const alertText = this.add
      .text(waterX, waterY - 40, `🌊 WILD ${sp.name.toUpperCase()} ATTACKS!`, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#bae6fd',
        backgroundColor: '#0c4a6e',
        padding: { x: 7, y: 3 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(25);

    const owKey = `ow_${sp.id}`;
    let popSpr: Phaser.GameObjects.Image | undefined;
    if (this.textures.exists(owKey)) {
      popSpr = this.add.image(waterX, waterY, owKey).setScale(this.owScale(owKey, 12)).setDepth(24);
      this.tweens.add({
        targets: popSpr,
        y: waterY - 26,
        scale: this.owScale(owKey, 46),
        duration: 380,
        ease: 'Back.easeOut',
      });
    }

    this.time.delayedCall(760, () => {
      alertText.destroy();
      popSpr?.destroy();
      this.encounterLock = false;
      this.battleCooldownUntil = this.time.now + 2000;
      if (!this.sceneShutdown) {
        bridge.onStartBattle({
          kind: 'wild',
          mapKey: this.descriptor.key,
          opponentName: sp.name,
          opponentTitle: `Wild Water Ritmon`,
          introLine: `A wild Lv.${level} ${sp.name} leaped out of the water and attacked!`,
          enemies: [{ speciesId: sp.id, level }],
          rewardCoins: level * 14,
          rewardPlayerXp: level * 7,
          canRun: true,
          canCapture: true,
        });
      }
    });
  }

  private openJungleBoyDialogue(): void {
    const save = this.getBridge().getSave();
    soundFx.playUiConfirm();

    if (save.jungleBoyQuest === 'completed') {
      this.openDialogue({
        title: 'Little Boy Toby · Happy Trainer',
        body: `Look how happy my new Jungle Ritmon is, ${save.displayName}! Thank you so much for catching my first partner for me!`,
        tag: 'MISSION COMPLETE ♥',
        portrait: '/sprites/npcs/npc_little_boy.png',
        actions: [{ id: 'close', label: '♥ Take Care!', variant: 'accept' }],
      });
      return;
    }

    if (save.jungleBoyQuest === 'caught') {
      this.openDialogue({
        title: 'Little Boy Toby · Excited!',
        body: `WHOA!! That jungle battle was SO COOL, ${save.displayName}!! Are you really giving this Jungle Ritmon to me?!`,
        tag: 'GIVE RITMON TO TOBY',
        portrait: '/sprites/ritmons/battle/lilbloom.png',
        actions: [{ id: 'complete_jungle_boy', label: '🐾 Give Jungle Ritmon (+450 Coins, +150 XP)', variant: 'accept' }],
      });
      return;
    }

    if (save.jungleBoyQuest === 'following') {
      this.openDialogue({
        title: 'Little Boy Toby · Following You',
        body: "I'm right behind you! Walk into the tall jungle grass here in Map 5 and battle a wild Ritmon so you can catch one for me!",
        tag: 'FOLLOWING YOU',
        portrait: '/sprites/npcs/npc_little_boy.png',
        actions: [{ id: 'close', label: '✔ Let’s Go Into the Jungle!', variant: 'gold' }],
      });
      return;
    }

    this.openDialogue({
      title: 'Little Boy Toby · Young Explorer',
      body: 'Hey, strong trainer! I’ve always dreamed of having my very own Jungle Ritmon, but the wild ones in the tall grass are too scary for me! Can I follow behind you into the jungle while you battle and catch a Ritmon for me?',
      tag: 'JUNGLE QUEST',
      portrait: '/sprites/npcs/npc_little_boy.png',
      actions: [
        { id: 'accept_jungle_boy', label: '✔ Sure! Follow Me!', variant: 'accept' },
        { id: 'close', label: '✖ Maybe Later', variant: 'neutral' },
      ],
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

    if (actionId === 'accept_forest_hunt') {
      soundFx.playQuestComplete();
      bridge.onUpdateForestHuntQuest('accepted', false);
      this.dismissDialogue();
      return;
    }

    if (actionId === 'claim_forest_hunt') {
      soundFx.playVictory();
      bridge.onUpdateForestHuntQuest('completed', true);
      this.forestRangerPip?.setText('✔').setColor('#4ade80');
      this.dismissDialogue();
      return;
    }

    if (actionId === 'accept_mountain_brother') {
      soundFx.playQuestComplete();
      bridge.onUpdateMountainBrotherQuest('accepted', false);
      this.dismissDialogue();
      return;
    }

    if (actionId === 'accept_axe_quest') {
      soundFx.playQuestComplete();
      bridge.onUpdateAxeQuest?.('accepted');
      this.dismissDialogue();
      return;
    }

    if (actionId === 'claim_wood_axe') {
      soundFx.playVictory();
      bridge.onUpdateAxeQuest?.('got_axe');
      this.dismissDialogue();
      return;
    }

    if (actionId === 'cut_blocking_tree') {
      this.dismissDialogue();
      this.playAxeChopBlockingTree();
      return;
    }

    if (actionId === 'accept_rope_quest') {
      soundFx.playQuestComplete();
      bridge.onUpdateRopeQuest?.('accepted');
      this.dismissDialogue();
      return;
    }

    if (actionId === 'start_cave_ghost') {
      this.dismissDialogue();
      if (!this.hasAliveTeamMember(save)) {
        this.openDialogue({
          title: 'Team Needs Healing!',
          body: 'All of your active Ritmons have 0 HP! Heal with a Potion or visit a Healing Centre first.',
          tag: 'LOW HP',
          portrait: '/sprites/icons/heal_heart.png',
          actions: [{ id: 'close', label: '✔ Okay', variant: 'gold' }],
        });
        return;
      }
      bridge.onStartBattle({
        kind: 'trainer',
        mapKey: 'pehla4_hiddencave',
        trainerId: 'quest_map4_cave_ghost',
        opponentName: 'Haunting Ghosty',
        opponentTitle: 'Cave Ghost Boss',
        introLine: 'The haunting Lv.14 Ghosty guarding the Escape Rope attacks in a chill of spectral mist!',
        enemies: [{ speciesId: 'ghosty', level: 14 }],
        rewardCoins: 260,
        rewardPlayerXp: 130,
        canRun: true,
        canCapture: false,
      });
      return;
    }

    if (actionId === 'accept_torch_quest') {
      soundFx.playQuestComplete();
      bridge.onUpdateTorchQuest?.('accepted');
      this.dismissDialogue();
      return;
    }

    if (actionId === 'claim_cave_torch') {
      soundFx.playVictory();
      bridge.onUpdateTorchQuest?.('completed');
      this.dismissDialogue();
      return;
    }

    if (actionId === 'start_map6_lost_ghost') {
      this.dismissDialogue();
      if (!this.hasAliveTeamMember(save)) {
        this.openDialogue({
          title: 'Team Needs Healing!',
          body: 'All of your active Ritmons have 0 HP! Heal with a Potion or visit a Healing Centre first.',
          tag: 'LOW HP',
          portrait: '/sprites/icons/heal_heart.png',
          actions: [{ id: 'close', label: '✔ Okay', variant: 'gold' }],
        });
        return;
      }
      bridge.onStartBattle({
        kind: 'trainer',
        mapKey: 'pehla6',
        trainerId: 'quest_map6_lost_ghost',
        opponentName: 'Lost Ghosty',
        opponentTitle: 'Cave Grave Spirit',
        introLine: 'The lost Lv.16 Ghosty floats out from the glowing cave grave! Calm its spirit so it can follow you to its Master!',
        enemies: [{ speciesId: 'ghosty', level: 16 }],
        rewardCoins: 280,
        rewardPlayerXp: 140,
        canRun: true,
        canCapture: false,
      });
      return;
    }

    if (actionId === 'accept_fish_quest') {
      soundFx.playQuestComplete();
      bridge.onUpdateFishQuest?.('accepted', false);
      this.openDialogue({
        title: '🎣 Received Fishing Rod!',
        body: 'Fisherman Corin handed you his Fishing Rod! Walk up to ANY river, pond, or small lake and press A / E to cast. When the bobber shakes with "!", press A / E again to pull up a Fish or battle a wild Water Ritmon!',
        tag: 'FISHING ROD OBTAINED',
        portrait: '/sprites/icons/fishing_rod.png',
        actions: [{ id: 'close', label: '🎣 Awesome! Let’s Fish!', variant: 'accept' }],
      });
      return;
    }

    if (actionId === 'complete_fish_quest') {
      soundFx.playVictory();
      bridge.onUpdateFishQuest?.('completed', true);
      this.fishermanPip?.setText('✔').setColor('#4ade80');
      this.dismissDialogue();
      return;
    }

    if (actionId === 'accept_jungle_boy') {
      soundFx.playQuestComplete();
      bridge.onUpdateJungleBoyQuest?.('following', false);
      this.boyPip?.setText('Follow').setColor('#86efac');
      if (this.player) this.boyFollowTrail = [{ x: this.player.x, y: this.player.y }];
      this.dismissDialogue();
      return;
    }

    if (actionId === 'complete_jungle_boy') {
      soundFx.playVictory();
      bridge.onUpdateJungleBoyQuest?.('completed', true);
      const bx = MAP5_LITTLE_BOY_TILE.x * 32 + 16;
      const by = MAP5_LITTLE_BOY_TILE.y * 32 + 16;
      this.boySprite?.setPosition(bx, by + 15);
      this.boyShadow?.setPosition(bx, by + 13);
      this.boyLabel?.setPosition(bx, by - 26);
      this.boyPip?.setPosition(bx, by - 39).setText('♥').setColor('#4ade80');
      const boyInt = this.interactables.find((i) => i.id === 'quest_map5_jungle_boy');
      if (boyInt) {
        boyInt.x = bx;
        boyInt.y = by;
        boyInt.label = 'Talk to Little Boy Toby';
      }
      if (!this.boyPartnerSprite && this.textures.exists('ow_lilbloom')) {
        this.boyPartnerSprite = this.add.image(bx + 26, by + 4, 'ow_lilbloom').setScale(this.owScale('ow_lilbloom', 34)).setDepth(5.6);
        this.tweens.add({ targets: this.boyPartnerSprite, y: by - 2, duration: 580, yoyo: true, repeat: -1 });
      }
      this.dismissDialogue();
      return;
    }

    if (actionId === 'accept_kingdom_boss') {
      soundFx.playQuestComplete();
      bridge.onUpdateKingdomBossQuest?.('king_pleaded', false);
      this.kingCutsceneActive = false;
      this.dismissDialogue();
      // Walk King Aldric back up to his Golden Throne and seat him there!
      this.moveKingBackToThrone();
      return;
    }

    if (actionId === 'void_boss_vanish_reveal') {
      soundFx.playBossRoar();
      this.cameras.main.shake(450, 0.01);
      this.cameras.main.flash(260, 147, 51, 234, false);
      this.dismissDialogue();
      // Dissolve The Void Ritmon in a purple shockwave & spawn the 3 Guardians beside the Royal Bed!
      this.clearVoidBossObjects();
      this.spawnBedGuardiansAndCaptives(this.getBridge().getSave());
      return;
    }

    if (actionId === 'complete_kingdom_boss') {
      soundFx.playVictory();
      soundFx.playQuestComplete();
      bridge.onUpdateKingdomBossQuest?.('completed', true);
      this.kingPip?.setText('👑').setColor('#fde047');
      this.dismissDialogue();
      this.openDialogue({
        title: 'Royal Hero of Crownvale!',
        tag: 'QUEST COMPLETED',
        portrait: '/sprites/npcs/npc_king_seated.png',
        body: 'King Aldric: You defeated The Void Ritmon and all three Elemental Guardians to reunite my family! Crownvale Kingdom will forever honor your name!\n\nReward Received: +1,500 Coins & +400 Player XP!',
        actions: [{ id: 'close', label: '👑 Long Live Crownvale!', variant: 'gold' }],
      });
      return;
    }

    if (actionId === 'start_brother_ambush') {
      this.dismissDialogue();
      if (!this.hasAliveTeamMember(save)) {
        this.openDialogue({
          title: 'Team Needs Healing!',
          body: 'All of your active Ritmons have 0 HP! Heal with a Potion or visit a Healing Centre first.',
          tag: 'LOW HP',
          portrait: '/sprites/icons/heal_heart.png',
          actions: [{ id: 'close', label: '✔ Okay', variant: 'gold' }],
        });
        return;
      }
      bridge.onStartBattle({
        kind: 'trainer',
        mapKey: 'pehla4',
        trainerId: 'quest_map4_brothers_ambush',
        opponentName: 'Wild Mountain Pack',
        opponentTitle: '3 Surrounding Ritmons',
        introLine: 'Three wild Mountain Ritmons (Rocky, Icey, and Frosty) surrounding Brother Leo jump into battle!',
        enemies: [
          { speciesId: 'rocky', level: 10 },
          { speciesId: 'icey', level: 11 },
          { speciesId: 'frosty', level: 11 },
        ],
        rewardCoins: 240,
        rewardPlayerXp: 110,
        canRun: true,
        canCapture: false,
      });
      return;
    }

    if (actionId === 'accept_honey_quest') {
      soundFx.playQuestComplete();
      bridge.onUpdateHoneyQuest('accepted', false);
      this.dismissDialogue();
      return;
    }

    if (actionId === 'complete_honey_quest') {
      soundFx.playVictory();
      bridge.onUpdateHoneyQuest('completed', true);
      this.anyaPip?.setText('♥').setColor('#f472b6');
      this.farmerPip?.setText('✔').setColor('#4ade80');
      this.dismissDialogue();
      return;
    }

    if (actionId === 'start_honey_boss') {
      this.dismissDialogue();
      if (!this.hasAliveTeamMember(save)) {
        this.openDialogue({
          title: 'Team Needs Healing!',
          body: 'All of your active Ritmons have 0 HP! Use a Heal Bottle from your Bag or visit a Healing Centre first.',
          tag: 'LOW HP',
          portrait: '/sprites/icons/heal_heart.png',
          actions: [{ id: 'close', label: '✔ Okay', variant: 'gold' }],
        });
        return;
      }
      bridge.onStartBattle({
        kind: 'trainer',
        mapKey: 'pehla2',
        trainerId: 'quest_honey_beefy',
        opponentName: 'Wild Beefy',
        opponentTitle: 'Forest Honey Guardian',
        introLine: 'A fierce Lv.10 Beefy buzzes furiously in front of the old grave to protect its Wild Honey!',
        enemies: [{ speciesId: 'beefy', level: 10 }],
        rewardCoins: 180,
        rewardPlayerXp: 95,
        canRun: true,
        canCapture: false,
      });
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
          body: 'All of your active Ritmons have 0 HP! Use a Heal Bottle from your Bag or visit an Inn / Healing Centre first.',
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
    this.add.image(x, y + 14, 'char_shadow').setScale(0.72, 0.68).setDepth(4.2);
    const isCustomNpc = textureKey.startsWith('npc_') && this.textures.exists(textureKey);

    if (isCustomNpc) {
      const hitRect = this.add.rectangle(x, y + 8, 20, 14);
      hitRect.setVisible(false);
      this.physics.add.existing(hitRect, true);
      colliders.add(hitRect);

      const img = this.add.image(x, y + 15, textureKey).setOrigin(0.5, 1).setScale(1.06).setDepth(5);
      this.tweens.add({
        targets: img,
        scaleY: 1.1,
        duration: 900 + Math.floor(Math.random() * 260),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    } else {
      const fallbackKey = this.textures.exists(textureKey) ? textureKey : 'dlicom_green';
      const fScale = this.charScale(fallbackKey);
      const is64 = fScale < 0.9;
      const spr = this.physics.add.staticSprite(x, y, fallbackKey, 0);
      spr.setScale(fScale);
      spr.setDepth(5);
      spr.body?.setSize(is64 ? 36 : 20, is64 ? 26 : 14);
      spr.body?.setOffset(is64 ? 14 : 6, is64 ? 36 : 18);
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

  /** Detects ONLY the REAL wild tall-grass tiles painted in Tiled (ritmon_river 16..19 from Map 2 & matching tiles across all maps)! */
  private getRealWildGrassTileAt(tx: number, ty: number): Phaser.Tilemaps.Tile | null {
    for (const layer of this.detailLayers) {
      const tile = layer.getTileAt(tx, ty);
      if (!tile || !tile.tileset || tile.index <= 0) continue;
      const tsName = tile.tileset.name.toLowerCase();
      const lid = tile.index - tile.tileset.firstgid;
      // Map 2 (pehla2) & Maps 3–9 real Pokémon-style dense tall grass tiles!
      if (tsName.includes('river') && lid >= 16 && lid <= 19) return tile;
      // Jungle fern wild grass tile (pehla5, pehla7, pehla9)
      if (tsName.includes('jungle') && lid === 7) return tile;
      // Village / meadow tall grass tuft tiles (BaseChip_pipo local IDs 48, 49)
      if (tsName.includes('basechip') && (lid === 48 || lid === 49)) return tile;
    }
    return null;
  }

  private isWildGrassAt(worldX: number, worldY: number): boolean {
    if (this.descriptor.isInterior) return false;
    if (!MAP_ENCOUNTER_POOLS[this.descriptor.key]) return false;

    const tx = Math.floor(worldX / 32);
    const ty = Math.floor((worldY + 10) / 32);

    if (this.getRealWildGrassTileAt(tx, ty)) {
      return true;
    }

    // Underground cave maps (pehla6/10/11)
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

    // Physically sway/move the REAL map tall-grass tile right under the player's feet!
    const tx = Math.floor(x / 32);
    const ty = Math.floor((y + 10) / 32);
    const tileKey = `${tx},${ty}`;
    const realGrassTile = !isCave ? this.getRealWildGrassTileAt(tx, ty) : null;
    if (realGrassTile && !this.swayingGrassTiles.has(tileKey) && this.textures.exists('sway_grass_tuft')) {
      this.swayingGrassTiles.add(tileKey);
      realGrassTile.setAlpha(0.18);
      const cx = tx * 32 + 16;
      const cy = ty * 32 + 16;
      const swaySpr = this.add.image(cx, cy, 'sway_grass_tuft').setDepth(5.6);
      this.tweens.add({
        targets: swaySpr,
        x: { from: cx - 3, to: cx + 3 },
        angle: { from: -11, to: 11 },
        scaleY: 0.84,
        duration: 95,
        yoyo: true,
        repeat: 1,
        onComplete: () => {
          swaySpr.destroy();
          realGrassTile.setAlpha(1);
          this.swayingGrassTiles.delete(tileKey);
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
      popSprite = this.add.image(px, py - 8, owKey).setScale(this.owScale(owKey, 10)).setDepth(22);
      this.tweens.add({
        targets: popSprite,
        y: py - 24,
        scale: this.owScale(owKey, 46),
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

  /** Auto-detects every 3x3 Stone Fountain spout (BaseChip_pipo lid 937 / GID 938) and overlays our Nano Banana 4-frame live flowing water jet! */
  private spawnAnimatedFountains(map: Phaser.Tilemaps.Tilemap): void {
    if (!this.textures.exists('fountain_water')) return;
    const baseTs = map.tilesets.find((t) => t.name.toLowerCase().includes('basechip'));
    if (!baseTs) return;
    const spoutGid = baseTs.firstgid + 937;
    const placed = new Set<string>();

    for (const layerData of map.layers) {
      const layer = layerData.tilemapLayer;
      if (!layer) continue;
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          const tile = layer.getTileAt(tx, ty);
          if (!tile || tile.index !== spoutGid) continue;
          const key = `${tx},${ty}`;
          if (placed.has(key)) continue;
          placed.add(key);

          const fx = tx * 32 + 16;
          const fy = ty * 32 + 4;

          // Soft shimmering water glow inside the basin
          const glow = this.add.ellipse(fx, ty * 32 + 18, 66, 40, 0x38bdf8, 0.16).setDepth(5.4);
          this.tweens.add({
            targets: glow,
            alpha: 0.28,
            scaleX: 1.06,
            scaleY: 1.06,
            duration: 900,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });

          // Main Nano Banana 4-frame live spraying water fountain geyser + splash ripples!
          const spray = this.add.sprite(fx, fy, 'fountain_water', 0).setScale(0.96).setDepth(10.6);
          if (this.anims.exists('fountain_water_flow')) {
            spray.play('fountain_water_flow');
          }

          // Subtle twinkling water droplets rising from the spray crest
          for (let i = 0; i < 4; i++) {
            const dx = (i - 1.5) * 14;
            const drop = this.add.circle(fx + dx, fy - 14, i % 2 === 0 ? 2 : 1.5, 0xe0f2fe, 0.85).setDepth(11);
            this.tweens.add({
              targets: drop,
              y: fy - 34 - (i % 2) * 8,
              x: fx + dx * 1.6,
              alpha: 0,
              duration: 760 + i * 160,
              delay: i * 190,
              repeat: -1,
              ease: 'Quad.easeOut',
            });
          }
        }
      }
    }
  }

  /** Ultra-lightweight ambient atmosphere (fireflies in jungles, glowing crystal dust in caves, petals in villages!). */
  private spawnAmbientAtmosphere(): void {
    if (this.descriptor.isInterior && this.descriptor.key !== 'pehla4_hiddencave') return;
    const key = this.descriptor.key;
    const isCave = CAVE_MAP_KEYS.has(key) || key === 'pehla4_hiddencave';
    const isJungle = key === 'pehla2' || key === 'pehla5' || key === 'pehla7' || key === 'pehla9';
    const colors = isCave
      ? [0x38bdf8, 0xc084fc, 0x4ade80]
      : isJungle
        ? [0xfef08a, 0x86efac, 0xfde047]
        : [0xfef9c3, 0xfbcfe8, 0xbae6fd];
    const count = isCave ? 18 : isJungle ? 16 : 12;
    const vw = Math.max(480, this.scale.width);
    const vh = Math.max(320, this.scale.height);

    for (let i = 0; i < count; i++) {
      const col = colors[i % colors.length];
      const sx = Math.random() * vw;
      const sy = Math.random() * vh;
      const radius = isCave ? 1.8 + Math.random() * 1.6 : 1.5 + Math.random() * 1.4;
      const mote = this.add.circle(sx, sy, radius, col, isCave ? 0.6 : 0.55).setScrollFactor(0).setDepth(14.5);
      this.tweens.add({
        targets: mote,
        x: sx + (Math.random() - 0.5) * 90,
        y: sy + (Math.random() - 0.5) * 70,
        alpha: { from: 0.12, to: isCave ? 0.85 : 0.78 },
        scale: { from: 0.7, to: 1.35 },
        duration: 2400 + Math.floor(Math.random() * 2600),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
        delay: Math.floor(Math.random() * 1800),
      });
    }
  }

  private updateCameraZoom(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const isMobileViewport = h <= 560 || w <= 920;
    // Wide, comfortable camera view on mobile (shows ~21x10 tiles on 16:9 phones!), crisp 2x untouched on desktop!
    const zoom = isMobileViewport ? (this.descriptor.isInterior ? 1.5 : 1.25) : 2;
    this.cameras.main.setZoom(zoom);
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

    // Mandatory Trainer Rule: On EVERY map, players MUST defeat all battle trainer NPCs before advancing to the next map!
    const curOrder = MAP_ORDER[this.descriptor.key] ?? 0;
    const nextOrder = MAP_ORDER[portal.targetMap] ?? 0;
    if (curOrder > 0 && nextOrder > curOrder) {
      const undefeated = this.trainers.find((t) => !isTrainerDefeated(t.def, save));
      if (undefeated) {
        if (this.player) this.player.x = Math.max(48, this.player.x - 42);
        this.portalLockUntil = this.time.now + 950;
        this.openDialogue({
          title: 'Mandatory Map Battle!',
          body: `You must defeat ${undefeated.def.name} (${undefeated.def.title}) on this map before advancing ahead!`,
          tag: 'BATTLE REQUIRED',
          portrait: portraitForKey(undefeated.def.outfitId),
          actions: [
            { id: `start_trainer:${undefeated.def.id}`, label: `⚔ Challenge ${undefeated.def.name}`, variant: 'battle' },
            { id: 'close', label: 'Go Find Them', variant: 'neutral' },
          ],
        });
        return;
      }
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

    // Active Fishing Rod mini-game takes instant priority when player presses A / E!
    if (this.fishingState) {
      if (this.fishingState.phase === 'bite') {
        this.reelInFishingCatch();
      } else if (this.fishingState.phase === 'waiting') {
        soundFx.playUiConfirm();
        this.cancelFishing(true, '🎣 Reeled in too early — wait for the hook to shake!');
      }
      return;
    }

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
    if (this.nearby.kind === 'quest_farmer') {
      this.openFarmerDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_anya') {
      this.openAnyaDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_honey_boss') {
      this.openHoneyBossDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_forest_ranger') {
      this.openForestRangerDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_brother_sam') {
      this.openSamDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_brother_leo') {
      this.openLeoDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_treasure_hint') {
      this.openTreasureHintDialogue();
      return;
    }
    if (this.nearby.kind === 'cave_treasure_box') {
      this.openCaveTreasureBox();
      return;
    }
    if (this.nearby.kind === 'quest_forester') {
      this.openForesterDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_blocking_tree') {
      this.openBlockingTreeDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_woodcutter') {
      this.openWoodcutterDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_gravekeeper') {
      this.openGravekeeperDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_cave_ghost') {
      this.openCaveGhostDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_cave_gate_scout') {
      this.openCaveGateScoutDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_torchmaker') {
      this.openTorchmakerDialogue();
      return;
    }
    if (this.nearby.kind === 'ancient_portal' && this.nearby.targetMap) {
      this.activateAncientPortal(this.nearby.targetMap);
      return;
    }
    if (this.nearby.kind === 'world_chest') {
      this.openWorldChest(this.nearby.body);
      return;
    }
    if (this.nearby.kind === 'quest_map6_ghost') {
      this.openMap6GhostDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_map7_ghost_master') {
      this.openMasterVanceDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_king') {
      this.openKingDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_warlord') {
      this.openWarlordDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_void_boss') {
      this.triggerVoidBossRoarAndBattle();
      return;
    }
    if (this.nearby.kind === 'quest_bed_guardians') {
      this.triggerBedGuardiansRoarAndBattle();
      return;
    }
    if (this.nearby.kind === 'quest_royal_family') {
      this.openRoyalFamilyDialogue();
      return;
    }
    if (this.nearby.kind === 'quest_fisherman') {
      this.openFishermanDialogue();
      return;
    }
    if (this.nearby.kind === 'fish_water' && this.nearbyWaterTarget) {
      this.startFishingCast(this.nearbyWaterTarget.x, this.nearbyWaterTarget.y, this.nearbyWaterTarget.dir);
      return;
    }
    if (this.nearby.kind === 'quest_jungle_boy') {
      this.openJungleBoyDialogue();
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

    const activeEl = document.activeElement?.tagName;
    const typingInInput = activeEl === 'INPUT' || activeEl === 'TEXTAREA' || activeEl === 'SELECT';
    if (this.input.keyboard) {
      this.input.keyboard.enabled = !bridge.isOverlayActive() && !typingInInput;
    }

    // Keep speech bubbles & remote players ticking smoothly even while Chat overlay is open!
    this.syncChatBubbles();

    if (this.encounterLock || bridge.isOverlayActive() || typingInInput) {
      this.player.setVelocity(0, 0);
      this.player.play(`${this.outfitId}_idle_${this.facing}`, true);
      if (bridge.isOverlayActive()) {
        this.battleCooldownUntil = time + 1600;
        this.blockCooldownUntil = time + 1100;
      }
      return;
    }

    // 20P Spectator Ghost Mode: defeated players float freely to watch live fighters until the round ends!
    const isSpec = Boolean(bridge.isSpectator);
    if (this.player.alpha !== (isSpec ? 0.35 : 1)) {
      this.player.setAlpha(isSpec ? 0.35 : 1);
      if (this.player.body) {
        (this.player.body as Phaser.Physics.Arcade.Body).checkCollision.none = isSpec;
      }
      this.playerLabel.setText(isSpec ? `👁 ${save.displayName} (SPECTATOR)` : save.displayName);
      this.playerLabel.setColor(isSpec ? '#cbd5e1' : '#f8fafc');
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

    if (this.activeDialogue || this.kingCutsceneActive || this.voidBossRoaring || this.bedGuardiansRoaring) {
      this.player.setVelocity(0, 0);
      this.player.play(`${this.outfitId}_idle_${this.facing}`, true);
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

    // While Fishing Rod is cast: keep player still (or cancel smoothly if player walks away while waiting!)
    if (this.fishingState) {
      this.player.setVelocity(0, 0);
      this.player.play(`${this.outfitId}_idle_${this.facing}`, true);
      if (this.fishingState.phase === 'waiting' && (vx !== 0 || vy !== 0)) {
        this.cancelFishing(false);
      } else {
        this.nearby = {
          id: this.fishingState.phase === 'bite' ? 'fishing_bite' : 'fishing_wait',
          label:
            this.fishingState.phase === 'bite'
              ? '❗ BITE! PRESS A / E TO REEL IN!'
              : '🎣 Waiting for bite... (Press A to cancel)',
          kind: 'fish_water',
          title: 'Fishing Rod',
          body: '',
        };
        this.pushHudState(false);
        return;
      }
    }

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

    this.playerLabel.setPosition(this.player.x, this.player.y - 26);
    if (this.playerShadow) {
      this.playerShadow.setPosition(this.player.x, this.player.y + 16);
      const stridePulse = vx !== 0 || vy !== 0 ? 0.76 + Math.sin(time * (isRunning ? 0.022 : 0.015)) * 0.07 : 0.76;
      this.playerShadow.setScale(stridePulse, 0.72);
      this.playerShadow.setAlpha(this.player.alpha * 0.92);
    }

    // 0. LIVE 12-PLAYER MULTIPLAYER SYNC (85ms while moving + 1500ms heartbeat when idle so players NEVER desync!)
    const isMovingNow = vx !== 0 || vy !== 0;
    if (
      bridge.onWorldMove &&
      (this.lastMoveEmitAt === 0 ||
        (isMovingNow && time - this.lastMoveEmitAt >= 85) ||
        (!isMovingNow && this.wasMovingLastEmit) ||
        time - this.lastMoveEmitAt >= 1500)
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
    this.updatePartnerFollower(time, this.game.loop.delta || 16.67, save);

    // 0-ARENA-PVP: Inside any Battle Arena, walking close to an opposing player AUTO-STARTS a PvP Duel!
    // (In 20P Battle Royale, ANY alive player can battle ANY other alive player; Spectators never trigger duels!)
    if (
      this.descriptor.key.startsWith('arena_') &&
      !bridge.isSpectator &&
      time >= this.pvpCooldownUntil &&
      save.collection.length > 0
    ) {
      const remotes = bridge.getRemotePlayers?.() ?? [];
      const isFreeForAll20p = this.descriptor.key === 'arena_20p';
      const elimSet = new Set(bridge.eliminatedUserIds ?? []);
      for (const rp of remotes) {
        if (!rp.userId || rp.userId === bridge.myUserId || rp.mapKey !== this.descriptor.key) continue;
        if (elimSet.has(rp.userId)) continue;
        if (!isFreeForAll20p && bridge.arenaTeam && rp.team && rp.team === bridge.arenaTeam) continue;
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

      // Map 3 East Road Blocking Tree prevents passing toward Map 4 until cut with Woodcutter's Axe!
      if (this.descriptor.key === 'pehla3' && save.axeQuest !== 'completed') {
        const inMap3EastRoad = this.player.y >= 20 * 32 && this.player.y <= 26.5 * 32;
        if (inMap3EastRoad && this.player.x >= (MAP3_BLOCK_TREE_X - 1.2) * 32) {
          this.player.x = (MAP3_BLOCK_TREE_X - 1.8) * 32;
          this.player.setVelocity(0, 0);
          this.openBlockingTreeDialogue();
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

    // Auto-start Lv.10 Beefy fight the moment the player walks close to it in front of the Forest Maze Grave!
    if (
      this.descriptor.key === 'pehla2' &&
      this.honeyBossObjects.length > 0 &&
      time >= this.battleCooldownUntil &&
      time >= this.blockCooldownUntil &&
      save.collection.length > 0 &&
      (save.honeyQuest === 'accepted' || save.honeyQuest === 'talked_anya')
    ) {
      const bx = BEEFY_TILE.x * 32;
      const by = BEEFY_TILE.y * 32;
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, bx, by);
      if (d <= 56 && this.hasAliveTeamMember(save)) {
        this.battleCooldownUntil = time + 5000;
        this.blockCooldownUntil = time + 5000;
        this.player.setVelocity(0, 0);
        soundFx.playAmbush(true);
        this.cameras.main.flash(220, 255, 255, 255, false);
        bridge.onStartBattle({
          kind: 'trainer',
          mapKey: 'pehla2',
          trainerId: 'quest_honey_beefy',
          opponentName: 'Wild Beefy',
          opponentTitle: 'Forest Honey Guardian',
          introLine: 'A fierce Lv.10 Beefy guarding the old forest grave attacks immediately to protect its Wild Honey!',
          enemies: [{ speciesId: 'beefy', level: 10 }],
          rewardCoins: 180,
          rewardPlayerXp: 95,
          canRun: true,
          canCapture: false,
        });
        return;
      }
    }

    // Clean up Lv.10 Honey Boss visuals immediately once defeated!
    if (
      this.descriptor.key === 'pehla2' &&
      this.honeyBossObjects.length > 0 &&
      (save.honeyQuest === 'got_honey' ||
        save.honeyQuest === 'completed' ||
        save.defeatedTrainers.includes('quest_honey_beefy') ||
        SESSION_DEFEATED_TRAINERS.has('quest_honey_beefy'))
    ) {
      for (const obj of this.honeyBossObjects) obj.destroy();
      this.honeyBossObjects = [];
      this.interactables = this.interactables.filter((i) => i.id !== 'quest_honey_beefy_spot');
    }

    // Map 4 Brother Leo: Clear 3 surrounding Ritmons immediately once defeated + smooth escort follow back to Sam!
    if (this.descriptor.key === 'pehla4') {
      const ambushDone =
        save.mountainBrotherQuest === 'escorting' ||
        save.mountainBrotherQuest === 'completed' ||
        save.defeatedTrainers.includes('quest_map4_brothers_ambush') ||
        SESSION_DEFEATED_TRAINERS.has('quest_map4_brothers_ambush');

      if (ambushDone && this.leoSurroundMonsters.length > 0) {
        for (const obj of this.leoSurroundMonsters) obj.destroy();
        this.leoSurroundMonsters = [];
        this.leoPip?.setText('Follow').setColor('#86efac');
      }

      if (save.mountainBrotherQuest === 'escorting' && this.leoSprite) {
        const lastPt = this.leoFollowTrail[this.leoFollowTrail.length - 1];
        if (!lastPt || Phaser.Math.Distance.Between(lastPt.x, lastPt.y, this.player.x, this.player.y) >= 10) {
          this.leoFollowTrail.push({ x: this.player.x, y: this.player.y });
          if (this.leoFollowTrail.length > 24) this.leoFollowTrail.shift();
        }
        const targetPt =
          this.leoFollowTrail.length >= 4
            ? this.leoFollowTrail[this.leoFollowTrail.length - 4]
            : this.leoFollowTrail[0];
        if (targetPt) {
          const lx = Phaser.Math.Linear(this.leoSprite.x, targetPt.x, 0.16);
          const ly = Phaser.Math.Linear(this.leoSprite.y, targetPt.y, 0.16);
          this.leoSprite.setPosition(lx, ly);
          this.leoShadow?.setPosition(lx, ly + 13);
          this.leoLabel?.setPosition(lx, ly - 23);
          this.leoPip?.setPosition(lx, ly - 36);
          const leoInt = this.interactables.find((i) => i.id === 'quest_brother_leo');
          if (leoInt) {
            leoInt.x = lx;
            leoInt.y = ly;
          }
        }
        const distToSam = Phaser.Math.Distance.Between(
          this.player.x,
          this.player.y,
          BROTHER_SAM_TILE.x * 32 + 16,
          BROTHER_SAM_TILE.y * 32 + 16
        );
        if (distToSam <= 76) {
          this.completeBrotherRescue();
          return;
        }
      }
    }

    // Clean up Map 4 Cave Ghost immediately once defeated!
    if (
      this.descriptor.key === 'pehla4_hiddencave' &&
      this.caveGhostObjects.length > 0 &&
      (save.ropeQuest === 'completed' ||
        save.defeatedTrainers.includes('quest_map4_cave_ghost') ||
        SESSION_DEFEATED_TRAINERS.has('quest_map4_cave_ghost'))
    ) {
      for (const obj of this.caveGhostObjects) obj.destroy();
      this.caveGhostObjects = [];
      this.interactables = this.interactables.filter((i) => i.id !== 'quest_map4_cave_ghost_spot');
    }

    // Map 6 Lost Ghost Boss cleanup & live spawn of Following Ghosty!
    if (
      this.descriptor.key === 'pehla6' &&
      this.map6GhostBossObjects.length > 0 &&
      (save.ghostEscortQuest === 'escorting' ||
        save.ghostEscortQuest === 'completed' ||
        save.defeatedTrainers.includes('quest_map6_lost_ghost') ||
        SESSION_DEFEATED_TRAINERS.has('quest_map6_lost_ghost'))
    ) {
      for (const obj of this.map6GhostBossObjects) obj.destroy();
      this.map6GhostBossObjects = [];
      this.interactables = this.interactables.filter((i) => i.id !== 'quest_map6_lost_ghost_spot');
      if (save.ghostEscortQuest === 'escorting' && !this.ghostFollowerSprite) {
        this.spawnGhostFollower(this.player.x - 24, this.player.y + 6);
      }
    }

    // Lost Ghosty smooth escort trail across Map 6 & Map 7 (+ auto-reunion with Master Vance at Map 7 South Gate!)
    if ((this.descriptor.key === 'pehla6' || this.descriptor.key === 'pehla7') && save.ghostEscortQuest === 'escorting') {
      if (!this.ghostFollowerSprite) {
        this.spawnGhostFollower(this.player.x - 24, this.player.y + 6);
      }
      if (this.ghostFollowerSprite) {
        const lastPt = this.ghostFollowTrail[this.ghostFollowTrail.length - 1];
        if (!lastPt || Phaser.Math.Distance.Between(lastPt.x, lastPt.y, this.player.x, this.player.y) >= 10) {
          this.ghostFollowTrail.push({ x: this.player.x, y: this.player.y });
          if (this.ghostFollowTrail.length > 24) this.ghostFollowTrail.shift();
        }
        const targetPt =
          this.ghostFollowTrail.length >= 4
            ? this.ghostFollowTrail[this.ghostFollowTrail.length - 4]
            : this.ghostFollowTrail[0];
        if (targetPt) {
          const bob = Math.sin(time * 0.008) * 3.5;
          const gx = Phaser.Math.Linear(this.ghostFollowerSprite.x, targetPt.x, 0.16);
          const gy = Phaser.Math.Linear(this.ghostFollowerSprite.y, targetPt.y, 0.16);
          this.ghostFollowerSprite.setPosition(gx, gy + bob * 0.25);
          this.ghostFollowerAura?.setPosition(gx, gy + 4);
          this.ghostFollowerLabel?.setPosition(gx, gy - 26);
        }
      }
      if (this.descriptor.key === 'pehla7') {
        const distToMaster = Phaser.Math.Distance.Between(
          this.player.x,
          this.player.y,
          MAP7_MASTER_VANCE_TILE.x * 32 + 16,
          MAP7_MASTER_VANCE_TILE.y * 32 + 16
        );
        if (distToMaster <= 82) {
          this.completeGhostReunion();
          return;
        }
      }
    }

    // Map 5 Little Boy Toby smooth escort trail into the jungle + celebration when a Jungle Ritmon is caught!
    if (this.descriptor.key === 'pehla5' && (save.jungleBoyQuest === 'following' || save.jungleBoyQuest === 'caught') && this.boySprite) {
      const lastPt = this.boyFollowTrail[this.boyFollowTrail.length - 1];
      if (!lastPt || Phaser.Math.Distance.Between(lastPt.x, lastPt.y, this.player.x, this.player.y) >= 10) {
        this.boyFollowTrail.push({ x: this.player.x, y: this.player.y });
        if (this.boyFollowTrail.length > 24) this.boyFollowTrail.shift();
      }
      const targetPt =
        this.boyFollowTrail.length >= 4
          ? this.boyFollowTrail[this.boyFollowTrail.length - 4]
          : this.boyFollowTrail[0];
      if (targetPt) {
        const bx = Phaser.Math.Linear(this.boySprite.x, targetPt.x, 0.16);
        const by = Phaser.Math.Linear(this.boySprite.y - 15, targetPt.y, 0.16);
        this.boySprite.setPosition(bx, by + 15);
        this.boyShadow?.setPosition(bx, by + 13);
        this.boyLabel?.setPosition(bx, by - 26);
        this.boyPip?.setPosition(bx, by - 39);
        const boyInt = this.interactables.find((i) => i.id === 'quest_map5_jungle_boy');
        if (boyInt) {
          boyInt.x = bx;
          boyInt.y = by;
          boyInt.label = save.jungleBoyQuest === 'caught' ? 'Give Ritmon to Little Boy Toby!' : 'Talk to Little Boy Toby';
        }
      }
      if (save.jungleBoyQuest === 'caught' && !this.boyCaughtPromptShown) {
        this.boyCaughtPromptShown = true;
        this.boyPip?.setText('🎉 GIVE!').setColor('#fde047');
        this.openJungleBoyDialogue();
        return;
      }
    }

    // Crownvale Royal Castle Floor 2 (pehla4_5_kingdom_f2):
    // 1) Auto-trigger Void Boss LOUD ROAR + Boss Battle when approaching in Throne Room
    // 2) Auto-respawn Void Boss after defeat to reveal Queen & Princess hidden by Royal Bed + 3 Guardians
    // 3) Auto-trigger 3-Guardian Battle when approaching Royal Bed in SW Royal Bedroom
    // 4) Auto-celebrate & move Queen + Princess to King's Throne once 3 Guardians are defeated!
    if (this.descriptor.key === 'pehla4_5_kingdom_f2') {
      this.updateKingdomFloor2State(time, save);
    }

    // Dynamic Pitch-Black Giant Cave Darkness & Torchlight (pehla6, pehla10, pehla11 — NOT small cave!)
    this.updateGiantCaveDarkness(time, Boolean(save.hasTorch));

    // 2. Real Map Tall Grass Swaying & Rustling + Wild Ritmon Ambush!
    // NOTE: While the Lost Ghost Ritmon is following behind you (ghostEscortQuest === 'escorting'), NO wild Ritmons attack!
    const movedDist = Phaser.Math.Distance.Between(this.prevPlayerX, this.prevPlayerY, this.player.x, this.player.y);
    this.prevPlayerX = this.player.x;
    this.prevPlayerY = this.player.y;

    if (movedDist > 0.5 && this.isWildGrassAt(this.player.x, this.player.y)) {
      const curTileKey = `${Math.floor(this.player.x / 32)},${Math.floor((this.player.y + 10) / 32)}`;
      if (curTileKey !== this.lastGrassTileKey || time - this.lastRustleAt >= (isRunning ? 130 : 185)) {
        this.lastGrassTileKey = curTileKey;
        this.lastRustleAt = time;
        this.spawnGrassRustle(this.player.x, this.player.y);
      }

      if (time >= this.battleCooldownUntil && save.collection.length > 0 && save.ghostEscortQuest !== 'escorting') {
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

    // Any River, Pond, or Small Lake Fishing Rod Prompt (when player owns the Fishing Rod!)
    this.nearbyWaterTarget = null;
    if (!closest && !this.descriptor.isInterior && !this.descriptor.key.startsWith('arena_') && this.hasFishingRod(save)) {
      const waterPt = this.findAdjacentWaterTarget();
      if (waterPt) {
        this.nearbyWaterTarget = waterPt;
        closest = {
          id: 'cast_fishing_rod',
          label: '🎣 Cast Fishing Rod (A / E)',
          kind: 'fish_water',
          title: 'Cast Fishing Rod',
          body: '',
        };
      }
    }

    const prevId = this.nearby?.id ?? null;
    this.nearby = closest;
    if (this.highlightRing) {
      if (closest && this.nearbyPvpPlayer) {
        this.highlightRing.setPosition(this.nearbyPvpPlayer.x, this.nearbyPvpPlayer.y);
        this.highlightRing.setVisible(true);
      } else if (closest && closest.kind === 'fish_water' && this.nearbyWaterTarget) {
        this.highlightRing.setPosition(this.nearbyWaterTarget.x, this.nearbyWaterTarget.y);
        this.highlightRing.setVisible(true);
      } else if (closest && 'x' in closest && 'y' in closest) {
        this.highlightRing.setPosition((closest as WorldInteractable).x, (closest as WorldInteractable).y);
        this.highlightRing.setVisible(true);
      } else {
        this.highlightRing.setVisible(false);
      }
    }

    if (prevId !== (closest?.id ?? null) || time - this.lastHudPush > 320) {
      this.lastHudPush = time;
      this.pushHudState(isRunning);
    }
    if (time - this.lastSavePush > 10_000) {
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

  /** Checks whether a world coordinate is clear of all map trees, houses, rocks & solid walls. */
  private isPartnerPointClear(x: number, y: number, pad = 11): boolean {
    if (x < 20 || y < 20 || x > this.mapWorldW - 20 || y > this.mapWorldH - 20) return false;
    for (const r of this.solidRects) {
      if (x + pad > r.x && x - pad < r.x + r.w && y + pad > r.y && y - pad < r.y + r.h) {
        return false;
      }
    }
    return true;
  }

  /**
   * Keeps ALL 3 active team Ritmons playfully wandering around the player (NOT a rigid straight line!)
   * while moving energetically alongside you whenever you walk — and checking map solid collisions
   * + player breadcrumb fallback so NONE ever clip through trees, walls, rocks, or houses!
   */
  private updatePartnerFollower(time: number, delta: number, save: PlayerSave): void {
    if (!this.player || this.sceneShutdown) return;

    const teamSpecies: (string | null)[] = [0, 1, 2].map((slotIdx) => {
      const id = save.activeTeamIds[slotIdx];
      if (!id) return null;
      return save.collection.find((c) => c.instanceId === id)?.speciesId ?? null;
    });

    const hideAll = Boolean(save.partnerHidden || this.getBridge().isSpectator);
    const pBody = this.player.body as Phaser.Physics.Arcade.Body | null;
    const playerIsMoving = Boolean(pBody && Math.hypot(pBody.velocity.x, pBody.velocity.y) > 8);

    // Record player's collision-free walked positions every 4px (used as safe fallback around trees/corners!)
    const last = this.partnerTrail[this.partnerTrail.length - 1];
    if (!last || Phaser.Math.Distance.Between(last.x, last.y, this.player.x, this.player.y) >= 4) {
      this.partnerTrail.push({ x: this.player.x, y: this.player.y });
      if (this.partnerTrail.length > 120) this.partnerTrail.shift();
    }

    const baseAngles = [2.35, -2.35, 3.05]; // playful spread: left-back, right-back, behind
    const slotFallbackDists = [28, 52, 74];
    let queuedLazyLoad = false;

    const pickTrailFallback = (desiredDist: number): { x: number; y: number } => {
      let accum = 0;
      for (let i = this.partnerTrail.length - 1; i > 0; i--) {
        const a = this.partnerTrail[i];
        const b = this.partnerTrail[i - 1];
        const seg = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
        if (accum + seg >= desiredDist) {
          const frac = seg > 0.01 ? (desiredDist - accum) / seg : 0;
          return { x: Phaser.Math.Linear(a.x, b.x, frac), y: Phaser.Math.Linear(a.y, b.y, frac) };
        }
        accum += seg;
      }
      return { x: this.player!.x, y: this.player!.y + 18 };
    };

    // Heading angle of player so scattered companions naturally flank behind/beside movement
    const headingAngle =
      this.facing === 'right' ? 0 : this.facing === 'left' ? Math.PI : this.facing === 'down' ? Math.PI / 2 : -Math.PI / 2;

    for (let slot = 0; slot < 3; slot++) {
      const f = this.partnerFollowers[slot];
      const speciesId = hideAll ? null : teamSpecies[slot];

      if (!speciesId) {
        if (f.sprite) f.sprite.setVisible(false);
        if (f.shadow) f.shadow.setVisible(false);
        continue;
      }

      const walkKey = `walk_${speciesId}`;
      const hasWalkSheet = this.textures.exists(walkKey);
      const owKey = `ow_${speciesId}`;

      if (!hasWalkSheet && !this.textures.exists(owKey)) {
        if (!this.partnerLoadingIds.has(speciesId)) {
          this.partnerLoadingIds.add(speciesId);
          const sp = this.getBridge().ritmons.find((r) => r.id === speciesId);
          if (sp) {
            const url = `/${sp.overworldSprite.replace(/^public\//, '')}`;
            this.load.image(owKey, url);
            queuedLazyLoad = true;
          }
        }
        continue;
      }

      const texToUse = hasWalkSheet ? walkKey : owKey;
      const isFlying = FLYING_RITMON_IDS.has(speciesId);
      const trailFallback = pickTrailFallback(slotFallbackDists[slot]);

      if (!f.sprite || f.speciesId !== speciesId) {
        f.sprite?.destroy();
        f.shadow?.destroy();
        f.speciesId = speciesId;
        f.wanderAngle = baseAngles[slot] + (Math.random() - 0.5) * 0.6;
        f.wanderRadius = 28 + slot * 11 + Math.random() * 10;
        f.retargetAt = time + 1200 + slot * 700;
        f.shadow = this.add
          .image(trailFallback.x, trailFallback.y + 14, 'char_shadow')
          .setScale(isFlying ? 0.56 : 0.66, isFlying ? 0.52 : 0.62)
          .setDepth(5.15);
        const scale = hasWalkSheet ? 0.56 : this.owScale(owKey, 34);
        f.sprite = this.add.sprite(trailFallback.x, trailFallback.y, texToUse, 0).setScale(scale).setDepth(5.75 - slot * 0.04);
        if (hasWalkSheet && this.anims.exists(`idle_${speciesId}_down`)) {
          f.sprite.play(`idle_${speciesId}_down`);
        }
      }

      f.sprite.setVisible(true);
      f.shadow?.setVisible(true);

      const curX = f.shadow ? f.shadow.x : f.sprite.x;
      const curY = f.shadow ? f.shadow.y - 13 : f.sprite.y;

      // Periodically pick a fresh playful random offset around the player!
      if (time >= f.retargetAt) {
        if (playerIsMoving) {
          // Scattered natural pack flanking around & behind player (NOT a rigid line!)
          const sector = baseAngles[slot] + (Math.random() - 0.5) * 1.15;
          f.wanderAngle = headingAngle + sector;
          f.wanderRadius = 28 + slot * 9 + Math.random() * 16;
          f.retargetAt = time + 1300 + Math.random() * 1400;
          f.idlePauseUntil = 0;
        } else {
          // When player pauses: Ritmons playfully explore nearby or briefly rest!
          f.wanderAngle = Math.random() * Math.PI * 2;
          f.wanderRadius = 26 + Math.random() * 34;
          f.retargetAt = time + 2200 + Math.random() * 2400;
          f.idlePauseUntil = Math.random() < 0.35 ? time + 900 + Math.random() * 800 : 0;
        }
      }

      // Compute desired organic destination around player
      const candX = this.player.x + Math.cos(f.wanderAngle) * f.wanderRadius;
      const candY = this.player.y + Math.sin(f.wanderAngle) * f.wanderRadius;
      const distToPlayer = Phaser.Math.Distance.Between(curX, curY, this.player.x, this.player.y);

      let targetX = candX;
      let targetY = candY;

      // Keep partners safely away from trees/walls/houses AND smoothly path around tight corners!
      const candMidX = (curX + candX) * 0.5;
      const candMidY = (curY + candY) * 0.5;
      if (
        distToPlayer > 98 ||
        !this.isPartnerPointClear(candX, candY, 12) ||
        !this.isPartnerPointClear(candMidX, candMidY, 10)
      ) {
        targetX = trailFallback.x;
        targetY = trailFallback.y;
      }

      // Gentle separation so the 3 companions don't stack on the exact same pixel
      for (let otherIdx = 0; otherIdx < slot; otherIdx++) {
        const o = this.partnerFollowers[otherIdx];
        if (!o.shadow || !o.sprite?.visible) continue;
        const ox = o.shadow.x;
        const oy = o.shadow.y - 13;
        const sd = Phaser.Math.Distance.Between(targetX, targetY, ox, oy);
        if (sd < 24 && sd > 0.1) {
          const pushX = ((targetX - ox) / sd) * (24 - sd);
          const pushY = ((targetY - oy) / sd) * (24 - sd);
          if (this.isPartnerPointClear(targetX + pushX, targetY + pushY, 10)) {
            targetX += pushX;
            targetY += pushY;
          }
        }
      }

      const dx = targetX - curX;
      const dy = targetY - curY;
      const dist = Math.hypot(dx, dy);

      const pausedIdle = !playerIsMoving && time < f.idlePauseUntil && dist < 56;
      const baseSpeed = playerIsMoving ? Math.max(0.16, f.speedMult + 0.04) : 0.085;
      const lerpRate = pausedIdle ? 0 : Math.min(1, (delta / 16.67) * baseSpeed);
      let nx = dist > 150 ? trailFallback.x : Phaser.Math.Linear(curX, targetX, lerpRate);
      let ny = dist > 150 ? trailFallback.y : Phaser.Math.Linear(curY, targetY, lerpRate);

      // Final hard safety check: NEVER step inside any solid tree/house collider!
      if (!this.isPartnerPointClear(nx, ny, 9)) {
        nx = Phaser.Math.Linear(curX, trailFallback.x, Math.min(1, (delta / 16.67) * 0.2));
        ny = Phaser.Math.Linear(curY, trailFallback.y, Math.min(1, (delta / 16.67) * 0.2));
      }

      const stepDist = Phaser.Math.Distance.Between(curX, curY, nx, ny);
      const moving = stepDist > 0.45 && dist > 3.2;

      if (moving) {
        f.walkPhase += delta * (playerIsMoving ? 0.016 : 0.011);
        if (Math.abs(dx) > Math.abs(dy)) {
          f.facing = dx >= 0 ? 'right' : 'left';
        } else {
          f.facing = dy >= 0 ? 'down' : 'up';
        }
      }

      f.shadow?.setPosition(nx, ny + 14);
      if (isFlying) {
        const phaseOff = slot * 1.4;
        const flyLift = -10 + Math.sin(time * 0.0078 + phaseOff) * 4.5;
        f.sprite.setPosition(nx, ny + flyLift);
        f.sprite.setAngle(
          moving
            ? f.facing === 'right'
              ? 8
              : f.facing === 'left'
                ? -8
                : 0
            : Math.sin(time * 0.0055 + phaseOff) * 4
        );
        if (f.shadow) {
          const sPulse = 0.52 + Math.sin(time * 0.0078 + phaseOff) * 0.09;
          f.shadow.setScale(sPulse, sPulse * 0.9);
        }
      } else {
        // Lively crisp walk hop + squash/stretch for static sprites so EVERY Ritmon looks alive walking!
        const baseScale = hasWalkSheet ? 0.56 : this.owScale(owKey, 34);
        const stepSine = Math.sin(f.walkPhase);
        const stepBob = !hasWalkSheet && moving ? Math.abs(stepSine) * -6.5 : 0;
        f.sprite.setPosition(nx, ny + stepBob);
        f.sprite.setAngle(!hasWalkSheet && moving ? stepSine * 7.5 : 0);
        if (!hasWalkSheet) {
          const squashY = moving ? 1 + Math.abs(stepSine) * 0.09 - 0.03 : 1 + Math.sin(time * 0.004 + slot) * 0.025;
          const squashX = moving ? 1 - Math.abs(stepSine) * 0.05 : 1;
          f.sprite.setScale(baseScale * squashX, baseScale * squashY);
        }
        if (f.shadow) {
          const sh = moving ? 0.64 - Math.abs(stepSine) * 0.1 : 0.66;
          f.shadow.setScale(sh, sh * 0.92);
        }
      }

      f.sprite.setDepth(ny > this.player.y ? 6.15 - slot * 0.03 : 5.78 - slot * 0.03);

      if (hasWalkSheet) {
        const animKey = moving ? `walk_${speciesId}_${f.facing}` : `idle_${speciesId}_${f.facing}`;
        if (this.anims.exists(animKey) && f.sprite.anims.currentAnim?.key !== animKey) {
          f.sprite.play(animKey, true);
        }
      } else {
        if (f.facing === 'left') f.sprite.setFlipX(true);
        else if (f.facing === 'right') f.sprite.setFlipX(false);
      }
    }

    if (queuedLazyLoad && !this.load.isLoading()) {
      this.load.once(Phaser.Loader.Events.COMPLETE, () => {
        this.partnerLoadingIds.clear();
      });
      this.load.start();
    }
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
        const shadow = this.add.image(p.x, p.y + 16, 'char_shadow').setScale(0.76, 0.72).setDepth(5.2);
        const sprite = this.add.sprite(p.x, p.y, safeOutfit, 0).setScale(this.charScale(safeOutfit)).setDepth(6.2);
        const label = this.add
          .text(p.x, p.y - 29, `● ${p.displayName} Lv.${p.level}`, {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#86efac',
            backgroundColor: 'rgba(9,14,26,0.86)',
            padding: { x: 5, y: 2 },
            stroke: '#000000',
            strokeThickness: 2,
          })
          .setOrigin(0.5)
          .setDepth(17);
        entry = { sprite, shadow, label, outfitId: safeOutfit };
        this.remoteSprites.set(p.userId, entry);
      }

      if (entry.outfitId !== safeOutfit) {
        entry.outfitId = safeOutfit;
        entry.sprite.setTexture(safeOutfit);
        entry.sprite.setScale(this.charScale(safeOutfit));
      }

      const nx = Phaser.Math.Linear(entry.sprite.x, p.x, 0.28);
      const ny = Phaser.Math.Linear(entry.sprite.y, p.y, 0.28);
      entry.sprite.setPosition(nx, ny);
      entry.shadow.setPosition(nx, ny + 15);
      const teamPrefix = p.team ? `[${p.team}] ` : '● ';
      const tagColor = p.team === 'A' ? '#38bdf8' : p.team === 'B' ? '#fb7185' : '#86efac';
      entry.label.setPosition(nx, ny - 29);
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

  /** Renders floating RPG speech bubbles right above players' heads for ~6 seconds after chatting! */
  private syncChatBubbles(): void {
    const bridge = this.getBridge();
    const bubbles = bridge.getChatBubbles?.();
    if (!bubbles || !this.player) return;

    const now = Date.now();
    const activeIds = new Set<string>();

    // Collect positions of local player + all visible remote players on this map
    const targets: { userId: string; x: number; y: number }[] = [
      { userId: bridge.myUserId, x: this.player.x, y: this.player.y },
    ];
    for (const [uid, entry] of this.remoteSprites.entries()) {
      targets.push({ userId: uid, x: entry.sprite.x, y: entry.sprite.y });
    }

    for (const t of targets) {
      const msg = bubbles[t.userId];
      if (!msg || msg.expiresAt <= now) continue;
      activeIds.add(t.userId);

      let existing = this.speechBubbles.get(t.userId);
      if (!existing || existing.text !== msg.text || Math.abs(existing.expiresAt - msg.expiresAt) > 1500) {
        if (existing) existing.container.destroy();

        const txt = this.add
          .text(0, 0, msg.text, {
            fontFamily: 'Segoe UI, sans-serif',
            fontSize: '10px',
            fontStyle: 'bold',
            color: '#0f172a',
            align: 'center',
            wordWrap: { width: 138, useAdvancedWrap: true },
          })
          .setOrigin(0.5);

        const padX = 7;
        const padY = 4;
        const bw = Math.max(30, txt.width + padX * 2);
        const bh = Math.max(18, txt.height + padY * 2);
        const borderCol = msg.channel === 'server' ? 0x22c55e : 0xfacc15;

        const bg = this.add.graphics();
        // Rounded speech box + pointer tail aiming down at player's head
        bg.fillStyle(0xf8fafc, 0.96);
        bg.lineStyle(2, borderCol, 1);
        bg.fillRoundedRect(-bw / 2, -bh, bw, bh, 7);
        bg.strokeRoundedRect(-bw / 2, -bh, bw, bh, 7);
        bg.fillStyle(0xf8fafc, 0.96);
        bg.fillTriangle(-5, -1, 5, -1, 0, 6);
        bg.lineStyle(1.5, borderCol, 1);
        bg.lineBetween(-5, 0, 0, 6);
        bg.lineBetween(5, 0, 0, 6);

        txt.setPosition(0, -bh / 2);

        const container = this.add.container(t.x, t.y - 36, [bg, txt]).setDepth(21);
        container.setScale(0.65);
        this.tweens.add({
          targets: container,
          scale: 1,
          duration: 140,
          ease: 'Back.easeOut',
        });

        existing = { container, bubbleId: msg.id, text: msg.text, expiresAt: msg.expiresAt };
        this.speechBubbles.set(t.userId, existing);
      }

      // Smoothly track right above player's name label as they walk, and gently fade out in final 550ms!
      existing.container.setPosition(t.x, t.y - 42);
      const remaining = msg.expiresAt - now;
      existing.container.setAlpha(remaining < 550 ? Math.max(0, remaining / 550) : 1);
    }

    for (const [uid, entry] of this.speechBubbles.entries()) {
      if (!activeIds.has(uid)) {
        entry.container.destroy();
        this.speechBubbles.delete(uid);
      }
    }
  }

  // ============================================================================
  // CROWNVALE ROYAL CASTLE FLOOR 2 (pehla4_5_kingdom_f2) — KING, WAR LORD,
  // VOID RITMON BOSS ROAR & RESPAWN REVEAL, AND 3 BEDROOM GUARDIANS RESCUE QUEST
  // ============================================================================
  private setupKingdomFloor2Actors(
    colliders: Phaser.Physics.Arcade.StaticGroup,
    save: PlayerSave
  ): void {
    const q = save.kingdomBossQuest;

    // 1. WAR LORD — Commander of the Army (SE War Strategy Room, x=38, y=24)
    const wx = 38 * 32 + 16;
    const wy = 24 * 32 + 16;
    const warTex = this.textures.exists('npc_warlord') ? 'npc_warlord' : 'npc_blacksmith';
    this.add.ellipse(wx, wy + 15, 28, 10, 0x000000, 0.42).setDepth(4);
    const warHit = this.add.rectangle(wx, wy + 8, 22, 16);
    warHit.setVisible(false);
    this.physics.add.existing(warHit, true);
    colliders.add(warHit);
    const warSpr = this.add.image(wx, wy + 18, warTex).setOrigin(0.5, 1).setScale(0.95).setDepth(5.5);
    this.tweens.add({ targets: warSpr, scaleY: 0.99, duration: 920, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.add
      .text(wx, wy - 44, '⚔ War Lord', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#fca5a5',
        backgroundColor: '#450a0a',
        padding: { x: 4, y: 1 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(16);
    this.interactables.push({
      id: 'kingdom_f2_warlord',
      label: 'Talk to War Lord (Army Commander)',
      kind: 'quest_warlord',
      title: 'War Lord · Commander of the Army',
      portrait: '/sprites/npcs/npc_warlord.png',
      body: '',
      x: wx,
      y: wy,
      radius: 76,
    });

    // 2. COURT MAGE (NE Royal Mage Study, x=41, y=6)
    const mx = 41 * 32 + 16;
    const my = 6 * 32 + 16;
    const mageTex = this.textures.exists('npc_royal_mage') ? 'npc_royal_mage' : 'npc_mystic';
    this.spawnNpc(
      colliders,
      'kingdom_f2_mage',
      'Court Mage',
      'Court Mage Valen · Royal Observatory',
      mageTex,
      mx,
      my,
      'Court Mage Valen: The Void Ritmon commands dark abyssal energy AND summoned three Elemental Guardians — Earth, Fire, and Water! Bring strong counters and Heal Bottles!',
      'npc'
    );

    // 3. KING ALDRIC — Seated proudly on his Golden Royal Throne (x=24.5, y=5.55)
    //    OR if quest === 'not_started', starts at Throne Archway and walks down crimson carpet to greet player!
    const throneX = 24.5 * 32;
    const throneY = 5.65 * 32;
    const startWalking = q === 'not_started';
    const kingX = throneX;
    const kingY = startWalking ? 21.8 * 32 : throneY;
    const kingTex = startWalking
      ? this.textures.exists('npc_king')
        ? 'npc_king'
        : 'npc_guide'
      : this.textures.exists('npc_king_seated')
        ? 'npc_king_seated'
        : 'npc_king';

    this.kingShadow = this.add.ellipse(kingX, kingY + 8, 28, 10, 0x000000, startWalking ? 0.42 : 0.2).setDepth(6.2);
    this.kingSprite = this.add
      .image(kingX, kingY + 12, kingTex)
      .setOrigin(0.5, 1)
      .setScale(startWalking ? 0.94 : 0.88)
      .setDepth(6.6);
    this.kingLabel = this.add
      .text(kingX, kingY - 46, '👑 King Aldric', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#fde047',
        backgroundColor: '#451a03',
        padding: { x: 5, y: 1 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(16.5);
    this.kingPip = this.add
      .text(
        kingX,
        kingY - 62,
        q === 'completed' ? '👑' : q === 'guardians_defeated' ? '🎉 REWARD!' : '!',
        {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: q === 'guardians_defeated' ? '#4ade80' : '#facc15',
          stroke: '#090e1a',
          strokeThickness: 3,
        }
      )
      .setOrigin(0.5)
      .setDepth(16.6);
    this.tweens.add({ targets: this.kingPip, y: this.kingPip.y - 5, duration: 640, yoyo: true, repeat: -1 });

    this.interactables.push({
      id: 'kingdom_f2_king',
      label: q === 'guardians_defeated' ? '👑 Report Rescue to King Aldric!' : 'Talk to King Aldric',
      kind: 'quest_king',
      title: 'King Aldric · Ruler of Crownvale',
      portrait: '/sprites/npcs/npc_king_seated.png',
      body: '',
      x: throneX,
      y: 7.4 * 32,
      radius: 92,
    });

    // Trigger dramatic walk-down cutscene when entering Floor 2 for the very first time!
    if (startWalking && !this.kingCutsceneTriggered) {
      this.kingCutsceneActive = true;
      this.kingCutsceneTriggered = true;
      this.time.delayedCall(380, () => {
        if (this.sceneShutdown || !this.kingSprite || !this.player) return;
        const targetY = Math.max(23.5 * 32, this.player.y - 52);
        const bobTween = this.tweens.add({
          targets: this.kingSprite,
          scaleY: 1.0,
          duration: 150,
          yoyo: true,
          repeat: -1,
        });
        this.tweens.add({
          targets: { y: this.kingSprite.y },
          y: targetY + 12,
          duration: 1350,
          ease: 'Sine.easeInOut',
          onUpdate: (tw) => {
            const cy = tw.getValue() as number;
            this.kingSprite?.setPosition(kingX, cy);
            this.kingShadow?.setPosition(kingX, cy - 4);
            this.kingLabel?.setPosition(kingX, cy - 58);
            this.kingPip?.setPosition(kingX, cy - 74);
          },
          onComplete: () => {
            bobTween.stop();
            this.kingSprite?.setScale(0.94);
            soundFx.playUiConfirm();
            this.openDialogue({
              title: 'King Aldric · Ruler of Crownvale',
              tag: 'URGENT ROYAL QUEST',
              portrait: '/sprites/npcs/npc_king.png',
              body: 'King Aldric: Brave adventurer! Thank goodness you climbed up to Floor 2! That terrifying Void Ritmon invaded my Throne Room and hid my Queen and Princess!\n\nPlease walk north into the Throne Room and defeat The Void Ritmon so it reveals where my wife and daughter are hidden!',
              actions: [{ id: 'accept_kingdom_boss', label: '⚔ I Will Defeat The Void Ritmon!', variant: 'accept' }],
            });
          },
        });
      });
    }

    // 4. THE VOID RITMON — BOSS RITMON (Center Throne Room, x=24.5, y=12.5)
    if (q === 'not_started' || q === 'king_pleaded') {
      this.spawnVoidBoss(false);
    }

    // 5. IF VOID BOSS DEFEATED: Spawn 3 Elemental Guardians + Captive Queen & Princess at Royal Bed!
    if (q === 'boss_defeated') {
      this.spawnBedGuardiansAndCaptives(save);
    }

    // 6. IF 3 GUARDIANS DEFEATED OR COMPLETED: Queen & Princess reunited beside King Aldric's Throne!
    if (q === 'guardians_defeated' || q === 'completed') {
      this.spawnRoyalFamilyAtThrone();
    }
  }

  private moveKingBackToThrone(): void {
    if (!this.kingSprite) return;
    const throneX = 24.5 * 32;
    const throneY = 5.65 * 32;
    const startY = this.kingSprite.y;
    this.tweens.add({
      targets: { y: startY },
      y: throneY + 12,
      duration: 1400,
      ease: 'Sine.easeInOut',
      onUpdate: (tw) => {
        const cy = tw.getValue() as number;
        this.kingSprite?.setPosition(throneX, cy);
        this.kingShadow?.setPosition(throneX, cy - 4);
        this.kingLabel?.setPosition(throneX, cy - 58);
        this.kingPip?.setPosition(throneX, cy - 74);
      },
      onComplete: () => {
        if (this.sceneShutdown || !this.kingSprite) return;
        if (this.textures.exists('npc_king_seated')) {
          this.kingSprite.setTexture('npc_king_seated').setScale(0.88);
        }
        this.kingShadow?.setAlpha(0.2);
      },
    });
  }

  private spawnVoidBoss(isRespawnReveal: boolean): void {
    this.clearVoidBossObjects();
    const bx = 24.5 * 32;
    const by = 12.2 * 32;

    const outerAura = this.add.circle(bx, by, 44, 0x9333ea, 0.24).setDepth(5.2);
    outerAura.setStrokeStyle(3, 0xe879f9, 0.85);
    this.tweens.add({ targets: outerAura, scale: 1.24, alpha: 0.12, duration: 850, yoyo: true, repeat: -1 });

    const innerAura = this.add.ellipse(bx, by + 26, 62, 18, 0x3b0764, 0.55).setDepth(5.3);

    const tex = this.textures.exists('ow_void_boss') ? 'ow_void_boss' : 'npc_mystic';
    const spr = this.add
      .image(bx, by, tex)
      .setScale(isRespawnReveal ? 0.1 : 1.18)
      .setDepth(6.8);
    if (isRespawnReveal) {
      this.tweens.add({ targets: spr, scale: 1.25, duration: 420, ease: 'Back.easeOut' });
    }
    this.tweens.add({ targets: spr, y: by - 10, duration: 760, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const tag = this.add
      .text(bx, by - 58, '☠ THE VOID RITMON · BOSS', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#f5d0fe',
        backgroundColor: '#3b0764',
        padding: { x: 7, y: 2 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(17);

    this.voidBossSprite = spr;
    this.voidBossObjects = [outerAura, innerAura, spr, tag];

    if (!isRespawnReveal) {
      this.interactables = this.interactables.filter((i) => i.id !== 'kingdom_f2_void_boss');
      this.interactables.push({
        id: 'kingdom_f2_void_boss',
        label: '⚔ Confront THE VOID RITMON (Boss)',
        kind: 'quest_void_boss',
        title: 'THE VOID RITMON · BOSS',
        portrait: '/sprites/ritmons/battle/void_boss.png',
        body: '',
        x: bx,
        y: by,
        radius: 96,
      });
    }
  }

  private clearVoidBossObjects(): void {
    for (const o of this.voidBossObjects) o.destroy();
    this.voidBossObjects = [];
    this.voidBossSprite = undefined;
    this.interactables = this.interactables.filter((i) => i.id !== 'kingdom_f2_void_boss');
  }

  private spawnBedGuardiansAndCaptives(save: PlayerSave): void {
    for (const o of this.bedGuardianObjects) o.destroy();
    this.bedGuardianObjects = [];
    this.interactables = this.interactables.filter((i) => i.id !== 'kingdom_f2_bed_guardians');
    if (save.kingdomBossQuest !== 'boss_defeated') return;

    // Captive Queen & Princess right beside the King's Royal Bed in SW Royal Bedroom Suite!
    const qx = 6.7 * 32;
    const qy = 22.9 * 32;
    const px = 7.9 * 32;
    const py = 23.3 * 32;

    const qSh = this.add.ellipse(qx, qy + 12, 22, 8, 0x000000, 0.35).setDepth(4.5);
    const qSpr = this.add
      .image(qx, qy + 15, this.textures.exists('npc_queen') ? 'npc_queen' : 'npc_innkeeper')
      .setOrigin(0.5, 1)
      .setScale(0.86)
      .setDepth(5.8);
    const pSh = this.add.ellipse(px, py + 12, 18, 7, 0x000000, 0.35).setDepth(4.5);
    const pSpr = this.add
      .image(px, py + 15, this.textures.exists('npc_princess') ? 'npc_princess' : 'npc_little_girl')
      .setOrigin(0.5, 1)
      .setScale(0.82)
      .setDepth(5.8);
    const helpBadge = this.add
      .text((qx + px) / 2, qy - 44, '❗ HELP US!', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#fef08a',
        backgroundColor: '#9f1239',
        padding: { x: 5, y: 2 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(16.8);
    this.tweens.add({ targets: helpBadge, y: qy - 50, duration: 540, yoyo: true, repeat: -1 });
    this.bedGuardianObjects.push(qSh, qSpr, pSh, pSpr, helpBadge);

    // The 3 Elemental Guardian Ritmons guarding the Royal Bed (Earth, Fire, Water)!
    const specs: { key: string; label: string; color: number; bg: string; x: number; y: number }[] = [
      { key: 'ow_guardian_earth', label: '🪨 Earth Guardian', color: 0x22c55e, bg: '#14532d', x: 6.4 * 32, y: 26.2 * 32 },
      { key: 'ow_guardian_fire', label: '🔥 Fire Guardian', color: 0xef4444, bg: '#7f1d1d', x: 8.6 * 32, y: 25.4 * 32 },
      { key: 'ow_guardian_water', label: '🌊 Water Guardian', color: 0x38bdf8, bg: '#0c4a6e', x: 10.6 * 32, y: 26.3 * 32 },
    ];
    for (let i = 0; i < specs.length; i++) {
      const g = specs[i];
      const aura = this.add.circle(g.x, g.y, 26, g.color, 0.24).setDepth(5.2);
      aura.setStrokeStyle(2, g.color, 0.85);
      this.tweens.add({ targets: aura, scale: 1.2, alpha: 0.1, duration: 720 + i * 110, yoyo: true, repeat: -1 });
      const spr = this.add
        .image(g.x, g.y, this.textures.exists(g.key) ? g.key : 'npc_mystic')
        .setScale(0.95)
        .setDepth(6.4);
      this.tweens.add({ targets: spr, y: g.y - 7, duration: 640 + i * 90, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      const lbl = this.add
        .text(g.x, g.y - 38, g.label, {
          fontFamily: 'Segoe UI, sans-serif',
          fontSize: '9px',
          fontStyle: 'bold',
          color: '#f8fafc',
          backgroundColor: g.bg,
          padding: { x: 4, y: 1 },
          stroke: '#000000',
          strokeThickness: 2,
        })
        .setOrigin(0.5)
        .setDepth(16.6);
      this.bedGuardianObjects.push(aura, spr, lbl);
    }

    this.interactables.push({
      id: 'kingdom_f2_bed_guardians',
      label: '⚔ Battle the 3 Elemental Guardians!',
      kind: 'quest_bed_guardians',
      title: '3 Elemental Guardians (Earth · Fire · Water)',
      portrait: '/sprites/ritmons/battle/guardian_fire.png',
      body: '',
      x: 8.5 * 32,
      y: 26.0 * 32,
      radius: 108,
    });
  }

  private spawnRoyalFamilyAtThrone(): void {
    for (const o of this.royalFamilyObjects) o.destroy();
    this.royalFamilyObjects = [];
    this.interactables = this.interactables.filter((i) => i.id !== 'kingdom_f2_royal_family');

    const qx = 22.8 * 32;
    const qy = 6.9 * 32;
    const px = 26.2 * 32;
    const py = 6.9 * 32;

    const qSh = this.add.ellipse(qx, qy + 12, 22, 8, 0x000000, 0.34).setDepth(5.2);
    const qSpr = this.add
      .image(qx, qy + 15, this.textures.exists('npc_queen') ? 'npc_queen' : 'npc_innkeeper')
      .setOrigin(0.5, 1)
      .setScale(0.88)
      .setDepth(6.3);
    const qLbl = this.add
      .text(qx, qy - 44, '👑 Queen Elena', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#fda4af',
        backgroundColor: '#4c0519',
        padding: { x: 4, y: 1 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(16.4);

    const pSh = this.add.ellipse(px, py + 12, 18, 7, 0x000000, 0.34).setDepth(5.2);
    const pSpr = this.add
      .image(px, py + 15, this.textures.exists('npc_princess') ? 'npc_princess' : 'npc_little_girl')
      .setOrigin(0.5, 1)
      .setScale(0.84)
      .setDepth(6.3);
    const pLbl = this.add
      .text(px, py - 42, '🌸 Princess Lily', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#f9a8d4',
        backgroundColor: '#500724',
        padding: { x: 4, y: 1 },
        stroke: '#000000',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(16.4);

    this.royalFamilyObjects.push(qSh, qSpr, qLbl, pSh, pSpr, pLbl);
    this.interactables.push({
      id: 'kingdom_f2_royal_family',
      label: 'Talk to Queen Elena & Princess Lily',
      kind: 'quest_royal_family',
      title: 'Queen Elena & Princess Lily',
      portrait: '/sprites/npcs/npc_queen.png',
      body: '',
      x: 22.8 * 32,
      y: 7.4 * 32,
      radius: 76,
    });
  }

  private updateKingdomFloor2State(time: number, save: PlayerSave): void {
    if (!this.player) return;
    const q = save.kingdomBossQuest;

    // 1. Auto-trigger THE VOID RITMON loud roar + Boss Battle when walking close in the Throne Room!
    if (
      (q === 'king_pleaded' || q === 'not_started') &&
      this.voidBossSprite &&
      !this.voidBossRoaring &&
      !this.kingCutsceneActive &&
      time >= this.battleCooldownUntil &&
      time >= this.blockCooldownUntil &&
      save.collection.length > 0
    ) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.voidBossSprite.x, this.voidBossSprite.y);
      if (d <= 98) {
        this.triggerVoidBossRoarAndBattle();
        return;
      }
    }

    // 2. Right after defeating The Void Ritmon: RESPAWN it in a shadow flash so it reveals the Bed + 3 Guardians!
    if (q === 'boss_defeated' && !this.voidRevealTriggered && this.bedGuardianObjects.length === 0) {
      this.voidRevealTriggered = true;
      this.spawnVoidBoss(true);
      soundFx.playBossRoar();
      this.cameras.main.shake(580, 0.013);
      this.cameras.main.flash(300, 147, 51, 234, false);
      this.time.delayedCall(520, () => {
        if (this.sceneShutdown) return;
        this.openDialogue({
          title: 'THE VOID RITMON · BOSS',
          tag: 'BOSS REVEAL!',
          portrait: '/sprites/ritmons/battle/void_boss.png',
          body: 'The Void Ritmon: GRRRAAAH!! Impossible — how did you defeat my Void form?!\n\nFine! You want the King’s wife and daughter? Look in the ROYAL BEDROOM (Southwest Room) — I hid the Queen and Princess right beside the Royal Bed! My THREE ELEMENTAL GUARDIANS (Earth, Fire, and Water) are guarding the bed. Defeat all three if you dare!',
          actions: [{ id: 'void_boss_vanish_reveal', label: '⚔ Head to the Royal Bed!', variant: 'danger' }],
        });
      });
      return;
    }

    // 3. Auto-trigger 3 Elemental Guardians Battle when walking up to the Royal Bed in the SW Royal Bedroom!
    if (
      q === 'boss_defeated' &&
      this.bedGuardianObjects.length > 0 &&
      !this.bedGuardiansRoaring &&
      time >= this.battleCooldownUntil &&
      time >= this.blockCooldownUntil &&
      save.collection.length > 0
    ) {
      const gx = 8.5 * 32;
      const gy = 26.0 * 32;
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, gx, gy);
      if (d <= 98) {
        this.triggerBedGuardiansRoarAndBattle();
        return;
      }
    }

    // 4. Immediately after defeating the 3 Guardians: clear them, move Queen & Princess to Throne, celebrate!
    if (
      (q === 'guardians_defeated' || q === 'completed') &&
      (this.bedGuardianObjects.length > 0 || (q === 'guardians_defeated' && !this.guardiansRescuedAnnounced))
    ) {
      if (this.bedGuardianObjects.length > 0) {
        for (const o of this.bedGuardianObjects) o.destroy();
        this.bedGuardianObjects = [];
        this.interactables = this.interactables.filter((i) => i.id !== 'kingdom_f2_bed_guardians');
      }
      if (this.royalFamilyObjects.length === 0) {
        this.spawnRoyalFamilyAtThrone();
      }
      this.kingPip?.setText(q === 'completed' ? '👑' : '🎉 REWARD!').setColor('#4ade80');
      const kingInt = this.interactables.find((i) => i.id === 'kingdom_f2_king');
      if (kingInt && q === 'guardians_defeated') {
        kingInt.label = '👑 Report Rescue to King Aldric!';
      }
      if (q === 'guardians_defeated' && !this.guardiansRescuedAnnounced) {
        this.guardiansRescuedAnnounced = true;
        soundFx.playVictory();
        this.openDialogue({
          title: 'Queen Elena & Princess Lily Rescued!',
          tag: 'ROYAL RESCUE',
          portrait: '/sprites/npcs/npc_queen.png',
          body: 'Queen Elena: You defeated all three Elemental Guardians and saved us from the trap! Princess Lily and I are rushing straight back to King Aldric on his Throne!\n\nCome meet us in the Throne Room to claim your Royal Hero Reward!',
          actions: [{ id: 'close', label: '👑 Meet King Aldric at the Throne!', variant: 'gold' }],
        });
      }
    }
  }

  private triggerVoidBossRoarAndBattle(): void {
    const bridge = this.getBridge();
    const save = bridge.getSave();
    if (this.voidBossRoaring) return;
    if (!this.hasAliveTeamMember(save)) {
      this.battleCooldownUntil = this.time.now + 2400;
      this.openDialogue({
        title: 'Team Needs Healing!',
        body: 'All of your active Ritmons have 0 HP! Rest at the Crownvale Royal Inn or use a Heal Bottle before facing The Void Ritmon!',
        tag: 'LOW HP',
        portrait: '/sprites/icons/heal_heart.png',
        actions: [{ id: 'close', label: '✔ Okay', variant: 'gold' }],
      });
      return;
    }

    this.voidBossRoaring = true;
    this.battleCooldownUntil = this.time.now + 6000;
    this.blockCooldownUntil = this.time.now + 6000;
    this.player?.setVelocity(0, 0);

    // LOUD MONSTER ROAR + SCREEN SHAKE + SHOCKWAVE + GIANT ROAR CALLOUT!
    soundFx.playBossRoar();
    this.cameras.main.shake(850, 0.016);
    this.cameras.main.flash(340, 147, 51, 234, false);

    const bx = this.voidBossSprite?.x ?? 24.5 * 32;
    const by = this.voidBossSprite?.y ?? 12.2 * 32;
    if (this.voidBossSprite) {
      this.tweens.add({ targets: this.voidBossSprite, scale: 1.65, duration: 240, yoyo: true, repeat: 1 });
    }
    const wave = this.add.circle(bx, by, 26, 0xc084fc, 0.25).setDepth(17.5);
    wave.setStrokeStyle(4, 0xf0abfc, 0.95);
    this.tweens.add({
      targets: wave,
      scale: 4.5,
      alpha: 0,
      duration: 780,
      ease: 'Cubic.easeOut',
      onComplete: () => wave.destroy(),
    });
    const roarText = this.add
      .text(bx, by - 78, '⚡ GRAAAAOOORRR!! ⚡', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#f5d0fe',
        backgroundColor: '#3b0764',
        padding: { x: 10, y: 4 },
        stroke: '#000000',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(22);
    this.tweens.add({
      targets: roarText,
      y: by - 102,
      scale: 1.18,
      duration: 850,
      ease: 'Back.easeOut',
      onComplete: () => roarText.destroy(),
    });

    this.time.delayedCall(920, () => {
      this.voidBossRoaring = false;
      if (this.sceneShutdown) return;
      bridge.onStartBattle({
        kind: 'trainer',
        mapKey: 'pehla4_5_kingdom_f2',
        trainerId: 'quest_kingdom_void_boss',
        opponentName: 'THE VOID RITMON',
        opponentTitle: 'Boss Ritmon · Throne Invader',
        opponentPortrait: '/sprites/ritmons/battle/void_boss.png',
        introLine: 'THE VOID RITMON lets out a deafening abyssal roar that shakes Crownvale Castle to its core!',
        enemies: [{ speciesId: 'void_boss', level: 16 }],
        rewardCoins: 450,
        rewardPlayerXp: 180,
        canRun: false,
        canCapture: false,
      });
    });
  }

  private triggerBedGuardiansRoarAndBattle(): void {
    const bridge = this.getBridge();
    const save = bridge.getSave();
    if (this.bedGuardiansRoaring) return;
    if (!this.hasAliveTeamMember(save)) {
      this.battleCooldownUntil = this.time.now + 2400;
      this.openDialogue({
        title: 'Team Needs Healing!',
        body: 'Heal your Ritmons first before challenging the Three Elemental Guardians!',
        tag: 'LOW HP',
        portrait: '/sprites/icons/heal_heart.png',
        actions: [{ id: 'close', label: '✔ Okay', variant: 'gold' }],
      });
      return;
    }

    this.bedGuardiansRoaring = true;
    this.battleCooldownUntil = this.time.now + 6000;
    this.blockCooldownUntil = this.time.now + 6000;
    this.player?.setVelocity(0, 0);

    soundFx.playBossRoar();
    this.cameras.main.shake(760, 0.014);
    this.cameras.main.flash(300, 239, 68, 68, false);

    const gx = 8.5 * 32;
    const gy = 25.0 * 32;
    const roarText = this.add
      .text(gx, gy - 58, '🔥 ELEMENTAL GUARDIANS ROAR!! 🌊', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fef08a',
        backgroundColor: '#7f1d1d',
        padding: { x: 9, y: 4 },
        stroke: '#000000',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(22);
    this.tweens.add({
      targets: roarText,
      y: gy - 84,
      scale: 1.12,
      duration: 820,
      ease: 'Back.easeOut',
      onComplete: () => roarText.destroy(),
    });

    this.time.delayedCall(860, () => {
      this.bedGuardiansRoaring = false;
      if (this.sceneShutdown) return;
      bridge.onStartBattle({
        kind: 'trainer',
        mapKey: 'pehla4_5_kingdom_f2',
        trainerId: 'quest_kingdom_bed_guardians',
        opponentName: '3 Elemental Guardians',
        opponentTitle: 'Earth · Fire · Water Sentinels',
        opponentPortrait: '/sprites/ritmons/battle/guardian_fire.png',
        introLine: 'The Void Ritmon’s three Elemental Guardians — Stone Defender, Flame Guardian, and Tide Guardian — block the Royal Bed!',
        enemies: [
          { speciesId: 'guardian_earth', level: 14 },
          { speciesId: 'guardian_fire', level: 15 },
          { speciesId: 'guardian_water', level: 16 },
        ],
        rewardCoins: 650,
        rewardPlayerXp: 260,
        canRun: false,
        canCapture: false,
      });
    });
  }

  private openKingDialogue(): void {
    const save = this.getBridge().getSave();
    const q = save.kingdomBossQuest;
    if (q === 'completed') {
      this.openDialogue({
        title: 'King Aldric · Ruler of Crownvale',
        tag: 'ROYAL THRONE',
        portrait: '/sprites/npcs/npc_king_seated.png',
        body: 'King Aldric: Welcome back, Champion of Crownvale! Thanks to your bravery, Queen Elena, Princess Lily, and the entire kingdom are safe at last!',
        actions: [{ id: 'close', label: '👑 Always at Your Service', variant: 'gold' }],
      });
      return;
    }
    if (q === 'guardians_defeated') {
      this.openDialogue({
        title: 'King Aldric · Ruler of Crownvale',
        tag: 'CLAIM ROYAL REWARD',
        portrait: '/sprites/npcs/npc_king_seated.png',
        body: 'King Aldric: My wife and daughter are safely back by my Throne! You vanquished both The Void Ritmon and all three Elemental Guardians! Accept Crownvale’s highest honor and reward!',
        actions: [{ id: 'complete_kingdom_boss', label: '👑 Claim 1,500 Coins + 400 XP!', variant: 'accept' }],
      });
      return;
    }
    if (q === 'boss_defeated') {
      this.openDialogue({
        title: 'King Aldric · Ruler of Crownvale',
        tag: 'ROYAL BEDROOM TRAP',
        portrait: '/sprites/npcs/npc_king_seated.png',
        body: 'King Aldric: The Void Ritmon confessed they are hidden by the Royal Bed in the Southwest Bedroom Suite! Hurry — defeat the three Elemental Guardians (Earth, Fire, and Water) and bring my Queen and Princess home!',
        actions: [{ id: 'close', label: '⚔ On My Way!', variant: 'gold' }],
      });
      return;
    }
    this.openDialogue({
      title: 'King Aldric · Ruler of Crownvale',
      tag: 'ROYAL QUEST',
      portrait: '/sprites/npcs/npc_king_seated.png',
      body: 'King Aldric: Please, brave trainer! Confront The Void Ritmon right here in the Throne Room and force it to reveal where my Queen and Princess are hidden!',
      actions: [{ id: 'close', label: '⚔ I Will Defeat It!', variant: 'gold' }],
    });
  }

  private openWarlordDialogue(): void {
    const save = this.getBridge().getSave();
    const q = save.kingdomBossQuest;
    const body =
      q === 'completed'
        ? 'War Lord: Hahaha! Magnificent battle skill, warrior! Even my entire Kingdom Army could not break The Void Ritmon, yet you crushed it and all three Elemental Guardians! Crownvale salutes you!'
        : q === 'boss_defeated'
          ? 'War Lord: You beat The Void Ritmon?! Incredible! Now charge into the Southwest Royal Bedroom and smash its three Elemental Guardians — Earth, Fire, and Water!'
          : 'War Lord: Stand sharp, trainer! I am the Commander of Crownvale’s Army. That Void Ritmon shattered my vanguard with one deafening roar! Approach it in the Throne Room with a fully healed team!';
    this.openDialogue({
      title: 'War Lord · Commander of the Army',
      tag: 'WAR STRATEGY ROOM',
      portrait: '/sprites/npcs/npc_warlord.png',
      body,
      actions: [{ id: 'close', label: '⚔ Understood, General!', variant: 'gold' }],
    });
  }

  private openRoyalFamilyDialogue(): void {
    this.openDialogue({
      title: 'Queen Elena & Princess Lily',
      tag: 'ROYAL FAMILY',
      portrait: '/sprites/npcs/npc_queen.png',
      body: 'Queen Elena: Thank you from the bottom of our hearts for rescuing us from those terrifying Elemental Guardians!\nPrincess Lily: You and your Ritmons are the strongest heroes in the whole world!',
      actions: [{ id: 'close', label: '♥ Stay Safe!', variant: 'gold' }],
    });
  }
}
