import { useCallback, useEffect, useRef, useState } from 'react';
import { voicePack } from '../game/audio/voicePack';

interface CinematicIntroProps {
  playerName?: string;
  onComplete: () => void;
}

interface IntroSceneDef {
  id: number;
  src: string;
  startMs: number;
  endMs: number;
  tag: string;
  caption: string;
  voiceLine: string;
  voiceRole: 'elder' | 'hero' | 'king';
  zoomFrom: number;
  zoomTo: number;
  panXFrom: number;
  panXTo: number;
  panYFrom: number;
  panYTo: number;
  particles: 'sunmotes' | 'wind_sparks' | 'void_embers' | 'gold_stars';
}

const TOTAL_MS = 15000;

const INTRO_SCENES: IntroSceneDef[] = [
  {
    id: 0,
    src: '/sprites/intro/intro_1_valley.jpg',
    startMs: 0,
    endMs: 3800,
    tag: 'GREEN VALLEY · DAWN',
    caption: 'In a vast world of ten ancient realms...',
    voiceLine: 'Welcome to the vast world of Ritmon.',
    voiceRole: 'elder',
    zoomFrom: 1.03,
    zoomTo: 1.14,
    panXFrom: -1.6,
    panXTo: 1.8,
    panYFrom: 0.6,
    panYTo: -0.8,
    particles: 'sunmotes',
  },
  {
    id: 1,
    src: '/sprites/intro/intro_2_team.jpg',
    startMs: 3800,
    endMs: 7700,
    tag: 'PARTNERS IN ADVENTURE',
    caption: 'Heroes and wild Ritmons fight side by side!',
    voiceLine: 'Where heroes and wild Ritmons fight side by side!',
    voiceRole: 'hero',
    zoomFrom: 1.08,
    zoomTo: 1.18,
    panXFrom: -2.4,
    panXTo: 2.2,
    panYFrom: 0.8,
    panYTo: -0.4,
    particles: 'wind_sparks',
  },
  {
    id: 2,
    src: '/sprites/intro/intro_3_boss.jpg',
    startMs: 7700,
    endMs: 11500,
    tag: 'CROWNVALE CASTLE · THE VOID AWAKENS',
    caption: 'A dark storm rises above the Royal Kingdom...',
    voiceLine: 'When the Void awakens above Crownvale Castle...',
    voiceRole: 'king',
    zoomFrom: 1.02,
    zoomTo: 1.16,
    panXFrom: 0.4,
    panXTo: -0.6,
    panYFrom: 1.4,
    panYTo: -1.4,
    particles: 'void_embers',
  },
  {
    id: 3,
    src: '/sprites/intro/intro_4_finale.jpg',
    startMs: 11500,
    endMs: TOTAL_MS,
    tag: 'A NEW LEGEND BEGINS',
    caption: '',
    voiceLine: 'Your legend begins now!',
    voiceRole: 'hero',
    zoomFrom: 1.14,
    zoomTo: 1.01,
    panXFrom: 0,
    panXTo: 0,
    panYFrom: -1.0,
    panYTo: 0.5,
    particles: 'gold_stars',
  },
];

/**
 * Lightweight zero-dependency 15-second RPG Orchestral Chiptune Score (Web Audio API):
 *   0-3.8s: Warm sunrise harp arpeggio & lush major pad
 *   3.8-7.7s: Heroic adventurous soaring melody
 *   7.7-11.5s: Dramatic minor Void Boss tension & thunder sub-bass
 *   11.5-15s: Triumphant golden major title fanfare & sparkle chimes!
 */
