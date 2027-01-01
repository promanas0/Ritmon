export type AppScreen =
  | 'loading'
  | 'auth'
  | 'lobby'
  | 'characters'
  | 'ritmons'
  | 'battle_rooms'
  | 'friends'
  | 'settings'
  | 'world';

export type Direction = 'down' | 'left' | 'right' | 'up';

export interface AuthUser {
  id: string;
  username: string;
  playerCode: string;
  isAdmin?: boolean;
}

export interface CharacterOutfit {
  id: string;
  name: string;
  color: string;
  accentHex: string;
  tagline: string;
  role: string;
  spriteSheet: string;
  portrait: string;
  fullArt: string;
}

export interface RitmonStats {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

export interface MoveDef {
  id: string;
  name: string;
  type: string;
  category: 'physical' | 'special' | 'status';
  power: number;
  accuracy: number;
  pp: number;
  priority?: number;
  vfx: string;
  animation: string;
  status?: { effect: string; chance: number };
  desc: string;
}

export interface VfxSheetMeta {
  path: string;
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  cells: Record<string, { col: number; row: number; sheet?: 1 | 2 | 3 }>;
}

export type TypeChart = Record<string, { strong: string[]; weak: string[] }>;

export type ItemCategory = 'heal' | 'capture' | 'boost' | 'revive' | 'stone' | 'special';

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  rarity?: 'common' | 'rare' | 'epic' | 'legendary';
  price: number;
  shopHidden?: boolean;
  unlockByQuest?: 'ropeQuest';
  healAmount?: number;
  xpAmount?: number;
  catchBonus?: number;
  boostStat?: 'atk' | 'def' | 'spe';
  icon: string;
  color: string;
  description: string;
}

export interface LearnsetEntry {
  level: number;
  moveId: string;
}

export interface RitmonAbility {
  name: string;
  desc: string;
}

export interface RitmonSpecies {
  dex: number;
  id: string;
  name: string;
  stage: 'base' | 'evolved';
  rarity: 'starter' | 'common' | 'uncommon' | 'rare' | 'epic' | 'boss';
  types: string[];
  stats: RitmonStats;
  moves: string[];
  learnset?: LearnsetEntry[];
  title?: string;
  description?: string;
  ability?: RitmonAbility;
  heightCm?: number;
  weightKg?: number;
  upgradeName?: string;
  evolvesTo: string | null;
  evolveLevel: number | null;
  habitats: string[];
  battleSprite: string;
  overworldSprite: string;
}

export interface OwnedRitmon {
  instanceId: string;
  speciesId: string;
  level: number;
  xp: number;
  currentHp: number;
  maxHp: number;
  status?: 'poison' | null;
  learnedMoves?: string[];
  isUpgraded?: boolean;
}

export interface PendingMoveLearn {
  instanceId: string;
  speciesId: string;
  moveId: string;
  levelLearned: number;
}

export interface PendingEvolution {
  instanceId: string;
  fromSpeciesId: string;
  toSpeciesId: string;
  fromName: string;
  toName: string;
  newLevel: number;
}

export interface HudSettings {
  showMinimap: boolean;
  showControlsHint: boolean;
  showCoordinates: boolean;
  compactMode: boolean;
}

export type LostGirlQuestStatus = 'not_started' | 'accepted' | 'escorting' | 'completed';
export type HoneyQuestStatus = 'not_started' | 'accepted' | 'talked_anya' | 'got_honey' | 'completed';
export type ForestHuntQuestStatus = 'not_started' | 'accepted' | 'completed';
export type MountainBrotherQuestStatus = 'not_started' | 'accepted' | 'rescued' | 'escorting' | 'completed';
export type AxeQuestStatus = 'not_started' | 'accepted' | 'got_axe' | 'completed';
export type RopeQuestStatus = 'not_started' | 'accepted' | 'completed';
export type TorchQuestStatus = 'not_started' | 'accepted' | 'completed';
export type GhostEscortQuestStatus = 'not_started' | 'accepted' | 'escorting' | 'completed';
export type FishQuestStatus = 'not_started' | 'accepted' | 'completed';
export type JungleBoyQuestStatus = 'not_started' | 'following' | 'caught' | 'completed';
export type KingdomBossQuestStatus =
  | 'not_started'
  | 'king_pleaded'
  | 'boss_defeated'
  | 'guardians_defeated'
  | 'completed';

export interface WorldChestReward {
  coins?: number;
  xp?: number;
  items?: Record<string, number>;
}

