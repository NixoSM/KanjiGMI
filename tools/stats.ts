// Read-only report for one game day, printed as Markdown for the GitHub job summary.
// Run by the "Stats" Action: `npm run --silent stats -- [YYYY-MM-DD]`.
// It only ever sends SELECT statements (see assertReadOnly) and never prints player ids or IP hashes.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import type { Item } from '../shared/types';
import { dayKey } from '../shared/rules';

export interface StatsData {
  /** The day's questions in order, or null when no day is loaded. */
  items: Item[] | null;
  runs: { counted: number; finished: number; score: number; idx: number; hard?: number }[];
  answers: { idx: number; correct: number; ms: number; timeout: number | boolean; counted: number }[];
  /** Board rows for the day, best first. */
  board: { nick: string; score: number }[];
  /** Runs of the 7 days ending on the chosen day. */
  week: { day: string; counted: number; finished: number; score: number }[];
}

export function resolveDay(input: string | undefined, now: number): { day: string; ended: boolean } {
  const today = dayKey(now);
  const s = (input ?? '').trim();
  if (!s) return { day: today, ended: false };
  const t = Date.parse(s + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s)
    throw new Error(`The day must be a real date written YYYY-MM-DD, like ${today}.`);
  if (s > today) throw new Error(`${s} is in the future: its questions are secret until it starts.`);
  return { day: s, ended: s < today };
}

const WRITES = /\b(insert|update|delete|replace|drop|alter|create|attach|detach|pragma|vacuum|reindex|truncate)\b/i;

