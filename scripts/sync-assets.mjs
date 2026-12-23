// Copies sprites, tilesets, and JSON data from "C:/my all works/map editor" into client/public/
// and converts Tiled XML (.tmx + .tsx) maps into Phaser 3 Tiled JSON (.json) with embedded tilesets.
// Originals in "C:/my all works/map editor" are strictly read-only and never modified.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SOURCE_ROOT = 'C:/my all works/map editor';
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'client', 'public');

function copyDir(src, dst) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) count += copyDir(s, d);
    else {
      fs.copyFileSync(s, d);
      count++;
    }
  }
  return count;
}

function parseAttrs(str) {
  const out = {};
  for (const m of str.matchAll(/(\w+)="([^"]*)"/g)) {
    out[m[1]] = m[2]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }
  return out;
}

function parseProperties(block) {
  const props = [];
  const pm = block.match(/<properties>([\s\S]*?)<\/properties>/);
  if (!pm) return props;
  for (const m of pm[1].matchAll(/<property\s+([^>]+?)\/>/g)) {
    const a = parseAttrs(m[1]);
    const type = a.type || 'string';
    let value = a.value ?? '';
    if (type === 'bool') value = value === 'true';
    else if (type === 'int') value = parseInt(value, 10);
    else if (type === 'float') value = parseFloat(value);
    props.push({ name: a.name, type, value });
  }
  return props;
}

function convertTmxToJson(tmxPath, tilesetsDstDir) {
  const xml = fs.readFileSync(tmxPath, 'utf8');
  const mapTag = xml.match(/<map\s+([^>]+)>/);
  if (!mapTag) throw new Error(`Invalid TMX: ${tmxPath}`);
  const ma = parseAttrs(mapTag[1]);

  const width = parseInt(ma.width, 10);
  const height = parseInt(ma.height, 10);
  const tilewidth = parseInt(ma.tilewidth, 10);
  const tileheight = parseInt(ma.tileheight, 10);

  // Map-level properties (only directly after <map> before first tileset/layer)
  const mapHead = xml.slice(mapTag.index + mapTag[0].length, xml.search(/<(tileset|layer|objectgroup)\b/));
  const mapProperties = parseProperties(mapHead);

  // Parse external tilesets and embed them cleanly for Phaser 3
  const tilesets = [];
  const tmxDir = path.dirname(tmxPath);
  for (const m of xml.matchAll(/<tileset\s+([^>]+?)\/>/g)) {
    const ta = parseAttrs(m[1]);
    const firstgid = parseInt(ta.firstgid, 10);
    const tsxAbs = path.resolve(tmxDir, ta.source);
    const tsxXml = fs.readFileSync(tsxAbs, 'utf8');
    const tsHeader = parseAttrs(tsxXml.match(/<tileset\s+([^>]+)>/)[1]);
    const imgHeader = parseAttrs(tsxXml.match(/<image\s+([^>]+?)\/>/)[1]);
    const imgAbs = path.resolve(path.dirname(tsxAbs), imgHeader.source);
    const imgName = path.basename(imgAbs);
    const safeImgName =
      imgName === 'base.png'
        ? 'base.png'
        : imgName === 'grass.png'
          ? 'grass.png'
          : imgName;

    fs.mkdirSync(tilesetsDstDir, { recursive: true });
    const imgDst = path.join(tilesetsDstDir, safeImgName);
    if (!fs.existsSync(imgDst)) fs.copyFileSync(imgAbs, imgDst);

    tilesets.push({
      columns: parseInt(tsHeader.columns, 10),
      firstgid,
      image: `tilesets/${safeImgName}`,
      imageheight: parseInt(imgHeader.height, 10),
      imagewidth: parseInt(imgHeader.width, 10),
      margin: parseInt(tsHeader.margin || '0', 10),
      name: tsHeader.name,
      spacing: parseInt(tsHeader.spacing || '0', 10),
      tilecount: parseInt(tsHeader.tilecount, 10),
      tileheight: parseInt(tsHeader.tileheight, 10),
      tilewidth: parseInt(tsHeader.tilewidth, 10),
    });
  }

  // Parse tile layers & object groups in document order!
  const layers = [];
  const layerRegex = /<(layer|objectgroup)\s+([^>]+)>([\s\S]*?)<\/\1>/g;
  for (const m of xml.matchAll(layerRegex)) {
    const kind = m[1];
    const la = parseAttrs(m[2]);
    const body = m[3];
    if (kind === 'layer') {
      const dm = body.match(/<data\s+encoding="csv">([\s\S]*?)<\/data>/);
      if (!dm) throw new Error(`Unsupported layer encoding in ${tmxPath}: ${la.name}`);
      const data = dm[1]
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((n) => parseInt(n, 10));
      layers.push({
        id: parseInt(la.id, 10),
        name: la.name,
        type: 'tilelayer',
        width: parseInt(la.width, 10),
        height: parseInt(la.height, 10),
        opacity: la.opacity ? parseFloat(la.opacity) : 1,
        visible: la.visible !== '0',
        x: 0,
        y: 0,
        data,
      });
    } else {
      const objects = [];
      const objRegex = /<object\s+([^>]+?)(?:\/>|>([\s\S]*?)<\/object>)/g;
      for (const om of body.matchAll(objRegex)) {
        const oa = parseAttrs(om[1]);
        const obody = om[2] || '';
        const obj = {
          id: parseInt(oa.id, 10),
          name: oa.name || '',
          type: oa.type || oa.class || '',
          x: parseFloat(oa.x || '0'),
          y: parseFloat(oa.y || '0'),
          width: parseFloat(oa.width || '0'),
          height: parseFloat(oa.height || '0'),
          rotation: parseFloat(oa.rotation || '0'),
          visible: oa.visible !== '0',
        };
        if (/<point\s*\/>/.test(obody)) obj.point = true;
        const props = parseProperties(obody);
        if (props.length) obj.properties = props;
        objects.push(obj);
      }
      layers.push({
        id: parseInt(la.id, 10),
        name: la.name,
        type: 'objectgroup',
        draworder: 'topdown',
        opacity: la.opacity ? parseFloat(la.opacity) : 1,
        visible: la.visible !== '0',
        x: 0,
        y: 0,
        objects,
      });
    }
  }

  return {
    compressionlevel: -1,
    height,
    infinite: false,
    layers,
    nextlayerid: parseInt(ma.nextlayerid || String(layers.length + 1), 10),
    nextobjectid: parseInt(ma.nextobjectid || '1', 10),
    orientation: ma.orientation || 'orthogonal',
    ...(mapProperties.length ? { properties: mapProperties } : {}),
    renderorder: ma.renderorder || 'right-down',
    tiledversion: ma.tiledversion || '1.12.2',
    tileheight,
    tilesets,
    tilewidth,
    type: 'map',
    version: '1.10',
    width,
  };
}

