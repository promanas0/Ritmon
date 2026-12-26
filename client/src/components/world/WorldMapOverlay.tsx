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

/** All Heal Houses / Healing Centres across maps — shown as a glowing Green Ring with a small "HEAL" tag! */
const HEAL_HOUSE_MARKERS: Record<string, { x: number; y: number; name: string }[]> = {
  pehla: [{ x: 16, y: 31, name: 'Green Valley Inn (Free Heal)' }],
  pehla3: [{ x: 12, y: 38, name: 'Shop Village Inn (Free Heal)' }],
  pehla4_5: [{ x: 17, y: 37, name: 'Crownvale Royal Inn (Free Heal)' }],
  pehla8: [
    { x: 41.5, y: 22, name: 'Ritmon Healing Centre' },
    { x: 10, y: 37, name: 'Travelers Inn (Free Heal)' },
  ],
};

function outdoorParentOf(mapKey: string): string {
  if (mapKey.startsWith('arena_')) return mapKey;
  if (mapKey === 'pehla4_5' || mapKey.startsWith('pehla4_5_')) return 'pehla4_5';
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

  // Map 4.5 (Crownvale Royal Kingdom — Floor 2 Boss Quest!)
  if (save.kingdomBossQuest !== 'completed') {
    add({
      id: 'kingdom_boss_castle',
      mapKey: 'pehla4_5',
      x: 41.5,
      y: 18,
      icon: save.kingdomBossQuest === 'boss_defeated' ? '🛏' : '👑',
      color: save.kingdomBossQuest === 'boss_defeated' ? '#f43f5e' : '#c084fc',
      title: 'Crownvale Royal Castle (2F)',
      objective:
        save.kingdomBossQuest === 'not_started'
          ? 'Climb the ladder inside the Royal Castle to meet King Aldric on Floor 2!'
          : save.kingdomBossQuest === 'king_pleaded'
            ? 'Defeat The Void Ritmon in the Floor 2 Throne Room!'
            : save.kingdomBossQuest === 'boss_defeated'
              ? 'Defeat the 3 Elemental Guardians by the Royal Bed (2F SW Room) to rescue the Queen & Princess!'
              : 'Return to King Aldric on his Throne (2F) for your Royal Reward!',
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
  if (save.jungleBoyQuest !== 'completed') {
    add({
      id: 'jungle_boy',
      mapKey: 'pehla5',
      x: 5,
      y: 26,
      icon: '!',
      color: '#4ade80',
      title: 'Little Boy Toby',
      objective:
        save.jungleBoyQuest === 'following'
          ? 'Battle a wild Jungle Ritmon with Toby following!'
          : save.jungleBoyQuest === 'caught'
            ? 'Give Toby his new Jungle Ritmon!'
            : 'Help Toby catch a Jungle Ritmon.',
    });
  }
  if (save.fishQuest !== 'completed') {
    add({
      id: 'fisherman',
      mapKey: 'pehla5',
      x: 71,
      y: 20,
      icon: '🐟',
      color: '#38bdf8',
      title: 'Fisherman Corin (Optional)',
      objective:
        save.fishQuest === 'accepted'
          ? `Catch Jungle Fish (${save.fishCaughtCount}/3) from ponds.`
          : 'Optional quest: Catch 3 Jungle Fish.',
    });
  }

  // Map 6
  if (save.ghostEscortQuest !== 'completed' && save.ghostEscortQuest !== 'escorting') {
    add({
      id: 'map6_ghost',
      mapKey: 'pehla6',
      x: 12.5,
      y: 9.5,
      icon: '👻',
      color: '#c084fc',
      title: 'Lost Cave Ghost',
      objective: 'Calm the lost Ghost at the glowing grave and lead it to its Master.',
    });
  }
  if (!save.claimedChests.includes('pehla6_lit_chest')) {
    add({
      id: 'map6_chest',
      mapKey: 'pehla6',
      x: 69,
      y: 48,
      icon: '💎',
      color: '#facc15',
      title: 'Lit Cave Treasure',
      objective: 'Open the glowing Treasure Chest in the SE Pillar Room.',
    });
  }

  // Map 7
  if (save.ghostEscortQuest === 'escorting') {
    add({
      id: 'map7_master',
      mapKey: 'pehla7',
      x: 40,
      y: 50,
      icon: '👻',
      color: '#c084fc',
      title: 'Master Vance',
      objective: 'Reunite the Ghost Ritmon with Master Vance at the South Gate!',
    });
  }
  const map7Chests: [string, number, number, string][] = [
    ['pehla7_chest_nw', 12, 11, 'NW Sanctuary Chest'],
    ['pehla7_chest_ne', 71, 16, 'NE Stone Chest'],
    ['pehla7_chest_east', 76, 28, 'East Ruins Chest'],
    ['pehla7_chest_west', 9, 30, 'West Watchhouse Chest'],
    ['pehla7_chest_sw', 9, 45, 'SW Ruins Chest'],
  ];
  for (const [cid, cx, cy, cname] of map7Chests) {
    if (!save.claimedChests.includes(cid)) {
      add({
        id: cid,
        mapKey: 'pehla7',
        x: cx,
        y: cy,
        icon: '💎',
        color: '#facc15',
        title: cname,
        objective: 'Open the ancient stone chest for treasure!',
      });
    }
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
export async function renderRealTiledMapPreview(mapKey: string): Promise<RenderedMapPreview | null> {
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
  const visitedSet = useMemo(() => new Set<string>([parentKey]), [parentKey]);

  const [preview, setPreview] = useState<RenderedMapPreview | null>(() => RENDERED_MAP_CACHE.get(parentKey) ?? null);
  const [selectedBlip, setSelectedBlip] = useState<MissionBlip | null>(null);

  const viewBlips = useMemo(() => buildMissionBlips(save, visitedSet), [save, visitedSet]);
  const healMarkers = HEAL_HOUSE_MARKERS[parentKey] ?? [];
  const isInterior = parentKey !== currentMapKey;
  const showPlayer = !isInterior;
  const desc = getMapDescriptor(parentKey);

  useEffect(() => {
    let alive = true;
    const cached = RENDERED_MAP_CACHE.get(parentKey);
    if (cached) {
      setPreview(cached);
      return;
    }
    setPreview(null);
    void renderRealTiledMapPreview(parentKey).then((res) => {
      if (alive && res) setPreview(res);
    });
    return () => {
      alive = false;
    };
  }, [parentKey]);

  const pct = (v: number, total: number) => `${((v + 0.5) / Math.max(1, total)) * 100}%`;

  return (
    <div className="overlay-backdrop" role="dialog" aria-modal="true" aria-label="Area Map">
      <section className="overlay-card overlay-card--wide map-overlay-card">
        <div className="overlay-head">
          <div>
            <h2 className="dialog-title">🗺 {desc.areaName}</h2>
            <p className="hud-sub" style={{ margin: '0.18rem 0 0' }}>
              📍 {getMapDescriptor(currentMapKey).areaName}
              {isInterior ? ' (Indoors)' : ` · (${tileX}, ${tileY})`}
            </p>
          </div>
          <button type="button" className="rpg-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        <div className="map-full-wrap">
          <div className="map-real-frame">
            {preview ? (
              <div className="map-real-stage" style={{ aspectRatio: `${preview.width} / ${preview.height}` }}>
                <img src={preview.dataUrl} alt={desc.areaName} className="map-real-img" draggable={false} />

                {healMarkers.map((hm, idx) => (
                  <div
                    key={`heal_${idx}`}
                    className="map-heal-marker"
                    style={{ left: pct(hm.x, preview.width), top: pct(hm.y, preview.height) }}
                    title={hm.name}
                  >
                    <span className="map-heal-tag">HEAL</span>
                    <span className="map-heal-ring" />
                  </div>
                ))}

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
                Rendering map...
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
                <span><i className="lg lg-heal" /> Heal House</span>
                <span><i className="lg lg-mission" /> Mission (tap icon)</span>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