export function assertReadOnly(sql: string): void {
  const body = sql.trim().replace(/;\s*$/, '');
  if (!/^(select|with)\b/i.test(body) || body.includes(';') || WRITES.test(body))
    throw new Error(`Refused: the stats tool is read-only and only runs single SELECT statements.\n${sql}`);
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const esc = (s: string) => s.replace(/[\\`*_|[\]]/g, (c) => '\\' + c).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\s+/g, ' ');

function label(it: Item): string {
  if (it.type === 'match') return (it.pairs ?? []).map(([w, r]) => `${w}=${r}`).join(' ');
  const marked = it.target ? `${it.prompt.slice(0, it.target[0])}【${it.prompt.slice(...it.target)}】${it.prompt.slice(it.target[1])}` : it.prompt;
  const q = marked || (it.hub ?? []).join('・') || (it.parts ?? []).join(' ');
  return `${q} → ${it.answer}`;
}

function histogram(scores: number[]): string[] {
  const max = Math.max(...scores), width = Math.max(1, Math.ceil((max + 1) / 10 / 50) * 50);
  const buckets = new Map<number, number>();
  for (const s of scores) buckets.set(Math.floor(s / width), (buckets.get(Math.floor(s / width)) ?? 0) + 1);
  const top = Math.max(...buckets.values());
  const out: string[] = [];
  for (let b = 0; b <= Math.floor(max / width); b++) {
    const n = buckets.get(b) ?? 0;
    out.push(`${String(b * width).padStart(5)}–${String((b + 1) * width - 1).padEnd(5)} ${'█'.repeat(Math.round((20 * n) / top)).padEnd(20)} ${n}`);
  }
  return out;
}

export function buildReport(d: StatsData, opts: { day: string; ended: boolean }): string {
  const L: string[] = [`# Stats for ${opts.day}${opts.ended ? '' : ' (today, still running)'}`, ''];
  if (!d.items) {
    L.push(`No questions were loaded for ${opts.day}, so nobody could play it.`);
    return L.join('\n') + '\n';
  }
  const counted = d.runs.filter((r) => r.counted);
  const done = counted.filter((r) => r.finished);
  const repeats = d.runs.length - counted.length;

  L.push('## Players', '');
  if (!counted.length) L.push('Nobody played this day.', '');
  else {
    L.push(`- Players: **${counted.length}** (first run of the day per connection; these are the ones the game counts)`);
    L.push(`- Finished: **${done.length}** (${pct(done.length, counted.length)}%)`);
    const hard = counted.filter((r) => r.hard);
    L.push(`- Hard mode (難): **${hard.length}** started, ${hard.filter((r) => r.finished).length} finished`);
    if (repeats) L.push(`- Repeat plays (not counted): ${repeats}`);
    const stops = new Map<number, number>();
    for (const r of counted) if (!r.finished) stops.set(r.idx, (stops.get(r.idx) ?? 0) + 1);
    if (stops.size) {
      L.push(`- Unfinished runs${opts.ended ? '' : ' (some may be people still playing)'}: ` +
        [...stops].sort((a, b) => a[0] - b[0]).map(([i, n]) => `Stopped at Q${i + 1}: ${n}`).join(', '));
    }
    L.push('');
  }

  if (done.length) {
    const scores = done.map((r) => r.score);
    L.push('## Scores (finished runs)', '');
    L.push(`Median: **${Math.round(median(scores))}** · Mean: ${Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)} · Best: **${Math.max(...scores)}** · Lowest: ${Math.min(...scores)}`, '');
    L.push('```', ...histogram(scores), '```', '');
  }

  L.push('## Questions', '');
  if (!opts.ended) L.push('_Words and answers are hidden until the day ends, because run pages of this public repo are visible to anyone._', '');
  L.push('| Q | Type | Level | Question → answer | Answered | Solved | Median time | Timeouts | Note |', '|---|---|---|---|---|---|---|---|---|');
  d.items.forEach((it, i) => {
    const a = d.answers.filter((x) => x.idx === i && x.counted);
    const ok = a.filter((x) => x.correct).length;
    const note = a.length < 3 ? '' : pct(ok, a.length) >= 95 ? 'too easy?' : pct(ok, a.length) <= 5 ? 'check it: almost nobody solves it' : '';
    const time = a.length ? `${Math.round(median(a.map((x) => x.ms)) / 1000)}s` : '–';
    L.push(`| ${i + 1} | ${it.type} | ${it.band} | ${opts.ended ? esc(label(it)) : '(hidden)'} | ${a.length} | ${a.length ? pct(ok, a.length) + '%' : '–'} | ${time} | ${a.filter((x) => x.timeout).length} | ${note} |`);
  });
  L.push('');

  L.push('## Board', '', `Signed the board: **${d.board.length}**`, '');
  if (d.board.length) {
    L.push('| # | Nickname | Score |', '|---|---|---|');
    d.board.slice(0, 10).forEach((b, i) => L.push(`| ${i + 1} | ${esc(b.nick)} | ${b.score} |`));
    L.push('');
  }

  L.push('## Last 7 days', '', '| Day | Players | Finished | Median score |', '|---|---|---|---|');
  const days = [...new Set(d.week.map((w) => w.day))].sort().reverse();
  for (const day of days) {
    const rows = d.week.filter((w) => w.day === day && w.counted), fin = rows.filter((w) => w.finished);
    L.push(`| ${day} | ${rows.length} | ${fin.length} | ${fin.length ? Math.round(median(fin.map((w) => w.score))) : '–'} |`);
  }
  if (!days.length) L.push('| – | 0 | 0 | – |');
  return L.join('\n') + '\n';
}

function query<T>(sql: string): T[] {
  assertReadOnly(sql);
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'kanji-classroom', process.env.STATS_LOCAL ? '--local' : '--remote', '--json', '--command', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
  return JSON.parse(out.slice(out.indexOf('[')))[0].results as T[];
}


/** Per-question card for the runs that scored exactly `score` that day. Prints no words, answers, ids or hashes. */
function spotlight(day: string, score: number, items: Item[], d: StatsData): string {
  const runs = query<{ id: string; hard: number; idx: number; finished: number; counted: number; history: string; nick: string | null }>(
    `SELECT r.id AS id, r.hard AS hard, r.idx AS idx, r.finished AS finished, r.counted AS counted, r.history AS history,
       (SELECT nick FROM leaderboard l WHERE l.run_id = r.id) AS nick FROM runs r WHERE r.day = '${day}' AND r.score = ${score}`);
  const L = ['', `## Spotlight: runs scoring ${score}`, ''];
  if (!runs.length) return L.concat(['No run scored exactly that.', '']).join('\n') + '\n';
  const fin = d.runs.filter((r) => r.counted && r.finished).map((r) => r.score).sort((a, b) => b - a);
  runs.forEach((r, n) => {
    const above = fin.filter((s) => s > score).length;
    L.push(`### Run ${n + 1}: ${r.nick ? 'signed as ' + esc(r.nick) : 'not on the board'} · ${r.hard ? 'HARD' : 'normal'} · ${r.finished ? 'finished' : 'stopped at Q' + (r.idx + 1)} · ${r.counted ? 'counted' : 'repeat play'}`);
    L.push(`Rank among ${fin.length} finished counted runs: ${above + 1} (players strictly above: ${above}); median ${Math.round(median(fin))}`, '');
    const ans = query<{ idx: number; correct: number; ms: number; result: string }>(`SELECT idx, correct, ms, result FROM answers WHERE run_id = '${r.id.replace(/'/g, "''")}' ORDER BY idx`);
    L.push('| Q | Type | Level | Result | Time | Points | Field solved | Field median time |', '|---|---|---|---|---|---|---|---|');
    for (const a of ans) {
      const st = JSON.parse(a.result) as { timeout?: boolean; gaveUp?: boolean; gained?: number };
      const f = d.answers.filter((x) => x.idx === a.idx && x.counted);
      const it = items[a.idx];
      const res = a.correct ? 'right' : st.gaveUp ? 'gave up' : st.timeout ? 'timed out' : 'wrong';
      L.push(`| ${a.idx + 1} | ${it?.type} | ${it?.band} | ${res} | ${(a.ms / 1000).toFixed(1)}s | ${st.gained ?? 0} | ${f.length ? pct(f.filter((x) => x.correct).length, f.length) + '%' : '–'} | ${f.length ? Math.round(median(f.map((x) => x.ms)) / 1000) + 's' : '–'} |`);
    }
    L.push('');
  });
  return L.join('\n') + '\n';
}

function addDays(day: string, n: number) {
  return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10);
}

function main() {
  let picked: { day: string; ended: boolean };
  try {
    picked = resolveDay(process.argv[2] ?? process.env.DAY, Date.now());
  } catch (e) {
    console.error(`::error::${(e as Error).message}`);
    process.exit(1);
  }
  const { day } = picked; // validated YYYY-MM-DD, safe to put in SQL
  const dayRow = query<{ items: string }>(`SELECT items FROM days WHERE day = '${day}'`)[0];
  let items: Item[] | null = null;
  if (dayRow) {
    const ids: string[] = JSON.parse(dayRow.items);
    const rows = query<{ id: string; data: string }>(`SELECT id, data FROM items WHERE id IN (${ids.map((i) => `'${i.replace(/'/g, "''")}'`).join(',')})`);
    const byId = new Map(rows.map((r) => [r.id, JSON.parse(r.data) as Item]));
    items = ids.map((id) => byId.get(id) ?? ({ id, band: 1, type: 'yomi', prompt: '(missing item)', answer: '?' } as Item));
  }
  const data: StatsData = {
    items,
    runs: query(`SELECT counted, finished, score, idx, hard FROM runs WHERE day = '${day}'`),
    answers: query(`SELECT a.idx AS idx, a.correct AS correct, a.ms AS ms, COALESCE(json_extract(a.result, '$.timeout'), 0) AS timeout, r.counted AS counted FROM answers a JOIN runs r ON r.id = a.run_id WHERE r.day = '${day}'`),
    board: query(`SELECT nick, score FROM leaderboard WHERE day = '${day}' ORDER BY score DESC`),
    week: query(`SELECT day, counted, finished, score FROM runs WHERE day BETWEEN '${addDays(day, -6)}' AND '${day}'`),
  };
  process.stdout.write(buildReport(data, picked));
  const spot = Number(process.env.SPOTLIGHT ?? '');
  if (Number.isInteger(spot) && spot > 0 && items) process.stdout.write(spotlight(day, spot, items, data));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
