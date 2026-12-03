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
  return fill(0, groups[0]) ? out : null;
}

const TYPES: QType[] = ['yomi', 'kaki', 'hub', 'bunyomi'];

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
    for (let attempt = 0; attempt < 40 && !ordered; attempt++) {
      const saved = snapshot();
      const noise = 0.05 + attempt * 0.5;
      const dayCount = Object.fromEntries(TYPES.map((t) => [t, 0])) as Record<QType, number>;
      const groups: Item[][] = [];
      let used = 0, stuck = false;
      for (const band of bands) {
        const k = slots.get(band)!, m = pool.get(band)!, tot = total.get(band)!;
        const bandTotal = Object.values(tot).reduce((a, b) => a + b, 0);
        let best: Record<QType, number> | undefined, bestScore = Infinity;
        for (const mx of mixes(k)) {
          if (TYPES.some((t) => mx[t] > m.get(t)!.length)) continue;
          let score = 0;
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
        used += k;
        groups.push(shuffled(g, rnd));
      }
      if (!stuck) ordered = order(groups);
      if (!ordered) { pool.clear(); for (const [b, m] of saved) pool.set(b, m); }
    }
    if (!ordered) break;
    out.push({ day: addDays(start, d), items: ordered.map((i) => i.id) });
  }
  return out;
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** SQL for the days. A first load replaces everything; a refill (`append`) only adds. */
export function seedSql(bank: Item[], days: Day[], opts: { append?: boolean } = {}): string {
  const used = new Set(days.flatMap((d) => d.items));
  const lines = opts.append ? [] : ['DELETE FROM days;', 'DELETE FROM items;'];
  const ins = opts.append ? 'INSERT OR IGNORE INTO items' : 'INSERT INTO items';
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
  const start = args[0] ?? dayKey(Date.now());
  let secret = process.env.ASSEMBLE_SECRET ?? '';
  if (!secret) {
    secret = randomBytes(16).toString('hex');
    console.warn('ASSEMBLE_SECRET not set: using a random order (set it to make the order reproducible).');
  }
  const bank = Object.values(loadBank()).flat();
  const used = exclude ? readIds(exclude) : new Set<string>();
  const days = assemble(bank, start, Infinity, secret, used);
  mkdirSync(new URL('../seed/', import.meta.url).pathname, { recursive: true });
  writeFileSync(new URL('../seed/days.sql', import.meta.url).pathname, seedSql(bank, days, { append: !!exclude }));
  console.log(`${days.length} days assembled (last: ${days[days.length - 1]?.day ?? 'none'})${exclude ? `, skipping ${used.size} items already loaded (append-only seed)` : ''}`);
}
