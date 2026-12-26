import type { BattleRequest, RitmonSpecies } from '../../types/game';

export interface WildPoolEntry {
  speciesId: string;
  minLevel: number;
  maxLevel: number;
  weight: number;
  /** Fierce/rare wild Ritmons ambush you and block RUN! */
  fierce?: boolean;
}

export interface TrainerNpcDef {
  id: string;
  name: string;
  title: string;
  outfitId: string;
  tileX: number;
  tileY: number;
  introLine: string;
  defeatedLine: string;
  enemies: { speciesId: string; level: number }[];
  rewardCoins: number;
  rewardPlayerXp: number;
  isFirstRival?: boolean;
}

/**
 * Hidden tall-grass / cave wild encounter pools per outdoor/cave map.
 * Normal wilds allow RUN; fierce/rare ambushes lock RUN ("kuch kuch mai run nhi kar paoge")!
 */
export const MAP_ENCOUNTER_POOLS: Record<string, WildPoolEntry[]> = {
  pehla: [
    { speciesId: 'lilbloom', minLevel: 2, maxLevel: 4, weight: 28 },
    { speciesId: 'beefy', minLevel: 2, maxLevel: 4, weight: 24 },
    { speciesId: 'wingy', minLevel: 3, maxLevel: 4, weight: 20 },
    { speciesId: 'aquapup', minLevel: 3, maxLevel: 4, weight: 14 },
    { speciesId: 'crabby', minLevel: 3, maxLevel: 5, weight: 10 },
    { speciesId: 'electro', minLevel: 4, maxLevel: 5, weight: 8, fierce: true },
  ],
  pehla2: [
    { speciesId: 'plantoo', minLevel: 5, maxLevel: 7, weight: 26 },
    { speciesId: 'toxic', minLevel: 5, maxLevel: 7, weight: 22 },
    { speciesId: 'goofy', minLevel: 5, maxLevel: 7, weight: 18 },
    { speciesId: 'jelly', minLevel: 6, maxLevel: 7, weight: 14 },
    { speciesId: 'candy', minLevel: 6, maxLevel: 8, weight: 12 },
    { speciesId: 'wolfie', minLevel: 7, maxLevel: 8, weight: 10, fierce: true },
  ],
  pehla3: [
    { speciesId: 'beefy', minLevel: 6, maxLevel: 8, weight: 30 },
    { speciesId: 'wingy', minLevel: 7, maxLevel: 8, weight: 25 },
    { speciesId: 'electro', minLevel: 7, maxLevel: 9, weight: 20 },
    { speciesId: 'crown', minLevel: 8, maxLevel: 9, weight: 10, fierce: true },
  ],
  pehla4: [
    { speciesId: 'rocky', minLevel: 9, maxLevel: 11, weight: 26 },
    { speciesId: 'icey', minLevel: 9, maxLevel: 11, weight: 24 },
    { speciesId: 'pengu', minLevel: 10, maxLevel: 12, weight: 20 },
    { speciesId: 'frosty', minLevel: 10, maxLevel: 12, weight: 16 },
    { speciesId: 'metal', minLevel: 11, maxLevel: 13, weight: 12, fierce: true },
  ],
  pehla4_5: [
    { speciesId: 'crown', minLevel: 10, maxLevel: 12, weight: 26 },
    { speciesId: 'wolfie', minLevel: 10, maxLevel: 13, weight: 24 },
    { speciesId: 'electro', minLevel: 11, maxLevel: 13, weight: 20 },
    { speciesId: 'pandro', minLevel: 11, maxLevel: 13, weight: 18 },
    { speciesId: 'metal', minLevel: 12, maxLevel: 14, weight: 12, fierce: true },
  ],
  pehla5: [
    { speciesId: 'mushy', minLevel: 12, maxLevel: 14, weight: 26 },
    { speciesId: 'spicy', minLevel: 12, maxLevel: 14, weight: 24 },
    { speciesId: 'pandro', minLevel: 13, maxLevel: 15, weight: 20 },
    { speciesId: 'drago', minLevel: 14, maxLevel: 15, weight: 14, fierce: true },
    { speciesId: 'rexx', minLevel: 14, maxLevel: 16, weight: 10, fierce: true },
  ],
  pehla6: [
    { speciesId: 'shadowy', minLevel: 15, maxLevel: 17, weight: 28 },
    { speciesId: 'skully', minLevel: 15, maxLevel: 17, weight: 24 },
    { speciesId: 'tentak', minLevel: 16, maxLevel: 18, weight: 20 },
    { speciesId: 'ghosty', minLevel: 16, maxLevel: 18, weight: 14, fierce: true },
  ],
  pehla7: [
    { speciesId: 'mummy', minLevel: 18, maxLevel: 20, weight: 28 },
    { speciesId: 'clocky', minLevel: 18, maxLevel: 20, weight: 26 },
    { speciesId: 'bonez', minLevel: 19, maxLevel: 21, weight: 24 },
    { speciesId: 'sandwarrior', minLevel: 20, maxLevel: 22, weight: 12, fierce: true },
  ],
  pehla8: [
    { speciesId: 'aquapup', minLevel: 14, maxLevel: 16, weight: 32 },
    { speciesId: 'crabby', minLevel: 15, maxLevel: 17, weight: 28 },
    { speciesId: 'jelly', minLevel: 15, maxLevel: 17, weight: 24 },
    { speciesId: 'oceanlurker', minLevel: 17, maxLevel: 19, weight: 10, fierce: true },
  ],
  pehla9: [
    { speciesId: 'plantbeast', minLevel: 21, maxLevel: 24, weight: 26 },
    { speciesId: 'toxicrog', minLevel: 21, maxLevel: 24, weight: 24 },
    { speciesId: 'mushroomer', minLevel: 22, maxLevel: 24, weight: 20 },
    { speciesId: 'nagaqueen', minLevel: 23, maxLevel: 25, weight: 14, fierce: true },
  ],
  pehla10: [
    { speciesId: 'lavaguard', minLevel: 24, maxLevel: 27, weight: 26 },
    { speciesId: 'tentakra', minLevel: 25, maxLevel: 28, weight: 24 },
    { speciesId: 'ghostblade', minLevel: 25, maxLevel: 28, weight: 20 },
    { speciesId: 'necroknight', minLevel: 27, maxLevel: 29, weight: 14, fierce: true },
  ],
  pehla11: [
    { speciesId: 'stormfang', minLevel: 28, maxLevel: 31, weight: 24 },
    { speciesId: 'phoenixblaze', minLevel: 29, maxLevel: 32, weight: 20, fierce: true },
    { speciesId: 'dracor', minLevel: 30, maxLevel: 33, weight: 18, fierce: true },
    { speciesId: 'void_evo', minLevel: 31, maxLevel: 35, weight: 14, fierce: true },
  ],
};

