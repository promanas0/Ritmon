import type { MoveDef, OwnedRitmon, PendingMoveLearn, RitmonSpecies } from '../../types/game';
import { resolveActiveMoveIds } from '../../game/battle/ritmonMath';
import { soundFx } from '../../game/audio/soundFx';

interface MoveLearnOverlayProps {
  pending: PendingMoveLearn;
  ritmonInst: OwnedRitmon;
  species: RitmonSpecies;
  moves: MoveDef[];
  onReplaceMove: (instanceId: string, slotIndex: number, newMoveId: string) => void;
  onSkip: () => void;
}

export function MoveLearnOverlay({
  pending,
  ritmonInst,
  species,
  moves,
  onReplaceMove,
  onSkip,
}: MoveLearnOverlayProps) {
  const moveMap = new Map(moves.map((m) => [m.id, m]));
  const newMove = moveMap.get(pending.moveId);
  const currentMoveIds = resolveActiveMoveIds(ritmonInst, species);

  if (!newMove) return null;

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Learn New Ritmon Skill">
      <section className="overlay-card overlay-card--wide">
        <div className="overlay-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
            <img
              src={`/${species.battleSprite.replace(/^public\//, '')}`}
              alt={species.name}
              width={64}
              height={64}
              className="pixel-art"
            />
            <div>
              <h2 className="dialog-title">★ NEW SKILL AT LV.{pending.levelLearned}!</h2>
              <p className="hud-sub" style={{ margin: '0.2rem 0 0', fontSize: '0.88rem', color: '#e2e8f0' }}>
                <strong>{species.name}</strong> naya power <strong>{newMove.name}</strong> seekhna chahta hai — purane
                4 skills me se kisko hata kar isko rakhna hai?
              </p>
            </div>
          </div>
        </div>

        {/* New Skill Spotlight */}
        <div className="move-learn-highlight">
          <div className="move-row-top">
            <strong className="rpg-pixel-font" style={{ color: '#fde047', fontSize: '1rem' }}>
              NEW: {newMove.name}
            </strong>
            <span className="type-chip">{newMove.type}</span>
          </div>
          <div className="move-row-meta">
            <span>{newMove.category.toUpperCase()}</span>
            <span>POWER {newMove.power || 'BUFF'}</span>
            <span>ACC {newMove.accuracy}%</span>
          </div>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.84rem', color: '#cbd5e1' }}>{newMove.desc}</p>
        </div>

        <h3 className="inspector-subhead">Select an Old Skill to Forget &amp; Replace:</h3>

        <div className="battle-move-grid">
          {currentMoveIds.map((mId, idx) => {
            const mv = moveMap.get(mId);
            if (!mv) return null;
            return (
              <button
                key={`${mId}_${idx}`}
                type="button"
                className="battle-move-btn move-replace-card"
                onClick={() => {
                  soundFx.playQuestComplete();
                  onReplaceMove(ritmonInst.instanceId, idx, newMove.id);
                }}
              >
                <div className="move-row-top">
                  <strong>{mv.name}</strong>
                  <span className="type-chip">{mv.type}</span>
                </div>
                <div className="move-row-meta">
                  <span>{mv.category.toUpperCase()}</span>
                  <span>PWR {mv.power || 'BUFF'}</span>
                  <span>ACC {mv.accuracy}%</span>
                </div>
                <span className="move-replace-cta">↻ Replace This Skill</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="rpg-action-btn rpg-action-btn--neutral"
            onClick={() => {
              soundFx.playUiConfirm();
              onSkip();
            }}
          >
            ✖ Don&apos;t Learn {newMove.name}
          </button>
        </div>
      </section>
    </div>
  );
}
