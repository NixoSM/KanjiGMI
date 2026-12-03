import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import type { Item, Band } from '../shared/types';

type Parsed = Omit<Item, 'id' | 'band' | 'decoys'> & { decoys?: string[] };

/** One hand-written item per line: Y/K/H/B; '#' starts a comment. */
export function parseLine(line: string): Parsed {
  const [tag, ...rest] = line.trim().split(/\s+/);
  if (tag === 'Y') return { type: 'yomi', prompt: rest[0], answer: rest[1] };
  if (tag === 'K') return { type: 'kaki', prompt: rest[0], answer: rest[1], decoys: rest.slice(2, 5) };
  if (tag === 'H') { const eq = rest.indexOf('='); return { type: 'hub', prompt: '', hub: rest.slice(0, eq), answer: rest[eq + 1] }; }
  if (tag === 'B') {
    const s = rest[0], a = [...s].indexOf('【'), b = [...s].indexOf('】');
    return { type: 'bunyomi', prompt: s.replace('【', '').replace('】', ''), target: [a, b - 1], answer: rest[1] };
  }
  throw new Error('bad line: ' + line);
}

function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle<T>(a: T[], r: () => number): T[] { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

const PAIRS = ['かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'ちぢ', 'つづっ', 'てで', 'とど', 'はばぱ', 'ひびぴ', 'ふぶぷ', 'へべぺ', 'ほぼぽ', 'やゃ', 'ゆゅ', 'よょ', 'あぁ', 'いぃ', 'うぅ', 'えぇ', 'おぉ',
  'ぬめ', 'わねれ', 'るろ', 'さち', 'はほ', 'きさ', 'いり', 'こに', 'うつ', 'おお', 'しじ', 'ちぢ', 'んう', 'ょう', 'ゅう', 'つっ'];
const COMMON = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだでどばびぶべぼぱぴぷぺぽゃゅょっ'];

/** Near-miss kana tiles: voicing, small kana, lookalikes, then common kana. Never letters of another valid reading. */
export function kanaDecoys(answer: string, readings: Set<string>, seed: string): string[] {
  const r = rng(seed), chars = [...answer];
  const need = Math.max(10, chars.length + 4) - chars.length;
  const banned = new Set<string>();
  for (const alt of readings) if (alt !== answer) for (const ch of alt) if (!chars.includes(ch)) banned.add(ch);
  const near: string[] = [];
  for (const ch of chars) for (const p of PAIRS) if (p.includes(ch)) for (const v of p) if (v !== ch) near.push(v);
  const out: string[] = [];
  for (const c of [...shuffle(near, r), ...shuffle(COMMON, r)]) {
    if (out.length >= need) break;
    if (chars.includes(c) || banned.has(c) || out.includes(c)) continue;
    out.push(c);
  }
  return out;
}

/** 7 kanji that each complete at most one of the hub compounds. */
export function hubDecoys(hub: string[], answer: string, pool: string[], isWord: (w: string) => boolean, seed: string): string[] {
  const r = rng(seed), out: string[] = [];
  for (const k of shuffle([...new Set(pool)], r)) {
    if (out.length >= 7) break;
    if (k === answer) continue;
    if (hub.filter((h) => isWord(h.replace('□', k))).length > 1) continue;
    out.push(k);
  }
  if (out.length < 7) throw new Error('not enough hub decoys for ' + answer);
  return out;
}

export function compileBand(band: Band, src: string, readings: Map<string, Set<string>>, levels: Map<string, number>): Item[] {
  const items: Item[] = [];
  const lines = src.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  const pool = [...levels].filter(([, lv]) => lv >= Math.max(1, band - 1) && lv <= band + 1).map(([k]) => k);
  lines.forEach((line, i) => {
    const p = parseLine(line);
    const id = `b${band}-${String(i + 1).padStart(3, '0')}`;
    let decoys = p.decoys ?? [];
    if (p.type === 'yomi' || p.type === 'bunyomi') {
      const word = p.type === 'yomi' ? p.prompt : [...p.prompt].slice(...p.target!).join('');
      decoys = kanaDecoys(p.answer, readings.get(word) ?? new Set([p.answer]), id);
    } else if (p.type === 'hub') decoys = hubDecoys(p.hub!, p.answer, pool, (w) => readings.has(w), id);
    items.push({ id, band, ...p, decoys } as Item);
  });
  return items;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { loadReadings } = await import('./ipadic');
  const { loadLevels } = await import('./kanji-levels');
  const readings = loadReadings(), levels = loadLevels();
  for (let b = 1; b <= 8; b++) {
    const src = new URL(`../content/src/band${b}.txt`, import.meta.url).pathname;
    if (!existsSync(src)) continue;
    const items = compileBand(b as Band, readFileSync(src, 'utf8'), readings, levels);
    writeFileSync(new URL(`../content/bank/band${b}.json`, import.meta.url).pathname, JSON.stringify(items, null, 1));
    const mix: Record<string, number> = {};
    items.forEach((it) => (mix[it.type] = (mix[it.type] ?? 0) + 1));
    console.log(`band ${b}: ${items.length} items`, mix);
  }
}
