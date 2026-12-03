import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { Item, QType } from '../shared/types';
import { BANDS, dayKey } from '../shared/rules';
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

/** Orders one day's items (grouped by band, in BANDS order) so no two neighbours share a type. */
function order(groups: Item[][]): Item[] | null {
  const out: Item[] = [];
  const fill = (g: number, left: Item[]): boolean => {
    if (g === groups.length) return true;
    if (left.length === 0) return fill(g + 1, groups[g + 1] ?? []);
    for (let i = 0; i < left.length; i++) {
      if (out.length && out[out.length - 1].type === left[i].type) continue;
      out.push(left[i]);
      if (fill(g, [...left.slice(0, i), ...left.slice(i + 1)])) return true;
      out.pop();
    }
    return false;
  };
  return fill(0, groups[0]) && dayOk(out.map((i) => i.type)) ? out : null;
}

const TYPES: QType[] = ['yomi', 'bunyomi', 'slice', 'match', 'kaki', 'fill', 'hub', 'radical', 'explode'];
const READING = new Set<QType>(['yomi', 'bunyomi', 'slice', 'explode']);
/** Bands from here on fill the typed half of the day. */
const TYPED_BAND = 5;
/** At most this many picks among the typed-half bands, so indices 9–19 hold ≥ 8 reading questions. */
const LATE_PICKS = 3;
const MIN_TYPES = 6;

/** The day rules from the spec: variety, the typed tail, and matching only early. */
export function dayOk(types: QType[]): boolean {
  for (let i = 1; i < types.length; i++) if (types[i] === types[i - 1]) return false;
  if (new Set(types).size < MIN_TYPES) return false;
  if (types.slice(9).filter((t) => READING.has(t)).length < 8) return false;
  return types.every((t, i) => t !== 'match' || i <= 7);
}

/** Every way to fill k slots with types, at most ⌈k/2⌉ of one type so the group can alternate. */
function mixes(k: number): Record<QType, number>[] {
  const out: Record<QType, number>[] = [];
  const rec = (i: number, left: number, cur: number[]) => {
    if (i === TYPES.length - 1) { cur.push(left); if (Math.max(...cur) <= Math.ceil(k / 2)) out.push(Object.fromEntries(TYPES.map((t, j) => [t, cur[j]])) as Record<QType, number>); cur.pop(); return; }
    for (let n = 0; n <= left; n++) { cur.push(n); rec(i + 1, left - n, cur); cur.pop(); }
  };
  rec(0, k, []);
  return out;
}

/**
 * Turns the bank into dated 20-question days. Deterministic for a given secret.
 * Day by day, each band picks the mix of types that keeps both its own usage and the
 * day's overall mix closest to the bank's proportions; then the day is ordered so no
 * two neighbours share a type.
 */
export function assemble(bank: Item[], start: string, maxDays = Infinity, secret = '', exclude: Set<string> = new Set()): Day[] {
  // The day rules can strand the last days of a tight bank; a few reshuffles usually find a full fit.
  let best: Day[] = [];
  for (let r = 0; r < 60; r++) {
    const { days, possible } = assembleOnce(bank, start, maxDays, secret + (r ? `#${r}` : ''), exclude);
    if (days.length > best.length) best = days;
    if (best.length >= possible) break;
  }
  return best;
}

