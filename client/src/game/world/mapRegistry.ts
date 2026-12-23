import type { InteractableTarget } from '../../types/game';

export interface WorldInteractable extends InteractableTarget {
  x: number; // world px center
  y: number;
  radius: number;
}

export interface WorldNpcDef {
  id: string;
  name: string;
  title: string;
  outfitId: string;
  tileX: number;
  tileY: number;
  dialogue: string;
}

export const GREEN_VALLEY_MAP = {
  key: 'pehla',
  jsonUrl: '/maps/outdoor/pehla.json',
  regionName: 'Green Valley',
  areaName: 'Green Valley Village',
  tilesets: [
    {
      tiledName: '[Base]BaseChip_pipo',
      textureKey: 'ts_base',
      url: '/tilesets/base.png',
    },
    {
      tiledName: 'Grass',
      textureKey: 'ts_grass',
      url: '/tilesets/image-ae3dfaa489a3daaed25ca9fa7d708cf428784d2840f49057bdd2489dc655ad08.png',
    },
  ],
  npcs: [
    {
      id: 'guide_aria',
      name: 'Guide Aria',
      title: 'Green Valley Guide',
      outfitId: 'npc_guide',
      tileX: 38,
      tileY: 23,
      dialogue:
        'Welcome to Green Valley, adventurer! Walk through the tall grass to rustle out hidden wild Ritmons — some rare ones are fierce and block escape! Visit the Research Lab to the northeast, heal at the Inn, or head east to Mystic Forest!',
    },
  ] as WorldNpcDef[],
  interactables: [
    {
      id: 'door_house1',
      label: "Player's Home",
      kind: 'door',
      title: "Player's Home (pehla_house01)",
      body: 'Your cozy family home in Green Valley. Seamless indoor transitions to all 23 interiors will connect in Phase 3!',
      targetMap: 'pehla_house01',
      x: 14 * 32 + 16,
      y: 12 * 32 + 24,
      radius: 44,
    },
    {
      id: 'door_house2',
      label: 'Kitchen Cottage',
      kind: 'door',
      title: 'Kitchen Cottage (pehla_house02)',
      body: 'The warm aroma of fresh bread drifts out from the cottage doorway. Interior map ready for Phase 3.',
      targetMap: 'pehla_house02',
      x: 30 * 32 + 16,
      y: 11 * 32 + 24,
      radius: 44,
    },
    {
      id: 'door_lab',
      label: 'Ritmon Research Lab',
      kind: 'door',
      title: 'Ritmon Research Lab (pehla_lab)',
      body: 'Professor\'s Research Lab — home to the three starter Ritmons: Lilbloom, Firebud, and Aquapup. Starter selection & battles arrive in Phase 2!',
      targetMap: 'pehla_lab',
      x: 49 * 32 + 16,
      y: 12 * 32 + 24,
      radius: 48,
    },
    {
      id: 'door_inn',
      label: 'Green Valley Inn',
      kind: 'door',
      title: 'Green Valley Inn (pehla_inn)',
      body: 'A welcoming village inn where weary travelers and their Ritmons rest before venturing east.',
      targetMap: 'pehla_inn',
      x: 16 * 32 + 16,
      y: 32 * 32 + 24,
      radius: 44,
    },
    {
      id: 'door_garden',
      label: "Gardener's House",
      kind: 'door',
      title: "Gardener's House (pehla_house05)",
      body: 'A quiet wooden home next to the fenced village garden. Tools and berry baskets sit neatly by the porch.',
      targetMap: 'pehla_house05',
      x: 45 * 32 + 16,
      y: 32 * 32 + 24,
      radius: 44,
    },
    {
      id: 'sign_notice',
      label: 'Notice Board',
      kind: 'sign',
      title: 'Green Valley Notice Board',
      body: 'NOTICE: Welcome to Region 1 — Green Valley! Controls: WASD/Arrows to walk, Shift to run, E or Space to interact. East Gate leads to Mystic Forest (pehla2).',
      x: 42 * 32,
      y: 19 * 32 + 16,
      radius: 56,
    },
    {
      id: 'landmark_fountain',
      label: 'Plaza Fountain',
      kind: 'landmark',
      title: 'Green Valley Fountain',
      body: 'Clear spring water shimmers in the village square. Travelers toss coins here for luck before discovering rare Ritmons.',
      x: 35 * 32 + 16,
      y: 21 * 32 + 16,
      radius: 76,
    },
    {
      id: 'landmark_well',
      label: 'Stone Well',
      kind: 'landmark',
      title: 'Old Village Well',
      body: 'Cool subterranean water drawn straight from the caverns far beneath Green Valley.',
      x: 29 * 32,
      y: 23 * 32 + 16,
      radius: 52,
    },
    {
      id: 'landmark_scarecrow',
      label: 'Garden Scarecrow',
      kind: 'landmark',
      title: 'Garden Scarecrow',
      body: 'A straw guardian watching over the crops. Wild Lilbloom and Beefy love sneaking into this garden!',
      x: 56 * 32 + 16,
      y: 30 * 32 + 16,
      radius: 48,
    },
    {
      id: 'exit_east',
      label: 'East Road → Mystic Forest',
      kind: 'exit',
      title: 'East Gate → Mystic Forest (pehla2)',
      body: 'The main village road continues east into the dense Forest Maze & River Crossing. Region chunk transition unlocks in Phase 3!',
      targetMap: 'pehla2',
      x: 69 * 32 + 16,
      y: 21 * 32 + 16,
      radius: 82,
    },
  ] as WorldInteractable[],
};
