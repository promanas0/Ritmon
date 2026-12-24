import type { LiveNotification } from '../../state/useGlobalChat';
import { soundFx } from '../../game/audio/soundFx';

interface NotificationsOverlayProps {
  notifications: LiveNotification[];
  onAcceptFriend: (requestId: string, notifId: string) => void;
  onDeclineFriend: (requestId: string, notifId: string) => void;
  onJoinInvite: (n: Extract<LiveNotification, { kind: 'map_invite' }>) => void;
  onRespondPvp: (n: Extract<LiveNotification, { kind: 'pvp_challenge' }>, accept: boolean) => void;
  onDismiss: (id: string) => void;
}

export function NotificationsOverlay({
  notifications,
  onAcceptFriend,
  onDeclineFriend,
  onJoinInvite,
  onRespondPvp,
  onDismiss,
}: NotificationsOverlayProps) {
  if (notifications.length === 0) return null;

  return (
    <div className="notif-stack" role="region" aria-label="Live game notifications">
      {notifications.map((n) => {
        if (n.kind === 'info') {
          return (
            <div key={n.id} className="notif-toast notif-toast--info">
              <span>{n.text}</span>
              <button type="button" className="notif-close" onClick={() => onDismiss(n.id)}>
                ✕
              </button>
            </div>
          );
        }

        if (n.kind === 'friend_request') {
          return (
            <div key={n.id} className="notif-toast notif-toast--friend">
              <div className="notif-body">
                <strong>👤 Friend Request</strong>
                <span>
                  {n.fromName} ({n.fromCode} · LV.{n.level}) wants to be friends!
                </span>
              </div>
              <div className="notif-actions">
                <button
                  type="button"
                  className="rpg-action-btn rpg-action-btn--accept"
                  style={{ padding: '0.35rem 0.7rem', fontSize: '0.72rem' }}
                  onClick={() => {
                    soundFx.playQuestComplete();
                    onAcceptFriend(n.requestId, n.id);
                  }}
                >
                  ✔ Accept
                </button>
                <button
                  type="button"
                  className="rpg-action-btn rpg-action-btn--neutral"
                  style={{ padding: '0.35rem 0.6rem', fontSize: '0.72rem' }}
                  onClick={() => onDeclineFriend(n.requestId, n.id)}
                >
                  ✖
                </button>
              </div>
            </div>
          );
        }

        if (n.kind === 'map_invite') {
          return (
            <div key={n.id} className="notif-toast notif-toast--invite">
              <div className="notif-body">
                <strong>📨 Map Invite · {n.serverName}</strong>
                <span>
                  {n.fromName} invited you to <strong>{n.areaName}</strong>!
                </span>
              </div>
              <div className="notif-actions">
                <button
                  type="button"
                  className="rpg-action-btn rpg-action-btn--accept"
                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.74rem' }}
                  onClick={() => {
                    soundFx.playUiConfirm();
                    onJoinInvite(n);
                  }}
                >
                  ✔ JOIN MAP ▶
                </button>
                <button
                  type="button"
                  className="rpg-action-btn rpg-action-btn--neutral"
                  style={{ padding: '0.35rem 0.6rem', fontSize: '0.72rem' }}
                  onClick={() => onDismiss(n.id)}
                >
                  ✖
                </button>
              </div>
            </div>
          );
        }

        return (
          <div key={n.id} className="notif-toast notif-toast--pvp">
            <div className="notif-body">
              <strong>⚔ PvP Battle Challenge!</strong>
              <span>
                {n.fromName} (LV.{n.level}) challenged you to a Ritmon Duel!
              </span>
            </div>
            <div className="notif-actions">
              <button
                type="button"
                className="rpg-action-btn rpg-action-btn--battle"
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.74rem' }}
                onClick={() => {
                  soundFx.playAmbush(true);
                  onRespondPvp(n, true);
                }}
              >
                ⚔ FIGHT!
              </button>
              <button
                type="button"
                className="rpg-action-btn rpg-action-btn--neutral"
                style={{ padding: '0.35rem 0.6rem', fontSize: '0.72rem' }}
                onClick={() => onRespondPvp(n, false)}
              >
                Decline
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
