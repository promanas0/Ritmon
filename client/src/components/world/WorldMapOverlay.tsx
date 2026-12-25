import { useEffect, useMemo, useRef, useState } from 'react';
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

// Main outdoor world route (in travel order) for the World Map tab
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

// Interiors → their outdoor parent map (so the Area Map still shows where you are)
function outdoorParentOf(mapKey: string): string {
  if (mapKey.startsWith('arena_')) return mapKey;
  const m = mapKey.match(/^(pehla\d*)_/);
  if (m) return m[1];
  return mapKey;
}

/** All currently ACTIVE mission markers, GTA-style (only shown while the mission step is relevant). */
export function buildMissionBlips(save: PlayerSave): MissionBlip[] {
  const b: MissionBlip[] = [];
  const add = (blip: MissionBlip) => b.push(blip);

  // Map 1
  if (save.lostGirlQuest !== 'completed') {
    add({ id: 'father', mapKey: 'pehla', x: 64, y: 21, icon: '!', color: '#facc15', title: 'Father Ramesh', objective: save.lostGirlQuest === 'not_started' ? 'Talk to Father Ramesh by the East Road.' : 'Bring his daughter Meera back to him.' });
    if (save.lostGirlQuest === 'accepted') {
      add({ id: 'meera', mapKey: 'pehla', x: 20, y: 12, icon: '?', color: '#f472b6', title: 'Lost Meera', objective: 'Find Meera beside House 1.' });
    }
  }
  if (save.axeQuest === 'accepted') {
    add({ id: 'woodcutter', mapKey: 'pehla', x: 10, y: 17, icon: '🪓', color: '#fb923c', title: 'Woodcutter Garin', objective: "Get the Woodcutter's Axe from Garin." });
  }
  if (save.torchQuest === 'accepted' && !save.hasTorch) {
    add({ id: 'torchmaker', mapKey: 'pehla', x: 16, y: 38, icon: '🔥', color: '#f97316', title: 'Torchmaker Orin', objective: 'Get the Explorer’s Torch beside the big log.' });
  }
  if (save.torchQuest !== 'not_started') {
    add({ id: 'portal1', mapKey: 'pehla', x: 36, y: 34, icon: '🌀', color: '#a855f7', title: 'Return Portal', objective: 'Warp back to Map 5.' });
  }

  // Map 2
  if (save.forestHuntQuest !== 'completed') {
    add({ id: 'kael', mapKey: 'pehla2', x: 8, y: 20, icon: '!', color: '#facc15', title: 'Ranger Kael', objective: save.forestHuntQuest === 'accepted' ? `Defeat wild Ritmons (${save.forestHuntCount}/5).` : 'Talk to Ranger Kael.' });
  }
  if (save.honeyQuest === 'accepted' || save.honeyQuest === 'talked_anya') {
    add({ id: 'beefy', mapKey: 'pehla2', x: 60, y: 37, icon: '⚔', color: '#f43f5e', title: 'Lv.10 Beefy', objective: 'Defeat Beefy at the old grave for Wild Honey.' });
  }

  // Map 3
  if (save.honeyQuest !== 'completed') {
    add({ id: 'farmer', mapKey: 'pehla3', x: 42, y: 40, icon: '!', color: '#facc15', title: 'Farmer Thomas', objective: save.honeyQuest === 'got_honey' ? 'Deliver the Wild Honey.' : 'Help Anya get Wild Honey.' });
  }
  if (!save.caveTreasureClaimed) {
    add({ id: 'rowan', mapKey: 'pehla3', x: 46, y: 24, icon: '💎', color: '#38bdf8', title: 'Explorer Rowan', objective: 'Hear about the Map 4 cave treasure.' });
  }
  if (save.axeQuest !== 'completed') {
    add({ id: 'bram', mapKey: 'pehla3', x: 75, y: 23, icon: '🪓', color: '#4ade80', title: 'Forester Bram', objective: save.axeQuest === 'not_started' ? 'Talk to Forester Bram at the blocked road.' : (save.inventory.wood_axe ?? 0) > 0 ? 'Cut down the blocking tree!' : 'Bring the Axe from Village 1.' });
  }

  // Map 4
  if (save.mountainBrotherQuest !== 'completed') {
    add({ id: 'sam', mapKey: 'pehla4', x: 6, y: 22, icon: '!', color: '#facc15', title: 'Sam', objective: save.mountainBrotherQuest === 'escorting' ? 'Bring Leo back to Sam.' : 'Talk to Sam.' });
    if (save.mountainBrotherQuest === 'accepted') {
      add({ id: 'leo', mapKey: 'pehla4', x: 74, y: 27, icon: '⚔', color: '#f43f5e', title: 'Brother Leo', objective: 'Defeat the 3 Ritmons around Leo.' });
    }
  }
  if (save.ropeQuest !== 'completed') {
    add({ id: 'silas', mapKey: 'pehla4', x: 20, y: 17, icon: '👻', color: '#c084fc', title: 'Gravekeeper Silas', objective: save.ropeQuest === 'accepted' ? 'Defeat the Ghost inside the cave.' : 'Talk to Gravekeeper Silas.' });
  }
  if (save.ropeQuest === 'accepted' || (!save.caveTreasureClaimed && save.axeQuest === 'completed')) {
    add({ id: 'cave4', mapKey: 'pehla4', x: 22, y: 14, icon: '🕳', color: '#94a3b8', title: 'Hidden Cave', objective: save.ropeQuest === 'accepted' ? 'Ghost boss inside.' : 'Treasure box inside.' });
  }

  // Map 5
  if (!save.hasTorch) {
    add({ id: 'daren', mapKey: 'pehla5', x: 40, y: 23, icon: '🔥', color: '#fb923c', title: 'Scout Daren', objective: save.torchQuest === 'accepted' ? 'Get a Torch from Village 1.' : 'Talk to Scout Daren at the gate.' });
  }
  if (save.torchQuest === 'accepted' && !save.hasTorch) {
    add({ id: 'portal5', mapKey: 'pehla5', x: 58, y: 40, icon: '🌀', color: '#a855f7', title: 'Stone Pillar Portal', objective: 'Warp to Village 1.' });
  }

  return b;
}

