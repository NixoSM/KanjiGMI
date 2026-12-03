import { writeFileSync, mkdirSync } from 'node:fs';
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

/**
 * Turns the bank into dated 20-question days. Deterministic for a given secret.
 * Within each band, types are drawn at random weighted by how many of each remain,
 * so a band never ends up with only one type left on its last days.
 */
export function assemble(bank: Item[], start: string, maxDays = Infinity, secret = ''): Day[] {
  const rnd = rng(secret + '|' + start);
  const pools = new Map<number, Map<QType, Item[]>>();
  for (const it of [...bank].sort((a, b) => a.id.localeCompare(b.id))) {
    const byType = pools.get(it.band) ?? new Map<QType, Item[]>();
    pools.set(it.band, byType);
    const list = byType.get(it.type) ?? [];
    list.splice(Math.floor(rnd() * (list.length + 1)), 0, it);
    byType.set(it.type, list);
  }
  const out: Day[] = [];
  for (let d = 0; d < maxDays; d++) {
    // Depth-first over type choices, so a day only fails when no valid order exists.
    const picked: Item[] = [];
    const fill = (pos: number, prev: QType | undefined): boolean => {
      if (pos === BANDS.length) return true;
      const byType = pools.get(BANDS[pos]);
      const options = [...(byType?.entries() ?? [])].filter(([t, l]) => t !== prev && l.length > 0);
      // Most plentiful type first (with a little jitter for near-ties): this keeps every
      // band mixed until its last day, so no day is left with two same-type items in a row.
      const order = options.map(([t, l]) => ({ t, l, k: l.length + rnd() * 1.5 })).sort((a, b) => b.k - a.k);
      for (const { t: type, l: list } of order) {
        picked.push(list.shift()!);
        if (fill(pos + 1, type)) return true;
        list.unshift(picked.pop()!);
      }
      return false;
    };
    if (!fill(0, undefined)) break;
    out.push({ day: addDays(start, d), items: picked.map((i) => i.id) });
  }
  return out;
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function seedSql(bank: Item[], days: Day[]): string {
  const used = new Set(days.flatMap((d) => d.items));
  const lines = ['DELETE FROM days;', 'DELETE FROM items;'];
  for (const it of bank) if (used.has(it.id)) lines.push(`INSERT INTO items(id, data) VALUES (${q(it.id)}, ${q(JSON.stringify(it))});`);
  for (const d of days) lines.push(`INSERT INTO days(day, items) VALUES (${q(d.day)}, ${q(JSON.stringify(d.items))});`);
  return lines.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const start = process.argv[2] ?? dayKey(Date.now());
  let secret = process.env.ASSEMBLE_SECRET ?? '';
  if (!secret) {
    secret = randomBytes(16).toString('hex');
    console.warn('ASSEMBLE_SECRET not set: using a random order (set it to make the order reproducible).');
  }
  const bank = Object.values(loadBank()).flat();
  const days = assemble(bank, start, Infinity, secret);
  mkdirSync(new URL('../seed/', import.meta.url).pathname, { recursive: true });
  writeFileSync(new URL('../seed/days.sql', import.meta.url).pathname, seedSql(bank, days));
  console.log(`${days.length} days assembled (last: ${days[days.length - 1]?.day ?? 'none'})`);
}
