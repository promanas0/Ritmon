import fs from 'fs';
import path from 'path';

const MAP_EDITOR_DIR = 'C:/my all works/map editor';
const TMX_OUT_DIR = path.join(MAP_EDITOR_DIR, 'public/maps/arenas');
const JSON_OUT_DIR = 'C:/my all works/Dlicom/Ritmon/client/public/maps/arenas';

fs.mkdirSync(TMX_OUT_DIR, { recursive: true });
fs.mkdirSync(JSON_OUT_DIR, { recursive: true });

// Read exact tileset metadata from existing project maps so TMX & Phaser JSON match 100%!
const pehla4 = JSON.parse(fs.readFileSync('C:/my all works/Dlicom/Ritmon/client/public/maps/outdoor/pehla4.json', 'utf8'));
const pehla6 = JSON.parse(fs.readFileSync('C:/my all works/Dlicom/Ritmon/client/public/maps/outdoor/pehla6.json', 'utf8'));

const tsBase = pehla4.tilesets.find((t) => t.name === '[Base]BaseChip_pipo');
const tsGrass = pehla4.tilesets.find((t) => t.name === 'Grass');
const tsRiver = pehla4.tilesets.find((t) => t.name === 'ritmon_river');
const tsLamps = pehla4.tilesets.find((t) => t.name === 'ritmon_lamps');
const tsCave = pehla6.tilesets.find((t) => t.name === 'ritmon_cave');

// Unified GID bases for all 4 Battle Arenas
const GID = {
  BASE: 1,
  GRASS: 1001,
  RIVER: 1601,
  LAMPS: 1641,
  CAVE: 1661,
};

const TILESETS_JSON = [
  { ...tsBase, firstgid: GID.BASE },
  { ...tsGrass, firstgid: GID.GRASS },
  { ...tsRiver, firstgid: GID.RIVER },
  { ...tsLamps, firstgid: GID.LAMPS },
  { ...tsCave, firstgid: GID.CAVE },
];

// Relative TSX sources from C:/my all works/map editor/public/maps/arenas/ -> ../../../
const TSX_MAP = [
  { firstgid: GID.BASE, source: '../../../base.tsx' },
  { firstgid: GID.GRASS, source: '../../../grass.tsx' },
  { firstgid: GID.RIVER, source: '../../../ritmon_river.tsx' },
  { firstgid: GID.LAMPS, source: '../../../ritmon_lamps.tsx' },
  { firstgid: GID.CAVE, source: '../../../ritmon_cave.tsx' },
];

// Handy tile GIDs
const T_GRASS = GID.BASE + 0;
const T_SAND = GID.GRASS + 14;
const T_STONE = GID.BASE + 290;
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
  const topL = GID.BASE + (variant === 0 ? 8 : 10);
  const topR = GID.BASE + (variant === 0 ? 9 : 11);
  const botL = GID.BASE + (variant === 0 ? 16 : 18);
  const botR = GID.BASE + (variant === 0 ? 17 : 19);
  setTile(overhead, w, h, tx, ty, topL);
  setTile(overhead, w, h, tx + 1, ty, topR);
  setTile(dec, w, h, tx, ty + 1, botL);
  setTile(dec, w, h, tx + 1, ty + 1, botR);
  if (addCol) {
    colRects.push({ name: `Tree_${tx}_${ty}`, type: 'collision', x: tx * 32 + 4, y: (ty + 1) * 32 + 4, width: 56, height: 24 });
  }
}

function placeLamp(dec, overhead, colRects, w, h, tx, ty) {
  setTile(overhead, w, h, tx, ty - 1, T_LAMP_TOP);
  setTile(dec, w, h, tx, ty, T_LAMP_BOT);
  colRects.push({ name: `Lamp_${tx}_${ty}`, type: 'collision', x: tx * 32 + 8, y: ty * 32 + 12, width: 16, height: 18 });
}

