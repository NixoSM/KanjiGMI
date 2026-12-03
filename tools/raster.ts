import opentype from 'opentype.js';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

export const GRID = 32;
const PAD = 1;
const FONT_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/bizudgothic/BIZUDGothic-Regular.ttf';
const FONT_PATH = new URL('./.cache/BIZUDGothic-Regular.ttf', import.meta.url).pathname;

/** BIZ UDGothic (OFL): designed for legibility, so dense 1級 kanji survive 32px. */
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

/** 32x32 bitmap, row-major, MSB = leftmost; a pixel is set when ≥8 of 16 subsamples are inside. */
export function rasterize(font: opentype.Font, ch: string): Uint8Array {
  if (!hasGlyph(font, ch)) throw new Error('font lacks ' + ch);
  const ps = polygons(font, ch), out = new Uint8Array(GRID * GRID / 8);
  // the em square maps to 30px inside a 1px clear border, so strokes that reach the em edge
  // (dakuten, wide radicals) and the noise's 1px shift never get clipped
  const top = -0.88, EM = GRID - 2 * PAD;
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
    let n = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (inside(ps, (c - PAD + (i + 0.5) / 4) / EM, top + (r - PAD + (j + 0.5) / 4) / EM)) n++;
    if (n >= 8) out[r * 4 + (c >> 3)] |= 0x80 >> (c & 7);
  }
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