function startIntroOverture(): { stop: () => void; setMuted: (m: boolean) => void } {
  if (typeof window === 'undefined') return { stop: () => {}, setMuted: () => {} };
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return { stop: () => {}, setMuted: () => {} };

  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0.28;
  master.connect(ctx.destination);

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const t0 = ctx.currentTime + 0.05;
  const playNote = (
    freq: number,
    startOffset: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    endFreq?: number
  ) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0 + startOffset);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + startOffset + dur);
    g.gain.setValueAtTime(0.0001, t0 + startOffset);
    g.gain.linearRampToValueAtTime(vol, t0 + startOffset + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + startOffset + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0 + startOffset);
    osc.stop(t0 + startOffset + dur + 0.05);
  };

  // Scene 1 (0 - 3.8s): Sunrise harp arpeggio (C major 9) + warm pad
  const harp1 = [261.63, 329.63, 392.0, 493.88, 587.33, 523.25, 392.0, 329.63, 293.66, 369.99, 440.0, 587.33];
  harp1.forEach((f, i) => playNote(f, i * 0.28, 0.72, 'triangle', 0.16));
  playNote(130.81, 0, 3.8, 'sine', 0.2);
  playNote(196.0, 0, 3.8, 'sine', 0.12);

  // Scene 2 (3.8 - 7.7s): Heroic adventure melody (F -> G -> Am -> C)
  const heroMelody: [number, number, number][] = [
    [523.25, 3.85, 0.35],
    [587.33, 4.2, 0.25],
    [659.25, 4.48, 0.45],
    [783.99, 4.95, 0.55],
    [659.25, 5.55, 0.3],
    [587.33, 5.88, 0.3],
    [659.25, 6.22, 0.42],
    [880.0, 6.68, 0.48],
    [783.99, 7.2, 0.45],
  ];
  heroMelody.forEach(([f, s, d]) => {
    playNote(f, s, d, 'triangle', 0.22);
    playNote(f * 0.5, s, d, 'sine', 0.12);
  });
  playNote(174.61, 3.8, 1.9, 'sine', 0.22);
  playNote(196.0, 5.7, 1.9, 'sine', 0.22);

  // Scene 3 (7.7 - 11.5s): Dramatic Void Boss tension (D minor + sub thunder pulse)
  playNote(73.42, 7.7, 3.7, 'sawtooth', 0.14);
  playNote(110.0, 7.7, 3.7, 'triangle', 0.12);
  const bossPulse = [293.66, 311.13, 293.66, 261.63, 220.0, 233.08, 293.66, 349.23];
  bossPulse.forEach((f, i) => playNote(f, 7.8 + i * 0.44, 0.38, 'sawtooth', 0.11));
  // Thunder drop at lightning flashes (8.0s & 9.6s)
  playNote(110, 7.95, 0.65, 'sawtooth', 0.24, 34);
  playNote(98, 9.55, 0.65, 'sawtooth', 0.22, 32);

  // Scene 4 (11.5 - 15.0s): Triumphant RITMON Title Fanfare (G -> C major glorious chord!)
  const fanfare: [number, number, number][] = [
    [392.0, 11.52, 0.24],
    [523.25, 11.76, 0.24],
    [659.25, 12.0, 0.3],
    [783.99, 12.3, 0.32],
    [1046.5, 12.64, 1.85],
  ];
  fanfare.forEach(([f, s, d]) => playNote(f, s, d, 'triangle', 0.24));
  // Lush final C major chord shimmer
  [130.81, 261.63, 329.63, 392.0, 523.25, 659.25, 783.99].forEach((f, i) => {
    playNote(f, 12.0 + i * 0.04, 2.7, i < 2 ? 'sine' : 'triangle', i < 2 ? 0.18 : 0.11);
  });

  return {
    setMuted: (m: boolean) => {
      try {
        master.gain.setTargetAtTime(m ? 0 : 0.28, ctx.currentTime, 0.04);
      } catch {
        // ignore closed audio context
      }
    },
    stop: () => {
      try {
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
        window.setTimeout(() => {
          ctx.close().catch(() => {});
        }, 120);
      } catch {
        // ignore
      }
    },
  };
}

