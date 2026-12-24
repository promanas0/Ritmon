import fs from 'fs';
import path from 'path';

const MAP_EDITOR_DIR = 'C:/my all works/map editor';
const TMX_OUT_DIR = path.join(MAP_EDITOR_DIR, 'public/maps/arenas');
const JSON_OUT_DIR = 'C:/my all works/Dlicom/Ritmon/client/public/maps/arenas';

fs.mkdirSync(TMX_OUT_DIR, { recursive: true });
fs.mkdirSync(JSON_OUT_DIR, { recursive: true });

const pehla4 = JSON.parse(fs.readFileSync('C:/my all works/Dlicom/Ritmon/client/public/maps/outdoor/pehla4.json', 'utf8'));
const pehla6 = JSON.parse(fs.readFileSync('C:/my all works/Dlicom/Ritmon/client/public/maps/outdoor/pehla6.json', 'utf8'));

const tsBase = pehla4.tilesets.find((t) => t.name === '[Base]BaseChip_pipo');
const tsGrass = pehla4.tilesets.find((t) => t.name === 'Grass');
const tsRiver = pehla4.tilesets.find((t) => t.name === 'ritmon_river');
const tsLamps = pehla4.tilesets.find((t) => t.name === 'ritmon_lamps');
const tsCave = pehla6.tilesets.find((t) => t.name === 'ritmon_cave');

const GID = { BASE: 1, GRASS: 1001, RIVER: 1601, LAMPS: 1641, CAVE: 1661 };

const TILESETS_JSON = [
  { ...tsBase, firstgid: GID.BASE },
  { ...tsGrass, firstgid: GID.GRASS },
  { ...tsRiver, firstgid: GID.RIVER },
  { ...tsLamps, firstgid: GID.LAMPS },
  { ...tsCave, firstgid: GID.CAVE },
];

const TSX_MAP = [
  { firstgid: GID.BASE, source: '../../../base.tsx' },
  { firstgid: GID.GRASS, source: '../../../grass.tsx' },
  { firstgid: GID.RIVER, source: '../../../ritmon_river.tsx' },
  { firstgid: GID.LAMPS, source: '../../../ritmon_lamps.tsx' },
  { firstgid: GID.CAVE, source: '../../../ritmon_cave.tsx' },
];

const T_GRASS = GID.BASE + 0;
const T_SAND = GID.GRASS + 14;
const T_STONE = GID.BASE + 290;
const T_HEAL_TILE = GID.BASE + 292; // Distinct luminous shrine tile for side Heal Platforms!
const T_WATER = GID.RIVER + 0;
const T_BRIDGE_H = GID.RIVER + 14;
const T_BRIDGE_V = GID.RIVER + 15;
const T_LAMP_TOP = GID.LAMPS + 0;
const T_LAMP_BOT = GID.LAMPS + 4;
const T_BUSH1 = GID.BASE + 20;
const T_BUSH2 = GID.BASE + 21;
const T_FLOWERS = [GID.BASE + 48, GID.BASE + 49, GID.BASE + 52, GID.BASE + 53, GID.BASE + 54, GID.BASE + 55];
const T_ROCK = GID.BASE + 161;
const T_PILLAR = GID.BASE + 170;
const T_CRYSTALS = [GID.CAVE + 8, GID.CAVE + 9, GID.CAVE + 10, GID.CAVE + 11];
const T_CAVE_FLOOR = GID.CAVE + 1;

function createGrid(w, h, fill = 0) {
  return new Array(w * h).fill(fill);
}
function setTile(grid, w, h, x, y, gid) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  grid[y * w + x] = gid;
}
function placeTree(dec, overhead, colRects, w, h, tx, ty, variant = 0, addCol = true) {
  if (tx < 0 || ty < 0 || tx + 1 >= w || ty + 1 >= h) return;
  setTile(overhead, w, h, tx, ty, GID.BASE + (variant === 0 ? 8 : 10));
  setTile(overhead, w, h, tx + 1, ty, GID.BASE + (variant === 0 ? 9 : 11));
  setTile(dec, w, h, tx, ty + 1, GID.BASE + (variant === 0 ? 16 : 18));
  setTile(dec, w, h, tx + 1, ty + 1, GID.BASE + (variant === 0 ? 17 : 19));
  if (addCol) {
    colRects.push({ name: `Tree_${tx}_${ty}`, type: 'collision', x: tx * 32 + 4, y: (ty + 1) * 32 + 4, width: 56, height: 24 });
  }
}
function placeLamp(dec, overhead, colRects, w, h, tx, ty) {
  setTile(overhead, w, h, tx, ty - 1, T_LAMP_TOP);
  setTile(dec, w, h, tx, ty, T_LAMP_BOT);
  colRects.push({ name: `Lamp_${tx}_${ty}`, type: 'collision', x: tx * 32 + 8, y: ty * 32 + 12, width: 16, height: 18 });
}

