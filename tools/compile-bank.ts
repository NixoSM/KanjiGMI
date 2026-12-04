import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import type { Item, Band, Slot, Side } from '../shared/types';
import { RADICAL_FORMS, isRadicalSlot } from '../shared/radicals';

type Parsed = Omit<Item, 'id' | 'band' | 'decoys'> & { decoys?: string[]; hint?: string[] };

/** One hand-written item per line: Y/K/H/B; '#' starts a comment. */
/** answer plus `answers` when the line lists alternatives (にほん|にっぽん). */
/** `おもんぱか+る|おもんばか+る`: the stem is asked, the kana after + are given okurigana (the same for every alternative). */
function reading(field: string): { answer: string; answers?: string[]; okuri?: string } {
  const alts = field.split('|').map((a) => a.split('+'));
  const okuri = alts[0][1];
  const stems = alts.map((a) => a[0]);
  return { answer: stems[0], ...(stems.length > 1 ? { answers: stems } : {}), ...(okuri ? { okuri } : {}) };
}

/** Optional trailing fields: `~ひと` puts these kana first among the tile decoys, `@top,left` fixes the slice sides. */
function extras(rest: string[]): { hint?: string[]; sides?: Side[]; wrong?: string[] } {
  const out: { hint?: string[]; sides?: Side[]; wrong?: string[] } = {};
  for (const f of rest) {
    if (f.startsWith('!')) out.wrong = f.slice(1).split(',');
    if (f.startsWith('~')) out.hint = [...f.slice(1)];
    if (f.startsWith('@')) out.sides = f.slice(1).split(',') as Side[];
  }
  return out;
}

/** Splits `a b = c / d e` into [before =, after = up to /, after /]. */
function eqSplit(rest: string[]): [string[], string, string[] | undefined] {
  const eq = rest.indexOf('='), sl = rest.indexOf('/');
  return [rest.slice(0, eq), rest[eq + 1], sl >= 0 ? rest.slice(sl + 1) : undefined];
}

/** One hand-written item per line: Y B S M K F H R X; '#' starts a comment. */
export function parseLine(line: string): Parsed {
  const [tag, ...rest] = line.trim().split(/\s+/);
  if (tag === 'Y') return { type: 'yomi', prompt: rest[0], ...reading(rest[1]), ...extras(rest.slice(2)) };
  if (tag === 'S') return { type: 'slice', prompt: rest[0], ...reading(rest[1]), ...extras(rest.slice(2)) };
  if (tag === 'B') {
    const s = rest[0], a = [...s].indexOf('【'), b = [...s].indexOf('】');
    return { type: 'bunyomi', prompt: s.replace('【', '').replace('】', ''), target: [a, b - 1], ...reading(rest[1]), ...extras(rest.slice(2)) };
  }
  if (tag === 'J') {
    // J 匍匐前進 ほふくぜんしん 0,1 葡 蔔 …: the 四字熟語, its reading, the blanks, then hand-picked decoy kanji
    const word = [...rest[0]], blanks = rest[2].split(',').map(Number);
    return { type: 'yoji', prompt: rest[0], reading: rest[1], blanks, answer: blanks.map((i) => word[i]).join(''), decoys: [], kanji: rest.slice(3) };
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
    // X 同盟 = 冂 一 口 | 日 月 皿 / どうめい : the word, the pieces of each kanji, the reading
    const eq = rest.indexOf('='), sl = rest.indexOf('/');
    const pieces = rest.slice(eq + 1, sl), bar = pieces.indexOf('|');
    return { type: 'explode', prompt: rest[0], parts: pieces.filter((x) => x !== '|'), split: bar, ...reading(rest[sl + 1]) };
  }
  throw new Error('bad line: ' + line);
}

