/**
 * Slice questions show each kanji half-erased, so the visible half must point to ONE word.
 * For every slice item, this finds the kanji whose same half looks like the answer's, builds
 * every word those look-alikes could spell (with the given okurigana), and fails when one of
 * them is a real word with a reading the game would mark wrong.
 *
 *   npx tsx tools/slice-unique.ts [--words list.csv ...] [--ids b7-093,b8-092]
 *
 * IPADIC is always used; extra word lists (term,reading in the first two columns: the JPDB
 * frequency csv covers rare words 1級 players know) make the check stricter. Exit 1 on any clash.
 */
import { readFileSync } from 'node:fs';
import type { Item, Side } from '../shared/types';
import { loadFont, rasterize, hasGlyph, GRID } from './raster';
import { loadReadings } from './ipadic';

const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];
/** Same rule as worker/src/view.ts wipes(). */
function wipes(item: Item): { side: Side; keep: number }[] {
  let h = 0;
  for (const ch of item.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const keep = item.band <= 4 ? 18 : 15;
  const chars = [...item.prompt], stem = chars.length - [...(item.okuri ?? '')].length;
  return chars.map((_, k) => ({ side: item.sides?.[k] ?? SIDES[(h + k) % 4], keep: k >= stem ? 32 : keep }));
}

const bit = (b: Uint8Array, r: number, c: number) => (b[r * (GRID / 8) + (c >> 3)] >> (7 - (c & 7))) & 1;
function visible(b: Uint8Array, side: Side, keep: number): Uint8Array {
  const k = keep * (GRID / 32), out = new Uint8Array(GRID * GRID);
  for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
    const gone = side === 'top' ? r >= k : side === 'bottom' ? r < GRID - k : side === 'left' ? c >= k : c < GRID - k;
    out[r * GRID + c] = gone ? 0 : bit(b, r, c);
  }
  return out;
}
/** Share of the answer's visible ink that a candidate fails to match, both ways (0 = identical). */
function distance(a: Uint8Array, b: Uint8Array): number {
  let diff = 0, ink = 0;
  for (let i = 0; i < a.length; i++) { diff += a[i] ^ b[i]; ink += a[i] | b[i]; }
  return ink ? diff / ink : 1;
}

const kata2hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const args = process.argv.slice(2);
const lists = args.flatMap((a, i) => (args[i - 1] === '--words' ? [a] : []));
const only = new Set(args.flatMap((a, i) => (args[i - 1] === '--ids' ? a.split(',') : [])));
/** Below this, two halves are taken as the same picture. */
const SAME = Number(args[args.indexOf('--same') + 1]) || 0.22;

const words = loadReadings();
for (const path of lists) {
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const [t, r] = line.split(/[,\t]/);
    if (!t || !r || t === 'term') continue;
    const s = words.get(t) ?? new Set<string>();
    s.add(kata2hira(r.trim()));
    words.set(t, s);
  }
}

const font = loadFont();
const pool = Object.keys(JSON.parse(readFileSync(new URL('./.cache/kanji.json', import.meta.url), 'utf8'))).filter((ch) => hasGlyph(font, ch));
const raster = new Map<string, Uint8Array>();
const ras = (ch: string) => { let r = raster.get(ch); if (!r) raster.set(ch, (r = rasterize(font, ch))); return r; };

const items: Item[] = [];
for (let b = 1; b <= 8; b++) items.push(...JSON.parse(readFileSync(`content/bank/band${b}.json`, 'utf8')));
let bad = 0;
for (const item of items.filter((i) => i.type === 'slice' && (!only.size || only.has(i.id)))) {
  const chars = [...item.prompt], w = wipes(item);
  const ok = new Set((item.answers ?? [item.answer]).map((a) => a + (item.okuri ?? '')));
  const look: string[][] = chars.map((ch, k) => {
    if (w[k].keep >= 32 || !/[㐀-鿿]/.test(ch)) return [ch];
    const target = visible(ras(ch), w[k].side, w[k].keep);
    return [ch, ...pool.filter((c) => c !== ch && distance(target, visible(ras(c), w[k].side, w[k].keep)) < SAME)];
  });
  const clashes: string[] = [];
  const walk = (k: number, s: string) => {
    if (k === chars.length) {
      if (s === item.prompt) return;
      for (const r of words.get(s) ?? []) if (!ok.has(r)) clashes.push(`${s}（${r}）`);
      return;
    }
    for (const c of look[k]) walk(k + 1, s + c);
  };
  walk(0, '');
  const seen = look.map((l, k) => (l.length > 1 ? `${chars[k]}[${w[k].side}]≈${l.slice(1, 9).join('')}${l.length > 9 ? '…' : ''}` : '')).filter(Boolean).join(' ');
  if (clashes.length) { bad++; console.log(`CLASH ${item.id} ${item.prompt}: ${clashes.slice(0, 8).join(' ')}   (${seen})`); }
  else if (only.size) console.log(`ok    ${item.id} ${item.prompt}   (${seen || 'no look-alikes'})`);
}
console.log(`${bad} slice item(s) with a second answer`);
process.exit(bad ? 1 : 0);
