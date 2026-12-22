import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(__dirname, 'config.json');
const dataPath = path.join(__dirname, 'data', 'github.json');
const cardsDir = path.join(__dirname, 'cards');
const fontsDir = path.join(__dirname, 'fonts');

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));

// Load fonts once
const fontRegularBuf = await fs.readFile(path.join(fontsDir, 'JetBrainsMono-Regular.ttf'));
const fontBoldBuf = await fs.readFile(path.join(fontsDir, 'JetBrainsMono-Bold.ttf'));

// Cache icon lookup by slug
const iconBySlug = new Map();
for (const val of Object.values(simpleIcons)) {
  if (val && typeof val === 'object' && val.slug && val.path) {
    iconBySlug.set(val.slug.toLowerCase(), val);
  }
}

const FALLBACK_ICONS = {
  globe: {
    path: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2c1.9 0 3.7 2.8 4 7H8c.3-4.2 2.1-7 4-7Zm-5.7 7H4.1a8 8 0 0 1 5.1-6.5A11.4 11.4 0 0 0 6.3 11Zm0 2a11.4 11.4 0 0 0 2.9 6.5A8 8 0 0 1 4.1 13h2.2Zm1.7 0h8c-.3 4.2-2.1 7-4 7s-3.7-2.8-4-7Zm9.7 0h2.2a8 8 0 0 1-5.1 6.5 11.4 11.4 0 0 0 2.9-6.5Zm0-2a11.4 11.4 0 0 0-2.9-6.5A8 8 0 0 1 19.9 11h-2.2Z',
  },
  code: {
    path: 'M9.4 16.6 4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4Zm5.2 0L19.2 12l-4.6-4.6L16 6l6 6-6 6-1.4-1.4Z',
  },
  link: {
    path: 'M10.6 13.4a1 1 0 0 1 0-1.4l3-3a1 1 0 1 1 1.4 1.4l-3 3a1 1 0 0 1-1.4 0ZM7 17a4 4 0 0 1 0-5.6l2-2a4 4 0 0 1 5.6 0 1 1 0 1 1-1.4 1.4 2 2 0 0 0-2.8 0l-2 2a2 2 0 1 0 2.8 2.8 1 1 0 0 1 1.4 1.4A4 4 0 0 1 7 17Zm10-10a4 4 0 0 1 0 5.6l-2 2a4 4 0 0 1-5.6 0 1 1 0 0 1 1.4-1.4 2 2 0 0 0 2.8 0l2-2a2 2 0 1 0-2.8-2.8A1 1 0 0 1 11.4 7 4 4 0 0 1 17 7Z',
  },
};

function getIconSvgPath(slug) {
  if (!slug) return FALLBACK_ICONS.code.path;
  const key = slug.toLowerCase();
  if (iconBySlug.has(key)) return iconBySlug.get(key).path;
  if (FALLBACK_ICONS[key]) return FALLBACK_ICONS[key].path;
  return FALLBACK_ICONS.code.path;
}

function escapeXml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 7);
}