const JSON_CACHE = new Map<string, { width: number; height: number; rects: { x: number; y: number; w: number; h: number }[] }>();
const NON_SOLID = new Set(['exit', 'portal', 'entrance', 'door', 'maptransition', 'cavetransition', 'zone', 'landmark', 'secret', 'rare_ritmon_zone', 'spawn', 'npc_spot', 'treasure']);

export function WorldMapOverlay({ save, currentMapKey, tileX, tileY, onClose }: WorldMapOverlayProps) {
  const parentKey = outdoorParentOf(currentMapKey);
  const [tab, setTab] = useState<'area' | 'world'>('area');
  const [viewKey, setViewKey] = useState<string>(parentKey);
  const [layout, setLayout] = useState<{ width: number; height: number; rects: { x: number; y: number; w: number; h: number }[] } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const blips = useMemo(() => buildMissionBlips(save), [save]);
  const viewBlips = blips.filter((bl) => bl.mapKey === viewKey);
  const isInterior = parentKey !== currentMapKey;
  const showPlayer = viewKey === parentKey && !isInterior;
  const desc = getMapDescriptor(viewKey);
  const isCave = ['pehla6', 'pehla10', 'pehla11'].includes(viewKey);

  useEffect(() => {
    let alive = true;
    const cached = JSON_CACHE.get(viewKey);
    if (cached) {
      setLayout(cached);
      return;
    }
    setLayout(null);
    fetch(getMapDescriptor(viewKey).jsonUrl)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { width: number; height: number; layers: { name: string; type: string; objects?: { x?: number; y?: number; width?: number; height?: number; type?: string }[] }[] } | null) => {
        if (!alive || !j) return;
        const col = j.layers.find((l) => l.type === 'objectgroup' && l.name === 'Collisions');
        const rects = (col?.objects ?? [])
          .filter((o) => !NON_SOLID.has((o.type ?? '').toLowerCase()) && (o.width ?? 0) > 0 && (o.height ?? 0) > 0)
          .map((o) => ({ x: (o.x ?? 0) / 32, y: (o.y ?? 0) / 32, w: (o.width ?? 0) / 32, h: (o.height ?? 0) / 32 }));
        const data = { width: j.width, height: j.height, rects };
        JSON_CACHE.set(viewKey, data);
        setLayout(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [viewKey]);

  // Draw clean GTA-style area map: walkable ground + solid terrain + exits
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !layout) return;
    const scale = 8;
    cv.width = layout.width * scale;
    cv.height = layout.height * scale;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = isCave ? '#3b3a4f' : '#4d7c3a';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = isCave ? '#12101d' : '#1f3d22';
    for (const r of layout.rects) {
      ctx.fillRect(r.x * scale, r.y * scale, r.w * scale, r.h * scale);
    }
    // Portals / exits
    ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
    for (const p of desc.portals) {
      ctx.fillRect(p.x * scale, p.y * scale, Math.max(1, p.w) * scale, Math.max(1, p.h) * scale);
    }
    // Subtle grid
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= layout.width; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x * scale, 0);
      ctx.lineTo(x * scale, cv.height);
      ctx.stroke();
    }
    for (let y = 0; y <= layout.height; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y * scale);
      ctx.lineTo(cv.width, y * scale);
      ctx.stroke();
    }
  }, [layout, desc.portals, isCave]);

  const pct = (v: number, total: number) => `${((v + 0.5) / Math.max(1, total)) * 100}%`;

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="World Map">
      <section className="overlay-card overlay-card--wide map-overlay-card">
        <div className="overlay-head">
          <div>
            <h2 className="dialog-title">🗺 WORLD MAP</h2>
            <p className="hud-sub" style={{ margin: '0.2rem 0 0' }}>
              📍 You are in: <strong style={{ color: '#fde047' }}>{getMapDescriptor(currentMapKey).areaName}</strong>
              {isInterior ? ' (indoors)' : ` · tile (${tileX}, ${tileY})`}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <div className="auth-tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', minInlineSize: '220px' }}>
              <button type="button" className="auth-tab" aria-selected={tab === 'area'} onClick={() => setTab('area')}>
                Area Map
              </button>
              <button type="button" className="auth-tab" aria-selected={tab === 'world'} onClick={() => setTab('world')}>
                World Route
              </button>
            </div>
            <button type="button" className="rpg-btn" onClick={onClose}>
              ✕ Close
            </button>
          </div>
        </div>

        {tab === 'area' ? (
          <div className="map-area-layout">
            <div className="map-canvas-wrap">
              <div className="map-canvas-title">
                <strong>{desc.areaName}</strong>
                {viewKey !== parentKey && (
                  <button type="button" className="dm-quick-btn" onClick={() => setViewKey(parentKey)}>
                    ⌖ Back to my location
                  </button>
                )}
              </div>
              <div className="map-canvas-frame">
                {layout ? (
                  <>
                    <canvas ref={canvasRef} className="map-canvas" />
                    {viewBlips.map((bl) => (
                      <div
                        key={bl.id}
                        className="map-blip"
                        style={{ left: pct(bl.x, layout.width), top: pct(bl.y, layout.height), borderColor: bl.color }}
                        title={`${bl.title}: ${bl.objective}`}
                      >
                        <span>{bl.icon}</span>
                      </div>
                    ))}
                    {showPlayer && (
                      <div className="map-player-blip" style={{ left: pct(tileX, layout.width), top: pct(tileY, layout.height) }} />
                    )}
                  </>
                ) : (
                  <div className="phase-note" style={{ margin: 'auto' }}>Loading map...</div>
                )}
              </div>
              <div className="map-legend">
                <span><i className="lg lg-me" /> You</span>
                <span><i className="lg lg-exit" /> Exit / Door</span>
                <span><i className="lg lg-wall" /> Blocked</span>
                <span><i className="lg lg-mission" /> Mission</span>
              </div>
            </div>

            <aside className="map-mission-list">
              <div className="inspector-subhead">🎯 Active Missions ({blips.length})</div>
              {blips.length === 0 ? (
                <div className="phase-note">No active missions right now. Explore and talk to NPCs!</div>
              ) : (
                blips.map((bl) => (
                  <button
                    key={bl.id}
                    type="button"
                    className={`map-mission-row ${bl.mapKey === viewKey ? 'is-here' : ''}`}
                    onClick={() => {
                      soundFx.playUiConfirm();
                      setViewKey(bl.mapKey);
                    }}
                  >
                    <span className="map-mission-icon" style={{ borderColor: bl.color }}>{bl.icon}</span>
                    <span style={{ minInlineSize: 0 }}>
                      <strong>{bl.title}</strong>
                      <small>{bl.objective}</small>
                      <small style={{ color: '#7dd3fc' }}>📍 {getMapDescriptor(bl.mapKey).areaName}</small>
                    </span>
                  </button>
                ))
              )}
            </aside>
          </div>
        ) : (
          <div className="map-world-route">
            {WORLD_ROUTE.map((node, idx) => {
              const count = blips.filter((bl) => bl.mapKey === node.key).length;
              const here = node.key === parentKey;
              return (
                <div key={node.key} className="map-route-item">
                  <button
                    type="button"
                    className={`map-route-node ${here ? 'is-here' : ''}`}
                    onClick={() => {
                      soundFx.playUiConfirm();
                      setViewKey(node.key);
                      setTab('area');
                    }}
                  >
                    <span className="map-route-num">{idx + 1}</span>
                    <strong>{node.short}</strong>
                    {here && <small style={{ color: '#fde047' }}>📍 YOU ARE HERE</small>}
                    {count > 0 && <small style={{ color: '#facc15' }}>🎯 {count} mission{count > 1 ? 's' : ''}</small>}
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