// 1. Copy sprites & data JSONs
const spriteFiles = copyDir(path.join(SOURCE_ROOT, 'public', 'sprites'), path.join(PUBLIC_DIR, 'sprites'));
const dataFiles = copyDir(path.join(SOURCE_ROOT, 'public', 'data'), path.join(PUBLIC_DIR, 'data'));

// 2. Convert all outdoor maps (pehla.tmx .. pehla11.tmx)
const tilesetsDst = path.join(PUBLIC_DIR, 'tilesets');
const outdoorDst = path.join(PUBLIC_DIR, 'maps', 'outdoor');
const interiorDst = path.join(PUBLIC_DIR, 'maps', 'interiors');
fs.mkdirSync(outdoorDst, { recursive: true });
fs.mkdirSync(interiorDst, { recursive: true });

let outdoorCount = 0;
for (const file of fs.readdirSync(SOURCE_ROOT).filter((f) => /^pehla\d*\.tmx$/i.test(f)).sort()) {
  const json = convertTmxToJson(path.join(SOURCE_ROOT, file), tilesetsDst);
  const outName = file.replace(/\.tmx$/i, '.json');
  fs.writeFileSync(path.join(outdoorDst, outName), JSON.stringify(json));
  outdoorCount++;
}

// 3. Convert all interior maps
let interiorCount = 0;
const srcInteriors = path.join(SOURCE_ROOT, 'public', 'maps', 'interiors');
if (fs.existsSync(srcInteriors)) {
  for (const file of fs.readdirSync(srcInteriors).filter((f) => f.endsWith('.tmx')).sort()) {
    const json = convertTmxToJson(path.join(srcInteriors, file), tilesetsDst);
    const outName = file.replace(/\.tmx$/i, '.json');
    fs.writeFileSync(path.join(interiorDst, outName), JSON.stringify(json));
    interiorCount++;
  }
}

const tilesetImgs = fs.readdirSync(tilesetsDst).filter((f) => f.endsWith('.png')).length;
console.log(
  `[sync-assets] Done: ${spriteFiles} sprites, ${dataFiles} data files, ${tilesetImgs} tileset PNGs, ${outdoorCount} outdoor JSON maps, ${interiorCount} interior JSON maps.`
);
