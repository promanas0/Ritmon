import type { RitmonSpecies } from '../../types/game';
import type { ArenaBiomeId, ArenaMapDefinition, DashStyle, RitmonIndividualConfig } from './arenaTypes';

/**
 * Registry mapping existing RITMON species IDs to their dedicated individual HD folders
 * (`public/ritmons/Ritmon_01/` .. `Ritmon_50/`).
 * Phase 2 prototype: Ritmon_01 (Sheru) has full Nano Banana turnaround, 4x4 walk/run sheet,
 * and 3x3 combat/dash spritesheet. Remaining 49 folders plug in automatically as each
 * creature's individual folder is generated in Phase 4!
 */
export const INDIVIDUAL_RITMON_FOLDERS: Record<string, string> = {
  icey: 'Ritmon_01',
};

const configCache = new Map<string, RitmonIndividualConfig>();
const imageCache = new Map<string, HTMLImageElement>();

export const ARENA_MAPS: Record<ArenaBiomeId, ArenaMapDefinition> = {
  grass: {
    id: 'grass',
    name: 'Emerald Meadow Arena',
    subtitle: 'Sunlit Ancient Stone Ring',
    backdropUrl: '/arenas/arena_grass.jpg',
    width: 1440,
    height: 810,
    playableBounds: { minX: 165, minY: 115, maxX: 1275, maxY: 695 },
    centerCircle: { x: 720, y: 405, r: 235 },
    playerSpawn: { x: 470, y: 420 },
    enemySpawn: { x: 970, y: 420 },
    obstacles: [
      { x: 226, y: 245, r: 34, label: 'West Rune Pillar' },
      { x: 1212, y: 242, r: 34, label: 'East Rune Pillar' },
      { x: 245, y: 550, r: 32, label: 'Brook Pillar' },
      { x: 1200, y: 562, r: 34, label: 'South-East Pillar' },
    ],
    ambientColor: 'rgba(134, 239, 172, 0.12)',
    particleType: 'petals',
  },
  forest: {
    id: 'forest',
    name: 'Mystic Timber Glade',
    subtitle: 'Whispering Canopy Clearing',
    backdropUrl: '/arenas/arena_grass.jpg',
    width: 1440,
    height: 810,
    playableBounds: { minX: 165, minY: 115, maxX: 1275, maxY: 695 },
    centerCircle: { x: 720, y: 405, r: 235 },
    playerSpawn: { x: 470, y: 420 },
    enemySpawn: { x: 970, y: 420 },
    obstacles: [
      { x: 226, y: 245, r: 34 },
      { x: 1212, y: 242, r: 34 },
      { x: 245, y: 550, r: 32 },
      { x: 1200, y: 562, r: 34 },
    ],
    ambientColor: 'rgba(52, 211, 153, 0.16)',
    particleType: 'fireflies',
  },
  water: {
    id: 'water',
    name: 'Azure Brook Sanctuary',
    subtitle: 'Crystal Current Arena',
    backdropUrl: '/arenas/arena_grass.jpg',
    width: 1440,
    height: 810,
    playableBounds: { minX: 165, minY: 115, maxX: 1275, maxY: 695 },
    centerCircle: { x: 720, y: 405, r: 235 },
    playerSpawn: { x: 470, y: 420 },
    enemySpawn: { x: 970, y: 420 },
    obstacles: [
      { x: 226, y: 245, r: 34 },
      { x: 1212, y: 242, r: 34 },
    ],
    ambientColor: 'rgba(56, 189, 248, 0.16)',
    particleType: 'droplets',
  },
  mountain: {
    id: 'mountain',
    name: 'Highridge Stone Circle',
    subtitle: 'Wind-Carved Summit Ring',
    backdropUrl: '/arenas/arena_grass.jpg',
    width: 1440,
    height: 810,
    playableBounds: { minX: 165, minY: 115, maxX: 1275, maxY: 695 },
    centerCircle: { x: 720, y: 405, r: 235 },
    playerSpawn: { x: 470, y: 420 },
    enemySpawn: { x: 970, y: 420 },
    obstacles: [
      { x: 226, y: 245, r: 34 },
      { x: 1212, y: 242, r: 34 },
      { x: 245, y: 550, r: 32 },
      { x: 1200, y: 562, r: 34 },
    ],
    ambientColor: 'rgba(251, 191, 36, 0.10)',
    particleType: 'petals',
  },
  lava: {
    id: 'lava',
    name: 'Ember Caldera Ring',
    subtitle: 'Molten Basalt Crucible',
    backdropUrl: '/sprites/ui/cave_battle_bg.jpg',
    width: 1440,
    height: 810,
    playableBounds: { minX: 165, minY: 115, maxX: 1275, maxY: 695 },
    centerCircle: { x: 720, y: 405, r: 235 },
    playerSpawn: { x: 470, y: 420 },
    enemySpawn: { x: 970, y: 420 },
    obstacles: [],
    ambientColor: 'rgba(249, 115, 22, 0.18)',
    particleType: 'embers',
  },
  ice: {
    id: 'ice',
    name: 'Glacier Crest Ring',
    subtitle: 'Crystalline Frost Arena',
    backdropUrl: '/arenas/arena_grass.jpg',
    width: 1440,
    height: 810,
    playableBounds: { minX: 165, minY: 115, maxX: 1275, maxY: 695 },
    centerCircle: { x: 720, y: 405, r: 235 },
    playerSpawn: { x: 470, y: 420 },
    enemySpawn: { x: 970, y: 420 },
    obstacles: [
      { x: 226, y: 245, r: 34 },
      { x: 1212, y: 242, r: 34 },
    ],
    ambientColor: 'rgba(125, 211, 252, 0.22)',
    particleType: 'snow',
  },
  event: {
    id: 'event',
    name: 'Crownvale Royal Arena',
    subtitle: 'Champions Pavilion',
    backdropUrl: '/arenas/arena_grass.jpg',
    width: 1440,
    height: 810,
    playableBounds: { minX: 165, minY: 115, maxX: 1275, maxY: 695 },
    centerCircle: { x: 720, y: 405, r: 235 },
    playerSpawn: { x: 470, y: 420 },
    enemySpawn: { x: 970, y: 420 },
    obstacles: [
      { x: 226, y: 245, r: 34 },
      { x: 1212, y: 242, r: 34 },
      { x: 245, y: 550, r: 32 },
      { x: 1200, y: 562, r: 34 },
    ],
    ambientColor: 'rgba(192, 132, 252, 0.14)',
    particleType: 'fireflies',
  },
};

