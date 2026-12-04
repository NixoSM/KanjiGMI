import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { loadPins, type Pins } from './pins';
import { randomBytes } from 'node:crypto';
import type { Item, QType } from '../shared/types';
import { dayKey, dayOk } from '../shared/rules';
import { solveRate, TARGET, type Meta } from '../shared/difficulty';
export { dayOk };
import { loadBank } from './check-bank';

export interface Day { day: string; items: string[] }

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addDays(day: string, n: number): string {
  return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10);
}

function shuffled<T>(xs: T[], rnd: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const ALL: QType[] = ['yomi', 'bunyomi', 'slice', 'match', 'kaki', 'fill', 'hub', 'radical', 'explode', 'yoji'];
const READING = new Set<QType>(['yomi', 'bunyomi', 'slice', 'explode']);
/** Formats every day opens with (Q1–Q9): the picks and the match sit here, since they are the easier ones. */
const EARLY: QType[] = ['match', 'kaki', 'fill', 'hub', 'radical'];
/** Reading formats that fill the rest of the day, in turn. */
const ROTATE: QType[] = ['yomi', 'bunyomi', 'slice'];
const SPLIT = 9; // Q10 on: readings are typed
/** Pick at random among the items this close to the slot's target, so later days are not left the misfits. */
const SLACK = 0.05;

export type MetaTable = Record<string, Meta>;

/** The word an item asks, so the same word is never on two days (the bank has a few in two formats). */
export function wordOf(it: Item): string {
  if (it.type === 'bunyomi' && it.target) return [...it.prompt].slice(...it.target).join('');
  if (it.type === 'kaki') return it.answer;
  if (it.type === 'fill') return it.prompt.replace('□', it.answer);
  if (it.type === 'match') return (it.pairs ?? []).map((p) => p[0]).join('・');
  if (it.type === 'hub') return 'hub:' + it.answer;
  if (it.type === 'radical') return 'radical:' + (it.wholes ?? []).join('');
  return it.prompt;
}

interface Slot { type: QType; kun?: boolean }

/** Picks a reading format for a free slot, in proportion to what the bank has left, so no format runs dry first. */
function weighted(pool: Map<QType, Item[]>, rnd: () => number, types: QType[]): QType {
  const w = types.map((t) => pool.get(t)!.filter((i) => !i.okuri).length);
  let x = rnd() * w.reduce((a, b) => a + b, 0);
  for (let k = 0; k < types.length; k++) if ((x -= w[k]) < 0) return types[k];
  return types[types.length - 1];
}

/** The format of each of the 20 slots, before items are chosen: [Q1–Q9, Q10–Q20]. */
function typePlan(rnd: () => number, has: Set<QType>, pool: Map<QType, Item[]>, days: number): Slot[][] {
  const rot = ROTATE.filter((t) => has.has(t));
  // 2–3 四字熟語 a day, three as often as the bank allows
  const yoji = has.has('yoji') ? (rnd() < Math.min(1, Math.max(0, 0.8 * (pool.get('yoji')!.length / days - 2))) ? 3 : 2) : 0;
  const early: Slot[] = EARLY.filter((t) => has.has(t)).map((type) => ({ type }));
  if (yoji) early.push({ type: 'yoji' });
  while (early.length < SPLIT) early.push({ type: weighted(pool, rnd, rot) });
  const late: Slot[] = [];
  if (has.has('explode')) late.push({ type: 'explode' });
  for (let i = 1; i < yoji; i++) late.push({ type: 'yoji' });
  // one kun-yomi word a day (慮る: the okurigana is given), while the bank has them
  if (has.has('yomi') && pool.get('yomi')!.filter((i) => i.okuri).length >= days) late.push({ type: 'yomi', kun: true });
  // each reading format at least once, so no day goes without one
  for (const t of rot) late.push({ type: t });
  while (late.length < 20 - SPLIT) late.push({ type: weighted(pool, rnd, rot) });
  return [early, late];
}

/**
 * Turns the bank into dated 20-question days. Deterministic for a given secret.
 * Every day has every format the bank has (2–3 四字熟語), the picks and the match in its first half, and the
 * typed readings in its second. Each slot takes an item whose predicted solve rate (shared/difficulty.ts) is
 * close to the target curve, so a day opens near 88% and ends near 10–30%. No item and no word repeats.
 */
export function assemble(bank: Item[], start: string, maxDays = Infinity, secret = '', exclude: Set<string> = new Set(), pins: Pins = {}, meta: MetaTable = {}): Day[] {
  const pinned = new Set(Object.values(pins).flat());
  const auto = assembleAuto(bank.filter((i) => !pinned.has(i.id) && ALL.includes(i.type)), start, maxDays, secret, new Set([...exclude, ...pinned]), meta);
  // hand-placed days take their dates; the generated days fill the dates around them, in order
  const out: Day[] = [];
  let k = 0;
  for (let d = 0; out.length < maxDays; d++) {
    const day = addDays(start, d);
    if (pins[day]) out.push({ day, items: [...pins[day]] });
    else if (k < auto.length) out.push({ day, items: auto[k++].items });
    else break;
  }
  return out;
}

function assembleAuto(bank: Item[], start: string, maxDays: number, secret: string, exclude: Set<string>, meta: MetaTable): Day[] {
  const has = new Set(bank.map((i) => i.type));
  const p = (it: Item, i: number) => solveRate(it, i, meta[it.id]);
  const fresh = bank.filter((i) => !exclude.has(i.id)).sort((a, b) => a.id.localeCompare(b.id));
  const shown = new Set(bank.filter((i) => exclude.has(i.id)).map(wordOf));
  // the most days the scarcest format allows; fewer if the plans can't be filled
  const count = (t: QType, f: (i: Item) => boolean = () => true) => fresh.filter((i) => i.type === t && f(i)).length;
  let days = maxDays;
  for (const t of has) if (EARLY.includes(t) || t === 'explode') days = Math.min(days, count(t));
  if (has.has('yoji')) days = Math.min(days, Math.floor(count('yoji') / 2));
  days = Math.min(days, Math.floor(ROTATE.reduce((a, t) => a + count(t, (i) => !i.okuri), 0) / 12));
  for (let d = days; d > 0; d--) {
    const out = fillDays(fresh, d, has, shown, p, rng(secret + '|' + start + '|' + d));
    if (out) return out.map((items, k) => ({ day: addDays(start, k), items: items.map((i) => i.id) }));
  }
  return [];
}

/**
 * Plans every day's formats first, then fills the slots across all days at once, hardest slot first, so the
 * rare words are shared out evenly instead of the first days taking them all.
 */
function fillDays(fresh: Item[], days: number, has: Set<QType>, shown: Set<string>, p: (it: Item, i: number) => number, rnd: () => number): Item[][] | null {
  const pool = new Map<QType, Item[]>(ALL.map((t) => [t, shuffled(fresh.filter((i) => i.type === t), rnd)]));
  const plans: Slot[][] = [];
  for (let d = 0; d < days; d++) {
    let plan: Slot[] | null = null;
    for (let attempt = 0; attempt < 30 && !plan; attempt++) plan = orderSlots(typePlan(rnd, has, pool, days), pool, p, rnd);
    if (!plan) return null;
    plans.push(plan);
  }
  // the plans may ask for more of a format than the bank has: then try one day fewer
  for (const t of ALL) {
    const need = (kun: boolean) => plans.flat().filter((s) => s.type === t && !!s.kun === kun).length;
    if (need(false) > pool.get(t)!.filter((i) => !i.okuri).length || need(true) > pool.get(t)!.filter((i) => i.okuri).length) return null;
  }
  const taken = new Set<Item>(), words = new Set(shown);
  const out: Item[][] = plans.map(() => []);
  for (let i = 19; i >= 0; i--) {
    for (const d of shuffled([...Array(days).keys()], rnd)) {
      const { type, kun } = plans[d][i];
      const cands = pool.get(type)!.filter((it) => !taken.has(it) && !words.has(wordOf(it)) && !!it.okuri === !!kun);
      if (!cands.length) return null;
      const scored = cands.map((it) => ({ it, e: Math.abs(p(it, i) - TARGET[i]) }));
      const best = Math.min(...scored.map((x) => x.e));
      const near = scored.filter((x) => x.e <= best + SLACK);
      const it = near[Math.floor(rnd() * near.length)].it;
      taken.add(it); words.add(wordOf(it)); out[d][i] = it;
    }
  }
  return out.every((day) => dayOk(day.map((i) => i.type))) ? out : null;
}

/** Orders a day's formats: the easier ones (by the median of what is left) lean early, with noise for variety. */
function orderSlots(zones: Slot[][], pool: Map<QType, Item[]>, p: (it: Item, i: number) => number, rnd: () => number): Slot[] | null {
  const slots: Slot[] = [];
  for (const zone of zones) {
    const mid = slots.length + Math.floor(zone.length / 2);
    const cache = new Map<QType, number>();
    const ease = (t: QType) => {
      if (!cache.has(t)) { const ps = pool.get(t)!.map((it) => p(it, mid)).sort((a, b) => a - b); cache.set(t, ps.length ? ps[Math.floor(ps.length / 2)] : 0); }
      return cache.get(t)!;
    };
    slots.push(...zone.map((s) => ({ s, k: ease(s.type) + rnd() * 0.35 })).sort((a, b) => b.k - a.k).map((x) => x.s));
  }
  return separate(slots) ? slots : null;
}

/** Swaps slots within each half until no two neighbours share a format and the match sits by Q8. */
function separate(day: Slot[]): boolean {
  const half = (i: number) => (i < SPLIT ? 0 : 1);
  const same = (i: number, j: number) => j >= 0 && j < day.length && day[i].type === day[j].type;
  const bad = (i: number) => same(i, i - 1) || same(i, i + 1);
  for (let i = 1; i < day.length; i++) {
    if (!same(i, i - 1)) continue;
    let done = false;
    for (let dist = 1; dist < day.length && !done; dist++) {
      for (const j of [i + dist, i - dist]) {
        if (j < 0 || j >= day.length || half(j) !== half(i) || day[j].type === day[i].type) continue;
        [day[i], day[j]] = [day[j], day[i]];
        if (!bad(i) && !bad(j)) { done = true; break; }
        [day[i], day[j]] = [day[j], day[i]];
      }
    }
    if (!done) return false;
  }
  const m = day.findIndex((s) => s.type === 'match');
  if (m === SPLIT - 1) { const j = day.findIndex((s, k) => k < m - 1 && s.type !== 'match' && day[k - 1]?.type !== 'match'); if (j < 0) return false; [day[m], day[j]] = [day[j], day[m]]; return !day.some((_, k) => bad(k)); }
  return m < 0 || m <= 7;
}

/**
 * Replace mode deletes `replaceFrom` onwards and rewrites items by id, so it must not start in
 * the future: an earlier day that is still to be played would then point at rewritten items.
 */
export function replaceGuard(replaceFrom: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(replaceFrom)) throw new Error('--replace-from must be YYYY-MM-DD');
  // tomorrow is allowed: the seed then only adds items, never rewrites one, so today's live day is untouched
  if (replaceFrom > addDays(today, 1)) throw new Error(`--replace-from ${replaceFrom} is too far ahead (today is ${today}); replace from today or tomorrow so no kept day is still to come`);
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * SQL for the days. A first load replaces everything; a refill (`append`) only adds;
 * `replaceFrom` deletes that day onwards (with its runs, answers and boards) and reloads it.
 */
export function seedSql(bank: Item[], days: Day[], opts: { append?: boolean; replaceFrom?: string; today?: string } = {}): string {
  const used = new Set(days.flatMap((d) => d.items));
  let lines: string[], ins: string;
  if (opts.replaceFrom) {
    const X = q(opts.replaceFrom);
    lines = [
      `DELETE FROM leaderboard WHERE day >= ${X};`,
      `DELETE FROM qstats WHERE day >= ${X};`,
      `DELETE FROM answers WHERE run_id IN (SELECT id FROM runs WHERE day >= ${X});`,
      `DELETE FROM runs WHERE day >= ${X};`,
      `DELETE FROM days WHERE day >= ${X};`,
    ];
    // replacing from tomorrow keeps today live: its items must not change under the players, so only add
    ins = opts.today && opts.replaceFrom > opts.today ? 'INSERT OR IGNORE INTO items' : 'INSERT OR REPLACE INTO items';
  } else if (opts.append) { lines = []; ins = 'INSERT OR IGNORE INTO items'; }
  else { lines = ['DELETE FROM days;', 'DELETE FROM items;']; ins = 'INSERT INTO items'; }
  for (const it of bank) if (used.has(it.id)) lines.push(`${ins}(id, data) VALUES (${q(it.id)}, ${q(JSON.stringify(it))});`);
  for (const d of days) lines.push(`INSERT INTO days(day, items) VALUES (${q(d.day)}, ${q(JSON.stringify(d.items))});`);
  return lines.join('\n') + '\n';
}

/** Ranks and hand tags for the difficulty score: content/difficulty/ranks.json and tags.tsv. */
export function loadMeta(): MetaTable {
  const ranks: Record<string, number | null> = JSON.parse(readFileSync(new URL('../content/difficulty/ranks.json', import.meta.url), 'utf8'));
  const out: MetaTable = {};
  for (const [id, rank] of Object.entries(ranks)) out[id] = { rank, trap: 0, noway: 0 };
  for (const line of readFileSync(new URL('../content/difficulty/tags.tsv', import.meta.url), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [id, trap, noway] = line.split('\t');
    out[id] = { rank: out[id]?.rank ?? null, trap: Number(trap), noway: Number(noway) };
  }
  return out;
}

/** Items whose word content/retired.txt lists: already shown somewhere, so never scheduled again. */
export function retiredIds(bank: Item[], text = readFileSync(new URL('../content/retired.txt', import.meta.url).pathname, 'utf8')): string[] {
  const words = new Set(text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));
  return bank.filter((i) => words.has(wordOf(i))).map((i) => i.id);
}

/** Item ids from a file: a JSON array of ids, or `wrangler d1 execute --json` output of `SELECT id FROM items`. */
function readIds(path: string): Set<string> {
  const j = JSON.parse(readFileSync(path, 'utf8'));
  const rows = Array.isArray(j) && j[0]?.results ? j.flatMap((r: { results: { id: string }[] }) => r.results) : j;
  return new Set(rows.map((r: string | { id: string }) => (typeof r === 'string' ? r : r.id)));
}

/** Item ids already scheduled on kept days: `wrangler d1 execute --json` output of `SELECT items FROM days WHERE day < …`. */
export function readKept(path: string): Set<string> {
  const j = JSON.parse(readFileSync(path, 'utf8'));
  const rows: { items: string }[] = Array.isArray(j) ? j.flatMap((r: { results?: { items: string }[] }) => r.results ?? []) : [];
  return new Set(rows.flatMap((r) => JSON.parse(r.items) as string[]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const exclude = flag('--exclude');
  const replaceFrom = flag('--replace-from');
  // replacing: never reuse an item that a kept (earlier) day already showed
  const kept = flag('--kept');
  if (replaceFrom && exclude) throw new Error('--replace-from and --exclude do not mix');
  if (replaceFrom) replaceGuard(replaceFrom, dayKey(Date.now()));
  const start = replaceFrom ?? args[0] ?? dayKey(Date.now());
  let secret = process.env.ASSEMBLE_SECRET ?? '';
  if (!secret) {
    secret = randomBytes(16).toString('hex');
    console.warn('ASSEMBLE_SECRET not set: using a random order (set it to make the order reproducible).');
  }
  const bank = Object.values(loadBank()).flat();
  const used = exclude ? readIds(exclude) : kept ? readKept(kept) : new Set<string>();
  for (const id of retiredIds(bank)) used.add(id);
  const days = assemble(bank, start, Infinity, secret, used, exclude ? {} : loadPins(), loadMeta());
  mkdirSync(new URL('../seed/', import.meta.url).pathname, { recursive: true });
  writeFileSync(new URL('../seed/days.sql', import.meta.url).pathname, seedSql(bank, days, { append: !!exclude, replaceFrom, today: dayKey(Date.now()) }));
  console.log(`${days.length} days assembled (last: ${days[days.length - 1]?.day ?? 'none'})${exclude ? `, skipping ${used.size} items already loaded (append-only seed)` : ''}${replaceFrom ? `, replacing ${replaceFrom} onwards` : ''}`);
}
