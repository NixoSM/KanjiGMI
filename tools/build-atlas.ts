import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { loadFont, loadRadicalFont, buildAtlas, writeAtlas, hasGlyph, rasterizeInto } from './raster';
import type opentype from 'opentype.js';
import type { Item } from '../shared/types';
import { RADICAL_FORMS, radicalKey, partKey, partBox, isRadicalSlot, type RadicalSlot } from '../shared/radicals';

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCharCode(a + i));
export const BASE_CHARS = [
  ...range(0x3041, 0x3096), ...range(0x30a1, 0x30fa), ...'ー々〆ヶ、。「」『』（）・…？！□〜―',
];

export function bankChars(dir = new URL('../content/bank/', import.meta.url).pathname): string[] {
  if (!existsSync(dir)) return [];
  const out = new Set<string>();
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    for (const it of JSON.parse(readFileSync(dir + f, 'utf8')) as Item[]) {
      for (const s of [it.prompt, it.answer, ...it.decoys, ...(it.kanji ?? []), ...(it.hub ?? []), ...(it.parts ?? []), ...(it.wholes ?? []), ...(it.pairs ?? []).flat(), it.context ?? '', it.reading ?? '']) for (const ch of s) out.add(ch);
    }
  }
  return [...out];
}

/** Whether a character is already shaped for a slot's narrow (or flat) box: then it keeps its shape. */
function shaped(f: opentype.Font, ch: string, slot: RadicalSlot): boolean {
  const bb = f.charToGlyph(ch).getPath(0, 0, 1).getBoundingBox();
  const w = bb.x2 - bb.x1, h = bb.y2 - bb.y1;
  return slot === 'left' || slot === 'right' ? w / h < 0.62 : h / w < 0.62;
}

/**
 * The rest of each radical question's kanji (古 of 苦), drawn from its own character into the side
 * the radical leaves free. Cutting the whole kanji apart lost or kept strokes wherever the radical
 * and the rest overlap; this is always whole.
 */
export function partAtlas(font: opentype.Font, items: Item[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const it of items) {
    if (it.type !== 'radical' || !isRadicalSlot(it.slot)) continue;
    for (const p of it.parts ?? []) {
      if (!hasGlyph(font, p)) continue;
      out[partKey(it.slot, p)] = Buffer.from(rasterizeInto(font, p, partBox(it.slot), shaped(font, p, it.slot) ? 'fit' : 'fill')).toString('base64');
    }
  }
  return out;
}

/** One step of dilation: the 8 neighbours (`square`) or the 4 straight ones. */
function thicken(b: Uint8Array, square: boolean): Uint8Array {
  const R = 64, at = (r: number, c: number) => r >= 0 && c >= 0 && r < R && c < R && (b[r * 8 + (c >> 3)] >> (7 - (c & 7))) & 1;
  const out = new Uint8Array(b.length);
  for (let r = 0; r < R; r++) for (let c = 0; c < R; c++) {
    let on = false;
    for (let dr = -1; dr <= 1 && !on; dr++) for (let dc = -1; dc <= 1 && !on; dc++) if ((square || !dr || !dc) && at(r + dr, c + dc)) on = true;
    if (on) out[r * 8 + (c >> 3)] |= 0x80 >> (c & 7);
  }
  return out;
}

/**
 * Every radical drawn the way it looks in place, centred on a tile: its own form from BIZ UDGothic,
 * or from Noto Sans JP when BIZ lacks it; a form already shaped for its place keeps its shape, a
 * plain character is squeezed into a radical's narrow (or flat) box.
 */
export function radicalAtlas(font: opentype.Font, noto: opentype.Font): Record<string, string> {
  const out: Record<string, string> = {};
  const box = (slot: RadicalSlot) => (slot === 'left' || slot === 'right' ? { x: 19, y: 5, w: 26, h: 54 } : { x: 5, y: 19, w: 54, h: 26 });
  for (const [slot, forms] of Object.entries(RADICAL_FORMS) as [RadicalSlot, Record<string, string>][]) {
    for (const [radical, form] of Object.entries(forms)) {
      const f = hasGlyph(font, form) ? font : noto.charToGlyph(form).index ? noto : undefined;
      if (!f) throw new Error(`no font draws ${form} (${slot} ${radical})`);
      let bits = rasterizeInto(f, form, box(slot), shaped(f, form, slot) ? 'fit' : 'fill');
      // the Noto file's default outlines are its thinnest weight: thicken them to BIZ UDGothic's strokes
      if (f === noto) bits = thicken(bits, false);
      out[radicalKey(slot, radical)] = Buffer.from(bits).toString('base64');
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const font = loadFont();
  const chars = [...new Set([...BASE_CHARS, ...bankChars()])].filter((c) => hasGlyph(font, c));
  const items = readdirSync(new URL('../content/bank/', import.meta.url).pathname).filter((n) => n.endsWith('.json'))
    .flatMap((n) => JSON.parse(readFileSync(new URL(`../content/bank/${n}`, import.meta.url), 'utf8')) as Item[]);
  const atlas: Record<string, string> = { ...buildAtlas(font, chars), ...radicalAtlas(font, loadRadicalFont()), ...partAtlas(font, items) };
  writeAtlas(atlas, new URL('../worker/src/atlas.json', import.meta.url).pathname);
  console.log(`atlas: ${Object.keys(atlas).length} glyphs`);
}