export const MAP_TRAINERS: Record<string, TrainerNpcDef[]> = {
  pehla: [
    {
      id: 'rival_kai_first',
      name: 'Rival Kai',
      title: 'Rival Duelist',
      outfitId: 'dlicom_orange',
      tileX: 49,
      tileY: 15,
      introLine:
        "Rival Kai: Wait up! Just got your first Ritmon from the Lab? Let's test our starters in a real duel right now!",
      defeatedLine:
        'Rival Kai: Whoa, you really beat me! Walk in the tall grass to ambush wild Ritmons, heal at the Inn, and head east to the Forest Maze!',
      enemies: [{ speciesId: 'firebud', level: 4 }],
      rewardCoins: 150,
      rewardPlayerXp: 50,
      isFirstRival: true,
    },
    {
      id: 'trainer_scout_leo',
      name: 'Scout Leo',
      title: 'East Road Guardian',
      outfitId: 'npc_guide',
      tileX: 58,
      tileY: 21,
      introLine:
        'Scout Leo: Hold on! To travel past East Road into the Forest Maze, you must defeat me in a Ritmon battle first! Ready?',
      defeatedLine: 'Scout Leo: Incredible battle! You may pass — Father Ramesh is waiting just ahead on the road.',
      enemies: [
        { speciesId: 'beefy', level: 4 },
        { speciesId: 'lilbloom', level: 5 },
      ],
      rewardCoins: 180,
      rewardPlayerXp: 65,
    },
  ],
  pehla2: [
    {
      id: 'trainer_ranger_mira',
      name: 'Ranger Mira',
      title: 'Forest Ranger',
      outfitId: 'npc_gardener',
      tileX: 16,
      tileY: 20,
      introLine: 'Ranger Mira: Many trainers get lost in this Forest Maze. Show me your battle spirit!',
      defeatedLine: 'Ranger Mira: Well fought! Follow the eastern paths to reach the river crossing.',
      enemies: [
        { speciesId: 'plantoo', level: 6 },
        { speciesId: 'toxic', level: 6 },
      ],
      rewardCoins: 220,
      rewardPlayerXp: 80,
    },
  ],
  pehla3: [
    {
      id: 'trainer_zane',
      name: 'Mystic Zane',
      title: 'Shop Village Ace',
      outfitId: 'npc_mystic',
      tileX: 35,
      tileY: 27,
      introLine: "Mystic Zane: Stocked up at the Grand Item Shop? Let's have a match in the square!",
      defeatedLine: 'Mystic Zane: Great match! Remember, two of the eastern paths loop back — find the real exit!',
      enemies: [
        { speciesId: 'crabby', level: 8 },
        { speciesId: 'electro', level: 8 },
      ],
      rewardCoins: 280,
      rewardPlayerXp: 100,
    },
  ],
  pehla4: [
    {
      id: 'trainer_hiker_brock',
      name: 'Forge Dax',
      title: 'Mountain Blacksmith',
      outfitId: 'npc_blacksmith',
      tileX: 38,
      tileY: 24,
      introLine: "Forge Dax: Only tough Ritmons survive the Frost Mountain Pass! Show me what you've got!",
      defeatedLine: 'Forge Dax: You crushed my rock team! Keep an eye out for a hidden cave in the northern cliffs.',
      enemies: [
        { speciesId: 'rocky', level: 10 },
        { speciesId: 'frosty', level: 11 },
      ],
      rewardCoins: 350,
      rewardPlayerXp: 130,
    },
  ],
  pehla5: [
    {
      id: 'trainer_jungle_aria',
      name: 'Tracker Vex',
      title: 'Jungle Gatekeeper',
      outfitId: 'npc_guide',
      tileX: 44,
      tileY: 25,
      introLine: 'Tracker Vex: Nobody enters the Giant Mountain Cave without proving their strength against my jungle squad!',
      defeatedLine: 'Tracker Vex: Well earned! The ancient stone gate ahead leads deep into the Underground Cave.',
      enemies: [
        { speciesId: 'pandro', level: 13 },
        { speciesId: 'drago', level: 14 },
      ],
      rewardCoins: 420,
      rewardPlayerXp: 155,
    },
  ],
  pehla6: [
    {
      id: 'trainer_cave_orion',
      name: 'Delver Orion',
      title: 'Crystal Cavern Explorer',
      outfitId: 'npc_mystic',
      tileX: 42,
      tileY: 26,
      introLine: 'Delver Orion: The underground crystals amplify Ritmon power! Defeat me before you cross to the Lost Ruins!',
      defeatedLine: 'Delver Orion: Remarkable teamwork! Head north out of the caverns to discover the Ancient Ruins.',
      enemies: [
        { speciesId: 'shadowy', level: 16 },
        { speciesId: 'ghosty', level: 17 },
      ],
      rewardCoins: 480,
      rewardPlayerXp: 175,
    },
  ],
  pehla7: [
    {
      id: 'trainer_ruins_lyra',
      name: 'Scholar Lyra',
      title: 'Temple Relic Keeper',
      outfitId: 'npc_professor',
      tileX: 42,
      tileY: 28,
      introLine: 'Scholar Lyra: These ancient ruins test every adventurer. Defeat my ruin guardians to enter the Lost Temple!',
      defeatedLine: 'Scholar Lyra: You are worthy of the temple! Step inside the sanctuary ahead.',
      enemies: [
        { speciesId: 'mummy', level: 19 },
        { speciesId: 'clocky', level: 20 },
      ],
      rewardCoins: 520,
      rewardPlayerXp: 190,
    },
  ],
  pehla8: [
    {
      id: 'trainer_ace_nova',
      name: 'Ace Nova',
      title: 'Riverside Champion',
      outfitId: 'npc_mystic',
      tileX: 33,
      tileY: 29,
      introLine: 'Ace Nova: Welcome to Riverside Marketplace! Care to test your team against a veteran?',
      defeatedLine: "Ace Nova: Impressive! Don't forget to heal up at Nurse Mira's Healing Centre right over there.",
      enemies: [
        { speciesId: 'pengu', level: 15 },
        { speciesId: 'stormfang', level: 17 },
      ],
      rewardCoins: 550,
      rewardPlayerXp: 200,
    },
  ],
};

