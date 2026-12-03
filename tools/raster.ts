import opentype from 'opentype.js';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

import { GLYPH_RES } from '../shared/types';

export const GRID = GLYPH_RES;
const PAD = 2;
const FONT_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/bizudgothic/BIZUDGothic-Regular.ttf';
const FONT_PATH = new URL('./.cache/BIZUDGothic-Regular.ttf', import.meta.url).pathname;

/** BIZ UDGothic (OFL): designed for legibility, so dense 1級 kanji stay readable. */
export function loadFont(): opentype.Font {
  if (!existsSync(FONT_PATH)) {
    mkdirSync(new URL('./.cache/', import.meta.url).pathname, { recursive: true });
    execFileSync('curl', ['-sfL', '-o', FONT_PATH, FONT_URL]);
  }
  const buf = readFileSync(FONT_PATH);
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

type Pt = [number, number];
function polygons(font: opentype.Font, ch: string): Pt[][] {
  const out: Pt[][] = []; let cur: Pt[] = [];
  for (const c of font.charToGlyph(ch).getPath(0, 0, 1).commands as any[]) {
    if (c.type === 'M') { if (cur.length) out.push(cur); cur = [[c.x, c.y]]; }
    else if (c.type === 'L') cur.push([c.x, c.y]);
    else if (c.type === 'Q' || c.type === 'C') {
      const [a, b] = cur[cur.length - 1];
      for (let t = 1; t <= 8; t++) {
        const s = t / 8, u = 1 - s;
        cur.push(c.type === 'Q'
          ? [u * u * a + 2 * u * s * c.x1 + s * s * c.x, u * u * b + 2 * u * s * c.y1 + s * s * c.y]
          : [u ** 3 * a + 3 * u * u * s * c.x1 + 3 * u * s * s * c.x2 + s ** 3 * c.x, u ** 3 * b + 3 * u * u * s * c.y1 + 3 * u * s * s * c.y2 + s ** 3 * c.y]);
      }
    } else if (c.type === 'Z') { if (cur.length) out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}

function inside(ps: Pt[][], x: number, y: number): boolean {
  let w = 0;
  for (const p of ps) for (let i = 0; i < p.length; i++) {
    const [a, b] = p[i], [c, d] = p[(i + 1) % p.length];
    const side = (c - a) * (y - b) - (x - a) * (d - b);
    if (b <= y) { if (d > y && side > 0) w++; } else if (d <= y && side < 0) w--;
  }
  return w !== 0;
}

export function hasGlyph(font: opentype.Font, ch: string): boolean {
  return font.charToGlyph(ch).index !== 0;
}

/** GRID×GRID bitmap, row-major, MSB = leftmost; a pixel is set when ≥8 of 16 subsamples are inside. */
export function rasterize(font: opentype.Font, ch: string): Uint8Array {
  if (!hasGlyph(font, ch)) throw new Error('font lacks ' + ch);
  const ps = polygons(font, ch), out = new Uint8Array(GRID * GRID / 8);
  // the em square maps to GRID-4 px inside a 2px clear border, so strokes that reach the em edge
  // (dakuten, wide radicals) and the noise's 2px shift never get clipped
  const top = -0.88, EM = GRID - 2 * PAD;
  // scanline: for each subsample row, nonzero-winding spans give the inside samples
  const SS = 4, cover = new Uint8Array(GRID * GRID);
  const edges: [number, number, number, number][] = [];
  for (const p of ps) for (let i = 0; i < p.length; i++) {
    const [a, b] = p[i], [c, d] = p[(i + 1) % p.length];
    edges.push([(a * EM) + PAD, (b - top) * EM + PAD, (c * EM) + PAD, (d - top) * EM + PAD]);
  }
  for (let r = 0; r < GRID; r++) for (let j = 0; j < SS; j++) {
    const y = r + (j + 0.5) / SS;
    const xs: [number, number][] = [];
    for (const [x0, y0, x1, y1] of edges) {
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push([x0 + ((y - y0) / (y1 - y0)) * (x1 - x0), y1 > y0 ? 1 : -1]);
    }
    xs.sort((m, n) => m[0] - n[0]);
    let w = 0;
    for (let k = 0; k < xs.length - 1; k++) {
      w += xs[k][1];
      if (w === 0) continue;
      const a = xs[k][0], b = xs[k + 1][0];
      for (let c = Math.max(0, Math.ceil(a * SS - 0.5)); c < GRID * SS && (c + 0.5) / SS < b; c++) cover[r * GRID + (c >> 2)]++;
    }
  }
  for (let i = 0; i < GRID * GRID; i++) if (cover[i] >= 8) out[(i / GRID | 0) * (GRID / 8) + ((i % GRID) >> 3)] |= 0x80 >> ((i % GRID) & 7);
  return out;
}

export function buildAtlas(font: opentype.Font, chars: Iterable<string>): Record<string, string> {
  const atlas: Record<string, string> = {};
  for (const ch of new Set(chars)) atlas[ch] = Buffer.from(rasterize(font, ch)).toString('base64');
  return atlas;
}

export function writeAtlas(atlas: Record<string, string>, path: string) {
  writeFileSync(path, JSON.stringify(atlas));
}