function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle<T>(a: T[], r: () => number): T[] { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

const PAIRS = ['かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'ちぢ', 'つづっ', 'てで', 'とど', 'はばぱ', 'ひびぴ', 'ふぶぷ', 'へべぺ', 'ほぼぽ', 'やゃ', 'ゆゅ', 'よょ',
  'ぬめ', 'わねれ', 'るろ', 'さち', 'はほ', 'きさ', 'いり', 'こに', 'うつ', 'おお', 'しじ', 'ちぢ', 'んう', 'ょう', 'ゅう', 'つっ'];
const COMMON = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだでどばびぶべぼぱぴぷぺぽゃゅょっ'];

/**
 * Near-miss kana tiles: voicing, small kana, lookalikes, then common kana. Never letters of another valid reading,
 * and never a small ぁぃぅぇぉゎ: they are near-invisible traps on a tile, and no answer needs one.
 */
export function kanaDecoys(answer: string, readings: Set<string>, seed: string, hint: string[] = []): string[] {
  const r = rng(seed), chars = [...answer];
  const need = Math.max(10, chars.length + 4) - chars.length;
  const banned = new Set<string>();
  for (const alt of readings) if (alt !== answer) for (const ch of alt) if (!chars.includes(ch)) banned.add(ch);
  const near: string[] = [];
  for (const ch of chars) for (const p of PAIRS) if (p.includes(ch)) for (const v of p) if (v !== ch) near.push(v);
  const out: string[] = [];
  // hand-picked trap kana (the reading people wrongly give) go first, even when that wrong reading is in the dictionary
  for (const c of hint) if (!chars.includes(c) && !out.includes(c)) out.push(c);
  for (const c of [...shuffle(near, r), ...shuffle(COMMON, r)]) {
    if (out.length >= need) break;
    if (chars.includes(c) || banned.has(c) || out.includes(c)) continue;
    out.push(c);
  }
  return out;
}

const jaccard = (a: Set<string>, b: Set<string>) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n); };

/** Kanji that share pieces with `k`, most alike first (at least a quarter of their pieces in common). */
export function lookalikes(k: string, comps: Map<string, Set<string>>, allow: (c: string) => boolean): string[] {
  const mine = comps.get(k);
  if (!mine) return [];
  const out: [string, number][] = [];
  for (const [c, cc] of comps) {
    if (c === k || !allow(c)) continue;
    const j = jaccard(mine, cc);
    if (j >= 0.25) out.push([c, j]);
  }
  return out.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
}

/** `n` kanji that each complete at most one of the hub compounds: lookalikes of the answer first, then the band's pool. */
export function hubDecoys(hub: string[], answer: string, pool: string[], isWord: (w: string) => boolean, seed: string, n = 7, looks: string[] = []): string[] {
  const r = rng(seed), out: string[] = [];
  const shuffled = shuffle([...new Set(pool)], r);
  for (const k of [...looks.slice(0, Math.floor(n / 3)), ...shuffled]) {
    if (out.length >= n) break;
    if (out.includes(k)) continue;
    if (k === answer) continue;
    if (hub.filter((h) => isWord(h.replace('□', k))).length > 1) continue;
    out.push(k);
  }
  if (out.length < n) throw new Error('not enough hub decoys for ' + answer);
  return out;
}

/** `n` kanji for a fill-the-box item: homophones first (they sound right), then lookalikes, then near-homophones; never one that makes a word. */
export function fillDecoys(prompt: string, answer: string, onyomi: Map<string, string[]>, isWord: (w: string) => boolean, seed: string, n = 7, comps?: Map<string, Set<string>>): string[] {
  const r = rng(seed), mine = onyomi.get(answer) ?? [];
  const ok = (k: string) => k !== answer && !isWord(prompt.replace('□', k));
  const same: string[] = [], near: string[] = [], rest: string[] = [];
  for (const [k, ons] of onyomi) {
    if (!ok(k)) continue;
    if (ons.some((o) => mine.includes(o))) same.push(k);
    else if (ons.some((o) => mine.some((m) => m[0] === o[0] && (m.startsWith(o) || o.startsWith(m))))) near.push(k);
    else rest.push(k);
  }
  const looks = comps ? lookalikes(answer, comps, (k) => onyomi.has(k) && ok(k)).slice(0, Math.ceil(n / 3)) : [];
  const out = [...new Set([...shuffle(same, r), ...looks, ...shuffle(near, r), ...shuffle(rest, r)])].slice(0, n);
  if (out.length < n) throw new Error('not enough fill decoys for ' + prompt);
  return out;
}


