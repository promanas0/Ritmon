import { useRef, useState } from 'react';
import type { CharacterOutfit, PlayerSave, VirtualInputState, WorldHudState } from '../types/game';

interface WorldHUDProps {
  save: PlayerSave;
  outfit: CharacterOutfit;
  hudState: WorldHudState;
  virtualInputRef: React.MutableRefObject<VirtualInputState>;
  onInteract: () => void;
  onDismissDialogue: () => void;
  onDialogueAction: (actionId: string) => void;
  onOpenBag: () => void;
  onOpenChat: () => void;
  unreadChatCount: number;
  onReturnToLobby: () => void;
}

export function WorldHUD({
  save,
  outfit,
  hudState,
  virtualInputRef,
  onInteract,
  onDismissDialogue,
  onDialogueAction,
  onOpenBag,
  onOpenChat,
  unreadChatCount,
  onReturnToLobby,
}: WorldHUDProps) {
  const dpadRef = useRef<HTMLDivElement | null>(null);
  const [activeDir, setActiveDir] = useState({ up: false, down: false, left: false, right: false });
  const [touchRun, setTouchRun] = useState(false);

  const updateDpadFromPointer = (e: React.PointerEvent<HTMLDivElement>, active: boolean) => {
    const el = dpadRef.current;
    if (!el || !active) {
      virtualInputRef.current.dx = 0;
      virtualInputRef.current.dy = 0;
      setActiveDir({ up: false, down: false, left: false, right: false });
      return;
    }

    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rx = e.clientX - cx;
    const ry = e.clientY - cy;
    const deadZone = rect.width * 0.11;

    if (Math.hypot(rx, ry) < deadZone) {
      virtualInputRef.current.dx = 0;
      virtualInputRef.current.dy = 0;
      setActiveDir({ up: false, down: false, left: false, right: false });
      return;
    }

    const angle = Math.atan2(ry, rx);
    const deg = (angle * 180) / Math.PI;
    const right = deg > -67.5 && deg < 67.5;
    const left = deg > 112.5 || deg < -112.5;
    const down = deg > 22.5 && deg < 157.5;
    const up = deg < -22.5 && deg > -157.5;

    virtualInputRef.current.dx = (right ? 1 : 0) - (left ? 1 : 0);
    virtualInputRef.current.dy = (down ? 1 : 0) - (up ? 1 : 0);
    setActiveDir({ up, down, left, right });
  };

  // Active Mission Banner text
  const missionBanner = (() => {
    if (!save.starterChosen) return 'MISSION: Pick your Starter Ritmon inside Research Lab!';
    if (!save.firstRivalDefeated) return 'MISSION: Defeat Rival Kai outside the Lab!';
    if (hudState.mapKey === 'pehla' && save.lostGirlQuest === 'not_started') {
      return 'MISSION: Beat Scout Leo & talk to Father Ramesh on East Road!';
    }
    if (save.lostGirlQuest === 'accepted') {
      return 'MISSION: Find lost girl Meera beside the village houses!';
    }
    if (save.lostGirlQuest === 'escorting') {
      return 'ESCORT: Lead Meera safely back to Father Ramesh at East Road!';
    }
    return null;
  })();

  const dlg = hudState.activeDialogue;

  return (
    <div className="world-hud-layer">
      {/* Top World Status Bar + Active Mission Pill */}
      <div className="hud-top">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div className="hud-box">
            <div className="hud-region-title rpg-pixel-font">
              {hudState.regionName} — {hudState.areaName}
            </div>
            {save.hud.showCoordinates && (
              <div className="hud-sub" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span>
                  {hudState.mapKey} · ({hudState.tileX}, {hudState.tileY})
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: '#fde047', fontWeight: 800 }}>
                  <img src="/sprites/icons/coin.png" alt="" width={16} height={16} className="pixel-art" />
                  {save.coins}
                </span>
              </div>
            )}
          </div>

          {missionBanner && (
            <div className="mission-tracker-pill">
              <span className="mission-tracker-icon">📜</span>
              <span>{missionBanner}</span>
            </div>
          )}
        </div>

        <div className="hud-box" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <img src={outfit.portrait} alt="" width={32} height={32} className="pixel-art" />
          {!save.hud.compactMode && (
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>{save.displayName}</div>
              <div className="hud-sub">
                LV.{save.level} · {save.activeTeamIds.length}/3 Team
              </div>
            </div>
          )}
          <button type="button" className="rpg-btn chat-hud-btn" onClick={onOpenChat}>
            <span>💬 Chat</span>
            {unreadChatCount > 0 && <span className="chat-unread-badge">{unreadChatCount}</span>}
          </button>
          <button type="button" className="rpg-btn" onClick={onOpenBag}>
            <img src="/sprites/icons/bag.png" alt="" width={20} height={20} className="pixel-art" />
            <span>Bag</span>
          </button>
          <button type="button" className="rpg-btn rpg-btn--gold" onClick={onReturnToLobby}>
            Lobby
          </button>
        </div>
      </div>

      <div />

      {/* Bottom BIG RPG NPC Dialogue + PS5 / Handheld Emulator Controller */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
        {dlg ? (
          <section className="rpg-dialogue-modal" role="dialog" aria-label={dlg.title}>
            {dlg.portrait && (
              <div className="rpg-dialogue-portrait-box">
                <img src={dlg.portrait} alt={dlg.title} width={88} height={88} className="pixel-art" />
              </div>
            )}
            <div className="rpg-dialogue-content">
              <div className="rpg-dialogue-head">
                <span className="rpg-dialogue-speaker rpg-pixel-font">{dlg.title}</span>
                {dlg.tag && <span className="rpg-dialogue-tag">{dlg.tag}</span>}
              </div>
              <p className="rpg-dialogue-text">{dlg.body}</p>
              <div className="rpg-dialogue-actions">
                {dlg.actions && dlg.actions.length > 0 ? (
                  dlg.actions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      className={`rpg-action-btn rpg-action-btn--${act.variant ?? 'accept'}`}
                      onClick={() => onDialogueAction(act.id)}
                    >
                      {act.label}
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    className="rpg-action-btn rpg-action-btn--accept"
                    onClick={onDismissDialogue}
                  >
                    ▶ Continue
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : (
          hudState.nearbyInteractable && (
            <button type="button" className="interact-prompt" onClick={onInteract}>
              [E / ✕] {hudState.nearbyInteractable.label}
            </button>
          )
        )}

        <div className="hud-bottom emu-controller-bar">
          {/* Bottom-Left: Tactile PS5 / Handheld Cross D-Pad */}
          <div
            ref={dpadRef}
            className="emu-dpad"
            role="application"
            aria-label="Emulator directional D-Pad"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updateDpadFromPointer(e, true);
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0) updateDpadFromPointer(e, true);
            }}
            onPointerUp={(e) => updateDpadFromPointer(e, false)}
            onPointerCancel={(e) => updateDpadFromPointer(e, false)}
          >
            <div className={`emu-dpad-arm emu-dpad-arm--up ${activeDir.up ? 'is-pressed' : ''}`}>▲</div>
            <div className={`emu-dpad-arm emu-dpad-arm--down ${activeDir.down ? 'is-pressed' : ''}`}>▼</div>
            <div className={`emu-dpad-arm emu-dpad-arm--left ${activeDir.left ? 'is-pressed' : ''}`}>◀</div>
            <div className={`emu-dpad-arm emu-dpad-arm--right ${activeDir.right ? 'is-pressed' : ''}`}>▶</div>
            <div className="emu-dpad-center" />
          </div>

          {save.hud.showControlsHint && !save.hud.compactMode && (
            <div className="hud-box emu-hint-pill">
              WASD / D-Pad: Move · Shift / ○: Sprint · E / ✕: Interact · △: Bag
            </div>
          )}

          {/* Bottom-Right: PS5 / Emulator 4-Button Face Diamond */}
          <div className="emu-diamond" aria-label="PlayStation style action buttons">
            <button type="button" className="emu-btn emu-btn--triangle" aria-label="Open Bag" onClick={onOpenBag}>
              <span className="emu-glyph">△</span>
              <span className="emu-sublabel">BAG</span>
            </button>
            <button type="button" className="emu-btn emu-btn--square" aria-label="Return to Lobby" onClick={onReturnToLobby}>
              <span className="emu-glyph">□</span>
              <span className="emu-sublabel">LOBBY</span>
            </button>
            <button
              type="button"
              className={`emu-btn emu-btn--circle ${touchRun ? 'is-active' : ''}`}
              aria-label="Toggle Sprint"
              aria-pressed={touchRun}
              onClick={() => {
                setTouchRun((prev) => {
                  const next = !prev;
                  virtualInputRef.current.running = next;
                  return next;
                });
              }}
            >
              <span className="emu-glyph">○</span>
              <span className="emu-sublabel">{touchRun ? 'FAST' : 'RUN'}</span>
            </button>
            <button
              type="button"
              className={`emu-btn emu-btn--cross ${hudState.nearbyInteractable ? 'is-ready' : ''}`}
              aria-label="Interact"
              onClick={onInteract}
            >
              <span className="emu-glyph">✕</span>
              <span className="emu-sublabel">ACT</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
