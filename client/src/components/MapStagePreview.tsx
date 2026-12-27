import { useEffect, useRef, useState } from 'react';
import type { CharacterOutfit, Direction, RitmonSpecies } from '../types/game';

interface MapStagePreviewProps {
  outfit: CharacterOutfit;
  partnerRitmon?: RitmonSpecies;
  fullscreen?: boolean;
  compact?: boolean;
}

const ROTATE_ORDER: Direction[] = ['down', 'left', 'up', 'right'];
const DIR_ROW: Record<Direction, number> = { down: 0, left: 1, right: 2, up: 3 };

interface CachedMapAssets {
  mapData: {
    width: number;
    height: number;
    tilesets: { firstgid: number; columns: number; image: string }[];
    layers: { name: string; type: string; data?: number[] }[];
  };
  images: Map<string, HTMLImageElement>;
}

let mapCachePromise: Promise<CachedMapAssets | null> | null = null;

function loadGreenValleyBackdrop(): Promise<CachedMapAssets | null> {
  if (!mapCachePromise) {
    mapCachePromise = fetch('/maps/outdoor/pehla.json')
      .then((r) => r.json())
      .then(async (mapData: CachedMapAssets['mapData']) => {
        const images = new Map<string, HTMLImageElement>();
        await Promise.all(
          mapData.tilesets.map(
            (ts) =>
              new Promise<void>((resolve) => {
                const img = new Image();
                img.onload = () => {
                  images.set(ts.image, img);
                  resolve();
                };
                img.onerror = () => resolve();
                img.src = `/${ts.image}`;
              })
          )
        );
        return { mapData, images };
      })
      .catch(() => null);
  }
  return mapCachePromise;
}

