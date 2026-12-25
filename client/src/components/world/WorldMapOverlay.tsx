import { useEffect, useMemo, useState } from 'react';
import type { PlayerSave } from '../../types/game';
import { getMapDescriptor } from '../../game/world/worldGraph';
import { soundFx } from '../../game/audio/soundFx';

interface WorldMapOverlayProps {
  save: PlayerSave;
  currentMapKey: string;
  tileX: number;
  tileY: number;
  onClose: () => void;
}

interface MissionBlip {
  id: string;
  mapKey: string;
  x: number;
  y: number;
  icon: string;
  color: string;
  title: string;
  objective: string;
}

interface TiledTilesetRef {
  firstgid: number;
  columns?: number;
  image: string;
  imagewidth?: number;
  tilewidth?: number;
  tileheight?: number;
}

interface TiledMapFull {
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  tilesets: TiledTilesetRef[];
  layers: {
    name: string;
    type: string;
    visible?: boolean;
    data?: number[];
  }[];
}

interface RenderedMapPreview {
  dataUrl: string;
  width: number;
  height: number;
}

const WORLD_ROUTE: { key: string; short: string }[] = [
  { key: 'pehla', short: 'Green Valley Village' },
  { key: 'pehla2', short: 'Forest Maze' },
  { key: 'pehla3', short: 'Item Shop Village' },
  { key: 'pehla4', short: 'Mountain Pass' },
  { key: 'pehla5', short: 'Jungle & Mountain Gate' },
  { key: 'pehla6', short: 'Mountain Cave' },
  { key: 'pehla7', short: 'Ancient Ruins' },
  { key: 'pehla8', short: 'Riverside Village' },
  { key: 'pehla9', short: 'Giant Temple Jungle' },
  { key: 'pehla10', short: 'Deep Cave I' },
  { key: 'pehla11', short: 'Deep Cave II' },
];

function outdoorParentOf(mapKey: string): string {
  if (mapKey.startsWith('arena_')) return mapKey;
  const m = mapKey.match(/^(pehla\d*)_/);
  if (m) return m[1];
  return mapKey;
}

