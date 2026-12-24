import { useRef, useState } from 'react';
import type { CharacterOutfit, PlayerSave, VirtualInputState, WorldHudState } from '../types/game';
import { requestMobileFullscreenLandscape, toggleGameFullscreen } from '../utils/mobileFullscreen';

interface WorldHUDProps {
  save: PlayerSave;
  outfit: CharacterOutfit;
  hudState: WorldHudState;
  worldServerInfo?: { serverName: string; count: number; maxPlayers: number } | null;
  inArenaRoom?: boolean;
  virtualInputRef: React.MutableRefObject<VirtualInputState>;
  onInteract: () => void;
  onDismissDialogue: () => void;
  onDialogueAction: (actionId: string) => void;
  onOpenBag: () => void;
  onOpenChat: () => void;
  onOpenInvite: () => void;
  unreadChatCount: number;
  onReturnToLobby: () => void;
}

export function WorldHUD({
  save,
  outfit,
  hudState,
  worldServerInfo,
  inArenaRoom,
  virtualInputRef,
  onInteract,
  onDismissDialogue,
  onDialogueAction,
  onOpenBag,
  onOpenChat,
  onOpenInvite,
  unreadChatCount,
  onReturnToLobby,
}: WorldHUDProps) {
  const dpadRef = useRef<HTMLDivElement | null>(null);
  const [activeDir, setActiveDir] = useState({ up: false, down: false, left: false, right: false });
  const [touchRun, setTouchRun] = useState(false);
  const [dismissPortraitTip, setDismissPortraitTip] = useState(false);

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
    const deadZone = rect.width * 0.17;

    if (Math.hypot(rx, ry) < deadZone) {
      virtualInputRef.current.dx = 0;
      virtualInputRef.current.dy = 0;
      setActiveDir({ up: false, down: false, left: false, right: false });
      return;
    }

    const angle = Math.atan2(ry, rx);
    const deg = (angle * 180) / Math.PI;
    // Crisp 4-way + smooth diagonal sectors with roomy deadzone so forward/back/left/right feel clean & distinct
    const right = deg > -58 && deg < 58;
    const left = deg > 122 || deg < -122;
    const down = deg > 32 && deg < 148;
    const up = deg < -32 && deg > -148;

    virtualInputRef.current.dx = (right ? 1 : 0) - (left ? 1 : 0);
    virtualInputRef.current.dy = (down ? 1 : 0) - (up ? 1 : 0);
    setActiveDir({ up, down, left, right });
  };

  const dlg = hudState.activeDialogue;

  return (
    <div className="world-hud-layer">
      {/* Top World Status Bar (Clean — Mission Banner Removed!) */}
      <div className="hud-top">
        <div className="hud-box">
          <div className="hud-region-title rpg-pixel-font">
            {hudState.regionName} — {hudState.areaName}
          </div>
          <div className="hud-sub" style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            {save.hud.showCoordinates && (
              <span>
                {hudState.mapKey} · ({hudState.tileX}, {hudState.tileY})
              </span>
            )}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: '#fde047', fontWeight: 800 }}>
              <img src="/sprites/icons/coin.png" alt="" width={16} height={16} className="pixel-art" />
              {save.coins}
            </span>
            {worldServerInfo && (
              <span className="server-channel-pill">
                🌐 {worldServerInfo.serverName} · {worldServerInfo.count}/{worldServerInfo.maxPlayers}
              </span>
            )}
          </div>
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
          <button type="button" className="rpg-btn" onClick={() => void toggleGameFullscreen()} title="Toggle 16:9 Fullscreen">
            <span>⛶</span>
          </button>
          <button type="button" className="rpg-btn" onClick={onOpenInvite}>
            <span>📨 Invite</span>
          </button>
          <button type="button" className="rpg-btn chat-hud-btn" onClick={onOpenChat}>
            <span>💬 Chat</span>
            {unreadChatCount > 0 && <span className="chat-unread-badge">{unreadChatCount}</span>}
          </button>
          <button type="button" className="rpg-btn" onClick={onOpenBag}>
            <img src="/sprites/icons/bag.png" alt="" width={20} height={20} className="pixel-art" />
            <span>Bag</span>
          </button>
          <button type="button" className="rpg-btn rpg-btn--gold" onClick={onReturnToLobby}>
            {inArenaRoom ? '← Room' : 'Lobby'}
          </button>
        </div>
      </div>

      <div />

      {/* Mobile Portrait -> 16:9 Fullscreen Landscape One-Tap Prompt */}
      {!dismissPortraitTip && (
        <div className="mobile-rotate-pill">
          <span>📱 16:9 Fullscreen Landscape</span>
          <button
            type="button"
            className="rpg-btn rpg-btn--gold"
            style={{ padding: '0.25rem 0.65rem', fontSize: '0.74rem' }}
            onClick={() => {
              void requestMobileFullscreenLandscape();
              setDismissPortraitTip(true);
            }}
          >
            ⛶ Go Fullscreen
          </button>
          <button
            type="button"
            className="notif-close"
            aria-label="Dismiss"
            onClick={() => setDismissPortraitTip(true)}
          >
            ✕
          </button>
        </div>
      )}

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

          {/* Clean professional bottom bar — control-hint text pill removed! */}
          <div />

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