export function MapStagePreview({ outfit, partnerRitmon, fullscreen = false, compact = false }: MapStagePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dirIdx, setDirIdx] = useState(0);
  const dragStartRef = useRef<number | null>(null);
  const dragAccumRef = useRef(0);

  const direction = ROTATE_ORDER[dirIdx];

  useEffect(() => {
    let alive = true;
    const heroImg = new Image();
    heroImg.src = outfit.spriteSheet;

    let partnerImg: HTMLImageElement | null = null;
    if (partnerRitmon) {
      partnerImg = new Image();
      partnerImg.src = `/${partnerRitmon.battleSprite.replace(/^public\//, '')}`;
    }

    let mapAssets: CachedMapAssets | null = null;
    loadGreenValleyBackdrop().then((loaded) => {
      if (alive) {
        mapAssets = loaded;
        draw();
      }
    });

    let bobTick = 0;

    const resizeCanvas = () => {
      const canvas = canvasRef.current;
      if (!canvas || !fullscreen) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      draw();
    };

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      // Render crisp Green Valley village square slice filling the entire viewport!
      if (mapAssets) {
        const { mapData, images } = mapAssets;
        const tileDraw = fullscreen ? Math.max(56, Math.round(Math.min(W, H) / 11)) : Math.ceil(Math.max(W / 13, H / 8));
        const viewCols = Math.ceil(W / tileDraw) + 2;
        const viewRows = Math.ceil(H / tileDraw) + 2;
        const centerTileX = 35;
        const centerTileY = 22;
        const startX = Math.max(0, centerTileX - Math.floor(viewCols / 2));
        const startY = Math.max(0, centerTileY - Math.floor(viewRows / 2));
        const ox = Math.floor((W - viewCols * tileDraw) / 2);
        const oy = Math.floor((H - viewRows * tileDraw) / 2);

        const sortedTs = [...mapData.tilesets].sort((a, b) => b.firstgid - a.firstgid);
        for (const layer of mapData.layers) {
          if (layer.type !== 'tilelayer' || !layer.data) continue;
          for (let ry = 0; ry < viewRows; ry++) {
            const my = startY + ry;
            if (my < 0 || my >= mapData.height) continue;
            for (let rx = 0; rx < viewCols; rx++) {
              const mx = startX + rx;
              if (mx < 0 || mx >= mapData.width) continue;
              const gid = layer.data[my * mapData.width + mx] & 0x1fffffff;
              if (!gid) continue;
              const ts = sortedTs.find((t) => gid >= t.firstgid);
              if (!ts) continue;
              const img = images.get(ts.image);
              if (!img) continue;
              const lid = gid - ts.firstgid;
              const sx = (lid % ts.columns) * 32;
              const sy = Math.floor(lid / ts.columns) * 32;
              ctx.drawImage(img, sx, sy, 32, 32, ox + rx * tileDraw, oy + ry * tileDraw, tileDraw, tileDraw);
            }
          }
        }
      } else {
        ctx.fillStyle = '#1e3a2f';
        ctx.fillRect(0, 0, W, H);
      }

      // Warm Stumble-style atmospheric vignette keeping center map bright & crisp
      const grad = ctx.createRadialGradient(W * 0.5, H * 0.55, Math.min(W, H) * 0.14, W * 0.5, H * 0.55, Math.max(W, H) * 0.68);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, 'rgba(7, 11, 24, 0.56)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      const cx = partnerImg ? W * 0.46 : W * 0.5;
      const cy = fullscreen ? H * 0.72 : H * 0.78;
      const heroSize = fullscreen ? Math.min(256, Math.max(176, Math.round(Math.min(W, H) * 0.34))) : compact ? 132 : 148;

      // Glowing Stumble-style 3D podium ring on the village ground
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4, heroSize * 0.38, heroSize * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = outfit.accentHex;
      ctx.lineWidth = fullscreen ? 4 : 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4, heroSize * 0.45, heroSize * 0.14, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Standing straight idle hero — drag horizontally anywhere on stage to spin 360°!
      if (heroImg.complete && heroImg.naturalWidth > 0) {
        const fw = Math.round(heroImg.naturalWidth / 4);
        const fh = Math.round(heroImg.naturalHeight / 4);
        const row = DIR_ROW[direction];
        ctx.drawImage(
          heroImg,
          0,
          row * fh,
          fw,
          fh,
          Math.round(cx - heroSize / 2),
          Math.round(cy - heroSize + 16),
          heroSize,
          heroSize
        );
      }

      // Partner Ritmon standing beside hero (only shown once starter is chosen!)
      if (partnerImg && partnerImg.complete && partnerImg.naturalWidth > 0) {
        const pSize = Math.round(heroSize * 0.56);
        const px = cx + heroSize * 0.62;
        const py = cy + 6;
        const pBob = bobTick % 2 === 0 ? 0 : -5;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.beginPath();
        ctx.ellipse(px, py, pSize * 0.38, pSize * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(partnerImg, Math.round(px - pSize / 2), Math.round(py - pSize + 10 + pBob), pSize, pSize);
      }
    };

    heroImg.onload = draw;
    if (partnerImg) partnerImg.onload = draw;
    if (fullscreen) {
      resizeCanvas();
      window.addEventListener('resize', resizeCanvas);
    } else {
      draw();
    }

    const timer = window.setInterval(() => {
      bobTick++;
      draw();
    }, 440);

    return () => {
      alive = false;
      window.clearInterval(timer);
      if (fullscreen) window.removeEventListener('resize', resizeCanvas);
    };
  }, [outfit.spriteSheet, outfit.accentHex, partnerRitmon, direction, fullscreen, compact]);

  const dragHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStartRef.current = e.clientX;
      dragAccumRef.current = 0;
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragStartRef.current === null) return;
      const dx = e.clientX - dragStartRef.current;
      dragStartRef.current = e.clientX;
      dragAccumRef.current += dx;
      if (dragAccumRef.current >= 36) {
        setDirIdx((prev) => (prev + 3) % 4);
        dragAccumRef.current = 0;
      } else if (dragAccumRef.current <= -36) {
        setDirIdx((prev) => (prev + 1) % 4);
        dragAccumRef.current = 0;
      }
    },
    onPointerUp: () => {
      dragStartRef.current = null;
    },
    onPointerCancel: () => {
      dragStartRef.current = null;
    },
  };

  if (fullscreen) {
    return (
      <div
        className="stumble-stage-bg"
        role="img"
        aria-label={`${outfit.name} standing on Green Valley map facing ${direction}. Drag horizontally to rotate 360 degrees.`}
        {...dragHandlers}
      >
        <canvas ref={canvasRef} className="pixel-art stumble-stage-canvas" />
      </div>
    );
  }

  return (
    <div className="map-stage-wrap">
      <div
        className="map-stage-frame"
        role="img"
        aria-label={`${outfit.name} standing on Green Valley map facing ${direction}. Drag horizontally to rotate 360 degrees.`}
        {...dragHandlers}
      >
        <canvas
          ref={canvasRef}
          width={compact ? 420 : 520}
          height={compact ? 290 : 340}
          className="pixel-art map-stage-canvas"
        />
      </div>
    </div>
  );
}
