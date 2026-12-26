import { useEffect, useRef, useState } from 'react';
import type { CharacterOutfit, PlayerSave, VirtualInputState, WorldHudState } from '../types/game';
import { voicePack } from '../game/audio/voicePack';

interface WorldHUDProps {
  save: PlayerSave;
  outfit: CharacterOutfit;
  hudState: WorldHudState;
  inArenaRoom?: boolean;
  isSpectator?: boolean;
  arenaRoundBanner?: string | null;
  onOpenArenaLeaderboard?: () => void;
  onOpenMap?: () => void;
  onOpenProfile?: () => void;
  onOpenAdmin?: () => void;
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
  inArenaRoom,
  isSpectator,
  arenaRoundBanner,
  onOpenArenaLeaderboard,
  onOpenMap,
  onOpenProfile,
  onOpenAdmin,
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
  const upArmRef = useRef<HTMLDivElement | null>(null);
  const downArmRef = useRef<HTMLDivElement | null>(null);
  const leftArmRef = useRef<HTMLDivElement | null>(null);
  const rightArmRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastDirRef = useRef<'none' | 'up' | 'down' | 'left' | 'right'>('none');
  const [touchRun, setTouchRun] = useState(false);
  const [voiceOn, setVoiceOn] = useState(() => voicePack.isEnabled());
  const lastSpokenSigRef = useRef<string>('');

  useEffect(() => voicePack.subscribe(() => setVoiceOn(voicePack.isEnabled())), []);

  // Zero-React-re-render DOM class toggle + pure 4-way cardinal lock eliminates direction-switch stutter on mobile!
  const applyCardinalDir = (dir: 'none' | 'up' | 'down' | 'left' | 'right') => {
    virtualInputRef.current.dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    virtualInputRef.current.dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
    if (lastDirRef.current === dir) return;
    lastDirRef.current = dir;
    upArmRef.current?.classList.toggle('is-pressed', dir === 'up');
    downArmRef.current?.classList.toggle('is-pressed', dir === 'down');
    leftArmRef.current?.classList.toggle('is-pressed', dir === 'left');
    rightArmRef.current?.classList.toggle('is-pressed', dir === 'right');
  };

  const updateDpadFromPointer = (e: React.PointerEvent<HTMLDivElement>, active: boolean) => {
    const el = dpadRef.current;
    if (!el || !active) {
      activePointerIdRef.current = null;
      applyCardinalDir('none');
      return;
    }

    const rect = el.getBoundingClientRect();
    const rx = e.clientX - (rect.left + rect.width / 2);
    const ry = e.clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(rx, ry);
    const wasMoving = lastDirRef.current !== 'none';
    const deadZone = rect.width * (wasMoving ? 0.07 : 0.12);

    if (dist < deadZone) {
      applyCardinalDir('none');
      return;
    }

    const ax = Math.abs(rx);
    const ay = Math.abs(ry);
    const prev = lastDirRef.current;
    // Slight axis hysteresis prevents 45-degree edge flicker when tapping a new arm!
    const horizBias = prev === 'left' || prev === 'right' ? 1.12 : prev === 'up' || prev === 'down' ? 0.88 : 1;
    if (ax * horizBias >= ay) {
      applyCardinalDir(rx >= 0 ? 'right' : 'left');
    } else {
      applyCardinalDir(ry >= 0 ? 'down' : 'up');
    }
  };

  const dlg = hudState.activeDialogue;

  useEffect(() => {
    if (!dlg) {
      lastSpokenSigRef.current = '';
      voicePack.stop();
      return;
    }
    const sig = `${dlg.title}|${dlg.body}`;
    if (sig === lastSpokenSigRef.current) return;
    lastSpokenSigRef.current = sig;
    voicePack.speakDialogue(dlg.title, dlg.body);
  }, [dlg]);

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
            {arenaRoundBanner && <span className="server-channel-pill">{arenaRoundBanner}</span>}
          </div>
        </div>