export interface PlayerSave {
  playerCode: string;
  displayName: string;
  level: number;
  xp: number;
  coins: number;
  outfitId: string;
  profileAvatar?: string;
  currentMap: string;
  regionName: string;
  posX: number;
  posY: number;
  facing: Direction;
  starterChosen: boolean;
  firstRivalDefeated: boolean;
  lostGirlQuest: LostGirlQuestStatus;
  honeyQuest: HoneyQuestStatus;
  forestHuntQuest: ForestHuntQuestStatus;
  forestHuntCount: number;
  mountainBrotherQuest: MountainBrotherQuestStatus;
  caveTreasureClaimed: boolean;
  axeQuest: AxeQuestStatus;
  ropeQuest: RopeQuestStatus;
  torchQuest: TorchQuestStatus;
  hasTorch: boolean;
  portalVillage1Unlocked: boolean;
  claimedChests: string[];
  ghostEscortQuest: GhostEscortQuestStatus;
  fishQuest: FishQuestStatus;
  fishCaughtCount: number;
  jungleBoyQuest: JungleBoyQuestStatus;
  kingdomBossQuest: KingdomBossQuestStatus;
  visitedMaps: string[];
  defeatedTrainers: string[];
  discoveredAreas: string[];
  inventory: Record<string, number>;
  collection: OwnedRitmon[];
  activeTeamIds: string[]; // max 3
  partnerHidden?: boolean;
  hud: HudSettings;
}

export interface DialogueActionBtn {
  id: string;
  label: string;
  variant?: 'accept' | 'battle' | 'gold' | 'danger' | 'neutral';
}

export interface ActiveDialogueState {
  title: string;
  body: string;
  tag?: string;
  portrait?: string;
  actions?: DialogueActionBtn[];
}

export interface InteractableTarget {
  id: string;
  label: string;
  kind:
    | 'door'
    | 'sign'
    | 'landmark'
    | 'exit'
    | 'npc'
    | 'shop'
    | 'heal'
    | 'starter'
    | 'trainer'
    | 'quest_father'
    | 'quest_girl'
    | 'quest_farmer'
    | 'quest_anya'
    | 'quest_honey_boss'
    | 'quest_forest_ranger'
    | 'quest_brother_sam'
    | 'quest_brother_leo'
    | 'quest_treasure_hint'
    | 'cave_treasure_box'
    | 'quest_forester'
    | 'quest_blocking_tree'
    | 'quest_woodcutter'
    | 'quest_gravekeeper'
    | 'quest_cave_ghost'
    | 'quest_cave_gate_scout'
    | 'quest_torchmaker'
    | 'ancient_portal'
    | 'world_chest'
    | 'quest_map6_ghost'
    | 'quest_map7_ghost_master'
    | 'quest_fisherman'
    | 'fishing_spot'
    | 'fish_water'
    | 'quest_jungle_boy'
    | 'quest_king'
    | 'quest_warlord'
    | 'quest_void_boss'
    | 'quest_bed_guardians'
    | 'quest_royal_family'
    | 'pvp_player';
  title: string;
  body: string;
  portrait?: string;
  targetMap?: string;
  trainerId?: string;
}

export interface WorldHudState {
  mapKey: string;
  regionName: string;
  areaName: string;
  tileX: number;
  tileY: number;
  facing: Direction;
  isRunning: boolean;
  nearbyInteractable: InteractableTarget | null;
  activeDialogue: ActiveDialogueState | null;
}

export interface VirtualInputState {
  dx: number;
  dy: number;
  running: boolean;
}

export interface BattleRequest {
  kind: 'wild' | 'trainer' | 'rival';
  mapKey?: string;
  trainerId?: string;
  opponentName: string;
  opponentTitle?: string;
  opponentPortrait?: string;
  introLine: string;
  enemies: { speciesId: string; level: number }[];
  rewardCoins: number;
  rewardPlayerXp: number;
  canRun: boolean;
  canCapture: boolean;
  /** When false (e.g. Battle Room with Allow Items = NO), disables BAG & item usage in battle! */
  allowItems?: boolean;
  /** When present, BattleOverlay runs in REAL server-synchronized 2-player Live PvP mode! */
  pvpDuelId?: string;
  pvpInitialView?: unknown;
}

export interface BattleResult {
  outcome: 'win' | 'lose' | 'run' | 'captured';
  request: BattleRequest;
  updatedTeamHp: Record<string, number>; // instanceId -> remaining HP
  /** Persistent Poison status carried out of battle until cured by Potion / Nurse / Heal Pad! */
  updatedTeamStatus?: Record<string, 'poison' | null>;
  ritmonXpGained: number;
  /** Exact EXP earned per participating Ritmon instanceId (non-participants receive 0; loses give 0!) */
  ritmonXpByInstance?: Record<string, number>;
  playerXpGained: number;
  coinsGained: number;
  capturedEnemy?: { speciesId: string; level: number; currentHp: number };
}