/** GTA-style Mission Blips — strictly filtered to maps the player has actually visited (no spoilers!). */
function buildMissionBlips(save: PlayerSave, visited: Set<string>): MissionBlip[] {
  const b: MissionBlip[] = [];
  const add = (blip: MissionBlip) => {
    if (visited.has(blip.mapKey)) b.push(blip);
  };

  // Map 1
  if (save.lostGirlQuest !== 'completed') {
    add({
      id: 'father',
      mapKey: 'pehla',
      x: 64,
      y: 21,
      icon: '!',
      color: '#facc15',
      title: 'Father Ramesh',
      objective:
        save.lostGirlQuest === 'not_started'
          ? 'Talk to Father Ramesh by the East Road.'
          : 'Bring his daughter Meera back to him.',
    });
    if (save.lostGirlQuest === 'accepted') {
      add({
        id: 'meera',
        mapKey: 'pehla',
        x: 20,
        y: 12,
        icon: '?',
        color: '#f472b6',
        title: 'Lost Meera',
        objective: 'Find Meera beside House 1.',
      });
    }
  }
  if (save.axeQuest === 'accepted') {
    add({
      id: 'woodcutter',
      mapKey: 'pehla',
      x: 10,
      y: 17,
      icon: '🪓',
      color: '#fb923c',
      title: 'Woodcutter Garin',
      objective: "Get the Woodcutter's Axe from Garin.",
    });
  }
  if (save.torchQuest === 'accepted' && !save.hasTorch) {
    add({
      id: 'torchmaker',
      mapKey: 'pehla',
      x: 16,
      y: 38,
      icon: '🔥',
      color: '#f97316',
      title: 'Torchmaker Orin',
      objective: "Get the Explorer's Torch beside the big log.",
    });
  }
  if (save.portalVillage1Unlocked) {
    add({
      id: 'portal1',
      mapKey: 'pehla',
      x: 36,
      y: 34,
      icon: '🌀',
      color: '#a855f7',
      title: 'Return Portal',
      objective: 'Warp back to Map 5.',
    });
  }

  // Map 2
  if (save.forestHuntQuest !== 'completed') {
    add({
      id: 'kael',
      mapKey: 'pehla2',
      x: 8,
      y: 20,
      icon: '!',
      color: '#facc15',
      title: 'Ranger Kael',
      objective:
        save.forestHuntQuest === 'accepted'
          ? `Defeat wild Ritmons (${save.forestHuntCount}/5).`
          : 'Talk to Ranger Kael.',
    });
  }
  if (save.honeyQuest === 'accepted' || save.honeyQuest === 'talked_anya') {
    add({
      id: 'beefy',
      mapKey: 'pehla2',
      x: 60,
      y: 37,
      icon: '⚔',
      color: '#f43f5e',
      title: 'Lv.10 Beefy',
      objective: 'Defeat Beefy at the old grave for Wild Honey.',
    });
  }

  // Map 3
  if (save.honeyQuest !== 'completed') {
    add({
      id: 'farmer',
      mapKey: 'pehla3',
      x: 42,
      y: 40,
      icon: '!',
      color: '#facc15',
      title: 'Farmer Thomas',
      objective: save.honeyQuest === 'got_honey' ? 'Deliver the Wild Honey.' : 'Help Anya get Wild Honey.',
    });
  }
  if (!save.caveTreasureClaimed) {
    add({
      id: 'rowan',
      mapKey: 'pehla3',
      x: 46,
      y: 24,
      icon: '💎',
      color: '#38bdf8',
      title: 'Explorer Rowan',
      objective: 'Hear about the Map 4 cave treasure.',
    });
  }
  if (save.axeQuest !== 'completed') {
    add({
      id: 'bram',
      mapKey: 'pehla3',
      x: 75,
      y: 23,
      icon: '🪓',
      color: '#4ade80',
      title: 'Forester Bram',
      objective:
        save.axeQuest === 'not_started'
          ? 'Talk to Forester Bram at the blocked road.'
          : (save.inventory.wood_axe ?? 0) > 0
            ? 'Cut down the blocking tree!'
            : 'Bring the Axe from Village 1.',
    });
  }

  // Map 4
  if (save.mountainBrotherQuest !== 'completed') {
    add({
      id: 'sam',
      mapKey: 'pehla4',
      x: 6,
      y: 22,
      icon: '!',
      color: '#facc15',
      title: 'Sam',
      objective: save.mountainBrotherQuest === 'escorting' ? 'Bring Leo back to Sam.' : 'Talk to Sam.',
    });
    if (save.mountainBrotherQuest === 'accepted') {
      add({
        id: 'leo',
        mapKey: 'pehla4',
        x: 74,
        y: 27,
        icon: '⚔',
        color: '#f43f5e',
        title: 'Brother Leo',
        objective: 'Defeat the 3 Ritmons around Leo.',
      });
    }
  }
  if (save.ropeQuest !== 'completed') {
    add({
      id: 'silas',
      mapKey: 'pehla4',
      x: 20,
      y: 17,
      icon: '👻',
      color: '#c084fc',
      title: 'Gravekeeper Silas',
      objective: save.ropeQuest === 'accepted' ? 'Defeat the Ghost inside the cave.' : 'Talk to Gravekeeper Silas.',
    });
  }
  if (save.ropeQuest === 'accepted' || (!save.caveTreasureClaimed && save.axeQuest === 'completed')) {
    add({
      id: 'cave4',
      mapKey: 'pehla4',
      x: 22,
      y: 14,
      icon: '🕳',
      color: '#94a3b8',
      title: 'Hidden Cave',
      objective: save.ropeQuest === 'accepted' ? 'Ghost boss inside.' : 'Treasure box inside.',
    });
  }

  // Map 5
  if (!save.hasTorch) {
    add({
      id: 'daren',
      mapKey: 'pehla5',
      x: 40,
      y: 23,
      icon: '🔥',
      color: '#fb923c',
      title: 'Scout Daren',
      objective: save.torchQuest === 'accepted' ? 'Get a Torch from Village 1.' : 'Talk to Scout Daren at the gate.',
    });
  }
  if (save.torchQuest === 'accepted' && !save.hasTorch) {
    add({
      id: 'portal5',
      mapKey: 'pehla5',
      x: 58,
      y: 40,
      icon: '🌀',
      color: '#a855f7',
      title: 'Stone Pillar Portal',
      objective: 'Warp to Village 1.',
    });
  }

  return b;
}

const IMAGE_CACHE = new Map<string, Promise<HTMLImageElement | null>>();
const RENDERED_MAP_CACHE = new Map<string, RenderedMapPreview>();

function loadTilesetImage(relPath: string): Promise<HTMLImageElement | null> {
  const url = `/${relPath.replace(/^\/+/, '')}`;
  const existing = IMAGE_CACHE.get(url);
  if (existing) return existing;
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  IMAGE_CACHE.set(url, p);
  return p;
}

