interface BattleMapBackdropProps {
  mapKey?: string;
}

const CAVE_BATTLE_MAPS = new Set(['pehla4_hiddencave', 'pehla6', 'pehla10', 'pehla11']);

function isCaveBattleMap(mapKey?: string): boolean {
  if (!mapKey) return false;
  return CAVE_BATTLE_MAPS.has(mapKey) || mapKey.toLowerCase().includes('cave');
}

/**
 * Premium HD 2D MOBA-Style Hand-Painted Battle Arena Backdrop:
 * - Underground Caves (pehla4_hiddencave, pehla6, pehla10, pehla11) render the glowing Crystal Cave Battle Ground!
 * - Outdoor Villages, Forests, Mountains, Jungle & Crownvale Kingdom render the sunlit Hand-Painted 2D MOBA Clearing!
 */
export function BattleMapBackdrop({ mapKey }: BattleMapBackdropProps) {
  const inCave = isCaveBattleMap(mapKey);

  return (
    <div className="battle-cave-bg" aria-hidden="true">
      <img
        src={inCave ? '/sprites/battle/cave_battle_bg.jpg' : '/sprites/ui/moba_battle_bg.jpg'}
        alt=""
        className="battle-cave-bg-img"
      />
      <div className="battle-cave-bg-glow" />
    </div>
  );
}
