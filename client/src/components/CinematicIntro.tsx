import { useCallback, useEffect, useRef, useState } from 'react';

interface CinematicIntroProps {
  playerName?: string;
  onComplete: () => void;
}

/**
 * Full-screen Post-Login Video Intro playing the official RITMON intro (`ritmon_intro.mp4`).
 * - Plays automatically with audio right after Login / Create Account or Lobby "🎬 Intro" click.
 * - Gracefully falls back to muted autoplay if a strict mobile browser blocks audio, with a 1-tap unmute pill.
 * - Smooth fade-out into Lobby on finish, plus instant SKIP (button, Space, or Escape).
 */
export function CinematicIntro({ onComplete }: CinematicIntroProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const doneRef = useRef(false);
  const [muted, setMuted] = useState(false);
  const [needsSoundTap, setNeedsSoundTap] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setFadingOut(true);
    const v = videoRef.current;
    if (v) {
      try {
        v.pause();
      } catch {
        // ignore
      }
    }
    window.setTimeout(() => {
      onComplete();
    }, 320);
  }, [onComplete]);

  // Start playback immediately with sound (fallback to muted only if browser policy blocks unmuted autoplay)
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    v.currentTime = 0;
    v.muted = false;
    const playPromise = v.play();
    if (playPromise) {
      playPromise.catch(() => {
        // Browser blocked unmuted autoplay -> start muted immediately so video never stalls!
        v.muted = true;
        setMuted(true);
        setNeedsSoundTap(true);
        v.play().catch(() => {});
      });
    }

    return () => {
      try {
        v.pause();
      } catch {
        // ignore
      }
    };
  }, []);

  // Allow Escape / Space to skip smoothly on PC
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
    if (!nextMuted) {
      setNeedsSoundTap(false);
      v.play().catch(() => {});
    }
  };

  return (
    <div
      role="dialog"
      aria-label="RITMON Cinematic Intro"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999,
        background: '#020612',
        overflow: 'hidden',
        userSelect: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: '"Segoe UI", system-ui, sans-serif',
      }}
    >
      <video
        ref={videoRef}
        src="/sprites/intro/ritmon_intro.mp4"
        playsInline
        preload="auto"
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (v.duration && Number.isFinite(v.duration) && v.duration > 0) {
            setProgressPct(Math.min(100, (v.currentTime / v.duration) * 100));
            if (v.duration - v.currentTime <= 0.35 && !fadingOut) {
              setFadingOut(true);
            }
          }
        }}
        onEnded={finish}
        onError={finish}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          background: '#020612',
        }}
      />

      {/* Top-Left Sound Toggle & Top-Right SKIP Button */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          right: 16,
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
            background: needsSoundTap ? 'rgba(22, 163, 74, 0.92)' : 'rgba(10, 16, 30, 0.78)',
            border: needsSoundTap
              ? '2px solid #86efac'
              : '1.5px solid rgba(148, 163, 184, 0.45)',
            color: '#f8fafc',
            borderRadius: 99,
            padding: '7px 14px',
            fontWeight: 800,
            fontSize: 12,
            cursor: 'pointer',
            backdropFilter: 'blur(6px)',
          }}
        >
          {needsSoundTap ? '🔊 Tap for Sound' : muted ? '🔇 Muted' : '🔊 Sound On'}
        </button>

        <button
          type="button"
          onClick={finish}
          style={{
            background: 'rgba(10, 16, 30, 0.84)',
            border: '1.5px solid rgba(250, 204, 21, 0.65)',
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

      {/* Sleek Bottom Golden Progress Bar */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 4,
          background: 'rgba(255, 255, 255, 0.14)',
          zIndex: 20,
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #4ade80, #fde047, #38bdf8)',
            transition: 'width 120ms linear',
          }}
        />
      </div>

      {/* Smooth Cinematic Fade Out Into Lobby */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: '#050b16',
          opacity: fadingOut ? 1 : 0,
          transition: 'opacity 320ms ease-out',
          pointerEvents: 'none',
          zIndex: 30,
        }}
      />
    </div>
  );
}