/** Renders the REAL Tiled pixel-art map (all tile layers + real tilesets) into a crisp cached PNG image! */
async function renderRealTiledMapPreview(mapKey: string): Promise<RenderedMapPreview | null> {
  const cached = RENDERED_MAP_CACHE.get(mapKey);
  if (cached) return cached;

  const desc = getMapDescriptor(mapKey);
  const res = await fetch(desc.jsonUrl);
  if (!res.ok) return null;
  const j = (await res.json()) as TiledMapFull;

  // Pick crisp scale so even massive 140x110 caves stay fast & sharp (~960px wide max)
  const tileScale = j.width > 110 ? 7 : j.width > 80 ? 10 : 12;
  const cv = document.createElement('canvas');
  cv.width = j.width * tileScale;
  cv.height = j.height * tileScale;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#0b1426';
  ctx.fillRect(0, 0, cv.width, cv.height);

  const sortedTilesets = [...(j.tilesets ?? [])].sort((a, b) => b.firstgid - a.firstgid);
  const loadedEntries = await Promise.all(
    sortedTilesets.map(async (ts) => {
      const img = await loadTilesetImage(ts.image);
      const tw = ts.tilewidth || j.tilewidth || 32;
      const th = ts.tileheight || j.tileheight || 32;
      const cols = ts.columns || (img ? Math.max(1, Math.floor(img.naturalWidth / tw)) : 8);
      return { firstgid: ts.firstgid, img, tw, th, cols };
    })
  );

  for (const layer of j.layers ?? []) {
    if (layer.type !== 'tilelayer' || layer.visible === false || !Array.isArray(layer.data)) continue;
    const data = layer.data;
    for (let i = 0; i < data.length; i++) {
      // Strip Tiled flip flags from high bits
      const gid = data[i] & 0x1fffffff;
      if (gid === 0) continue;
      const ts = loadedEntries.find((e) => gid >= e.firstgid);
      if (!ts || !ts.img) continue;
      const lid = gid - ts.firstgid;
      const sx = (lid % ts.cols) * ts.tw;
      const sy = Math.floor(lid / ts.cols) * ts.th;
      const dx = (i % j.width) * tileScale;
      const dy = Math.floor(i / j.width) * tileScale;
      ctx.drawImage(ts.img, sx, sy, ts.tw, ts.th, dx, dy, tileScale, tileScale);
    }
  }

  const preview: RenderedMapPreview = {
    dataUrl: cv.toDataURL('image/png'),
    width: j.width,
    height: j.height,
  };
  RENDERED_MAP_CACHE.set(mapKey, preview);
  return preview;
}

