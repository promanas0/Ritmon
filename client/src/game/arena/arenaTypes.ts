export type ArenaBiomeId = 'grass' | 'forest' | 'water' | 'mountain' | 'lava' | 'ice' | 'event';

export type DashStyle =
  | 'wolf_pounce'
  | 'aerial_glide'
  | 'flame_surge'
  | 'lightning_blink'
  | 'rock_charge'
  | 'water_slide'
  | 'shadow_burst'
  | 'vine_leap';

export type CombatAnimState =
  | 'idle'
  | 'prep'
  | 'attack'
  | 'special'
  | 'dash'
  | 'hit'
  | 'defense'
  | 'victory'
  | 'defeat';

export type WalkDir = 'south' | 'north' | 'east' | 'west';

export interface RitmonAbilityConfig {
  id: string;
  name: string;
  keyHint: string;
  kind: 'melee' | 'projectile' | 'aoe' | 'dash_strike' | 'defense';
  powerMultiplier: number;
  cooldownMs: number;
  range: number;
  radius: number;
  projectileSpeed?: number;
  projectileCount?: number;
  prepMs: number;
  activeMs: number;
  element: string;
  color: string;
  secondaryColor: string;
  description: string;
}

export interface RitmonIndividualConfig {
  ritmonFolderId: string; // e.g. "Ritmon_01"
  speciesId: string; // Maps into ritmons.json (e.g. "icey" for Sheru)
  dexNumber: number;
  name: string;
  title: string;
  element: string;
  personality: string;
  referenceImage: string;
  turnaroundImage?: string;
  walkSheet?: {
    url: string;
    cols: number;
    rows: number;
    frameW: number;
    frameH: number;
    rowOrder: [WalkDir, WalkDir, WalkDir, WalkDir];
    fps: number;
  };
  combatSheet?: {
    url: string;
    cols: number;
    rows: number;
    frameW: number;
    frameH: number;
    cellMap: Record<CombatAnimState, { col: number; row: number }>;
  };
  stats: {
    baseHp: number;
    baseAttack: number;
    baseDefense: number;
    moveSpeed: number; // world px / sec
    runSpeed: number; // world px / sec
    dashSpeed: number; // world px / sec during dash
    dashDurationMs: number;
    dashCooldownMs: number;
    hitboxRadius: number;
    displaySize: number;
  };
  dashStyle: DashStyle;
  trailColor: string;
  trailGlow: string;
  abilities: {
    normal: RitmonAbilityConfig;
    special: RitmonAbilityConfig;
    secondary: RitmonAbilityConfig;
    defense: RitmonAbilityConfig;
  };
  combatBehavior: {
    preferredRange: number;
    aggression: number; // 0..1
    dashDodgeChance: number; // 0..1
    kiteOnCooldown: boolean;
  };
}

export interface ArenaObstacle {
  x: number;
  y: number;
  r: number;
  label?: string;
}

export interface ArenaMapDefinition {
  id: ArenaBiomeId;
  name: string;
  subtitle: string;
  backdropUrl: string;
  width: number;
  height: number;
  playableBounds: { minX: number; minY: number; maxX: number; maxY: number };
  centerCircle: { x: number; y: number; r: number };
  playerSpawn: { x: number; y: number };
  enemySpawn: { x: number; y: number };
  obstacles: ArenaObstacle[];
  ambientColor: string;
  particleType: 'petals' | 'fireflies' | 'snow' | 'embers' | 'droplets';
}