/** Places a lush 3x3 tiled Side Heal Platform + glowing sanctuary object marker! */
function placeHealPlatform(g, det, dec, ov, colRects, healPads, w, h, cx, cy, label) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      setTile(g, w, h, cx + dx, cy + dy, dx === 0 && dy === 0 ? T_HEAL_TILE : T_STONE);
      setTile(det, w, h, cx + dx, cy + dy, 0);
      setTile(dec, w, h, cx + dx, cy + dy, 0);
    }
  }
  // Twin decorative torches flanking the heal platform
  if (cx - 2 >= 2) placeLamp(dec, ov, colRects, w, h, cx - 2, cy);
  if (cx + 2 < w - 2) placeLamp(dec, ov, colRects, w, h, cx + 2, cy);
  healPads.push({
    name: label,
    type: 'heal_pad',
    x: (cx - 1) * 32,
    y: (cy - 1) * 32,
    width: 96,
    height: 96,
    properties: [{ name: 'healPct', type: 'int', value: 100 }],
  });
}

function buildBorderTrees(w, h, dec, ov, cols) {
  for (let x = 0; x < w - 1; x += 2) {
    placeTree(dec, ov, cols, w, h, x, 0, (x / 2) % 2, false);
    placeTree(dec, ov, cols, w, h, x, h - 2, ((x / 2) + 1) % 2, false);
  }
  for (let y = 2; y < h - 2; y += 2) {
    placeTree(dec, ov, cols, w, h, 0, y, (y / 2) % 2, false);
    placeTree(dec, ov, cols, w, h, w - 2, y, ((y / 2) + 1) % 2, false);
  }
  cols.push({ name: 'Bound_North', type: 'collision', x: 0, y: 0, width: w * 32, height: 64 });
  cols.push({ name: 'Bound_South', type: 'collision', x: 0, y: (h - 2) * 32, width: w * 32, height: 64 });
  cols.push({ name: 'Bound_West', type: 'collision', x: 0, y: 0, width: 64, height: h * 32 });
  cols.push({ name: 'Bound_East', type: 'collision', x: (w - 2) * 32, y: 0, width: 64, height: h * 32 });
}