        <div className="hud-box" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className="hud-profile-trigger"
            onClick={onOpenProfile}
            title="Edit Profile Picture & Name"
          >
            <img
              src={save.profileAvatar || outfit.portrait}
              alt=""
              width={32}
              height={32}
              className="pixel-art profile-avatar"
            />
            {!save.hud.compactMode && (
              <div style={{ textAlign: 'start' }}>
                <div style={{ fontWeight: 800, fontSize: '0.84rem' }}>{save.displayName}</div>
                <div className="hud-sub">
                  LV.{save.level} · {save.activeTeamIds.length}/3 Team
                </div>
              </div>
            )}
          </button>
          {inArenaRoom && onOpenArenaLeaderboard && (
            <button type="button" className="rpg-btn rpg-btn--gold" onClick={onOpenArenaLeaderboard}>
              🏆 Leaderboard
            </button>
          )}
          {onOpenAdmin && (
            <button type="button" className="rpg-btn rpg-btn--gold" onClick={onOpenAdmin}>
              🛡 Admin
            </button>
          )}
          <button
            type="button"
            className="rpg-btn"
            onClick={() => voicePack.toggle()}
            title={voiceOn ? 'English Voice Pack: ON (Tap to Mute)' : 'English Voice Pack: OFF (Tap to Enable)'}
          >
            <span>{voiceOn ? '🔊' : '🔇'}</span>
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

      {isSpectator ? (
        <div className="spectator-banner">
          👁 SPECTATOR MODE — Watching remaining fighters until this round ends...
        </div>
      ) : (
        <div />
      )}

      {/* Bottom BIG RPG NPC Dialogue + Clean Action Buttons */}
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
                <button
                  type="button"
                  onClick={() => {
                    if (voiceOn) voicePack.speakDialogue(dlg.title, dlg.body);
                    else {
                      voicePack.setEnabled(true);
                      voicePack.speakDialogue(dlg.title, dlg.body);
                    }
                  }}
                  title="Replay Voice"
                  style={{
                    marginLeft: 'auto',
                    background: 'rgba(15, 23, 42, 0.7)',
                    border: '1px solid rgba(148, 163, 184, 0.4)',
                    borderRadius: '6px',
                    color: '#fde047',
                    padding: '0.15rem 0.45rem',
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  {voiceOn ? '🔊 Speak' : '🔇 Voice Off'}
                </button>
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
              {hudState.nearbyInteractable.label}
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
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) return;
              activePointerIdRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore capture error on older mobile WebViews
              }
              updateDpadFromPointer(e, true);
            }}
            onPointerMove={(e) => {
              if (activePointerIdRef.current !== e.pointerId) return;
              updateDpadFromPointer(e, true);
            }}
            onPointerUp={(e) => {
              if (activePointerIdRef.current !== e.pointerId) return;
              updateDpadFromPointer(e, false);
            }}
            onPointerCancel={(e) => {
              if (activePointerIdRef.current !== e.pointerId) return;
              updateDpadFromPointer(e, false);
            }}
            onLostPointerCapture={(e) => {
              if (activePointerIdRef.current !== e.pointerId) return;
              updateDpadFromPointer(e, false);
            }}
          >
            <div ref={upArmRef} className="emu-dpad-arm emu-dpad-arm--up">▲</div>
            <div ref={downArmRef} className="emu-dpad-arm emu-dpad-arm--down">▼</div>
            <div ref={leftArmRef} className="emu-dpad-arm emu-dpad-arm--left">◀</div>
            <div ref={rightArmRef} className="emu-dpad-arm emu-dpad-arm--right">▶</div>
            <div className="emu-dpad-center" />
          </div>

          {/* Clean professional bottom bar — control-hint text pill removed! */}
          <div />

          {/* Bottom-Right: Clean Pro 4-Button Diamond (Top=B Bag, Right=M Map, Bottom=R Run, Left=A Attack/Interact) */}
          <div className="emu-diamond" aria-label="Action buttons">
            <button type="button" className="emu-btn emu-btn--triangle" aria-label="Bag" onClick={onOpenBag}>
              <span className="emu-glyph">B</span>
            </button>
            <button
              type="button"
              className={`emu-btn emu-btn--square ${hudState.nearbyInteractable ? 'is-ready' : ''}`}
              aria-label="Attack or Interact"
              onClick={onInteract}
            >
              <span className="emu-glyph">A</span>
            </button>
            <button
              type="button"
              className="emu-btn emu-btn--circle"
              aria-label="Map"
              onClick={() => onOpenMap?.()}
            >
              <span className="emu-glyph">M</span>
            </button>
            <button
              type="button"
              className={`emu-btn emu-btn--cross ${touchRun ? 'is-active' : ''}`}
              aria-label="Run"
              aria-pressed={touchRun}
              onClick={() => {
                setTouchRun((prev) => {
                  const next = !prev;
                  virtualInputRef.current.running = next;
                  return next;
                });
              }}
            >
              <span className="emu-glyph">R</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
