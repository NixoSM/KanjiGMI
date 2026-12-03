import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import type { Item, Band, Slot } from '../shared/types';

type Parsed = Omit<Item, 'id' | 'band' | 'decoys'> & { decoys?: string[] };

/** One hand-written item per line: Y/K/H/B; '#' starts a comment. */
/** answer plus `answers` when the line lists alternatives (にほん|にっぽん). */
function reading(field: string): { answer: string; answers?: string[] } {
  const alts = field.split('|');
  return alts.length > 1 ? { answer: alts[0], answers: alts } : { answer: alts[0] };
}

/** Splits `a b = c / d e` into [before =, after = up to /, after /]. */
function eqSplit(rest: string[]): [string[], string, string[] | undefined] {
  const eq = rest.indexOf('='), sl = rest.indexOf('/');
  return [rest.slice(0, eq), rest[eq + 1], sl >= 0 ? rest.slice(sl + 1) : undefined];
}

/** One hand-written item per line: Y B S M K F H R X; '#' starts a comment. */
export function parseLine(line: string): Parsed {
  const [tag, ...rest] = line.trim().split(/\s+/);
  if (tag === 'Y') return { type: 'yomi', prompt: rest[0], ...reading(rest[1]) };
  if (tag === 'S') return { type: 'slice', prompt: rest[0], ...reading(rest[1]) };
  if (tag === 'B') {
    const s = rest[0], a = [...s].indexOf('【'), b = [...s].indexOf('】');
    return { type: 'bunyomi', prompt: s.replace('【', '').replace('】', ''), target: [a, b - 1], ...reading(rest[1]) };
  }
  if (tag === 'M') {
    const pairs: [string, string][] = [];
    for (let i = 0; i + 1 < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]);
    return { type: 'match', prompt: '', answer: '', pairs };
  }
  if (tag === 'K') return { type: 'kaki', prompt: rest[0], context: rest[1], answer: rest[2], decoys: rest.slice(3) };
  if (tag === 'F') return { type: 'fill', prompt: rest[0], reading: rest[1], answer: rest[2], decoys: rest.slice(3) };
  if (tag === 'H') {
    const [hub, answer, decoys] = eqSplit(rest);
    return decoys ? { type: 'hub', prompt: '', hub, answer, decoys } : { type: 'hub', prompt: '', hub, answer };
  }
  if (tag === 'R') {
    const [lhs, answer, decoys] = eqSplit(rest);
    const pairs = lhs.slice(1).map((x) => x.split(':'));
    return { type: 'radical', prompt: '', slot: lhs[0] as Slot, wholes: pairs.map((p) => p[0]), parts: pairs.map((p) => p[1]), answer, decoys: decoys ?? [] };
  }
  if (tag === 'X') {
    const eq = rest.indexOf('='), sl = rest.indexOf('/');
    if (sl < 0) return { type: 'explode', prompt: '', answer: rest[0], parts: rest.slice(eq + 1), decoys: [] };
    return { type: 'explode', prompt: '', answer: rest[0], parts: rest.slice(eq + 1, sl), decoys: rest.slice(sl + 1) };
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

/** 7 kanji for a fill-the-box item: homophones first (they sound right), then near-homophones, never one that makes a word. */
export function fillDecoys(prompt: string, answer: string, onyomi: Map<string, string[]>, isWord: (w: string) => boolean, seed: string): string[] {
  const r = rng(seed), mine = onyomi.get(answer) ?? [];
  const ok = (k: string) => k !== answer && !isWord(prompt.replace('□', k));
  const same: string[] = [], near: string[] = [], rest: string[] = [];
  for (const [k, ons] of onyomi) {
    if (!ok(k)) continue;
    if (ons.some((o) => mine.includes(o))) same.push(k);
    else if (ons.some((o) => mine.some((m) => m[0] === o[0] && (m.startsWith(o) || o.startsWith(m))))) near.push(k);
    else rest.push(k);
  }
  const out = [...shuffle(same, r), ...shuffle(near, r), ...shuffle(rest, r)].slice(0, 7);
  if (out.length < 7) throw new Error('not enough fill decoys for ' + prompt);
  return out;
}

/** 7 look-alikes for a taken-apart kanji: most shared pieces first, never one holding every piece. */
export function explodeDecoys(answer: string, comps: Map<string, Set<string>>, pool: string[], seed: string): string[] {
  const r = rng(seed), mine = comps.get(answer) ?? new Set<string>();
  const scored = shuffle([...new Set(pool)], r).filter((k) => k !== answer).map((k) => {
    const c = comps.get(k) ?? new Set<string>();
    const shared = [...c].filter((x) => mine.has(x)).length;
    return { k, shared, all: mine.size > 0 && [...mine].every((x) => c.has(x)) };
  }).filter((x) => !x.all);
  scored.sort((a, b) => b.shared - a.shared);
  const out = scored.slice(0, 7).map((x) => x.k);
  if (out.length < 7) throw new Error('not enough explode decoys for ' + answer);
  return out;
}

/** Radicals offered against the right one. */
export const RADICAL_POOL = [...'氵扌亻忄艹辶木口日月火土金糸言貝門雨竹宀广疒彳阝刂攵冫礻衤王石目田禾米女子山弓車馬魚鳥虫犭灬心手足'];
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

/** 7 radicals that, added to any of the parts, never spell some other kanji. */
export function radicalDecoys(parts: string[], answer: string, comps: Map<string, Set<string>>, seed: string): string[] {
  const r = rng(seed), out: string[] = [];
  for (const d of shuffle(RADICAL_POOL, r)) {
    if (out.length >= 7) break;
    if (d === answer) continue;
    let bad = false;
    for (const p of new Set(parts)) {
      const pc = comps.get(p);
      if (!pc) continue;
      const want = new Set([...pc, d]);
      for (const kc of comps.values()) if (sameSet(kc, want)) { bad = true; break; }
      if (bad) break;
    }
    if (!bad) out.push(d);
  }
  if (out.length < 7) throw new Error('not enough radical decoys for ' + answer);
  return out;
}

export interface Extras { components: Map<string, Set<string>>; onyomi: Map<string, string[]> }

export function compileBand(band: Band, src: string, readings: Map<string, Set<string>>, levels: Map<string, number>, extras?: Extras): Item[] {
  const items: Item[] = [];
  const lines = src.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  const pool = [...levels].filter(([, lv]) => lv >= Math.max(1, band - 1) && lv <= band + 1).map(([k]) => k);
  lines.forEach((line, i) => {
    const p = parseLine(line);
    const id = `b${band}-${String(i + 1).padStart(3, '0')}`;
    let decoys = p.decoys ?? [];
    if (p.type === 'yomi' || p.type === 'bunyomi' || p.type === 'slice') {
      const word = p.type === 'bunyomi' ? [...p.prompt].slice(...p.target!).join('') : p.prompt;
      const known = new Set([...(readings.get(word) ?? []), ...(p.answers ?? [p.answer])]);
      for (const a of p.answers ?? []) known.delete(a);
      known.add(p.answer);
      decoys = kanaDecoys(p.answer, known, id);
    } else if (p.type === 'hub' && !p.decoys) decoys = hubDecoys(p.hub!, p.answer, pool, (w) => readings.has(w), id);
    else if (extras && !decoys.length) {
      // within reach of the band, so the decoys look as plausible as the answer
      const near = (k: string) => (levels.get(k) ?? 9) <= band + 2;
      if (p.type === 'fill') decoys = fillDecoys(p.prompt, p.answer, new Map([...extras.onyomi].filter(([k]) => near(k))), (w) => readings.has(w), id);
      if (p.type === 'explode') decoys = explodeDecoys(p.answer, extras.components, [...levels.keys()].filter(near), id);
      if (p.type === 'radical') decoys = radicalDecoys(p.parts!, p.answer, extras.components, id);
    }
    items.push({ id, band, ...p, decoys } as Item);
  });
  return items;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { loadReadings } = await import('./ipadic');
  const { loadLevels, loadOnyomi } = await import('./kanji-levels');
  const { loadComponents } = await import('./kradfile');
  const readings = loadReadings(), levels = loadLevels();
  const extras = { components: loadComponents(), onyomi: loadOnyomi() };
  for (let b = 1; b <= 8; b++) {
    const src = new URL(`../content/src/band${b}.txt`, import.meta.url).pathname;
    if (!existsSync(src)) continue;
    const items = compileBand(b as Band, readFileSync(src, 'utf8'), readings, levels, extras);
    writeFileSync(new URL(`../content/bank/band${b}.json`, import.meta.url).pathname, JSON.stringify(items, null, 1));
    const mix: Record<string, number> = {};
    items.forEach((it) => (mix[it.type] = (mix[it.type] ?? 0) + 1));
    console.log(`band ${b}: ${items.length} items`, mix);
  }
}