function writeArenaFiles(key, width, height, ground, details, decorations, overhead, collisions, spawns, healPads) {
  let objId = 1;
  const mapObjs = (list) =>
    list.map((o) => ({
      id: objId++,
      name: o.name,
      type: o.type,
      x: o.x,
      y: o.y,
      width: o.width ?? 0,
      height: o.height ?? 0,
      rotation: 0,
      visible: true,
      ...(o.point ? { point: true } : {}),
      ...(o.properties ? { properties: o.properties } : {}),
    }));

  const colObjs = mapObjs(collisions);
  const spawnObjs = mapObjs(spawns);
  const healObjs = mapObjs(healPads);

  const jsonDoc = {
    compressionlevel: -1,
    height,
    infinite: false,
    layers: [
      { data: ground, height, id: 1, name: 'Ground', opacity: 1, type: 'tilelayer', visible: true, width, x: 0, y: 0 },
      { data: details, height, id: 2, name: 'GroundDetails', opacity: 1, type: 'tilelayer', visible: true, width, x: 0, y: 0 },
      { data: decorations, height, id: 3, name: 'Decorations', opacity: 1, type: 'tilelayer', visible: true, width, x: 0, y: 0 },
      { data: overhead, height, id: 4, name: 'Overhead', opacity: 1, type: 'tilelayer', visible: true, width, x: 0, y: 0 },
      { draworder: 'topdown', id: 5, name: 'Collisions', objects: colObjs, opacity: 1, type: 'objectgroup', visible: true, x: 0, y: 0 },
      { draworder: 'topdown', id: 6, name: 'Spawns', objects: spawnObjs, opacity: 1, type: 'objectgroup', visible: true, x: 0, y: 0 },
      { draworder: 'topdown', id: 7, name: 'HealPads', objects: healObjs, opacity: 1, type: 'objectgroup', visible: true, x: 0, y: 0 },
    ],
    nextlayerid: 8,
    nextobjectid: objId,
    orientation: 'orthogonal',
    renderorder: 'right-down',
    tiledversion: '1.12.2',
    tileheight: 32,
    tilesets: TILESETS_JSON,
    tilewidth: 32,
    type: 'map',
    version: '1.10',
    width,
  };

  fs.writeFileSync(path.join(JSON_OUT_DIR, `${key}.json`), JSON.stringify(jsonDoc));

  const toCsv = (arr) => {
    const rows = [];
    for (let y = 0; y < height; y++) rows.push(arr.slice(y * width, (y + 1) * width).join(','));
    return rows.join(',\n');
  };
  const renderObjXml = (list) =>
    list
      .map((o) => {
        const propsXml = o.properties?.length
          ? `\n   <properties>\n${o.properties
              .map((p) => `    <property name="${p.name}" type="${p.type || 'string'}" value="${p.value}"/>`)
              .join('\n')}\n   </properties>\n  `
          : '';
        const pt = o.point ? '<point/>' : '';
        return `  <object id="${o.id}" name="${o.name}" type="${o.type}" x="${o.x}" y="${o.y}" width="${o.width}" height="${o.height}">${pt}${propsXml}</object>`;
      })
      .join('\n');

  const tmx = `<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" tiledversion="1.12.2" orientation="orthogonal" renderorder="right-down" width="${width}" height="${height}" tilewidth="32" tileheight="32" infinite="0" nextlayerid="8" nextobjectid="${objId}">
${TSX_MAP.map((t) => ` <tileset firstgid="${t.firstgid}" source="${t.source}"/>`).join('\n')}
 <layer id="1" name="Ground" width="${width}" height="${height}">
  <data encoding="csv">
${toCsv(ground)}
  </data>
 </layer>
 <layer id="2" name="GroundDetails" width="${width}" height="${height}">
  <data encoding="csv">
${toCsv(details)}
  </data>
 </layer>
 <layer id="3" name="Decorations" width="${width}" height="${height}">
  <data encoding="csv">
${toCsv(decorations)}
  </data>
 </layer>
 <layer id="4" name="Overhead" width="${width}" height="${height}">
  <data encoding="csv">
${toCsv(overhead)}
  </data>
 </layer>
 <objectgroup id="5" name="Collisions">
${renderObjXml(colObjs)}
 </objectgroup>
 <objectgroup id="6" name="Spawns">
${renderObjXml(spawnObjs)}
 </objectgroup>
 <objectgroup id="7" name="HealPads">
${renderObjXml(healObjs)}
 </objectgroup>
</map>
`;
  fs.writeFileSync(path.join(TMX_OUT_DIR, `${key}.tmx`), tmx);
  console.log(`Built ${key}.tmx + ${key}.json (${width}x${height}, ${spawnObjs.length} spawns, ${healObjs.length} side heal pads)`);
}

// ==================== 1. ARENA 1v1 (36 x 26) — Championship Duel Stadium + 2 Side Heal Platforms ====================
{
  const w = 36, h = 26;
  const g = createGrid(w, h, T_GRASS);
  const det = createGrid(w, h, 0);
  const dec = createGrid(w, h, 0);
  const ov = createGrid(w, h, 0);
  const cols = [], spawns = [], healPads = [];

  buildBorderTrees(w, h, dec, ov, cols);

  const cx = 18, cy = 13;
  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      const d = Math.hypot((x - cx) / 11.5, (y - cy) / 7.2);
      if (d <= 1.0) setTile(g, w, h, x, y, T_SAND);
      else if (d <= 1.18) setTile(g, w, h, x, y, T_STONE);
      else if ((x * 7 + y * 13) % 5 === 0) setTile(det, w, h, x, y, T_FLOWERS[(x + y) % T_FLOWERS.length]);
    }
  }
  for (let y = 7; y <= 19; y++) setTile(g, w, h, cx, y, T_STONE);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setTile(g, w, h, cx + dx, cy + dy, T_STONE);

  // North & South Side Heal Platforms!
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, cx, 4, 'HealPad_North');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, cx, h - 5, 'HealPad_South');

  for (const [lx, ly] of [[8, 7], [27, 7], [8, 19], [27, 19]]) placeLamp(dec, ov, cols, w, h, lx, ly);

  spawns.push({ name: 'TeamA_1', type: 'spawn', x: 10 * 32 + 16, y: 13 * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }] });
  spawns.push({ name: 'TeamB_1', type: 'spawn', x: 26 * 32 + 16, y: 13 * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }] });

  writeArenaFiles('arena_1v1', w, h, g, det, dec, ov, cols, spawns, healPads);
}