// Deterministic PRNG for repeatable random contribution background
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Interpolate hex colors
function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function mixHex(a, b, t) {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function buildSevenShades(squares5) {
  // 7 shades built smoothly across the 5 theme stops
  const stops = squares5.map(hexToRgb);
  const shades = [];
  for (let i = 0; i < 7; i++) {
    const pos = (i / 6) * (stops.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(stops.length - 1, Math.ceil(pos));
    const t = pos - lo;
    shades.push(
      rgbToHex(
        stops[lo][0] + (stops[hi][0] - stops[lo][0]) * t,
        stops[lo][1] + (stops[hi][1] - stops[lo][1]) * t,
        stops[lo][2] + (stops[hi][2] - stops[lo][2]) * t
      )
    );
  }
  return shades;
}

// Language dot colors (clean GitHub palette)
const LANG_COLORS = {
  TypeScript: '#3178C6',
  JavaScript: '#F1E05A',
  Kotlin: '#A97BFF',
  Python: '#3572A5',
  Svelte: '#FF3E00',
  HTML: '#E34C26',
  CSS: '#563D7C',
  Swift: '#F05138',
  Java: '#B07219',
  Go: '#00ADD8',
  Rust: '#DEA584',
  Shell: '#89E051',
};

function wrapLines(text, maxChars) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Build embedded base64 JetBrains Mono @font-face subset for exact characters used in the card
async function buildFontFaceCss(charsText, { includeBold = true } = {}) {
  const baseChars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz .-_:;/()[]{}<>+->=.,!?#@&%*|\'"`~\\';
  const uniqueChars = [...new Set((charsText + baseChars).split(''))].join('');
  const regSubset = await subsetFont(fontRegularBuf, uniqueChars, { targetFormat: 'woff2' });
  let css = `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,${regSubset.toString('base64')}) format('woff2');}`;
  if (includeBold) {
    const boldSubset = await subsetFont(fontBoldBuf, uniqueChars, { targetFormat: 'woff2' });
    css += `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;font-display:block;src:url(data:font/woff2;base64,${boldSubset.toString('base64')}) format('woff2');}`;
  }
  return css;
}

function makeSampleData() {
  const rand = mulberry32(20260619);
  const end = new Date('2026-12-22T00:00:00Z');
  const days = [];
  let total = 0;
  for (let i = 364; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    let count = 0;
    // Create a clean visible 19-day longest streak inside the year
    if (i >= 110 && i <= 128) {
      count = 3 + Math.floor(rand() * 8);
    } else if (i >= 0 && i <= 4) {
      count = 2 + Math.floor(rand() * 5);
    } else if (rand() > 0.42) {
      count = 1 + Math.floor(rand() * 7);
    }
    const level = count === 0 ? 0 : count <= 2 ? 1 : count <= 4 ? 2 : count <= 7 ? 3 : 4;
    total += count;
    days.push({ date: iso, count, level });
  }
  return {
    fetchedAt: null,
    isSample: true,
    login: config.username,
    name: config.shortName,
    stats: {
      commits: 412,
      prs: 28,
      issues: 19,
      stars: 46,
      repos: 15,
      followers: 12,
    },
    languages: [
      { name: 'TypeScript', percent: 34, size: 340000, color: '#3178C6' },
      { name: 'JavaScript', percent: 26, size: 260000, color: '#F1E05A' },
      { name: 'Kotlin', percent: 18, size: 180000, color: '#A97BFF' },
      { name: 'Python', percent: 11, size: 110000, color: '#3572A5' },
      { name: 'Svelte', percent: 6, size: 60000, color: '#FF3E00' },
      { name: 'HTML', percent: 5, size: 50000, color: '#E34C26' },
    ],
    calendar: {
      totalContributions: total,
      days,
    },
  };
}

let ghData;
try {
  const raw = await fs.readFile(dataPath, 'utf8');
  ghData = JSON.parse(raw);
} catch {
  ghData = makeSampleData();
}

const isSample = Boolean(ghData.isSample);

// 5x7 pixel font for header name (uppercase A-Z, 0-9, -, space)
const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// Preprocess avatar into a 40x40 grayscale + background-mask grid using sharp
async function loadAvatarGrid(gridSize = 40) {
  const avatarAbs = path.resolve(rootDir, config.avatar || 'profile/avatar.jpg');
  const { data, info } = await sharp(avatarAbs)
    .resize(gridSize, gridSize, { fit: 'cover', position: 'attention' })
    .greyscale()
    .normalise()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Estimate border background brightness from corner/edge pixels
  const edgeSamples = [];
  for (let i = 0; i < gridSize; i++) {
    edgeSamples.push(data[i]); // top row
    edgeSamples.push(data[(gridSize - 1) * gridSize + i]); // bottom row
    edgeSamples.push(data[i * gridSize]); // left col
    edgeSamples.push(data[i * gridSize + (gridSize - 1)]); // right col
  }
  edgeSamples.sort((a, b) => a - b);
  const bgLum = edgeSamples[Math.floor(edgeSamples.length / 2)];

  const cells = [];
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const lum = data[y * gridSize + x] / 255;
      const distFromCenter = Math.hypot((x - (gridSize - 1) / 2) / (gridSize / 2), (y - (gridSize - 1) / 2) / (gridSize / 2));
      // Plain background detection: close to border brightness and outside inner face oval
      const isPlainBg = Math.abs(data[y * gridSize + x] - bgLum) < 16 && distFromCenter > 0.78;
      // Quantize into 7 bins (0..6)
      const bin = Math.max(0, Math.min(6, Math.round((1 - lum) * 6)));
      cells.push({ x, y, lum, bin, isPlainBg });
    }
  }
  return cells;
}

const avatarCells = await loadAvatarGrid(40);

// Compute streaks from calendar
function computeStreaks(days) {
  let longest = { count: 0, start: '', end: '', indices: new Set() };
  let curLen = 0;
  let curStartIdx = 0;

  for (let i = 0; i < days.length; i++) {
    if (days[i].count > 0) {
      if (curLen === 0) curStartIdx = i;
      curLen++;
      if (curLen > longest.count) {
        longest = {
          count: curLen,
          start: days[curStartIdx].date,
          end: days[i].date,
          startIdx: curStartIdx,
          endIdx: i,
        };
      }
    } else {
      curLen = 0;
    }
  }

  longest.indices = new Set();
  if (longest.count > 0) {
    for (let i = longest.startIdx; i <= longest.endIdx; i++) longest.indices.add(i);
  }

  // Current streak (count backwards from today; allow today to be 0 if yesterday > 0)
  let current = { count: 0, start: '', end: '' };
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].count === 0) idx--;
  const endIdx = idx;
  while (idx >= 0 && days[idx].count > 0) idx--;
  const startIdx = idx + 1;
  if (endIdx >= startIdx && startIdx < days.length) {
    current = {
      count: endIdx - startIdx + 1,
      start: days[startIdx].date,
      end: days[endIdx].date,
    };
  }
  return { longest, current };
}

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function sampleBadge(x, y, t) {
  if (!isSample) return '';
  return `
    <g class="sample-badge" transform="translate(${x}, ${y})">
      <rect width="104" height="22" rx="6" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>
      <text x="52" y="15" text-anchor="middle" font-size="11" font-weight="700" fill="${t.secondary}">Sample data</text>
    </g>`;
}

function svgShell({ width, height, title, css, body, t, fontCss }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style>
    ${fontCss}
    * { box-sizing: border-box; }
    text { font-family: 'JetBrains Mono', monospace; }
    ${css}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
      .anim-reset {
        opacity: 1 !important;
        transform: none !important;
      }
      .sweep-beam {
        opacity: 0 !important;
      }
    }
  </style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="18" fill="${t.card}" stroke="${t.border}" stroke-width="1"/>
  ${body}
