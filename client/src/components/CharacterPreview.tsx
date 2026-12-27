import { useEffect, useRef, useState } from 'react';
import type { CharacterOutfit, Direction } from '../types/game';

interface CharacterPreviewProps {
  outfit: CharacterOutfit;
}

const DIR_ROW: Record<Direction, number> = {
  down: 0,
  left: 1,
  right: 2,
  up: 3,
};

export function CharacterPreview({ outfit }: CharacterPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [direction, setDirection] = useState<Direction>('down');
  const [animating, setAnimating] = useState(true);

  useEffect(() => {
    const img = new Image();
    img.src = outfit.spriteSheet;
    let frame = 0;
    let timerId: number | undefined;

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Subtle pixel ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(canvas.width / 2, canvas.height - 14, 34, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      if (img.complete && img.naturalWidth > 0) {
        const fw = Math.round(img.naturalWidth / 4);
        const fh = Math.round(img.naturalHeight / 4);
        const row = DIR_ROW[direction];
        const col = animating ? frame % 4 : 0;
        ctx.drawImage(img, col * fw, row * fh, fw, fh, 16, 8, 128, 128);
      }
    };

    img.onload = draw;
    draw();

    if (animating) {
      timerId = window.setInterval(() => {
        frame = (frame + 1) % 4;
        draw();
      }, 210);
    }

    return () => {
      if (timerId !== undefined) window.clearInterval(timerId);
    };
  }, [outfit.spriteSheet, direction, animating]);

  return (
    <div className="preview-pedestal">
      <div className="preview-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={160}
          height={152}
          className="pixel-art"
          aria-label={`Animated preview of ${outfit.name}`}
        />
      </div>

      <div className="dir-controls" role="group" aria-label="Preview facing direction">
        {(['down', 'left', 'right', 'up'] as Direction[]).map((dir) => (
          <button
            key={dir}
            type="button"
            className="dir-btn"
            aria-pressed={direction === dir}
            onClick={() => setDirection(dir)}
          >
            {dir.toUpperCase()}
          </button>
        ))}
        <button
          type="button"
          className="dir-btn"
          aria-pressed={animating}
          onClick={() => setAnimating((a) => !a)}
        >
          {animating ? 'WALK' : 'IDLE'}
        </button>
      </div>
    </div>
  );
}