// ==================== 2. ARENA 2v2 (50 x 36) — Twin-Bridge River Colosseum + 4 Side Heal Platforms ====================
{
  const w = 50, h = 36;
  const g = createGrid(w, h, T_GRASS);
  const det = createGrid(w, h, 0);
  const dec = createGrid(w, h, 0);
  const ov = createGrid(w, h, 0);
  const cols = [], spawns = [], healPads = [];

  buildBorderTrees(w, h, dec, ov, cols);

  for (let x = 2; x < w - 2; x++) {
    for (let y = 7; y <= 8; y++) setTile(g, w, h, x, y, T_WATER);
    for (let y = 27; y <= 28; y++) setTile(g, w, h, x, y, T_WATER);
  }
  for (const bx of [12, 24, 36]) {
    for (let dx = 0; dx < 3; dx++) {
      setTile(g, w, h, bx + dx, 7, T_BRIDGE_V);
      setTile(g, w, h, bx + dx, 8, T_BRIDGE_V);
      setTile(g, w, h, bx + dx, 27, T_BRIDGE_V);
      setTile(g, w, h, bx + dx, 28, T_BRIDGE_V);
    }
  }
  for (const [x1, x2] of [[2, 12], [15, 24], [27, 36], [39, 48]]) {
    cols.push({ name: `WaterN_${x1}`, type: 'collision', x: x1 * 32, y: 7 * 32, width: (x2 - x1) * 32, height: 64 });
    cols.push({ name: `WaterS_${x1}`, type: 'collision', x: x1 * 32, y: 27 * 32, width: (x2 - x1) * 32, height: 64 });
  }

  const cx = 25, cy = 18;
  for (let y = 10; y <= 25; y++) {
    for (let x = 9; x <= 40; x++) {
      const d = Math.hypot((x - cx) / 14, (y - cy) / 7);
      if (d <= 1.0) setTile(g, w, h, x, y, T_SAND);
      else if (d <= 1.12) setTile(g, w, h, x, y, T_STONE);
    }
  }
  for (let x = 4; x <= 45; x++) for (let y = 17; y <= 19; y++) if (g[y * w + x] === T_GRASS) setTile(g, w, h, x, y, T_STONE);

  // 4 Side Heal Platforms (North, South, West Base, East Base!)
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, cx, 4, 'HealPad_North');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, cx, h - 5, 'HealPad_South');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, 6, cy, 'HealPad_West');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, w - 7, cy, 'HealPad_East');

  spawns.push({ name: 'TeamA_1', type: 'spawn', x: 10 * 32 + 16, y: 15 * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }] });
  spawns.push({ name: 'TeamA_2', type: 'spawn', x: 10 * 32 + 16, y: 21 * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }] });
  spawns.push({ name: 'TeamB_1', type: 'spawn', x: 40 * 32 + 16, y: 15 * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }] });
  spawns.push({ name: 'TeamB_2', type: 'spawn', x: 40 * 32 + 16, y: 21 * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }] });

  writeArenaFiles('arena_2v2', w, h, g, det, dec, ov, cols, spawns, healPads);
}