/** A radical's position has fewer radicals than a pick has decoys: 8 is enough for 9 options. */
export const MIN_RADICAL_DECOYS = 8;
/** Radicals offered against the right one (positions without a host table). */
export const RADICAL_POOL = [...'氵扌亻忄艹辶木口日月火土金糸言貝門雨竹宀广疒彳阝刂攵冫礻衤王石目田禾米女子山弓車馬魚鳥虫犭灬心手足'];
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

/** `n` radicals that, added to any of the parts, never spell some other kanji. */
export function radicalDecoys(parts: string[], answer: string, comps: Map<string, Set<string>>, seed: string, n = 7, slot?: Slot): string[] {
  const r = rng(seed), out: string[] = [];
  // only radicals that sit where the answer sits (へん against へん), drawn as radicals
  const pool = isRadicalSlot(slot) ? Object.keys(RADICAL_FORMS[slot]) : RADICAL_POOL;
  for (const d of shuffle(pool, r)) {
    if (out.length >= n) break;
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
  if (out.length < Math.min(n, MIN_RADICAL_DECOYS)) throw new Error('not enough radical decoys for ' + answer);
  return out;
}

/** Every ordered pick of `len` tiles (each tile used once) other than `answer` that `readings` lists with `reading`. */
export function otherSpellings(tiles: string[], len: number, reading: string, answer: string, readings: Map<string, Set<string>>): string[] {
  const out: string[] = [];
  const used = tiles.map(() => false);
  const rec = (w: string, depth: number) => {
    if (depth === len) { if (w !== answer && readings.get(w)?.has(reading)) out.push(w); return; }
    for (let i = 0; i < tiles.length; i++) {
      if (used[i]) continue;
      used[i] = true; rec(w + tiles[i], depth + 1); used[i] = false;
    }
  };
  rec('', 0);
  return out;
}

/**
 * `n` decoy kanji for building a word from tiles: the kanji of the hand-written decoy words first (the curated
 * traps), then, taking turns between the answer's kanji, their homophones and lookalikes. A candidate is dropped
 * when it would let another ordered pick of tiles spell a dictionary word with the same reading.
 */
export function kakiKanji(answer: string, reading: string, decoyWords: string[], onyomi: Map<string, string[]>, comps: Map<string, Set<string>>,
  readings: Map<string, Set<string>>, seed: string, n = 12, allow: (k: string) => boolean = () => true): string[] {
  const r = rng(seed), mine = [...answer];
  const traps = [...new Set(decoyWords.flatMap((w) => [...w]))].filter((k) => !mine.includes(k));
  // a kanji outside the on'yomi table (躊) borrows its part of the reading from the best split of the prompt
  const known = new Set([...onyomi.values()].flat());
  const chars = [...reading];
  let parts: string[] | undefined;
  if (mine.length === 2) for (let i = 1; i < chars.length && !parts; i++) {
    const a = chars.slice(0, i).join(''), b = chars.slice(i).join('');
    if (known.has(a) && known.has(b)) parts = [a, b];
  }
  const lists = mine.map((k, pos) => {
    const ons = onyomi.get(k) ?? (parts ? [parts[pos]] : []);
    const homo = shuffle([...onyomi].filter(([c, o]) => c !== k && allow(c) && o.some((x) => ons.includes(x))).map(([c]) => c), r);
    const looks = lookalikes(k, comps, (c) => allow(c) && onyomi.has(c));
    const both: string[] = [];
    for (let i = 0; i < Math.max(homo.length, looks.length); i++) { if (homo[i]) both.push(homo[i]); if (looks[i]) both.push(looks[i]); }
    return both;
  });
  const turns: string[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) turns.push(l[i]);
  const rest = shuffle([...onyomi.keys()].filter(allow), r);
  const out: string[] = [];
  for (const k of [...traps, ...turns, ...rest]) {
    if (out.length >= n) break;
    if (mine.includes(k) || out.includes(k)) continue;
    if (otherSpellings([...mine, ...out, k], mine.length, reading, answer, readings).length) continue;
    out.push(k);
  }
  if (out.length < n) throw new Error('not enough kanji tiles for ' + answer);
  return out;
}

export interface Extras { components: Map<string, Set<string>>; onyomi: Map<string, string[]>; hasGlyph?: (ch: string) => boolean }

/** Options per fill, hub or radical item (16 at most on screen, the answer included). */
export const PICK_DECOYS = 15;
/** Decoy kanji per build-the-word item (14 tiles at most, the answer's two included). */
export const KAKI_KANJI = 12;

export function compileBand(band: Band, src: string, readings: Map<string, Set<string>>, levels: Map<string, number>, extras?: Extras): Item[] {
  const items: Item[] = [];
  const lines = src.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
  const pool = [...levels].filter(([, lv]) => lv >= Math.max(1, band - 1) && lv <= band + 1).map(([k]) => k);
  lines.forEach((line, i) => {
    const p = parseLine(line);
    const id = `b${band}-${String(i + 1).padStart(3, '0')}`;
    let decoys = p.decoys ?? [];
    if (p.type === 'yomi' || p.type === 'bunyomi' || p.type === 'slice' || p.type === 'explode') {
      const word = p.type === 'bunyomi' ? [...p.prompt].slice(...p.target!).join('') : p.prompt;
      const known = new Set([...(readings.get(word) ?? []), ...(p.answers ?? [p.answer])]);
      for (const a of p.answers ?? []) known.delete(a + (p.okuri ?? ''));
      known.delete(p.answer + (p.okuri ?? ''));
      known.add(p.answer);
      decoys = kanaDecoys(p.answer, known, id, p.hint);
    }
    // within reach of the band, so the decoys look as plausible as the answer
    const near = (k: string) => (levels.get(k) ?? 9) <= band + 2 && (extras?.hasGlyph?.(k) ?? true);
    let kanji: string[] | undefined;
    if (p.type === 'hub') {
      const looks = extras ? lookalikes(p.answer, extras.components, (k) => near(k) && levels.has(k)) : [];
      const own = p.decoys ?? [];
      decoys = [...own, ...hubDecoys(p.hub!, p.answer, pool, (w) => readings.has(w), id, PICK_DECOYS, looks).filter((k) => !own.includes(k))].slice(0, PICK_DECOYS);
    } else if (extras && p.type === 'fill' && !decoys.length) {
      decoys = fillDecoys(p.prompt, p.answer, new Map([...extras.onyomi].filter(([k]) => near(k))), (w) => readings.has(w), id, PICK_DECOYS, extras.components);
    } else if (extras && p.type === 'radical' && !decoys.length) {
      decoys = radicalDecoys(p.parts!, p.answer, extras.components, id, PICK_DECOYS, p.slot);
    } else if (extras && p.type === 'kaki') {
      kanji = kakiKanji(p.answer, p.prompt, decoys, extras.onyomi, extras.components, readings, id, KAKI_KANJI, near);
    }
    const { hint: _hint, ...item } = p;
    items.push({ id, band, ...item, decoys, ...(kanji ? { kanji } : {}) } as Item);
  });
  return items;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { loadReadings } = await import('./ipadic');
  const { loadLevels, loadOnyomi } = await import('./kanji-levels');
  const { loadComponents } = await import('./kradfile');
  const readings = loadReadings(), levels = loadLevels();
  const { loadFont, hasGlyph } = await import('./raster');
  const font = loadFont();
  const extras = { components: loadComponents(), onyomi: loadOnyomi(), hasGlyph: (c: string) => hasGlyph(font, c) };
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