export function WorldMapOverlay({ save, currentMapKey, tileX, tileY, onClose }: WorldMapOverlayProps) {
  const parentKey = outdoorParentOf(currentMapKey);
  const visitedSet = useMemo(() => {
    const s = new Set<string>(['pehla', ...(save.visitedMaps ?? [])]);
    if (!currentMapKey.startsWith('arena_')) s.add(parentKey);
    return s;
  }, [save.visitedMaps, currentMapKey, parentKey]);

  const [tab, setTab] = useState<'area' | 'world'>('area');
  const [viewKey, setViewKey] = useState<string>(parentKey);
  const [preview, setPreview] = useState<RenderedMapPreview | null>(() => RENDERED_MAP_CACHE.get(parentKey) ?? null);
  const [selectedBlip, setSelectedBlip] = useState<MissionBlip | null>(null);

  const blips = useMemo(() => buildMissionBlips(save, visitedSet), [save, visitedSet]);
  const viewBlips = blips.filter((bl) => bl.mapKey === viewKey);
  const isInterior = parentKey !== currentMapKey;
  const showPlayer = viewKey === parentKey && !isInterior;
  const desc = getMapDescriptor(viewKey);

  useEffect(() => {
    let alive = true;
    // Never load or reveal maps the player hasn't visited yet!
    if (!visitedSet.has(viewKey)) {
      setPreview(null);
      return;
    }
    const cached = RENDERED_MAP_CACHE.get(viewKey);
    if (cached) {
      setPreview(cached);
      return;
    }
    setPreview(null);
    void renderRealTiledMapPreview(viewKey).then((res) => {
      if (alive && res) setPreview(res);
    });
    return () => {
      alive = false;
    };
  }, [viewKey, visitedSet]);

  const pct = (v: number, total: number) => `${((v + 0.5) / Math.max(1, total)) * 100}%`;

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="World Map">
      <section className="overlay-card overlay-card--wide map-overlay-card">
        <div className="overlay-head">
          <div>
            <h2 className="dialog-title">🗺 {desc.areaName}</h2>
            <p className="hud-sub" style={{ margin: '0.2rem 0 0' }}>
              📍 Current Location:{' '}
              <strong style={{ color: '#fde047' }}>{getMapDescriptor(currentMapKey).areaName}</strong>
              {isInterior ? ' (Indoors)' : ` · (${tileX}, ${tileY})`}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="auth-tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', minInlineSize: '210px' }}>
              <button type="button" className="auth-tab" aria-selected={tab === 'area'} onClick={() => setTab('area')}>
                🗺 Map View
              </button>
              <button type="button" className="auth-tab" aria-selected={tab === 'world'} onClick={() => setTab('world')}>
                🧭 Discovered ({visitedSet.size}/{WORLD_ROUTE.length})
              </button>
            </div>
            <button type="button" className="rpg-btn" onClick={onClose}>
              ✕ Close
            </button>
          </div>
        </div>

        {tab === 'area' ? (
          <div className="map-full-wrap">
            {viewKey !== parentKey && (
              <div className="map-canvas-title">
                <span>Viewing visited map: <strong>{desc.areaName}</strong></span>
                <button
                  type="button"
                  className="dm-quick-btn"
                  onClick={() => {
                    soundFx.playUiConfirm();
                    setSelectedBlip(null);
                    setViewKey(parentKey);
                  }}
                >
                  ⌖ Back to My Location
                </button>
              </div>
            )}

            <div className="map-real-frame">
              {preview ? (
                <div
                  className="map-real-stage"
                  style={{ aspectRatio: `${preview.width} / ${preview.height}` }}
                >
                  <img
                    src={preview.dataUrl}
                    alt={desc.areaName}
                    className="map-real-img"
                    draggable={false}
                  />

                  {viewBlips.map((bl) => (
                    <button
                      key={bl.id}
                      type="button"
                      className={`map-blip ${selectedBlip?.id === bl.id ? 'is-selected' : ''}`}
                      style={{ left: pct(bl.x, preview.width), top: pct(bl.y, preview.height), borderColor: bl.color }}
                      title={`${bl.title}: ${bl.objective}`}
                      onClick={() => {
                        soundFx.playUiConfirm();
                        setSelectedBlip((cur) => (cur?.id === bl.id ? null : bl));
                      }}
                    >
                      <span>{bl.icon}</span>
                    </button>
                  ))}

                  {showPlayer && (
                    <div
                      className="map-player-blip"
                      style={{ left: pct(tileX, preview.width), top: pct(tileY, preview.height) }}
                      title="You are here!"
                    />
                  )}
                </div>
              ) : (
                <div className="phase-note" style={{ margin: 'auto' }}>
                  Rendering real map image...
                </div>
              )}
            </div>

            <div className="map-bottom-bar">
              {selectedBlip ? (
                <div className="map-selected-tip">
                  <span>{selectedBlip.icon}</span>
                  <strong>{selectedBlip.title}:</strong>
                  <span>{selectedBlip.objective}</span>
                </div>
              ) : (
                <div className="map-legend">
                  <span><i className="lg lg-me" /> You</span>
                  <span><i className="lg lg-mission" /> Mission (tap icon for details)</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="map-world-route">
            {WORLD_ROUTE.map((node, idx) => {
              const unlocked = visitedSet.has(node.key);
              const count = unlocked ? blips.filter((bl) => bl.mapKey === node.key).length : 0;
              const here = node.key === parentKey;

              if (!unlocked) {
                return (
                  <div key={node.key} className="map-route-item">
                    <div className="map-route-node is-locked" aria-disabled="true">
                      <span className="map-route-num">MAP {idx + 1}</span>
                      <strong>🔒 ???</strong>
                      <small style={{ color: '#64748b' }}>Unexplored Area</small>
                    </div>
                    {idx < WORLD_ROUTE.length - 1 && <span className="map-route-link">➜</span>}
                  </div>
                );
              }

              return (
                <div key={node.key} className="map-route-item">
                  <button
                    type="button"
                    className={`map-route-node ${here ? 'is-here' : ''}`}
                    onClick={() => {
                      soundFx.playUiConfirm();
                      setSelectedBlip(null);
                      setViewKey(node.key);
                      setTab('area');
                    }}
                  >
                    <span className="map-route-num">MAP {idx + 1}</span>
                    <strong>{node.short}</strong>
                    {here && <small style={{ color: '#fde047' }}>📍 YOU ARE HERE</small>}
                    {count > 0 && (
                      <small style={{ color: '#facc15' }}>
                        🎯 {count} mission{count > 1 ? 's' : ''}
                      </small>
                    )}
                  </button>
                  {idx < WORLD_ROUTE.length - 1 && <span className="map-route-link">➜</span>}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