export function CinematicIntro({ playerName, onComplete }: CinematicIntroProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [muted, setMuted] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doneRef = useRef(false);
  const audioRef = useRef<{ stop: () => void; setMuted: (m: boolean) => void } | null>(null);
  const spokenScenesRef = useRef<Set<number>>(new Set());
  const mutedRef = useRef(false);
  mutedRef.current = muted;

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    audioRef.current?.stop();
    voicePack.stop();
    onComplete();
  }, [onComplete]);

  // Pre-warm voiceover lines + start 15-second score + master RAF timer
  useEffect(() => {
    // Pre-warm all 4 voiceover lines in background immediately
    for (const sc of INTRO_SCENES) {
      voicePack.prewarm(sc.voiceLine, sc.voiceRole);
    }

    audioRef.current = startIntroOverture();
    const startTs = performance.now();
    let rafId = 0;

    // Lightweight 60fps cinematic particle canvas (sun-motes, wind sparks, purple void embers, golden stars!)
    const particles: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      alpha: number;
      color: string;
    }[] = [];

    const tick = (now: number) => {
      const ms = now - startTs;
      if (ms >= TOTAL_MS) {
        setElapsedMs(TOTAL_MS);
        finish();
        return;
      }
      setElapsedMs(ms);

      // Determine active scene
      const activeScene =
        INTRO_SCENES.find((s) => ms >= s.startMs && ms < s.endMs) ?? INTRO_SCENES[INTRO_SCENES.length - 1];

      // Trigger Human Neural Voiceover once per scene!
      if (!spokenScenesRef.current.has(activeScene.id)) {
        spokenScenesRef.current.add(activeScene.id);
        if (!mutedRef.current && voicePack.isEnabled()) {
          void voicePack.speak(activeScene.voiceLine, activeScene.voiceRole, 3600);
        }
      }

      // Draw atmospheric 60fps overlay particles
      const canvas = canvasRef.current;
      if (canvas) {
        const W = canvas.clientWidth || window.innerWidth;
        const H = canvas.clientHeight || window.innerHeight;
        if (canvas.width !== W || canvas.height !== H) {
          canvas.width = W;
          canvas.height = H;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, W, H);
          if (particles.length < 55 && Math.random() < 0.55) {
            const pMode = activeScene.particles;
            const palette =
              pMode === 'sunmotes'
                ? ['#fef08a', '#fde047', '#dcfce7']
                : pMode === 'wind_sparks'
                  ? ['#4ade80', '#fb923c', '#38bdf8', '#ffffff']
                  : pMode === 'void_embers'
                    ? ['#c084fc', '#a855f7', '#f0abfc']
                    : ['#fde047', '#facc15', '#ffffff', '#86efac'];
            particles.push({
              x: pMode === 'wind_sparks' ? W + 10 : Math.random() * W,
              y: pMode === 'void_embers' ? H + 10 : Math.random() * H,
              vx: pMode === 'wind_sparks' ? -(3.2 + Math.random() * 4.5) : (Math.random() - 0.5) * 0.9,
              vy:
                pMode === 'void_embers'
                  ? -(1.4 + Math.random() * 2.4)
                  : pMode === 'gold_stars'
                    ? -(0.6 + Math.random() * 1.4)
                    : (Math.random() - 0.3) * 0.8,
              size: 2.2 + Math.random() * 3.8,
              alpha: 0.45 + Math.random() * 0.55,
              color: palette[Math.floor(Math.random() * palette.length)],
            });
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.alpha -= 0.0045;
            if (p.alpha <= 0 || p.x < -20 || p.y < -20 || p.y > H + 30) {
              particles.splice(i, 1);
              continue;
            }
            ctx.save();
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = p.color;
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 10;
            if (activeScene.particles === 'wind_sparks') {
              ctx.fillRect(p.x, p.y, p.size * 3.8, p.size * 0.65);
            } else {
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioRef.current?.stop();
      voicePack.stop();
    };
  }, [finish]);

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
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
    if (next) voicePack.stop();
  };

  const activeScene =
    INTRO_SCENES.find((s) => elapsedMs >= s.startMs && elapsedMs < s.endMs) ??
    INTRO_SCENES[INTRO_SCENES.length - 1];
  const progressPct = Math.min(100, (elapsedMs / TOTAL_MS) * 100);

  // Lightning flash during Scene 3 (Crownvale Void Boss) & golden flash entering Scene 4!
  const isLightningFlash =
    (elapsedMs >= 7980 && elapsedMs <= 8150) ||
    (elapsedMs >= 9560 && elapsedMs <= 9730);
  const isTitleFlash = elapsedMs >= 11420 && elapsedMs <= 11880;
  const isEndingFade = elapsedMs >= 14350;
  const titleShown = elapsedMs >= 11750;

  return (
    <div
      role="dialog"
      aria-label="RITMON Cinematic Opening"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999,
        background: '#030712',
        overflow: 'hidden',
        userSelect: 'none',
        fontFamily: '"Segoe UI", system-ui, sans-serif',
      }}
    >
      {/* All 4 preloaded 16:9 scenes cross-fading smoothly with Ken Burns anime camera pan/zoom */}
      {INTRO_SCENES.map((sc) => {
        const isVisible = elapsedMs >= sc.startMs - 200 && elapsedMs <= sc.endMs + 450;
        const localT = Math.max(0, Math.min(1, (elapsedMs - sc.startMs) / (sc.endMs - sc.startMs)));
        const fadeIn = Math.min(1, Math.max(0, (elapsedMs - sc.startMs) / 420));
        const fadeOut =
          sc.id === INTRO_SCENES.length - 1
            ? 1
            : Math.min(1, Math.max(0, (sc.endMs - elapsedMs) / 380));
        const opacity = sc.id === 0 && elapsedMs < 350 ? Math.min(1, elapsedMs / 350) : Math.min(fadeIn, fadeOut);
        const zoom = sc.zoomFrom + (sc.zoomTo - sc.zoomFrom) * localT;
        const px = sc.panXFrom + (sc.panXTo - sc.panXFrom) * localT;
        const py = sc.panYFrom + (sc.panYTo - sc.panYFrom) * localT;

        return (
          <img
            key={sc.id}
            src={sc.src}
            alt={sc.tag}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: isVisible ? opacity : 0,
              transform: `scale(${zoom.toFixed(4)}) translate(${px.toFixed(2)}%, ${py.toFixed(2)}%)`,
              transition: 'opacity 140ms linear',
              willChange: 'transform, opacity',
              pointerEvents: 'none',
            }}
          />
        );
      })}

      {/* Atmospheric vignette + cinematic dark top/bottom cinema bars */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 50% 45%, rgba(0,0,0,0) 42%, rgba(2,6,23,0.68) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Live 60 FPS particles canvas */}
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />

      {/* Storm Lightning Strobe (Scene 3) */}
      {isLightningFlash && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(233, 213, 255, 0.52)',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Golden Sunburst Flash Transition into Finale Title (Scene 4) */}
      {isTitleFlash && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle, rgba(255,251,235,0.92), rgba(250,204,21,0.45))',
            opacity: Math.max(0, 1 - (elapsedMs - 11420) / 460),
            pointerEvents: 'none',
          }}
        />
      )}

      {/* GRAND RITMON TITLE REVEAL (Scene 4: 11.75s -> 15s) */}
      {titleShown && (
        <div
          style={{
            position: 'absolute',
            top: '13%',
            left: '50%',
            transform: `translateX(-50%) scale(${Math.min(1, 0.72 + ((elapsedMs - 11750) / 420) * 0.28)})`,
            textAlign: 'center',
            pointerEvents: 'none',
            opacity: Math.min(1, (elapsedMs - 11750) / 360),
          }}
        >
          <div
            style={{
              fontSize: 'clamp(2.8rem, 8.5vw, 5.4rem)',
              fontWeight: 900,
              letterSpacing: '0.14em',
              background: 'linear-gradient(180deg, #fef08a 0%, #4ade80 55%, #16a34a 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: 'drop-shadow(0 6px 0 #052e16) drop-shadow(0 0 28px rgba(74, 222, 128, 0.75))',
              lineHeight: 1.02,
            }}
          >
            RITMON
          </div>
          <div
            style={{
              marginTop: 8,
              display: 'inline-block',
              padding: '5px 18px',
              borderRadius: 99,
              background: 'rgba(6, 14, 28, 0.82)',
              border: '1.5px solid rgba(250, 204, 21, 0.72)',
              color: '#fef08a',
              fontWeight: 800,
              fontSize: 'clamp(0.75rem, 1.8vw, 1.05rem)',
              letterSpacing: '0.2em',
            }}
          >
            {playerName ? `WELCOME, ${playerName.toUpperCase()} · YOUR LEGEND BEGINS` : 'YOUR LEGEND BEGINS NOW'}
          </div>
        </div>
      )}

      {/* Scene Tag & Subtitle Pill (Scenes 1–3) */}
      {activeScene.caption && (
        <div
          style={{
            position: 'absolute',
            bottom: '9%',
            left: '50%',
            transform: 'translateX(-50%)',
            textAlign: 'center',
            width: 'min(92vw, 720px)',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              display: 'inline-block',
              padding: '3px 12px',
              borderRadius: 99,
              background: 'rgba(15, 23, 42, 0.78)',
              border: '1px solid rgba(250, 204, 21, 0.5)',
              color: '#fde047',
              fontSize: 'clamp(0.65rem, 1.3vw, 0.78rem)',
              fontWeight: 800,
              letterSpacing: '0.16em',
              marginBottom: 8,
            }}
          >
            {activeScene.tag}
          </div>
          <div
            style={{
              color: '#f8fafc',
              fontWeight: 800,
              fontSize: 'clamp(1.05rem, 2.5vw, 1.55rem)',
              textShadow: '0 3px 14px rgba(0,0,0,0.92), 0 1px 3px rgba(0,0,0,0.95)',
              letterSpacing: '0.02em',
            }}
          >
            {activeScene.caption}
          </div>
        </div>
      )}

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
          {muted ? '🔇 Muted' : '🔊 Sound On'}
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

      {/* Sleek Bottom Golden 15-Second Timeline Bar */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 5,
          background: 'rgba(255, 255, 255, 0.14)',
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #4ade80, #fde047, #38bdf8)',
            boxShadow: '0 0 12px rgba(250, 204, 21, 0.8)',
          }}
        />
      </div>

      {/* Smooth Fade Out Into Lobby */}
      {isEndingFade && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#050b16',
            opacity: Math.min(1, (elapsedMs - 14350) / 650),
            pointerEvents: 'none',
            zIndex: 30,
          }}
        />
      )}
    </div>
  );
}