export function buildTrainerBattleRequest(
  trainer: TrainerNpcDef,
  playerStarterId?: string,
  mapKey = 'pehla'
): BattleRequest {
  let enemies = trainer.enemies;
  if (trainer.isFirstRival) {
    const rivalSpecies =
      playerStarterId === 'firebud' ? 'lilbloom' : playerStarterId === 'aquapup' ? 'firebud' : 'aquapup';
    enemies = [{ speciesId: rivalSpecies, level: 4 }];
  }
  return {
    kind: trainer.isFirstRival ? 'rival' : 'trainer',
    mapKey,
    trainerId: trainer.id,
    opponentName: trainer.name,
    opponentTitle: trainer.title,
    introLine: trainer.introLine,
    enemies,
    rewardCoins: trainer.rewardCoins,
    rewardPlayerXp: trainer.rewardPlayerXp,
    canRun: false,
    canCapture: false,
  };
}

export function buildWildBattleRequest(
  speciesId: string,
  speciesName: string,
  level: number,
  fierce = false,
  mapKey = 'pehla'
): BattleRequest {
  return {
    kind: 'wild',
    mapKey,
    opponentName: fierce ? `Fierce ${speciesName}` : `Wild ${speciesName}`,
    opponentTitle: fierce ? 'Fierce Ambush' : 'Wild Ritmon',
    introLine: fierce
      ? `A fierce ${speciesName} (Lv.${level}) ambushed you from the tall grass! It blocks your escape — you can't run!`
      : `A wild ${speciesName} (Lv.${level}) jumped out from the tall grass!`,
    enemies: [{ speciesId, level }],
    rewardCoins: (fierce ? 85 : 45) + level * 12,
    rewardPlayerXp: (fierce ? 38 : 22) + level * 6,
    canRun: !fierce,
    canCapture: true,
  };
}