function assembleOnce(bank: Item[], start: string, maxDays: number, secret: string, exclude: Set<string>): { days: Day[]; possible: number } {
  const rnd = rng(secret + '|' + start);
  bank = bank.filter((i) => !exclude.has(i.id));
  const slots = new Map<number, number>();
  for (const b of BANDS) slots.set(b, (slots.get(b) ?? 0) + 1);
  const bands = [...slots.keys()];
  const sorted = [...bank].sort((a, b) => a.id.localeCompare(b.id));
  const pool = new Map<number, Map<QType, Item[]>>();
  const total = new Map<number, Record<QType, number>>();
  let days = maxDays;
  for (const band of bands) {
    const items = sorted.filter((i) => i.band === band);
    days = Math.min(days, Math.floor(items.length / slots.get(band)!));
    const m = new Map<QType, Item[]>(TYPES.map((t) => [t, shuffled(items.filter((i) => i.type === t), rnd)]));
    pool.set(band, m);
    total.set(band, Object.fromEntries(TYPES.map((t) => [t, m.get(t)!.length])) as Record<QType, number>);
  }
  if (!Number.isFinite(days)) days = 0;
  const share = Object.fromEntries(TYPES.map((t) => [t, sorted.filter((i) => i.type === t).length / Math.max(1, sorted.length)])) as Record<QType, number>;
  const out: Day[] = [];
  const snapshot = () => new Map([...pool].map(([b, m]) => [b, new Map([...m].map(([t, l]) => [t, [...l]]))]));
  for (let d = 0; d < days; d++) {
    let ordered: Item[] | null = null;
    // If a day can't be ordered, retry it with more randomness in the mix choice.
    for (let attempt = 0; attempt < 60 && !ordered; attempt++) {
      const saved = snapshot();
      const noise = 0.05 + attempt * 0.5;
      const dayCount = Object.fromEntries(TYPES.map((t) => [t, 0])) as Record<QType, number>;
      const groups: Item[][] = [];
      let used = 0, stuck = false, latePicks = 0;
      for (const band of bands) {
        const k = slots.get(band)!, m = pool.get(band)!, tot = total.get(band)!;
        const bandTotal = Object.values(tot).reduce((a, b) => a + b, 0);
        let best: Record<QType, number> | undefined, bestScore = Infinity;
        for (const mx of mixes(k)) {
          if (TYPES.some((t) => mx[t] > m.get(t)!.length)) continue;
          const picks = TYPES.filter((t) => !READING.has(t)).reduce((a, t) => a + mx[t], 0);
          if (band >= TYPED_BAND && (mx.match > 0 || latePicks + picks > LATE_PICKS)) continue;
          let score = 0;
          // favour types the day hasn't seen yet, so every day shows at least six formats
          for (const t of TYPES) if (mx[t] > 0 && dayCount[t] === 0) score -= 1.5;
          for (const t of TYPES) {
            const usedBand = tot[t] - m.get(t)!.length + mx[t];
            score += (usedBand - (tot[t] / bandTotal) * k * (d + 1)) ** 2;
            score += 0.6 * (dayCount[t] + mx[t] - share[t] * (used + k)) ** 2;
          }
          score += rnd() * noise;
          if (score < bestScore) { bestScore = score; best = mx; }
        }
        if (!best) { stuck = true; break; }
        const g: Item[] = [];
        for (const t of TYPES) for (let n = 0; n < best[t]; n++) g.push(m.get(t)!.shift()!);
        for (const t of TYPES) dayCount[t] += best[t];
        if (band >= TYPED_BAND) latePicks += TYPES.filter((t) => !READING.has(t)).reduce((a, t) => a + best![t], 0);
        used += k;
        groups.push(shuffled(g, rnd));
      }
      if (!stuck) ordered = order(groups);
      if (!ordered) { pool.clear(); for (const [b, m] of saved) pool.set(b, m); }
    }
    if (!ordered) break;
    out.push({ day: addDays(start, d), items: ordered.map((i) => i.id) });
  }
  return { days: out, possible: days };
}

/**
 * Replace mode deletes `replaceFrom` onwards and rewrites items by id, so it must not start in
 * the future: an earlier day that is still to be played would then point at rewritten items.
 */
export function replaceGuard(replaceFrom: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(replaceFrom)) throw new Error('--replace-from must be YYYY-MM-DD');
  if (replaceFrom > today) throw new Error(`--replace-from ${replaceFrom} is in the future (today is ${today}); replace from today so no kept day is still live`);
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * SQL for the days. A first load replaces everything; a refill (`append`) only adds;
 * `replaceFrom` deletes that day onwards (with its runs, answers and boards) and reloads it.
 */
export function seedSql(bank: Item[], days: Day[], opts: { append?: boolean; replaceFrom?: string } = {}): string {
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
    ins = 'INSERT OR REPLACE INTO items';
  } else if (opts.append) { lines = []; ins = 'INSERT OR IGNORE INTO items'; }
  else { lines = ['DELETE FROM days;', 'DELETE FROM items;']; ins = 'INSERT INTO items'; }
  for (const it of bank) if (used.has(it.id)) lines.push(`${ins}(id, data) VALUES (${q(it.id)}, ${q(JSON.stringify(it))});`);
  for (const d of days) lines.push(`INSERT INTO days(day, items) VALUES (${q(d.day)}, ${q(JSON.stringify(d.items))});`);
  return lines.join('\n') + '\n';
}

/** Item ids from a file: a JSON array of ids, or `wrangler d1 execute --json` output of `SELECT id FROM items`. */
function readIds(path: string): Set<string> {
  const j = JSON.parse(readFileSync(path, 'utf8'));
  const rows = Array.isArray(j) && j[0]?.results ? j.flatMap((r: { results: { id: string }[] }) => r.results) : j;
  return new Set(rows.map((r: string | { id: string }) => (typeof r === 'string' ? r : r.id)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const exclude = flag('--exclude');
  const replaceFrom = flag('--replace-from');
  if (replaceFrom && exclude) throw new Error('--replace-from and --exclude do not mix');
  if (replaceFrom) replaceGuard(replaceFrom, dayKey(Date.now()));
  const start = replaceFrom ?? args[0] ?? dayKey(Date.now());
  let secret = process.env.ASSEMBLE_SECRET ?? '';
  if (!secret) {
    secret = randomBytes(16).toString('hex');
    console.warn('ASSEMBLE_SECRET not set: using a random order (set it to make the order reproducible).');
  }
  const bank = Object.values(loadBank()).flat();
  const used = exclude ? readIds(exclude) : new Set<string>();
  const days = assemble(bank, start, Infinity, secret, used);
  mkdirSync(new URL('../seed/', import.meta.url).pathname, { recursive: true });
  writeFileSync(new URL('../seed/days.sql', import.meta.url).pathname, seedSql(bank, days, { append: !!exclude, replaceFrom }));
  console.log(`${days.length} days assembled (last: ${days[days.length - 1]?.day ?? 'none'})${exclude ? `, skipping ${used.size} items already loaded (append-only seed)` : ''}${replaceFrom ? `, replacing ${replaceFrom} onwards` : ''}`);
}