</svg>
`;
}

// =========================================================================
// 1. HEADER CARD (1280 x 420)
// =========================================================================
async function renderHeader(mode, t) {
  const W = 1280;
  const H = 420;
  const shades = buildSevenShades(t.squares);
  // Flip shades between light and dark so portrait always reads clearly as a face
  const portraitShades = mode === 'dark' ? [...shades] : [...shades].reverse();

  // Left: 40x40 rounded square grid portrait
  const cell = 7;
  const gap = 1.5;
  const gridPx = 40 * cell + 39 * gap; // 338.5
  const px0 = 44;
  const py0 = Math.round((H - gridPx) / 2);

  let portraitSvg = '';
  for (const c of avatarCells) {
    const cx = (px0 + c.x * (cell + gap)).toFixed(1);
    const cy = (py0 + c.y * (cell + gap)).toFixed(1);
    const fill = c.isPlainBg ? t.squares[0] : portraitShades[c.bin];
    const delay = ((c.x + c.y) * 0.018).toFixed(3);
    const op = c.isPlainBg ? '0.45' : '1';
    portraitSvg += `<rect class="av-cell" x="${cx}" y="${cy}" width="${cell}" height="${cell}" rx="2" fill="${fill}" style="opacity:${op};animation-delay:${delay}s"/>`;
  }

  // Right: 5x7 pixel font name on a grid of contribution squares
  const shortName = String(config.shortName || config.username).toUpperCase().slice(0, 8);
  const nameCols = shortName.length * 6 - 1;
  const gridCols = Math.max(nameCols + 4, 41);
  const gridRows = 11;
  const sq = 16;
  const sqGap = 4;
  const nameGridW = gridCols * sq + (gridCols - 1) * sqGap;
  const rx0 = 432;
  const ry0 = 64;
  const offsetCol = Math.floor((gridCols - nameCols) / 2);
  const offsetRow = 2;

  // Build set of lit pixels for the name
  const nameSet = new Set();
  for (let i = 0; i < shortName.length; i++) {
    const ch = FONT_5X7[shortName[i]] || FONT_5X7[' '];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (ch[r][col] === '1') {
          nameSet.add(`${offsetCol + i * 6 + col},${offsetRow + r}`);
        }
      }
    }
  }

  const rand = mulberry32(4242);
  let nameGridSvg = '';
  for (let r = 0; r < gridRows; r++) {
    for (let col = 0; col < gridCols; col++) {
      const gx = rx0 + col * (sq + sqGap);
      const gy = ry0 + r * (sq + sqGap);
      const key = `${col},${r}`;
      const isLit = nameSet.has(key);
      const randLevel = rand() < 0.35 ? 0 : rand() < 0.65 ? 1 : rand() < 0.88 ? 2 : 3;
      const baseColor = t.squares[randLevel];
      const litColor = mode === 'dark' ? t.squares[4] : t.squares[3];
      const delay = (col * 0.035 + r * 0.015).toFixed(3);
      if (isLit) {
        nameGridSvg += `<rect class="name-bg" x="${gx}" y="${gy}" width="${sq}" height="${sq}" rx="3.5" fill="${baseColor}"/>`;
        nameGridSvg += `<rect class="name-px" x="${gx}" y="${gy}" width="${sq}" height="${sq}" rx="3.5" fill="${litColor}" style="animation-delay:${delay}s"/>`;
      } else {
        nameGridSvg += `<rect class="bg-px" x="${gx}" y="${gy}" width="${sq}" height="${sq}" rx="3.5" fill="${baseColor}" style="animation-delay:${((col + r) * 0.012).toFixed(3)}s"/>`;
      }
    }
  }

  const roleLines = wrapLines(config.role, 58);
  const roleSvg = roleLines
    .map((line, i) => `<text x="${rx0}" y="${308 + i * 26}" font-size="18" fill="${t.text}" font-weight="400">${escapeXml(line)}</text>`)
    .join('');

  const handleY = 308 + roleLines.length * 26 + 18;
  const metaSvg = `
    <g class="meta-line">
      <rect x="${rx0}" y="${handleY - 12}" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
      <text x="${rx0 + 22}" y="${handleY}" font-size="15" fill="${t.secondary}">@${escapeXml(config.username)}  ·  ${escapeXml(config.location)}</text>
    </g>
    <g class="meta-line">
      <text x="${W - 46}" y="${handleY}" text-anchor="end" font-size="13" fill="${t.secondary}">${escapeXml(shortName)} // ${mode === 'dark' ? 'DARK' : 'LIGHT'}</text>
    </g>
  `;

  const chars = shortName + config.role + config.username + config.location + 'DARKLIGHT // @ ·';
  const fontCss = await buildFontFaceCss(chars, { includeBold: true });

  const css = `
    .av-cell {
      transform-box: fill-box;
      transform-origin: center;
      animation: avCycle 12s ease-in-out infinite;
    }
    .name-px {
      transform-box: fill-box;
      transform-origin: center;
      animation: nameLight 12s ease-in-out infinite;
    }
    .bg-px {
      opacity: 0.35;
      animation: bgDim 12s ease-in-out infinite;
    }
    .name-bg {
      opacity: 0.25;
    }
    .sweep-beam {
      animation: sweep 12s linear infinite;
    }
    .meta-line {
      animation: fadeHold 12s ease-in-out infinite;
    }
    @keyframes avCycle {
      0% { transform: scale(0.15); opacity: 0; }
      10%, 84% { transform: scale(1); }
      92%, 100% { transform: scale(0.15); opacity: 0; }
    }
    @keyframes nameLight {
      0%, 6% { opacity: 0.08; transform: scale(0.6); }
      16%, 84% { opacity: 1; transform: scale(1); }
      93%, 100% { opacity: 0.08; transform: scale(0.6); }
    }
    @keyframes bgDim {
      0% { opacity: 0.85; }
      18%, 84% { opacity: 0.28; }
      93%, 100% { opacity: 0.85; }
    }
    @keyframes sweep {
      0%, 24% { transform: translateX(-260px); opacity: 0; }
      28% { opacity: 0.45; }
      44% { transform: translateX(${nameGridW + 120}px); opacity: 0; }
      100% { transform: translateX(${nameGridW + 120}px); opacity: 0; }
    }
    @keyframes fadeHold {
      0% { opacity: 0; }
      14%, 86% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <defs>
      <clipPath id="name-clip">
        <rect x="${rx0}" y="${ry0}" width="${nameGridW}" height="${gridRows * (sq + sqGap)}"/>
      </clipPath>
      <linearGradient id="sweep-grad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.7"/>
        <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <!-- Portrait frame -->
    <rect x="${px0 - 12}" y="${py0 - 12}" width="${(gridPx + 24).toFixed(1)}" height="${(gridPx + 24).toFixed(1)}" rx="14" fill="none" stroke="${t.border}" stroke-width="1"/>
    ${portraitSvg}
    <!-- Name contribution grid -->
    ${nameGridSvg}
    <g clip-path="url(#name-clip)">
      <rect class="sweep-beam" x="${rx0}" y="${ry0}" width="180" height="${gridRows * (sq + sqGap)}" fill="url(#sweep-grad)" transform="skewX(-18)"/>
    </g>
    ${roleSvg}
    ${metaSvg}
  `;

  return svgShell({
    width: W,
    height: H,
    title: `${config.shortName} — ${config.role}`,
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// 2. ABOUT CARD (git log --graph) (1280 x 300)
// =========================================================================
async function renderAbout(mode, t) {
  const W = 1280;
  const rows = config.about || [];
  const rowH = 52;
  const startY = 86;
  const H = startY + rows.length * rowH + 34;

  const lineTop = startY - 6;
  const lineBottom = startY + (rows.length - 1) * rowH - 6;
  const lineLen = Math.max(10, lineBottom - lineTop);

  let rowsSvg = '';
  let allChars = 'git log --graph --oneline (HEAD -> main) ABOUT';
  rows.forEach((item, i) => {
    const hash = shortHash(`${item.message}:${item.date}`);
    const y = startY + i * rowH;
    const isHead = i === 0;
    const delay = (0.25 + i * 0.22).toFixed(2);
    allChars += hash + item.message + item.date;
    rowsSvg += `
      <g class="commit-row" style="animation-delay:${delay}s">
        <rect x="44" y="${y - 13}" width="14" height="14" rx="4" fill="${isHead ? t.squares[3] : t.squares[2]}" stroke="${t.card}" stroke-width="2"/>
        <text x="80" y="${y}" font-size="16" font-weight="700" fill="${t.squares[3]}">${hash}</text>
        <text x="174" y="${y}" font-size="16" fill="${t.text}">${escapeXml(item.message)}</text>
        ${isHead ? `<text x="${174 + item.message.length * 9.8 + 14}" y="${y}" font-size="13" font-weight="700" fill="${t.squares[mode === 'dark' ? 4 : 3]}">(HEAD -&gt; main)</text>` : ''}
        <text x="${W - 44}" y="${y}" text-anchor="end" font-size="14" fill="${t.secondary}">${escapeXml(item.date)}</text>
      </g>
    `;
  });

  const fontCss = await buildFontFaceCss(allChars, { includeBold: true });

  const css = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawLine 12s ease-in-out infinite;
    }
    .commit-row {
      transform-box: fill-box;
      animation: rowReveal 12s ease-in-out infinite;
    }
    @keyframes drawLine {
      0% { stroke-dashoffset: ${lineLen}; }
      18%, 85% { stroke-dashoffset: 0; }
      94%, 100% { stroke-dashoffset: ${lineLen}; }
    }
    @keyframes rowReveal {
      0% { opacity: 0; transform: translateX(-10px); }
      14%, 85% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0; transform: translateX(-6px); }
    }
  `;

  const body = `
    <g>
      <rect x="40" y="28" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
      <text x="62" y="39" font-size="14" font-weight="700" fill="${t.text}">$ git log --graph --oneline</text>
      <text x="${W - 44}" y="39" text-anchor="end" font-size="12" fill="${t.secondary}">ABOUT</text>
      <line x1="40" y1="54" x2="${W - 40}" y2="54" stroke="${t.border}" stroke-width="1"/>
    </g>
    <line class="branch-line" x1="51" y1="${lineTop}" x2="51" y2="${lineBottom}" stroke="${t.squares[2]}" stroke-width="3" stroke-linecap="round"/>
    ${rowsSvg}
  `;

  return svgShell({
    width: W,
    height: H,
    title: `About ${config.shortName} — git log`,
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// 3. STACK CARD (8 square tiles per row) (1280 x 356)
// =========================================================================
async function renderStack(mode, t) {
  const W = 1280;
  const cols = 8;
  const tile = 132;
  const gap = 20;
  const stack = (config.stack || []).slice(0, 16);
  const rows = Math.ceil(stack.length / cols);
  const padX = Math.round((W - (cols * tile + (cols - 1) * gap)) / 2);
  const startY = 76;
  const H = startY + rows * tile + (rows - 1) * gap + 34;

  let tilesSvg = '';
  let allChars = 'STACK tools & technologies';
  stack.forEach((item, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const tx = padX + c * (tile + gap);
    const ty = startY + r * (tile + gap);
    const delay = (i * 0.065).toFixed(3);
    const iconPath = getIconSvgPath(item.icon);
    allChars += item.name;
    tilesSvg += `
      <g class="tile" style="animation-delay:${delay}s">
        <rect x="${tx}" y="${ty}" width="${tile}" height="${tile}" rx="14" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>
        <g transform="translate(${tx + (tile - 44) / 2}, ${ty + 28}) scale(${(44 / 24).toFixed(4)})">
          <path d="${iconPath}" fill="${t.text}"/>
        </g>
        <text x="${tx + tile / 2}" y="${ty + 106}" text-anchor="middle" font-size="13" font-weight="700" fill="${t.text}">${escapeXml(item.name)}</text>
      </g>
    `;
  });

  const fontCss = await buildFontFaceCss(allChars, { includeBold: true });
  const css = `
    .tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: flipIn 12s ease-in-out infinite;
    }
    @keyframes flipIn {
      0% { opacity: 0; transform: scaleX(0.15) scaleY(0.85); }
      10%, 84% { opacity: 1; transform: scaleX(1) scaleY(1); }
      93%, 100% { opacity: 0; transform: scaleX(0.15) scaleY(0.85); }
    }
  `;

  const body = `
    <rect x="40" y="28" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
    <text x="62" y="39" font-size="14" font-weight="700" fill="${t.text}">STACK</text>
    <text x="${W - 40}" y="39" text-anchor="end" font-size="12" fill="${t.secondary}">${stack.length} tools</text>
    <line x1="40" y1="54" x2="${W - 40}" y2="54" stroke="${t.border}" stroke-width="1"/>
    ${tilesSvg}
  `;

  return svgShell({
    width: W,
    height: H,
    title: `Tech Stack — ${stack.map((s) => s.name).join(', ')}`,
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// 4. STATS CARD (half width, 630 x 360) — Log-scale block towers
// =========================================================================
async function renderStats(mode, t) {
  const W = 630;
  const H = 360;
  const stats = ghData.stats || {};
  const metrics = [
    { label: 'Commits', value: stats.commits ?? 0 },
    { label: 'PRs', value: stats.prs ?? 0 },
    { label: 'Issues', value: stats.issues ?? 0 },
    { label: 'Stars', value: stats.stars ?? 0 },
    { label: 'Repos', value: stats.repos ?? 0 },
  ];

  const maxBlocks = 10;
  const maxLog = Math.max(1, ...metrics.map((m) => Math.log10(m.value + 1)));
  const blockW = 68;
  const blockH = 16;
  const blockGap = 4;
  const colGap = 36;
  const totalW = metrics.length * blockW + (metrics.length - 1) * colGap;
  const startX = Math.round((W - totalW) / 2);
  const baseY = 304;

  let barsSvg = '';
  let allChars = 'STATS Commits PRs Issues Stars Repos Sample data log scale';
  metrics.forEach((m, col) => {
    const x = startX + col * (blockW + colGap);
    const count = m.value <= 0 ? 1 : Math.max(1, Math.round((Math.log10(m.value + 1) / maxLog) * maxBlocks));
    allChars += m.label + String(m.value);

    // Ghost background tower slots
    for (let b = 0; b < maxBlocks; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      barsSvg += `<rect x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="4" fill="${t.squares[0]}" opacity="0.45"/>`;
    }

    // Active stacked blocks dropping in
    for (let b = 0; b < count; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      const colorIdx = Math.min(4, 1 + Math.floor((b / maxBlocks) * 3.6));
      const delay = (col * 0.1 + b * 0.055).toFixed(3);
      barsSvg += `<rect class="drop-block" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="4" fill="${t.squares[colorIdx]}" style="animation-delay:${delay}s"/>`;
    }

    const topY = baseY - count * (blockH + blockGap) - 10;
    const valDelay = (col * 0.1 + count * 0.055 + 0.05).toFixed(3);
    barsSvg += `<text class="stat-val" x="${x + blockW / 2}" y="${topY}" text-anchor="middle" font-size="16" font-weight="700" fill="${t.text}" style="animation-delay:${valDelay}s">${m.value.toLocaleString('en-US')}</text>`;
    barsSvg += `<text x="${x + blockW / 2}" y="${baseY + 24}" text-anchor="middle" font-size="13" fill="${t.secondary}">${m.label}</text>`;
  });

  const fontCss = await buildFontFaceCss(allChars, { includeBold: true });
  const css = `
    .drop-block {
      transform-box: fill-box;
      animation: blockDrop 12s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    .stat-val {
      animation: fadePop 12s ease-in-out infinite;
    }
    @keyframes blockDrop {
      0% { opacity: 0; transform: translateY(-28px); }
      10%, 84% { opacity: 1; transform: translateY(0); }
      93%, 100% { opacity: 0; transform: translateY(10px); }
    }
    @keyframes fadePop {
      0% { opacity: 0; }
      12%, 84% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <rect x="30" y="26" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
    <text x="52" y="37" font-size="14" font-weight="700" fill="${t.text}">STATS</text>
    ${isSample ? sampleBadge(W - 134, 21, t) : `<text x="${W - 30}" y="37" text-anchor="end" font-size="12" fill="${t.secondary}">log scale</text>`}
    <line x1="30" y1="52" x2="${W - 30}" y2="52" stroke="${t.border}" stroke-width="1"/>
    ${barsSvg}
  `;

  return svgShell({
    width: W,
    height: H,
    title: `GitHub Stats for ${config.username}`,
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// 5. LANGUAGES CARD (half width, 630 x 360) — 10x10 grid (1 square = 1%)
// =========================================================================
async function renderLanguages(mode, t) {
  const W = 630;
  const H = 360;
  const langs = (ghData.languages || []).slice(0, 6);

  // Distribute 100 squares proportionally
  const sumPct = langs.reduce((s, l) => s + (l.percent || 0), 0) || 100;
  let remaining = 100;
  const cells = [];
  const legend = langs.map((l, i) => {
    const share = i === langs.length - 1 ? remaining : Math.max(1, Math.round((l.percent / sumPct) * 100));
    const count = Math.min(remaining, share);
    remaining -= count;
    const color = LANG_COLORS[l.name] || t.squares[Math.min(4, 1 + (i % 4))];
    for (let k = 0; k < count; k++) cells.push(color);
    return { name: l.name, count, color };
  });
  while (cells.length < 100) cells.push(t.squares[0]);

  const sq = 22;
  const gap = 4;
  const gx0 = 36;
  const gy0 = 76;
  let gridSvg = '';
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gx0 + c * (sq + gap);
    const y = gy0 + r * (sq + gap);
    const delay = (i * 0.014).toFixed(3);
    gridSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4" fill="${t.squares[0]}" opacity="0.5"/>`;
    gridSvg += `<rect class="lang-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="4" fill="${cells[i]}" style="animation-delay:${delay}s"/>`;
  }

  let legendSvg = '';
  let allChars = 'LANGUAGES Sample data 10x10 grid %';
  legend.forEach((item, i) => {
    const ly = 104 + i * 36;
    allChars += item.name + String(item.count);
    legendSvg += `
      <g class="legend-row" style="animation-delay:${(0.15 + i * 0.08).toFixed(2)}s">
        <rect x="330" y="${ly - 13}" width="16" height="16" rx="4" fill="${item.color}"/>
        <text x="358" y="${ly}" font-size="15" font-weight="700" fill="${t.text}">${escapeXml(item.name)}</text>
        <text x="${W - 36}" y="${ly}" text-anchor="end" font-size="15" fill="${t.secondary}">${item.count}%</text>
      </g>
    `;
  });

  const fontCss = await buildFontFaceCss(allChars, { includeBold: true });
  const css = `
    .lang-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqFill 12s ease-in-out infinite;
    }
    .legend-row {
      animation: fadeHold 12s ease-in-out infinite;
    }
    @keyframes sqFill {
      0% { opacity: 0; transform: scale(0.3); }
      10%, 84% { opacity: 1; transform: scale(1); }
      93%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes fadeHold {
      0% { opacity: 0; }
      14%, 84% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <rect x="30" y="26" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
    <text x="52" y="37" font-size="14" font-weight="700" fill="${t.text}">LANGUAGES</text>
    ${isSample ? sampleBadge(W - 134, 21, t) : `<text x="${W - 30}" y="37" text-anchor="end" font-size="12" fill="${t.secondary}">1 sq = 1%</text>`}
    <line x1="30" y1="52" x2="${W - 30}" y2="52" stroke="${t.border}" stroke-width="1"/>
    ${gridSvg}
    ${legendSvg}
  `;

  return svgShell({
    width: W,
    height: H,
    title: `Top Languages for ${config.username}`,
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// 6. STREAK CARD (1280 x 300) — Full year graph + longest streak highlight
// =========================================================================
async function renderStreak(mode, t) {
  const W = 1280;
  const H = 300;
  const days = ghData.calendar?.days || [];
  const total = ghData.calendar?.totalContributions ?? days.reduce((s, d) => s + d.count, 0);
  const { longest, current } = computeStreaks(days);

  // Full year graph layout (left side)
  const sq = 13;
  const gap = 3;
  const gx0 = 40;
  const gy0 = 96;
  const maxWeeks = 53;
  const trimmedDays = days.slice(-maxWeeks * 7);
  const offset = days.length - trimmedDays.length;

  let graphSvg = '';
  trimmedDays.forEach((d, idx) => {
    const absIdx = idx + offset;
    const week = Math.floor(idx / 7);
    const dow = idx % 7;
    const x = gx0 + week * (sq + gap);
    const y = gy0 + dow * (sq + gap);
    const isStreak = longest.indices.has(absIdx);
    const fill = t.squares[d.level ?? 0];
    if (isStreak) {
      const order = absIdx - longest.startIdx;
      const delay = (0.4 + order * 0.06).toFixed(3);
      const streakColor = mode === 'dark' ? '#FFFFFF' : t.squares[4];
      graphSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${fill}"/>`;
      graphSvg += `<rect class="streak-lit" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${streakColor}" stroke="${t.squares[3]}" stroke-width="1.5" style="animation-delay:${delay}s"/>`;
    } else {
      graphSvg += `<rect class="cal-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3" fill="${fill}" style="animation-delay:${(week * 0.008).toFixed(3)}s"/>`;
    }
  });

  // Right side stats panel
  const sx = 924;
  const allChars = `STREAK Total contributions Current streak Longest streak days Sample data ${total} ${current.count} ${longest.count} ${formatShortDate(current.start)} ${formatShortDate(current.end)} ${formatShortDate(longest.start)} ${formatShortDate(longest.end)}`;
  const fontCss = await buildFontFaceCss(allChars, { includeBold: true });

  const css = `
    .cal-sq {
      animation: calFade 12s ease-in-out infinite;
    }
    .streak-lit {
      transform-box: fill-box;
      transform-origin: center;
      animation: streakPulse 12s ease-in-out infinite;
    }
    @keyframes calFade {
      0% { opacity: 0.2; }
      10%, 84% { opacity: 1; }
      94%, 100% { opacity: 0.2; }
    }
    @keyframes streakPulse {
      0%, 8% { opacity: 0; transform: scale(0.75); }
      18%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.75); }
    }
  `;

  const body = `
    <rect x="40" y="28" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
    <text x="62" y="39" font-size="14" font-weight="700" fill="${t.text}">CONTRIBUTION STREAK</text>
    ${isSample ? sampleBadge(W - 144, 22, t) : `<text x="${W - 40}" y="39" text-anchor="end" font-size="12" fill="${t.secondary}">past 12 months</text>`}
    <line x1="40" y1="54" x2="${W - 40}" y2="54" stroke="${t.border}" stroke-width="1"/>
    ${graphSvg}
    <text x="${gx0}" y="${gy0 + 7 * (sq + gap) + 28}" font-size="12" fill="${t.secondary}">Less</text>
    ${[0, 1, 2, 3, 4].map((lv, i) => `<rect x="${gx0 + 42 + i * 16}" y="${gy0 + 7 * (sq + gap) + 18}" width="12" height="12" rx="2.5" fill="${t.squares[lv]}"/>`).join('')}
    <text x="${gx0 + 42 + 5 * 16 + 6}" y="${gy0 + 7 * (sq + gap) + 28}" font-size="12" fill="${t.secondary}">More</text>

    <line x1="900" y1="74" x2="900" y2="${H - 30}" stroke="${t.border}" stroke-width="1"/>

    <text x="${sx}" y="102" font-size="12" fill="${t.secondary}">TOTAL CONTRIBUTIONS</text>
    <text x="${sx}" y="132" font-size="28" font-weight="700" fill="${t.text}">${total.toLocaleString('en-US')}</text>

    <text x="${sx}" y="172" font-size="12" fill="${t.secondary}">CURRENT STREAK</text>
    <text x="${sx}" y="198" font-size="22" font-weight="700" fill="${t.squares[3]}">${current.count} days</text>
    <text x="${sx}" y="216" font-size="11" fill="${t.secondary}">${escapeXml(current.count ? `${formatShortDate(current.start)} – ${formatShortDate(current.end)}` : 'No active streak')}</text>

    <text x="${sx}" y="246" font-size="12" fill="${t.secondary}">LONGEST STREAK</text>
    <text x="${sx}" y="272" font-size="22" font-weight="700" fill="${t.text}">${longest.count} days</text>
    <text x="${sx + 128}" y="270" font-size="11" fill="${t.secondary}">${escapeXml(longest.count ? `${formatShortDate(longest.start)} – ${formatShortDate(longest.end)}` : '—')}</text>
  `;

  return svgShell({
    width: W,
    height: H,
    title: `Contribution Streak for ${config.username}`,
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// 7. PROJECTS HEADING (1280 x 84) + PROJECT CARD (630 x 220)
// =========================================================================
async function renderProjectsHeading(mode, t) {
  const W = 1280;
  const H = 84;
  const fontCss = await buildFontFaceCss('PROJECTS Selected repositories & systems', { includeBold: true });
  const css = `
    .head-sq {
      animation: pulse 12s ease-in-out infinite;
    }
    @keyframes pulse {
      0% { opacity: 0.3; }
      12%, 86% { opacity: 1; }
      95%, 100% { opacity: 0.3; }
    }
  `;
  const sqs = [0, 1, 2, 3, 4].map((lv, i) => `<rect class="head-sq" x="${W - 122 + i * 18}" y="35" width="13" height="13" rx="3" fill="${t.squares[lv]}" style="animation-delay:${(i * 0.08).toFixed(2)}s"/>`).join('');
  const body = `
    <rect x="40" y="35" width="14" height="14" rx="4" fill="${t.squares[3]}"/>
    <text x="68" y="48" font-size="18" font-weight="700" fill="${t.text}">PROJECTS</text>
    <text x="190" y="47" font-size="13" fill="${t.secondary}">Selected repositories &amp; systems</text>
    ${sqs}
  `;
  return svgShell({ width: W, height: H, title: 'Projects heading', css, body, t, fontCss });
}

async function renderProjectCard(project, index, mode, t) {
  const W = 630;
  const H = 220;
  const descLines = wrapLines(project.description, 48).slice(0, 3);
  const langColor = LANG_COLORS[project.language] || t.squares[3];
  const tags = (project.tags || []).slice(0, 3);

  let tagX = 32;
  const tagY = 162;
  let tagsSvg = '';
  let allChars = project.name + project.description + project.language + tags.join('');
  tags.forEach((tag) => {
    const tw = Math.max(58, tag.length * 8.2 + 24);
    tagsSvg += `
      <rect x="${tagX}" y="${tagY}" width="${tw.toFixed(0)}" height="28" rx="7" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>
      <text x="${(tagX + tw / 2).toFixed(1)}" y="${tagY + 18}" text-anchor="middle" font-size="12" fill="${t.secondary}">${escapeXml(tag)}</text>
    `;
    tagX += tw + 10;
  });

  const fontCss = await buildFontFaceCss(allChars, { includeBold: true });
  const delay = (index * 0.12).toFixed(2);
  const css = `
    .proj-body {
      animation: projReveal 12s ease-in-out infinite;
    }
    @keyframes projReveal {
      0% { opacity: 0; transform: translateY(8px); }
      10%, 84% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0; transform: translateY(8px); }
    }
  `;
  const cornerSqs = [1, 2, 3].map((lv, i) => `<rect x="${W - 76 + i * 16}" y="30" width="11" height="11" rx="2.5" fill="${t.squares[lv]}"/>`).join('');

  const body = `
    <g class="proj-body" style="animation-delay:${delay}s">
      <rect x="32" y="30" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
      <text x="54" y="42" font-size="19" font-weight="700" fill="${t.text}">${escapeXml(project.name)}</text>
      ${cornerSqs}
      ${descLines.map((line, i) => `<text x="32" y="${80 + i * 24}" font-size="14" fill="${t.secondary}">${escapeXml(line)}</text>`).join('')}
      ${tagsSvg}
      <circle cx="${W - 38 - project.language.length * 8.4 - 12}" cy="176" r="5" fill="${langColor}"/>
      <text x="${W - 32}" y="180" text-anchor="end" font-size="13" font-weight="700" fill="${t.text}">${escapeXml(project.language)}</text>
    </g>
  `;

  return svgShell({
    width: W,
    height: H,
    title: `${project.name} — ${project.description}`,
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// 8. LINK BUTTON (296 x 84)
// =========================================================================
async function renderLinkButton(link, index, mode, t) {
  const W = 296;
  const H = 84;
  const iconPath = getIconSvgPath(link.icon);
  const fontCss = await buildFontFaceCss(link.label, { includeBold: true });
  const delay = (index * 0.1).toFixed(2);

  const css = `
    .btn-inner {
      transform-box: fill-box;
      transform-origin: center;
      animation: btnPop 12s ease-in-out infinite;
    }
    @keyframes btnPop {
      0% { opacity: 0; transform: scale(0.9); }
      10%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.9); }
    }
  `;

  const body = `
    <g class="btn-inner" style="animation-delay:${delay}s">
      <rect x="24" y="20" width="44" height="44" rx="11" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1"/>
      <g transform="translate(34, 30) scale(${(24 / 24).toFixed(2)})">
        <path d="${iconPath}" fill="${t.text}"/>
      </g>
      <text x="86" y="48" font-size="17" font-weight="700" fill="${t.text}">${escapeXml(link.label)}</text>
      <rect x="${W - 36}" y="36" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
    </g>
  `;

  return svgShell({
    width: W,
    height: H,
    title: `${link.label} link`,
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// 9. FOOTER CARD (1280 x 108) — git push origin main + square bar
// =========================================================================
async function renderFooter(mode, t) {
  const W = 1280;
  const H = 108;
  const blocks = 36;
  const sq = 16;
  const gap = 6;
  const startX = 290;
  const y = 46;

  let barSvg = '';
  for (let i = 0; i < blocks; i++) {
    const x = startX + i * (sq + gap);
    const delay = (0.15 + i * 0.045).toFixed(3);
    const color = t.squares[1 + Math.min(3, Math.floor((i / blocks) * 4))];
    barSvg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${t.squares[0]}" opacity="0.5"/>`;
    barSvg += `<rect class="push-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${color}" style="animation-delay:${delay}s"/>`;
  }

  const fontCss = await buildFontFaceCss('$ git push origin main Everything up-to-date', { includeBold: true });
  const css = `
    .push-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: barFill 12s ease-in-out infinite;
    }
    .done-msg {
      animation: doneReveal 12s ease-in-out infinite;
    }
    @keyframes barFill {
      0% { opacity: 0; transform: scale(0.4); }
      8%, 84% { opacity: 1; transform: scale(1); }
      93%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes doneReveal {
      0%, 14% { opacity: 0; }
      20%, 84% { opacity: 1; }
      93%, 100% { opacity: 0; }
    }
  `;

  const body = `
    <rect x="40" y="48" width="12" height="12" rx="3" fill="${t.squares[3]}"/>
    <text x="64" y="60" font-size="16" font-weight="700" fill="${t.text}">$ git push origin main</text>
    ${barSvg}
    <text class="done-msg" x="${W - 40}" y="60" text-anchor="end" font-size="14" font-weight="700" fill="${t.squares[mode === 'dark' ? 4 : 3]}">Everything up-to-date</text>
  `;

  return svgShell({
    width: W,
    height: H,
    title: 'Footer — git push origin main',
    css,
    body,
    t,
    fontCss,
  });
}

// =========================================================================
// Render all cards in both light & dark modes
// =========================================================================
await fs.mkdir(cardsDir, { recursive: true });

for (const mode of ['light', 'dark']) {
  const t = config.theme[mode];
  const writes = [
    ['header', await renderHeader(mode, t)],
    ['about', await renderAbout(mode, t)],
    ['stack', await renderStack(mode, t)],
    ['stats', await renderStats(mode, t)],
    ['languages', await renderLanguages(mode, t)],
    ['streak', await renderStreak(mode, t)],
    ['projects-heading', await renderProjectsHeading(mode, t)],
    ['footer', await renderFooter(mode, t)],
  ];

  for (let i = 0; i < (config.projects || []).slice(0, 4).length; i++) {
    writes.push([`project-${i}`, await renderProjectCard(config.projects[i], i, mode, t)]);
  }
  for (let i = 0; i < (config.links || []).slice(0, 4).length; i++) {
    writes.push([`link-${i}`, await renderLinkButton(config.links[i], i, mode, t)]);
  }

  for (const [name, svg] of writes) {
    await fs.writeFile(path.join(cardsDir, `${name}-${mode}.svg`), svg, 'utf8');
  }
}

// =========================================================================
// Generate README.md using <picture> + prefers-color-scheme
// =========================================================================
function pic(name, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img alt="${escapeXml(alt)}" src="profile/cards/${name}-light.svg" width="${width}"></picture>`;
}

const projectCards = (config.projects || []).slice(0, 4);
const linkCards = (config.links || []).slice(0, 4);

const readme = `<div align="center">

${pic('header', `${config.shortName} — ${config.role}`, '100%')}

${pic('about', `About ${config.shortName} as a git log graph`, '100%')}

${pic('stack', `${config.shortName}'s tech stack`, '100%')}

<p align="center">
  ${pic('stats', `GitHub stats for ${config.username}`, '49%')}
  &nbsp;
  ${pic('languages', `Top languages for ${config.username}`, '49%')}
</p>

${pic('streak', `Contribution streak and yearly graph for ${config.username}`, '100%')}

${pic('projects-heading', 'Projects section heading', '100%')}

<p align="center">
  <a href="${projectCards[0].url}">${pic('project-0', `${projectCards[0].name}: ${projectCards[0].description}`, '49%')}</a>
  &nbsp;
  <a href="${projectCards[1].url}">${pic('project-1', `${projectCards[1].name}: ${projectCards[1].description}`, '49%')}</a>
</p>

<p align="center">
  <a href="${projectCards[2].url}">${pic('project-2', `${projectCards[2].name}: ${projectCards[2].description}`, '49%')}</a>
  &nbsp;
  <a href="${projectCards[3].url}">${pic('project-3', `${projectCards[3].name}: ${projectCards[3].description}`, '49%')}</a>
</p>

<p align="center">
  ${linkCards.map((l, i) => `<a href="${l.url}">${pic(`link-${i}`, `${l.label} link for ${config.username}`, '23%')}</a>`).join('\n  &nbsp;\n  ')}
</p>

${pic('footer', 'git push origin main — Everything up-to-date', '100%')}

</div>
`;

await fs.writeFile(path.join(rootDir, 'README.md'), readme, 'utf8');
console.log(`Rendered all light & dark SVG cards (${isSample ? 'sample data' : 'live GitHub data'}) and updated README.md.`);