function writeArenaFiles(key, width, height, ground, details, decorations, overhead, collisions, spawns) {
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

  // 1. Phaser-ready Tiled JSON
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
    ],
    nextlayerid: 7,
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

  // 2. Authentic Tiled .tmx XML file (opens directly in Tiled Map Editor!)
  const toCsv = (arr) => {
    const rows = [];
    for (let y = 0; y < height; y++) {
      rows.push(arr.slice(y * width, (y + 1) * width).join(','));
    }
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
<map version="1.10" tiledversion="1.12.2" orientation="orthogonal" renderorder="right-down" width="${width}" height="${height}" tilewidth="32" tileheight="32" infinite="0" nextlayerid="7" nextobjectid="${objId}">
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
</map>
`;
  fs.writeFileSync(path.join(TMX_OUT_DIR, `${key}.tmx`), tmx);
  console.log(`Built ${key}.tmx + ${key}.json (${width}x${height} tiles, ${spawnObjs.length} spawns, ${colObjs.length} colliders)`);
}

function buildBorderTrees(w, h, dec, ov, cols) {
  // Dense perimeter forest border + solid boundary walls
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

// ==================== 1. ARENA 1v1 (34 x 24) ====================
{
  const w = 34, h = 24;
  const g = createGrid(w, h, T_GRASS);
  const det = createGrid(w, h, 0);
  const dec = createGrid(w, h, 0);
  const ov = createGrid(w, h, 0);
  const cols = [];
  const spawns = [];

  buildBorderTrees(w, h, dec, ov, cols);

  // Clean sunlit oval sand battle stadium in center
  const cx = 17, cy = 12;
  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      const d = Math.hypot((x - cx) / 11, (y - cy) / 7);
      if (d <= 1.0) setTile(g, w, h, x, y, T_SAND);
      else if (d <= 1.18) setTile(g, w, h, x, y, T_STONE);
      else if ((x * 7 + y * 13) % 5 === 0) setTile(det, w, h, x, y, T_FLOWERS[(x + y) % T_FLOWERS.length]);
    }
  }
  // Center divider line & glowing duel emblem
  for (let y = 6; y <= 18; y++) setTile(g, w, h, cx, y, T_STONE);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setTile(g, w, h, cx + dx, cy + dy, T_STONE);

  // 4 Corner Stadium Lamps
  placeLamp(dec, ov, cols, w, h, 8, 6);
  placeLamp(dec, ov, cols, w, h, 25, 6);
  placeLamp(dec, ov, cols, w, h, 8, 18);
  placeLamp(dec, ov, cols, w, h, 25, 18);

  spawns.push({ name: 'TeamA_1', type: 'spawn', x: 10 * 32 + 16, y: 12 * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }] });
  spawns.push({ name: 'TeamB_1', type: 'spawn', x: 24 * 32 + 16, y: 12 * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }] });

  writeArenaFiles('arena_1v1', w, h, g, det, dec, ov, cols, spawns);
}

// ==================== 2. ARENA 2v2 (48 x 34) ====================
{
  const w = 48, h = 34;
  const g = createGrid(w, h, T_GRASS);
  const det = createGrid(w, h, 0);
  const dec = createGrid(w, h, 0);
  const ov = createGrid(w, h, 0);
  const cols = [];
  const spawns = [];

  buildBorderTrees(w, h, dec, ov, cols);

  // Scenic north/south river channels flanking a grand central battle plaza
  for (let x = 2; x < w - 2; x++) {
    for (let y = 6; y <= 7; y++) setTile(g, w, h, x, y, T_WATER);
    for (let y = 26; y <= 27; y++) setTile(g, w, h, x, y, T_WATER);
  }
  // 3 Wide Bridges across each river
  for (const bx of [12, 23, 35]) {
    for (let dx = 0; dx < 3; dx++) {
      setTile(g, w, h, bx + dx, 6, T_BRIDGE_V);
      setTile(g, w, h, bx + dx, 7, T_BRIDGE_V);
      setTile(g, w, h, bx + dx, 26, T_BRIDGE_V);
      setTile(g, w, h, bx + dx, 27, T_BRIDGE_V);
    }
  }
  // Water collisions between bridges
  for (const [x1, x2] of [[2, 12], [15, 23], [26, 35], [38, 46]]) {
    cols.push({ name: `WaterN_${x1}`, type: 'collision', x: x1 * 32, y: 6 * 32, width: (x2 - x1) * 32, height: 64 });
    cols.push({ name: `WaterS_${x1}`, type: 'collision', x: x1 * 32, y: 26 * 32, width: (x2 - x1) * 32, height: 64 });
  }

  // Spacious central sandy arena + stone trim
  const cx = 24, cy = 17;
  for (let y = 9; y <= 24; y++) {
    for (let x = 8; x <= 39; x++) {
      const d = Math.hypot((x - cx) / 14, (y - cy) / 7);
      if (d <= 1.0) setTile(g, w, h, x, y, T_SAND);
      else if (d <= 1.12) setTile(g, w, h, x, y, T_STONE);
    }
  }
  // Approach roads from West & East bases
  for (let x = 4; x <= 43; x++) for (let y = 16; y <= 18; y++) if (g[y * w + x] === T_GRASS) setTile(g, w, h, x, y, T_STONE);

  for (const [lx, ly] of [[13, 11], [34, 11], [13, 23], [34, 23]]) placeLamp(dec, ov, cols, w, h, lx, ly);

  spawns.push({ name: 'TeamA_1', type: 'spawn', x: 7 * 32 + 16, y: 14 * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }] });
  spawns.push({ name: 'TeamA_2', type: 'spawn', x: 7 * 32 + 16, y: 20 * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }] });
  spawns.push({ name: 'TeamB_1', type: 'spawn', x: 40 * 32 + 16, y: 14 * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }] });
  spawns.push({ name: 'TeamB_2', type: 'spawn', x: 40 * 32 + 16, y: 20 * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }] });

  writeArenaFiles('arena_2v2', w, h, g, det, dec, ov, cols, spawns);
}

// ==================== 3. ARENA 4v4 (64 x 46) ====================
{
  const w = 64, h = 46;
  const g = createGrid(w, h, T_GRASS);
  const det = createGrid(w, h, 0);
  const dec = createGrid(w, h, 0);
  const ov = createGrid(w, h, 0);
  const cols = [];
  const spawns = [];

  buildBorderTrees(w, h, dec, ov, cols);

  const cx = 32, cy = 23;
  // Grand central colosseum clearing
  for (let y = 5; y < h - 5; y++) {
    for (let x = 5; x < w - 5; x++) {
      const d = Math.hypot((x - cx) / 16, (y - cy) / 11);
      if (d <= 1.0) setTile(g, w, h, x, y, T_SAND);
      else if (d <= 1.12) setTile(g, w, h, x, y, T_STONE);
    }
  }
  // 4 Sub-Arenas in the quadrants (for simultaneous 1v1 duels in 4v4!)
  for (const [qx, qy, floorTile] of [
    [13, 11, T_SAND],
    [51, 11, T_CAVE_FLOOR],
    [13, 35, T_SAND],
    [51, 35, T_CAVE_FLOOR],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        if (Math.hypot(dx / 5, dy / 4) <= 1.0) setTile(g, w, h, qx + dx, qy + dy, floorTile);
      }
    }
  }
  // Wide Stone Cross Roads connecting West Team A Bastion <-> Center <-> East Team B Bastion
  for (let x = 4; x < w - 4; x++) for (let y = 21; y <= 25; y++) setTile(g, w, h, x, y, T_STONE);
  for (let y = 4; y < h - 4; y++) for (let x = 30; x <= 34; x++) setTile(g, w, h, x, y, T_STONE);

  // Decorative glowing lamps & crystal cover pillars
  for (const [lx, ly] of [[20, 14], [44, 14], [20, 32], [44, 32], [26, 20], [38, 20], [26, 26], [38, 26]]) {
    placeLamp(dec, ov, cols, w, h, lx, ly);
  }
  for (const [cxp, cyp, i] of [[49, 9, 0], [53, 13, 1], [49, 37, 2], [53, 33, 3]]) {
    setTile(dec, w, h, cxp, cyp, T_CRYSTALS[i]);
    cols.push({ name: `Crystal_${cxp}_${cyp}`, type: 'collision', x: cxp * 32 + 4, y: cyp * 32 + 6, width: 24, height: 22 });
  }
  for (const [tx, ty] of [[10, 17], [16, 27], [46, 17], [52, 27]]) {
    placeTree(dec, ov, cols, w, h, tx, ty, (tx + ty) % 2, true);
  }

  // 4 Team A (West) + 4 Team B (East) spawns
  for (let i = 0; i < 4; i++) {
    spawns.push({ name: `TeamA_${i + 1}`, type: 'spawn', x: 6 * 32 + 16, y: (17 + i * 4) * 32 + 16, point: true, properties: [{ name: 'team', value: 'A' }] });
    spawns.push({ name: `TeamB_${i + 1}`, type: 'spawn', x: 57 * 32 + 16, y: (17 + i * 4) * 32 + 16, point: true, properties: [{ name: 'team', value: 'B' }] });
  }

  writeArenaFiles('arena_4v4', w, h, g, det, dec, ov, cols, spawns);
}

// ==================== 4. EPIC GRAND 20-PLAYER BATTLE ARENA (96 x 72) ====================
{
  const w = 96, h = 72;
  const g = createGrid(w, h, T_GRASS);
  const det = createGrid(w, h, 0);
  const dec = createGrid(w, h, 0);
  const ov = createGrid(w, h, 0);
  const cols = [];
  const spawns = [];

  buildBorderTrees(w, h, dec, ov, cols);

  const cx = 48, cy = 36;

  // Quadrant Biome Foundations:
  // NE (x>50, y<34): Crystal Ruins Sanctuary
  for (let y = 3; y < 32; y++) {
    for (let x = 52; x < w - 3; x++) {
      const d = Math.hypot((x - 74) / 20, (y - 17) / 13);
      if (d <= 0.95) setTile(g, w, h, x, y, T_CAVE_FLOOR);
    }
  }
  // SE (x>50, y>38): Sunlit Rocky Canyon
  for (let y = 40; y < h - 3; y++) {
    for (let x = 52; x < w - 3; x++) {
      const d = Math.hypot((x - 74) / 20, (y - 55) / 13);
      if (d <= 0.95) setTile(g, w, h, x, y, T_SAND);
    }
  }

  // SW (x<44, y>40): Azure River Bend & Island Outpost with 3 Tactical Bridges!
  for (let y = 46; y <= 62; y++) {
    for (let x = 10; x <= 36; x++) {
      const dOuter = Math.hypot((x - 23) / 13, (y - 54) / 8);
      const dInner = Math.hypot((x - 23) / 7, (y - 54) / 4);
      if (dOuter <= 1.0 && dInner >= 1.0) {
        setTile(g, w, h, x, y, T_WATER);
      } else if (dInner < 1.0) {
        setTile(g, w, h, x, y, T_SAND); // Central Island Outpost!
      }
    }
  }
  // 3 Wooden Bridges onto the SW Island (North, East, West)
  for (let y = 45; y <= 51; y++) { setTile(g, w, h, 22, y, T_BRIDGE_V); setTile(g, w, h, 23, y, T_BRIDGE_V); setTile(g, w, h, 24, y, T_BRIDGE_V); }
  for (let x = 9; x <= 17; x++) { setTile(g, w, h, x, 53, T_BRIDGE_H); setTile(g, w, h, x, 54, T_BRIDGE_H); setTile(g, w, h, x, 55, T_BRIDGE_H); }
  for (let x = 29; x <= 37; x++) { setTile(g, w, h, x, 53, T_BRIDGE_H); setTile(g, w, h, x, 54, T_BRIDGE_H); setTile(g, w, h, x, 55, T_BRIDGE_H); }
  // Add compact river water colliders on remaining water tiles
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

  // Grand Cardinal Stone Avenues (West Bastion <-> Emperor Colosseum <-> East Bastion, plus North <-> South)
  for (let x = 4; x < w - 4; x++) for (let y = 34; y <= 38; y++) setTile(g, w, h, x, y, T_STONE);
  for (let y = 4; y < h - 4; y++) for (let x = 46; x <= 50; x++) setTile(g, w, h, x, y, T_STONE);

  // West Team A Bastion Plaza & East Team B Bastion Plaza
  for (let y = 20; y <= 52; y++) {
    for (let x = 4; x <= 11; x++) setTile(g, w, h, x, y, T_STONE);
    for (let x = 84; x <= 91; x++) setTile(g, w, h, x, y, T_STONE);
  }

  // GIANT EMPEROR COLOSSEUM STADIUM IN DEAD CENTER (Clean spacious 30x22 oval!)
  for (let y = 21; y <= 51; y++) {
    for (let x = 30; x <= 66; x++) {
      const d = Math.hypot((x - cx) / 16, (y - cy) / 12);
      if (d <= 0.28) setTile(g, w, h, x, y, T_STONE); // Central Champion Plinth
      else if (d <= 0.92) setTile(g, w, h, x, y, T_SAND); // Wide Clean Battle Clearing!
      else if (d <= 1.08) setTile(g, w, h, x, y, T_STONE); // Colosseum Stone Ring
    }
  }

  // 12 Glowing Emperor Colosseum Lamps ringing the central stadium!
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const lx = Math.round(cx + Math.cos(ang) * 18);
    const ly = Math.round(cy + Math.sin(ang) * 14);
    if (Math.abs(lx - cx) > 3 && Math.abs(ly - cy) > 3) {
      placeLamp(dec, ov, cols, w, h, lx, ly);
    }
  }

  // NW Emerald Jungle Thicket: lush trees, wild bushes & ambush clearings
  const nwTrees = [
    [14, 7], [20, 9], [28, 7], [36, 10],
    [16, 15], [26, 16], [34, 18], [14, 24], [22, 25], [30, 22],
  ];
  nwTrees.forEach(([tx, ty], i) => placeTree(dec, ov, cols, w, h, tx, ty, i % 2, true));

  // NE Crystal Ruins: glowing crystal clusters & ancient pillars
  const neCrystals = [
    [60, 10], [68, 8], [78, 11], [84, 15],
    [64, 18], [74, 16], [82, 22], [62, 24], [76, 25],
  ];
  neCrystals.forEach(([x, y], i) => {
    setTile(dec, w, h, x, y, i % 3 === 0 ? T_PILLAR : T_CRYSTALS[i % T_CRYSTALS.length]);
    cols.push({ name: `NE_${x}_${y}`, type: 'collision', x: x * 32 + 4, y: y * 32 + 6, width: 24, height: 22 });
  });

  // SE Rocky Canyon: tactical boulders & canyon lamps
  const seRocks = [
    [60, 46], [70, 45], [80, 48], [66, 54], [76, 55], [84, 58], [62, 62], [74, 63],
  ];
  seRocks.forEach(([x, y]) => {
    setTile(dec, w, h, x, y, T_ROCK);
    cols.push({ name: `Rock_${x}_${y}`, type: 'collision', x: x * 32 + 4, y: y * 32 + 6, width: 24, height: 22 });
  });
  placeLamp(dec, ov, cols, w, h, 72, 51);
  placeLamp(dec, ov, cols, w, h, 23, 54); // Island lamp!

  // Wildflowers & decorative bushes scattered outside roads & central clearing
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

  // 10 Team A Spawns (West Bastion) + 10 Team B Spawns (East Bastion) = 20 PLAYERS!
  for (let i = 0; i < 10; i++) {
    const sy = 22 + i * 3;
    const ax = i % 2 === 0 ? 6 : 9;
    const bx = i % 2 === 0 ? 89 : 86;
    spawns.push({
      name: `TeamA_${i + 1}`,
      type: 'spawn',
      x: ax * 32 + 16,
      y: sy * 32 + 16,
      point: true,
      properties: [{ name: 'team', value: 'A' }, { name: 'slot', value: i + 1 }],
    });
    spawns.push({
      name: `TeamB_${i + 1}`,
      type: 'spawn',
      x: bx * 32 + 16,
      y: sy * 32 + 16,
      point: true,
      properties: [{ name: 'team', value: 'B' }, { name: 'slot', value: i + 1 }],
    });
  }

  writeArenaFiles('arena_20p', w, h, g, det, dec, ov, cols, spawns);
}
