import { useEffect, useRef } from 'react';

interface BattleMapBackdropProps {
  mapKey?: string;
}

interface TilesetImages {
  base: HTMLImageElement;
  sand: HTMLImageElement;
}

let cachedTilesPromise: Promise<TilesetImages | null> | null = null;

function loadArenaTilesets(): Promise<TilesetImages | null> {
  if (!cachedTilesPromise) {
    const loadImg = (src: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    cachedTilesPromise = Promise.all([
      loadImg('/tilesets/base.png'),
      loadImg('/tilesets/image-ae3dfaa489a3daaed25ca9fa7d708cf428784d2840f49057bdd2489dc655ad08.png'),
    ]).then(([base, sand]) => (base && sand ? { base, sand } : null));
  }
  return cachedTilesPromise;
}

const CAVE_BATTLE_MAPS = new Set(['pehla4_hiddencave', 'pehla6', 'pehla10', 'pehla11']);

function isCaveBattleMap(mapKey?: string): boolean {
  if (!mapKey) return false;
  return CAVE_BATTLE_MAPS.has(mapKey) || mapKey.toLowerCase().includes('cave');
}

/**
 * Dedicated Pixel-Art Battle Ground Arena:
 * - Underground Cave maps (pehla4_hiddencave, pehla6, pehla10, pehla11) use the glowing Crystal Cave Battle Ground!
 * - Outdoor Jungle / Village / Mountain maps use the clean sandy Jungle Clearing Battle Ground!
 */
export function BattleMapBackdrop({ mapKey }: BattleMapBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inCave = isCaveBattleMap(mapKey);

  useEffect(() => {
    if (inCave) return;
    let alive = true;
    let tiles: TilesetImages | null = null;

    const drawTile = (
      ctx: CanvasRenderingContext2D,
      img: HTMLImageElement,
      localId: number,
      dx: number,
      dy: number,
      size: number
    ) => {
      const sx = (localId % 8) * 32;
      const sy = Math.floor(localId / 8) * 32;
      ctx.drawImage(img, sx, sy, 32, 32, dx, dy, size, size);
    };

    const drawTree = (
      ctx: CanvasRenderingContext2D,
      base: HTMLImageElement,
      x: number,
      y: number,
      size: number,
      variant: number
    ) => {
      const topL = variant === 0 ? 8 : 10;
      const topR = variant === 0 ? 9 : 11;
      const botL = variant === 0 ? 16 : 18;
      const botR = variant === 0 ? 17 : 19;
      drawTile(ctx, base, topL, x, y, size);
      drawTile(ctx, base, topR, x + size, y, size);
      drawTile(ctx, base, botL, x, y + size, size);
      drawTile(ctx, base, botR, x + size, y + size, size);
    };

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.parentElement?.getBoundingClientRect();
      const W = Math.max(360, Math.round(rect?.width ?? window.innerWidth));
      const H = Math.max(260, Math.round(rect?.height ?? window.innerHeight * 0.65));
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;

      const tileSize = Math.max(40, Math.round(Math.min(W, H) / 9));
      const cols = Math.ceil(W / tileSize) + 2;
      const rows = Math.ceil(H / tileSize) + 2;
      const ox = Math.floor((W - cols * tileSize) / 2);
      const oy = Math.floor((H - rows * tileSize) / 2);
      const cx = W / 2;
      const cy = H * 0.52;

      // Wide clean flat oval clearing in the center so BOTH Ritmons stand well INSIDE the sandy arena (never on trees!)
      const arenaRx = W * 0.43;
      const arenaRy = H * 0.42;

      // 1. Lush emerald jungle grass base everywhere
      if (tiles) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            drawTile(ctx, tiles.base, 0, ox + c * tileSize, oy + r * tileSize, tileSize);
          }
        }
      } else {
        ctx.fillStyle = '#245c32';
        ctx.fillRect(0, 0, W, H);
      }

      // 2. Clean flat sandy Battle Ground clearing right in the middle!
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, arenaRx + 14, arenaRy + 12, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 48, 22, 0.55)';
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(cx, cy, arenaRx, arenaRy, 0, 0, Math.PI * 2);
      ctx.clip();

      if (tiles) {
        // Fill the clean battle arena with crisp sandy battleground tiles (lid 14 in grass.png)
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            drawTile(ctx, tiles.sand, 14, ox + c * tileSize, oy + r * tileSize, tileSize);
          }
        }
      } else {
        ctx.fillStyle = '#c9a66b';
        ctx.fillRect(0, 0, W, H);
      }

      // Soft warm sunlit arena glow in center
      const sunGrad = ctx.createRadialGradient(cx, cy, 16, cx, cy, arenaRx);
      sunGrad.addColorStop(0, 'rgba(255, 248, 214, 0.26)');
      sunGrad.addColorStop(0.78, 'rgba(230, 194, 128, 0.08)');
      sunGrad.addColorStop(1, 'rgba(72, 48, 20, 0.36)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, W, H);

      // Crisp stadium battle ground markings (outer ring, center line, center duel emblem)
      ctx.strokeStyle = 'rgba(255, 250, 232, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, arenaRx - 14, arenaRy - 12, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - arenaRx + 18, cy);
      ctx.lineTo(cx + arenaRx - 18, cy);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.min(54, arenaRx * 0.2), Math.min(34, arenaRy * 0.2), 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Golden stone border around the clean clearing
      ctx.strokeStyle = 'rgba(133, 94, 48, 0.85)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, arenaRx, arenaRy, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 3. Dense Jungle Ring all around the outer edge (trees, bushes, ferns, wildflowers!)
      if (tiles) {
        const bushIds = [20, 21, 48, 49, 52, 53, 54, 55];

        // Scatter bushes & wildflowers strictly outside the battle clearing edge
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const tx = ox + c * tileSize + tileSize / 2;
            const ty = oy + r * tileSize + tileSize / 2;
            const norm = Math.hypot((tx - cx) / (arenaRx + tileSize * 0.45), (ty - cy) / (arenaRy + tileSize * 0.42));
            if (norm > 1.04 && norm < 1.34) {
              const hash = (r * 31 + c * 17) % 11;
              if (hash < 6) {
                drawTile(ctx, tiles.base, bushIds[hash % bushIds.length], ox + c * tileSize, oy + r * tileSize, tileSize);
              }
            }
          }
        }

        // Dense 2×2 Jungle Trees framing ONLY the outer jungle border (never touching the center clearing!)
        const stepX = Math.round(tileSize * 1.45);
        const stepY = Math.round(tileSize * 1.3);
        let idx = 0;
        for (let py = -tileSize * 0.7; py < H + tileSize * 0.5; py += stepY) {
          for (let px = -tileSize * 0.7; px < W + tileSize * 0.5; px += stepX) {
            const treeCx = px + tileSize;
            const treeCy = py + tileSize;
            const norm = Math.hypot((treeCx - cx) / (arenaRx + tileSize * 0.92), (treeCy - cy) / (arenaRy + tileSize * 0.88));
            if (norm >= 1.15) {
              const jitterX = ((idx * 19) % 14) - 7;
              const jitterY = ((idx * 23) % 12) - 6;
              drawTree(ctx, tiles.base, Math.round(px + jitterX), Math.round(py + jitterY), tileSize, idx % 2);
            }
            idx++;
          }
        }
      }

      // Subtle forest canopy shade around the extreme screen corners
      const canopy = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.32, cx, cy, Math.max(W, H) * 0.78);
      canopy.addColorStop(0, 'rgba(0, 0, 0, 0)');
      canopy.addColorStop(1, 'rgba(6, 18, 12, 0.58)');
      ctx.fillStyle = canopy;
      ctx.fillRect(0, 0, W, H);
    };

    loadArenaTilesets().then((loaded) => {
      if (!alive) return;
      tiles = loaded;
      draw();
    });

    window.addEventListener('resize', draw);
    return () => {
      alive = false;
      window.removeEventListener('resize', draw);
    };
  }, [inCave]);

  if (inCave) {
    return (
      <div className="battle-cave-bg" aria-hidden="true">
        <img src="/sprites/battle/cave_battle_bg.jpg" alt="" className="battle-cave-bg-img pixel-art" />
        <div className="battle-cave-bg-glow" />
      </div>
    );
  }

  return <canvas ref={canvasRef} className="battle-map-canvas pixel-art" aria-hidden="true" />;
}