export function pickArenaBiomeForMap(mapKey?: string, isCave?: boolean): ArenaBiomeId {
  if (isCave) return 'lava';
  const k = (mapKey ?? '').toLowerCase();
  if (k.includes('pehla2') || k.includes('pehla5') || k.includes('pehla8')) return 'forest';
  if (k.includes('pehla3')) return 'water';
  if (k.includes('pehla4_5') || k.includes('kingdom')) return 'event';
  if (k.includes('pehla4') || k.includes('pehla7')) return 'mountain';
  if (k.includes('pehla9')) return 'ice';
  return 'grass';
}

const ELEMENT_PALETTES: Record<string, { primary: string; secondary: string; dash: DashStyle; normalName: string; specialName: string; secondaryName: string }> = {
  Fire: { primary: '#fb923c', secondary: '#ef4444', dash: 'flame_surge', normalName: 'Ember Fang', specialName: 'Blazing Nova', secondaryName: 'Flame Wave' },
  Water: { primary: '#38bdf8', secondary: '#0284c7', dash: 'water_slide', normalName: 'Tide Slash', specialName: 'Hydro Vortex', secondaryName: 'Aqua Pulse' },
  Ice: { primary: '#7dd3fc', secondary: '#22d3ee', dash: 'wolf_pounce', normalName: 'Frost Claw', specialName: 'Frost Fang Nova', secondaryName: 'Glacial Surge' },
  Grass: { primary: '#4ade80', secondary: '#16a34a', dash: 'vine_leap', normalName: 'Razor Leaf', specialName: 'Briar Storm', secondaryName: 'Spore Ring' },
  Electric: { primary: '#fde047', secondary: '#eab308', dash: 'lightning_blink', normalName: 'Spark Strike', specialName: 'Thunder Lance', secondaryName: 'Volt Ring' },
  Rock: { primary: '#d6a26d', secondary: '#92400e', dash: 'rock_charge', normalName: 'Quake Slam', specialName: 'Boulder Shatter', secondaryName: 'Stone Shockwave' },
  Shadow: { primary: '#c084fc', secondary: '#7e22ce', dash: 'shadow_burst', normalName: 'Night Claw', specialName: 'Void Rift', secondaryName: 'Phantom Orb' },
  Wind: { primary: '#67e8f9', secondary: '#0ea5e9', dash: 'aerial_glide', normalName: 'Gale Swoop', specialName: 'Cyclone Burst', secondaryName: 'Feather Volley' },
  Steel: { primary: '#cbd5e1', secondary: '#64748b', dash: 'rock_charge', normalName: 'Alloy Bash', specialName: 'Iron Tempest', secondaryName: 'Shock Guard' },
  Poison: { primary: '#a3e635', secondary: '#65a30d', dash: 'shadow_burst', normalName: 'Venom Snap', specialName: 'Toxic Bloom', secondaryName: 'Acid Bolt' },
  Undead: { primary: '#a78bfa', secondary: '#4c1d95', dash: 'shadow_burst', normalName: 'Spectral Swipe', specialName: 'Soul Nova', secondaryName: 'Wraith Bolt' },
};