// ==================== 3. ARENA 4v4 (66 x 48) — Grand Four-Pillar Colosseum + 4 Side Heal Platforms ====================
{
  const w = 66, h = 48;
  const g = createGrid(w, h, T_GRASS);
  const det = createGrid(w, h, 0);
  const dec = createGrid(w, h, 0);
  const ov = createGrid(w, h, 0);
  const cols = [], spawns = [], healPads = [];

  buildBorderTrees(w, h, dec, ov, cols);

  const cx = 33, cy = 24;
  for (let y = 5; y < h - 5; y++) {
    for (let x = 5; x < w - 5; x++) {
      const d = Math.hypot((x - cx) / 16, (y - cy) / 11);
      if (d <= 1.0) setTile(g, w, h, x, y, T_SAND);
      else if (d <= 1.12) setTile(g, w, h, x, y, T_STONE);
    }
  }
  for (const [qx, qy, floorTile] of [[14, 12, T_SAND], [52, 12, T_CAVE_FLOOR], [14, 36, T_SAND], [52, 36, T_CAVE_FLOOR]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        if (Math.hypot(dx / 5, dy / 4) <= 1.0) setTile(g, w, h, qx + dx, qy + dy, floorTile);
      }
    }
  }
  for (let x = 4; x < w - 4; x++) for (let y = 22; y <= 26; y++) setTile(g, w, h, x, y, T_STONE);
  for (let y = 4; y < h - 4; y++) for (let x = 31; x <= 35; x++) setTile(g, w, h, x, y, T_STONE);

  // 4 Side Heal Platforms along North, South, West & East edges!
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, cx, 5, 'HealPad_North');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, cx, h - 6, 'HealPad_South');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, 6, 12, 'HealPad_West');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, w - 7, 36, 'HealPad_East');

  for (const [cxp, cyp, i] of [[50, 10, 0], [54, 14, 1], [50, 38, 2], [54, 34, 3]]) {
    setTile(dec, w, h, cxp, cyp, T_CRYSTALS[i]);
    cols.push({ name: `Crystal_${cxp}_${cyp}`, type: 'collision', x: cxp * 32 + 4, y: cyp * 32 + 6, width: 24, height: 22 });
  }
  for (const [tx, ty] of [[10, 18], [16, 28], [48, 18], [54, 28]]) placeTree(dec, ov, cols, w, h, tx, ty, (tx + ty) % 2, true);

  for (let i = 0; i < 4; i++) {
    spawns.push({ name: `TeamA_${i + 1}`, type: 'spawn', x: 7 * 32 + 16, y: (18 + i * 4) * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }] });
    spawns.push({ name: `TeamB_${i + 1}`, type: 'spawn', x: 58 * 32 + 16, y: (18 + i * 4) * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }] });
  }

  writeArenaFiles('arena_4v4', w, h, g, det, dec, ov, cols, spawns, healPads);
}

