import { useEffect, useState } from 'react';

interface LoadingScreenProps {
  onLoaded: () => void;
}

const PRELOAD_STEPS = [
  { label: 'Connecting local session...', url: '/data/ritmons.json' },
  { label: 'Loading Ritmon move registry...', url: '/data/moves.json' },
  { label: 'Loading Green Valley tilemap...', url: '/maps/outdoor/pehla.json' },
  { label: 'Preloading hero sprite sheets...', url: '/sprites/characters/dlicom_blue.png' },
  { label: 'Preparing world engine...', url: '/tilesets/base.png' },
];

export function LoadingScreen({ onLoaded }: LoadingScreenProps) {
  const [percent, setPercent] = useState(8);
  const [status, setStatus] = useState('Initializing RITMON...');

  useEffect(() => {
    let cancelled = false;
    async function runPreload() {
      for (let i = 0; i < PRELOAD_STEPS.length; i++) {
        if (cancelled) return;
        const step = PRELOAD_STEPS[i];
        setStatus(step.label);
        try {
          await fetch(step.url);
        } catch {
          // Non-fatal; Phaser will also load cleanly
        }
        if (cancelled) return;
        setPercent(Math.round(((i + 1) / PRELOAD_STEPS.length) * 100));
        await new Promise((r) => setTimeout(r, 140));
      }
      if (!cancelled) {
        setStatus('Ready to enter RITMON!');
        setTimeout(() => {
          if (!cancelled) onLoaded();
        }, 220);
      }
    }
    runPreload();
    return () => {
      cancelled = true;
    };
  }, [onLoaded]);

  return (
    <main className="loading-screen" aria-busy="true">
      <section className="loading-card" aria-label="Game loading">
        <h1 className="brand-title">RITMON</h1>
        <p className="brand-subtitle">Open-World Creature Adventure RPG</p>

        <div className="loading-sprites" aria-hidden="true">
          <img
            src="/sprites/ritmons/battle/lilbloom.png"
            alt=""
            width={64}
            height={64}
            className="pixel-art loading-sprite-bounce"
          />
          <img
            src="/sprites/ritmons/battle/firebud.png"
            alt=""
            width={72}
            height={72}
            className="pixel-art loading-sprite-bounce"
          />
          <img
            src="/sprites/ritmons/battle/aquapup.png"
            alt=""
            width={64}
            height={64}
            className="pixel-art loading-sprite-bounce"
          />
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="progress-fill" style={{ inlineSize: `${percent}%` }} />
        </div>

        <div className="loading-status">
          {status} ({percent}%)
        </div>
      </section>
    </main>
  );
}
