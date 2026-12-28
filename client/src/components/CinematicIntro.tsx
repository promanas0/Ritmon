import { useCallback, useEffect, useRef, useState } from 'react';

interface CinematicIntroProps {
  playerName?: string;
  onComplete: () => void;
}

export function CinematicIntro({ playerName, onComplete }: CinematicIntroProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const doneRef = useRef(false);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    const v = videoRef.current;
    if (v) {
      v.pause();
    }
    setFadingOut(true);
    window.setTimeout(() => onComplete(), 260);
  }, [onComplete]);

  // Autoplay smoothly with sound (and graceful muted fallback if browser blocks unmuted autoplay!)
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    let alive = true;
    v.currentTime = 0;
    v.muted = false;

    v.play()
      .then(() => {
        if (alive) {
          setMuted(false);
          setNeedsTapToPlay(false);
        }
      })
      .catch(() => {
        if (!alive) return;
        // Fallback: start muted so the video ALWAYS plays immediately on strict mobile browsers
        v.muted = true;
        setMuted(true);
        v.play()
          .then(() => {
            if (alive) setNeedsTapToPlay(false);
          })
          .catch(() => {
            if (alive) setNeedsTapToPlay(true);
          });
      });

    return () => {
      alive = false;
      v.pause();
    };
  }, []);

  // Space / Escape skips cleanly on PC
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Space') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    const nextMuted = !muted;
    v.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && v.paused) {
      void v.play().catch(() => {});
    }
  };

  const handleTapStart = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = false;
    setMuted(false);
    setNeedsTapToPlay(false);
    void v.play().catch(() => {});
  };

  return (
    <div
      role="dialog"
      aria-label="RITMON Intro Video"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999,
        background: '#020617',
        overflow: 'hidden',
        userSelect: 'none',
        fontFamily: '"Segoe UI", system-ui, sans-serif',
      }}
    >
      {/* User's Custom RITMON Intro Video (Full-Screen Hardware Accelerated MP4) */}
      <video
        ref={videoRef}
        src="/sprites/intro/intro.mp4"
        playsInline
        autoPlay
        preload="auto"
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.duration && Number.isFinite(v.duration)) {
            setProgress(Math.min(100, (v.currentTime / v.duration) * 100));
          }
        }}
        onEnded={finish}
        onError={finish}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          background: '#020617',
        }}
      />

      {/* Fallback Play Tap Button (only shown if device strictly blocks all autoplay) */}
      {needsTapToPlay && (
        <div
          onClick={handleTapStart}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.72)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            cursor: 'pointer',
            zIndex: 18,
          }}
        >
          <div
            style={{
              padding: '14px 28px',
              borderRadius: 99,
              background: 'linear-gradient(135deg, #16a34a, #22c55e)',
              border: '2px solid #86efac',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: 18,
              boxShadow: '0 8px 28px rgba(34, 197, 94, 0.5)',
            }}
          >
            ▶ Tap to Play RITMON Intro
          </div>
          {playerName && (
            <div style={{ color: '#cbd5e1', fontSize: 13, fontWeight: 700 }}>
              Welcome, {playerName}!
            </div>
          )}
        </div>
      )}

      {/* Top-Left Sound Toggle & Top-Right SKIP Button */}
      <div
        style={{
          position: 'absolute',
          top: 14,
          left: 14,
          right: 14,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          zIndex: 20,
        }}
      >
        <button
          type="button"
          onClick={toggleMute}
          style={{
            background: 'rgba(10, 16, 30, 0.78)',
            border: '1.5px solid rgba(148, 163, 184, 0.45)',
            color: '#f8fafc',
            borderRadius: 99,
            padding: '7px 14px',
            fontWeight: 800,
            fontSize: 12,
            cursor: 'pointer',
            backdropFilter: 'blur(6px)',
          }}
        >
          {muted ? '🔇 Tap for Sound' : '🔊 Sound On'}
        </button>

        <button
          type="button"
          onClick={finish}
          style={{
            background: 'rgba(10, 16, 30, 0.84)',
            border: '1.5px solid rgba(250, 204, 21, 0.7)',
            color: '#fef08a',
            borderRadius: 99,
            padding: '8px 18px',
            fontWeight: 900,
            fontSize: 13,
            letterSpacing: '0.08em',
            cursor: 'pointer',
            backdropFilter: 'blur(6px)',
            boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
          }}
        >
          SKIP ⏭
        </button>
      </div>

      {/* Sleek Bottom Golden Video Progress Bar */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 5,
          background: 'rgba(255, 255, 255, 0.14)',
          zIndex: 20,
        }}
      >
        <div
          style={{
            width: `${progress}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #4ade80, #fde047, #38bdf8)',
            boxShadow: '0 0 10px rgba(250, 204, 21, 0.8)',
            transition: 'width 120ms linear',
          }}
        />
      </div>

      {/* Smooth Fade Out Transition Into Lobby */}
      {fadingOut && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#020617',
            opacity: 1,
            transition: 'opacity 250ms ease',
            pointerEvents: 'none',
            zIndex: 30,
          }}
        />
      )}
    </div>
  );
}