export function rollGrassEncounter(
  mapKey: string,
  ritmons: RitmonSpecies[]
): { speciesId: string; speciesName: string; spriteUrl: string; level: number; fierce: boolean; request: BattleRequest } | null {
  const pool = MAP_ENCOUNTER_POOLS[mapKey];
  if (!pool || pool.length === 0) return null;

  const totalWeight = pool.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * totalWeight;
  let picked = pool[0];
  for (const entry of pool) {
    r -= entry.weight;
    if (r <= 0) {
      picked = entry;
      break;
    }
  }

  const level = picked.minLevel + Math.floor(Math.random() * (picked.maxLevel - picked.minLevel + 1));
  // Fierce entries always block Run; normal wilds also have a small 15% fierce ambush chance!
  const fierce = Boolean(picked.fierce) || Math.random() < 0.15;
  const sp = ritmons.find((m) => m.id === picked.speciesId);
  const speciesName = sp?.name ?? picked.speciesId;
  const spriteUrl = sp ? `/${sp.overworldSprite.replace(/^public\//, '')}` : `/sprites/ritmons/overworld/${picked.speciesId}.png`;

  return {
    speciesId: picked.speciesId,
    speciesName,
    spriteUrl,
    level,
    fierce,
    request: buildWildBattleRequest(picked.speciesId, speciesName, level, fierce, mapKey),
  };
}
