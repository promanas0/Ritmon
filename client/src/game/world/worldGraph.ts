import type { Direction } from '../../types/game';
import type { WorldInteractable, WorldNpcDef } from './mapRegistry';

export interface PortalZone {
  id: string;
  x: number; // tile x
  y: number; // tile y
  w: number; // tile width
  h: number; // tile height
  targetMap: string;
  targetTileX: number;
  targetTileY: number;
  targetFacing: Direction;
  label?: string;
}

export interface MapDescriptor {
  key: string;
  jsonUrl: string;
  regionName: string;
  areaName: string;
  isInterior: boolean;
  portals: PortalZone[];
  npcs?: WorldNpcDef[];
  interactables?: WorldInteractable[];
}

const OUTDOOR_META: Record<string, { regionName: string; areaName: string; portals: PortalZone[] }> = {
  pehla: {
    regionName: 'Green Valley',
    areaName: 'Green Valley Village',
    portals: [
      { id: 'east_to_pehla2', x: 68.5, y: 19, w: 1.5, h: 5, targetMap: 'pehla2', targetTileX: 2, targetTileY: 21, targetFacing: 'right', label: 'Forest Maze' },
      { id: 'door_h1', x: 14, y: 12, w: 1, h: 0.9, targetMap: 'pehla_house01', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_h2', x: 30, y: 11, w: 1, h: 0.9, targetMap: 'pehla_house02', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_lab', x: 49, y: 12, w: 1, h: 0.9, targetMap: 'pehla_lab', targetTileX: 7, targetTileY: 9, targetFacing: 'up' },
      { id: 'door_inn', x: 16, y: 32, w: 1, h: 0.9, targetMap: 'pehla_inn', targetTileX: 6, targetTileY: 8, targetFacing: 'up' },
      { id: 'door_h5', x: 45, y: 32, w: 1, h: 0.9, targetMap: 'pehla_house05', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
    ],
  },
  pehla2: {
    regionName: 'Green Valley',
    areaName: 'Forest Maze & River Crossing',
    portals: [
      { id: 'west_to_pehla', x: 0, y: 19, w: 1.3, h: 5, targetMap: 'pehla', targetTileX: 67, targetTileY: 21, targetFacing: 'left' },
      { id: 'east_to_pehla3', x: 68.7, y: 9, w: 1.3, h: 5, targetMap: 'pehla3', targetTileX: 2, targetTileY: 11, targetFacing: 'right' },
    ],
  },
  pehla3: {
    regionName: 'Mystic Forest',
    areaName: 'Item Shop Village',
    portals: [
      { id: 'west_to_pehla2', x: 0, y: 9, w: 1.3, h: 5, targetMap: 'pehla2', targetTileX: 67, targetTileY: 11, targetFacing: 'left' },
      { id: 'east_to_pehla4', x: 82.7, y: 21, w: 1.3, h: 5, targetMap: 'pehla4', targetTileX: 2, targetTileY: 23, targetFacing: 'right' },
      { id: 'door_shop', x: 25, y: 25, w: 2, h: 0.9, targetMap: 'pehla3_itemshop', targetTileX: 7, targetTileY: 10, targetFacing: 'up' },
      { id: 'door_h1', x: 12, y: 13, w: 1, h: 0.9, targetMap: 'pehla3_house01', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_h2', x: 25, y: 13, w: 1, h: 0.9, targetMap: 'pehla3_house02', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_h3', x: 41, y: 13, w: 1, h: 0.9, targetMap: 'pehla3_house03', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_inn', x: 12, y: 39, w: 1, h: 0.9, targetMap: 'pehla3_inn', targetTileX: 6, targetTileY: 8, targetFacing: 'up' },
      { id: 'door_h5', x: 39, y: 39, w: 1, h: 0.9, targetMap: 'pehla3_house05', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
    ],
  },
  pehla4: {
    regionName: 'Frost Mountains',
    areaName: 'Mountain Pass',
    portals: [
      { id: 'west_to_pehla3', x: 0, y: 21, w: 1.3, h: 5, targetMap: 'pehla3', targetTileX: 81, targetTileY: 23, targetFacing: 'left' },
      { id: 'east_to_pehla4_5', x: 82.7, y: 25, w: 1.3, h: 5, targetMap: 'pehla4_5', targetTileX: 2, targetTileY: 27, targetFacing: 'right', label: 'Crownvale Royal Kingdom' },
      { id: 'cave_hidden', x: 22, y: 13.7, w: 1, h: 1.1, targetMap: 'pehla4_hiddencave', targetTileX: 7, targetTileY: 10, targetFacing: 'up' },
    ],
  },
  pehla4_5: {
    regionName: 'Royal Kingdom',
    areaName: 'Crownvale Royal Kingdom',
    portals: [
      { id: 'west_to_pehla4', x: 0, y: 25, w: 1.3, h: 5, targetMap: 'pehla4', targetTileX: 81, targetTileY: 27, targetFacing: 'left' },
      { id: 'east_to_pehla5', x: 82.7, y: 25, w: 1.3, h: 5, targetMap: 'pehla5', targetTileX: 2, targetTileY: 27, targetFacing: 'right', label: 'Dense Jungle' },
      { id: 'kingdom_gate', x: 41, y: 20.8, w: 2, h: 1.1, targetMap: 'pehla4_5_kingdom_f1', targetTileX: 24, targetTileY: 35, targetFacing: 'up', label: 'Royal Castle' },
      { id: 'door_h1', x: 15, y: 18.8, w: 1, h: 1.1, targetMap: 'pehla4_5_house01', targetTileX: 6, targetTileY: 8, targetFacing: 'up' },
      { id: 'door_h2', x: 22, y: 19.8, w: 1, h: 1.1, targetMap: 'pehla4_5_house02', targetTileX: 6, targetTileY: 8, targetFacing: 'up' },
      { id: 'door_inn', x: 17, y: 37.8, w: 1, h: 1.1, targetMap: 'pehla4_5_inn', targetTileX: 7, targetTileY: 9, targetFacing: 'up' },
      { id: 'door_h3', x: 61, y: 19.8, w: 1, h: 1.1, targetMap: 'pehla4_5_house03', targetTileX: 6, targetTileY: 8, targetFacing: 'up' },
      { id: 'door_h4', x: 69, y: 18.8, w: 1, h: 1.1, targetMap: 'pehla4_5_house04', targetTileX: 6, targetTileY: 8, targetFacing: 'up' },
      { id: 'door_shop', x: 63, y: 37.8, w: 1, h: 1.1, targetMap: 'pehla4_5_shop', targetTileX: 7, targetTileY: 9, targetFacing: 'up' },
    ],
  },
  pehla5: {
    regionName: 'Ancient Jungle',
    areaName: 'Dense Jungle & Mountain Gate',
    portals: [
      { id: 'west_to_pehla4_5', x: 0, y: 25, w: 1.3, h: 5, targetMap: 'pehla4_5', targetTileX: 81, targetTileY: 27, targetFacing: 'left' },
      { id: 'gate_to_pehla6', x: 43, y: 20.8, w: 3, h: 1.2, targetMap: 'pehla6', targetTileX: 42, targetTileY: 52, targetFacing: 'up' },
    ],
  },
  pehla6: {
    regionName: 'Crystal Caverns',
    areaName: 'Underground Mountain Cave',
    portals: [
      { id: 'south_to_pehla5', x: 41, y: 54.2, w: 3, h: 1.8, targetMap: 'pehla5', targetTileX: 44, targetTileY: 23, targetFacing: 'down' },
      { id: 'north_to_pehla7', x: 41, y: 4, w: 3, h: 1.5, targetMap: 'pehla7', targetTileX: 42, targetTileY: 52, targetFacing: 'up' },
    ],
  },
  pehla7: {
    regionName: 'Ancient Jungle',
    areaName: 'Ancient Ruins & Lost Temple',
    portals: [
      { id: 'south_to_pehla6', x: 41, y: 54.2, w: 3, h: 1.8, targetMap: 'pehla6', targetTileX: 42, targetTileY: 7, targetFacing: 'down' },
      { id: 'temple_enter', x: 41, y: 20, w: 3, h: 1.6, targetMap: 'pehla7_temple', targetTileX: 8, targetTileY: 14, targetFacing: 'up' },
    ],
  },
  pehla8: {
    regionName: 'Green Valley',
    areaName: 'Riverside Village & Marketplace',
    portals: [
      { id: 'west_to_temple', x: 0, y: 25, w: 1.3, h: 5, targetMap: 'pehla7_temple', targetTileX: 8, targetTileY: 4, targetFacing: 'down' },
      { id: 'east_to_pehla9', x: 82.7, y: 25, w: 1.3, h: 5, targetMap: 'pehla9', targetTileX: 2, targetTileY: 32, targetFacing: 'right' },
      { id: 'door_shop', x: 25, y: 23, w: 2, h: 0.9, targetMap: 'pehla8_itemshop', targetTileX: 6, targetTileY: 9, targetFacing: 'up' },
      { id: 'door_heal', x: 41, y: 23, w: 2, h: 0.9, targetMap: 'pehla8_healing', targetTileX: 7, targetTileY: 10, targetFacing: 'up' },
      { id: 'door_h1', x: 11, y: 11, w: 1, h: 0.9, targetMap: 'pehla8_house01', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_h2', x: 23, y: 11, w: 1, h: 0.9, targetMap: 'pehla8_manor', targetTileX: 7, targetTileY: 9, targetFacing: 'up' },
      { id: 'door_h3', x: 47, y: 11, w: 1, h: 0.9, targetMap: 'pehla8_house03', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_h4', x: 10, y: 38, w: 1, h: 0.9, targetMap: 'pehla8_inn', targetTileX: 6, targetTileY: 8, targetFacing: 'up' },
      { id: 'door_h5', x: 24, y: 47, w: 1, h: 0.9, targetMap: 'pehla8_bakery', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_h6', x: 44, y: 47, w: 1, h: 0.9, targetMap: 'pehla8_house06', targetTileX: 5, targetTileY: 7, targetFacing: 'up' },
      { id: 'door_h7', x: 73, y: 19, w: 1, h: 0.9, targetMap: 'pehla8_house07', targetTileX: 4, targetTileY: 7, targetFacing: 'up' },
    ],
  },
  pehla9: {
    regionName: 'Ancient Jungle',
    areaName: 'Dense Jungle & Giant Temple',
    portals: [
      { id: 'west_to_pehla8', x: 0, y: 30, w: 1.3, h: 5, targetMap: 'pehla8', targetTileX: 81, targetTileY: 27, targetFacing: 'left' },
      { id: 'giant_temple', x: 47, y: 31, w: 2, h: 0.9, targetMap: 'pehla9_temple', targetTileX: 10, targetTileY: 16, targetFacing: 'up' },
    ],
  },
  pehla10: {
    regionName: 'Crystal Caverns',
    areaName: 'Deep Underground Cave (Part 1)',
    portals: [
      { id: 'south_to_temple', x: 61, y: 94.7, w: 5, h: 1.3, targetMap: 'pehla9_temple', targetTileX: 10, targetTileY: 4, targetFacing: 'down' },
      { id: 'north_to_pehla11', x: 92, y: 7, w: 3, h: 1.2, targetMap: 'pehla11', targetTileX: 72, targetTileY: 105, targetFacing: 'up' },
    ],
  },
  pehla11: {
    regionName: 'Crystal Caverns',
    areaName: 'Deep Underground Cave (Part 2)',
    portals: [
      { id: 'south_to_pehla10', x: 69, y: 106.7, w: 6, h: 1.3, targetMap: 'pehla10', targetTileX: 93, targetTileY: 9, targetFacing: 'down' },
    ],
  },
};

const INTERIOR_TITLES: Record<string, { regionName: string; areaName: string }> = {
  pehla_house01: { regionName: 'Green Valley', areaName: "Player's Home" },
  pehla_house02: { regionName: 'Green Valley', areaName: 'Kitchen Cottage' },
  pehla_lab: { regionName: 'Green Valley', areaName: 'Ritmon Research Lab' },
  pehla_inn: { regionName: 'Green Valley', areaName: 'Green Valley Inn' },
  pehla_house05: { regionName: 'Green Valley', areaName: "Gardener's House" },
  pehla3_itemshop: { regionName: 'Mystic Forest', areaName: 'Grand Item Shop' },
  pehla3_house01: { regionName: 'Mystic Forest', areaName: 'NW Cottage' },
  pehla3_house02: { regionName: 'Mystic Forest', areaName: 'Red Roof House' },
  pehla3_house03: { regionName: 'Mystic Forest', areaName: 'Music House' },
  pehla3_inn: { regionName: 'Mystic Forest', areaName: 'Shop Village Inn' },
  pehla3_house05: { regionName: 'Mystic Forest', areaName: 'Thatched Farmhouse' },
  pehla4_hiddencave: { regionName: 'Frost Mountains', areaName: 'Hidden Mountain Cave' },
  pehla4_5_kingdom_f1: { regionName: 'Royal Kingdom', areaName: 'Crownvale Castle · Ground Floor (1F)' },
  pehla4_5_kingdom_f2: { regionName: 'Royal Kingdom', areaName: 'Crownvale Castle · Throne Hall (2F)' },
  pehla4_5_house01: { regionName: 'Royal Kingdom', areaName: "Royal Baker's Cottage" },
  pehla4_5_house02: { regionName: 'Royal Kingdom', areaName: "Knight's Residence" },
  pehla4_5_inn: { regionName: 'Royal Kingdom', areaName: 'Crownvale Royal Inn (Heal)' },
  pehla4_5_house03: { regionName: 'Royal Kingdom', areaName: "Royal Scribe's Home" },
  pehla4_5_house04: { regionName: 'Royal Kingdom', areaName: "Herbalist's Cottage" },
  pehla4_5_shop: { regionName: 'Royal Kingdom', areaName: 'Crownvale Royal Item Shop' },
  pehla7_temple: { regionName: 'Ancient Jungle', areaName: 'Lost Temple Sanctuary' },
  pehla8_itemshop: { regionName: 'Green Valley', areaName: 'Riverside Item Shop' },
  pehla8_healing: { regionName: 'Green Valley', areaName: 'Ritmon Healing Centre' },
  pehla8_house01: { regionName: 'Green Valley', areaName: 'Riverside NW Cottage' },
  pehla8_manor: { regionName: 'Green Valley', areaName: 'North Manor' },
  pehla8_house03: { regionName: 'Green Valley', areaName: 'Riverside Villa' },
  pehla8_inn: { regionName: 'Green Valley', areaName: 'Travelers Inn' },
  pehla8_bakery: { regionName: 'Green Valley', areaName: 'South Bakery' },
  pehla8_house06: { regionName: 'Green Valley', areaName: 'Fisher Bankside Home' },
  pehla8_house07: { regionName: 'Green Valley', areaName: 'East Bank Cottage' },
  pehla9_temple: { regionName: 'Ancient Jungle', areaName: 'Giant Jungle Temple' },
};

const ARENA_TITLES: Record<string, { regionName: string; areaName: string; spawnX: number; spawnY: number }> = {
  arena_1v1: { regionName: 'Battle Arena', areaName: '1v1 Championship Duel Stadium', spawnX: 10 * 32 + 16, spawnY: 12 * 32 + 16 },
  arena_2v2: { regionName: 'Battle Arena', areaName: '2v2 Twin-Bridge River Colosseum', spawnX: 7 * 32 + 16, spawnY: 17 * 32 + 16 },
  arena_4v4: { regionName: 'Battle Arena', areaName: '4v4 Grand Four-Pillar Colosseum', spawnX: 6 * 32 + 16, spawnY: 23 * 32 + 16 },
  arena_20p: { regionName: 'Battle Arena', areaName: '20P Grand Emperor Colosseum', spawnX: 48 * 32 + 16, spawnY: 36 * 32 + 16 },
};

export function getMapDescriptor(rawKey: string): MapDescriptor {
  const key = rawKey.replace(/\.tmx$/i, '').replace(/\.json$/i, '');
  if (ARENA_TITLES[key]) {
    const a = ARENA_TITLES[key];
    return {
      key,
      jsonUrl: `/maps/arenas/${key}.json`,
      regionName: a.regionName,
      areaName: a.areaName,
      isInterior: false,
      portals: [],
    };
  }
  if (OUTDOOR_META[key]) {
    const m = OUTDOOR_META[key];
    return {
      key,
      jsonUrl: `/maps/outdoor/${key}.json`,
      regionName: m.regionName,
      areaName: m.areaName,
      isInterior: false,
      portals: m.portals,
    };
  }
  const intMeta = INTERIOR_TITLES[key] ?? { regionName: 'RITMON', areaName: key };
  return {
    key,
    jsonUrl: `/maps/interiors/${key}.json`,
    regionName: intMeta.regionName,
    areaName: intMeta.areaName,
    isInterior: true,
    portals: [], // Loaded dynamically from each interior JSON's Transitions object layer!
  };
}