// ==================== 4. EPIC GRAND 20-PLAYER ARENA (96 x 72) + 6 SIDE HEAL SANCTUARIES ====================
{
  const w = 96, h = 72;
  const g = createGrid(w, h, T_GRASS);
  const det = createGrid(w, h, 0);
  const dec = createGrid(w, h, 0);
  const ov = createGrid(w, h, 0);
  const cols = [], spawns = [], healPads = [];

  buildBorderTrees(w, h, dec, ov, cols);

  const cx = 48, cy = 36;

  // NE Crystal Ruins & SE Rocky Canyon biomes
  for (let y = 3; y < 32; y++) {
    for (let x = 52; x < w - 3; x++) {
      if (Math.hypot((x - 74) / 20, (y - 17) / 13) <= 0.95) setTile(g, w, h, x, y, T_CAVE_FLOOR);
    }
  }
  for (let y = 40; y < h - 3; y++) {
    for (let x = 52; x < w - 3; x++) {
      if (Math.hypot((x - 74) / 20, (y - 55) / 13) <= 0.95) setTile(g, w, h, x, y, T_SAND);
    }
  }

  // SW Azure River Island + 3 Tactical Bridges
  for (let y = 46; y <= 62; y++) {
    for (let x = 10; x <= 36; x++) {
      const dOuter = Math.hypot((x - 23) / 13, (y - 54) / 8);
      const dInner = Math.hypot((x - 23) / 7, (y - 54) / 4);
      if (dOuter <= 1.0 && dInner >= 1.0) setTile(g, w, h, x, y, T_WATER);
      else if (dInner < 1.0) setTile(g, w, h, x, y, T_SAND);
    }
  }
  for (let y = 45; y <= 51; y++) for (let x = 22; x <= 24; x++) setTile(g, w, h, x, y, T_BRIDGE_V);
  for (let x = 9; x <= 17; x++) for (let y = 53; y <= 55; y++) setTile(g, w, h, x, y, T_BRIDGE_H);
  for (let x = 29; x <= 37; x++) for (let y = 53; y <= 55; y++) setTile(g, w, h, x, y, T_BRIDGE_H);
  for (let y = 46; y <= 62; y++) {
    let runStart = -1;
    for (let x = 10; x <= 37; x++) {
      const isW = x <= 36 && g[y * w + x] === T_WATER;
      if (isW && runStart === -1) runStart = x;
      if (!isW && runStart !== -1) {
        cols.push({ name: `Riv_${runStart}_${y}`, type: 'collision', x: runStart * 32, y: y * 32, width: (x - runStart) * 32, height: 32 });
        runStart = -1;
      }
    }
  }

  // Grand Cardinal Stone Avenues + Team Bastions
  for (let x = 4; x < w - 4; x++) for (let y = 34; y <= 38; y++) setTile(g, w, h, x, y, T_STONE);
  for (let y = 4; y < h - 4; y++) for (let x = 46; x <= 50; x++) setTile(g, w, h, x, y, T_STONE);
  for (let y = 20; y <= 52; y++) {
    for (let x = 4; x <= 11; x++) setTile(g, w, h, x, y, T_STONE);
    for (let x = 84; x <= 91; x++) setTile(g, w, h, x, y, T_STONE);
  }

  // GIANT EMPEROR COLOSSEUM STADIUM IN DEAD CENTER
  for (let y = 21; y <= 51; y++) {
    for (let x = 30; x <= 66; x++) {
      const d = Math.hypot((x - cx) / 16, (y - cy) / 12);
      if (d <= 0.28) setTile(g, w, h, x, y, T_STONE);
      else if (d <= 0.92) setTile(g, w, h, x, y, T_SAND);
      else if (d <= 1.08) setTile(g, w, h, x, y, T_STONE);
    }
  }
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const lx = Math.round(cx + Math.cos(ang) * 18);
    const ly = Math.round(cy + Math.sin(ang) * 14);
    if (Math.abs(lx - cx) > 3 && Math.abs(ly - cy) > 3) placeLamp(dec, ov, cols, w, h, lx, ly);
  }

  // 6 SIDE HEAL SANCTUARY PLATFORMS around the entire 20-Player Arena!
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, cx, 7, 'HealPad_North');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, cx, h - 8, 'HealPad_South');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, 8, 15, 'HealPad_WestNorth');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, 8, 57, 'HealPad_WestSouth');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, w - 9, 15, 'HealPad_EastNorth');
  placeHealPlatform(g, det, dec, ov, cols, healPads, w, h, w - 9, 57, 'HealPad_EastSouth');

  // NW Jungle, NE Crystals, SE Boulders
  [[16, 7], [22, 9], [28, 7], [36, 10], [16, 17], [26, 16], [34, 18], [16, 25], [24, 26], [31, 22]].forEach(([tx, ty], i) =>
    placeTree(dec, ov, cols, w, h, tx, ty, i % 2, true)
  );
  [[60, 10], [68, 8], [78, 11], [82, 16], [64, 18], [74, 16], [80, 23], [62, 24], [76, 25]].forEach(([x, y], i) => {
    setTile(dec, w, h, x, y, i % 3 === 0 ? T_PILLAR : T_CRYSTALS[i % T_CRYSTALS.length]);
    cols.push({ name: `NE_${x}_${y}`, type: 'collision', x: x * 32 + 4, y: y * 32 + 6, width: 24, height: 22 });
  });
  [[60, 46], [70, 45], [78, 48], [66, 54], [76, 55], [82, 60], [62, 62], [74, 63]].forEach(([x, y]) => {
    setTile(dec, w, h, x, y, T_ROCK);
    cols.push({ name: `Rock_${x}_${y}`, type: 'collision', x: x * 32 + 4, y: y * 32 + 6, width: 24, height: 22 });
  });
  placeLamp(dec, ov, cols, w, h, 23, 54);

  for (let y = 4; y < h - 4; y++) {
    for (let x = 4; x < w - 4; x++) {
      if (g[y * w + x] === T_GRASS && dec[y * w + x] === 0 && ov[y * w + x] === 0) {
        const hash = (x * 29 + y * 43) % 19;
        if (hash === 0) setTile(det, w, h, x, y, T_BUSH1);
        else if (hash === 1) setTile(det, w, h, x, y, T_BUSH2);
        else if (hash === 2 || hash === 3) setTile(det, w, h, x, y, T_FLOWERS[(x + y) % T_FLOWERS.length]);
      }
    }
  }

  for (let i = 0; i < 10; i++) {
    const sy = 22 + i * 3;
    const ax = i % 2 === 0 ? 6 : 9;
    const bx = i % 2 === 0 ? 89 : 86;
    spawns.push({ name: `TeamA_${i + 1}`, type: 'spawn', x: ax * 32 + 16, y: sy * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }, { name: 'slot', value: i + 1 }] });
    spawns.push({ name: `TeamB_${i + 1}`, type: 'spawn', x: bx * 32 + 16, y: sy * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }, { name: 'slot', value: i + 1 }] });
  }

  writeArenaFiles('arena_20p', w, h, g, det, dec, ov, cols, spawns, healPads);
}