export function buildFallbackCreatureConfig(species: RitmonSpecies): RitmonIndividualConfig {
  const el = species.types[0] || 'Grass';
  const pal = ELEMENT_PALETTES[el] || ELEMENT_PALETTES.Grass;
  const speedNorm = Math.max(155, Math.min(270, 150 + species.stats.spd * 1.15));
  const refUrl = `/${species.battleSprite.replace(/^public\//, '')}`;
  return {
    ritmonFolderId: INDIVIDUAL_RITMON_FOLDERS[species.id] ?? `Ritmon_fallback_${species.id}`,
    speciesId: species.id,
    dexNumber: species.dex,
    name: species.name,
    title: species.title || `${el} Guardian`,
    element: el,
    personality: species.description || `${species.name} fights with fierce ${el} energy.`,
    referenceImage: refUrl,
    stats: {
      baseHp: species.stats.hp,
      baseAttack: species.stats.atk,
      baseDefense: species.stats.def,
      moveSpeed: Math.round(speedNorm),
      runSpeed: Math.round(speedNorm * 1.24),
      dashSpeed: Math.round(speedNorm * 2.75),
      dashDurationMs: 210,
      dashCooldownMs: 1450,
      hitboxRadius: 34,
      displaySize: 108,
    },
    dashStyle: pal.dash,
    trailColor: pal.primary,
    trailGlow: pal.secondary,
    abilities: {
      normal: {
        id: `${species.id}_normal`,
        name: pal.normalName,
        keyHint: 'LMB',
        kind: 'melee',
        powerMultiplier: 1.0,
        cooldownMs: 460,
        range: 108,
        radius: 64,
        prepMs: 90,
        activeMs: 150,
        element: el,
        color: pal.primary,
        secondaryColor: pal.secondary,
        description: `Quick directional ${el} strike.`,
      },
      special: {
        id: `${species.id}_special`,
        name: pal.specialName,
        keyHint: 'RMB',
        kind: 'projectile',
        powerMultiplier: 1.55,
        cooldownMs: 2800,
        range: 460,
        radius: 26,
        projectileSpeed: 640,
        projectileCount: el === 'Ice' || el === 'Wind' ? 3 : 1,
        prepMs: 160,
        activeMs: 220,
        element: el,
        color: pal.primary,
        secondaryColor: pal.secondary,
        description: `Unleash a high-impact ${el} burst.`,
      },
      secondary: {
        id: `${species.id}_secondary`,
        name: pal.secondaryName,
        keyHint: 'E',
        kind: 'aoe',
        powerMultiplier: 1.35,
        cooldownMs: 4200,
        range: 150,
        radius: 145,
        prepMs: 140,
        activeMs: 260,
        element: el,
        color: pal.primary,
        secondaryColor: pal.secondary,
        description: `Radial ${el} shockwave that knocks foes back.`,
      },
      defense: {
        id: `${species.id}_defense`,
        name: `${el} Guard`,
        keyHint: 'Q',
        kind: 'defense',
        powerMultiplier: 0,
        cooldownMs: 3600,
        range: 0,
        radius: 56,
        prepMs: 0,
        activeMs: 950,
        element: el,
        color: pal.primary,
        secondaryColor: pal.secondary,
        description: `Brace behind an elemental barrier, blocking 75% damage.`,
      },
    },
    combatBehavior: {
      preferredRange: el === 'Rock' || el === 'Steel' ? 92 : 135,
      aggression: 0.65,
      dashDodgeChance: 0.32,
      kiteOnCooldown: el === 'Ice' || el === 'Electric' || el === 'Wind',
    },
  };
}

export async function loadRitmonArenaConfig(species: RitmonSpecies): Promise<RitmonIndividualConfig> {
  const cached = configCache.get(species.id);
  if (cached) return cached;

  const folder = INDIVIDUAL_RITMON_FOLDERS[species.id];
  if (folder) {
    try {
      const res = await fetch(`/ritmons/${folder}/config.json`);
      if (res.ok) {
        const cfg = (await res.json()) as RitmonIndividualConfig;
        configCache.set(species.id, cfg);
        return cfg;
      }
    } catch {
      // Fallback gracefully
    }
  }

  const fb = buildFallbackCreatureConfig(species);
  configCache.set(species.id, fb);
  return fb;
}

export function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
