import { dayKey } from '../../shared/rules';
import { playerId } from './ident';
import { HttpError, type Env } from './run';
import { blocked } from './blocklist';
import { claimCount } from './claim';

const BIN = 50, BINS = 30;

function dayParam(url: URL, now: number): string {
  const d = url.searchParams.get('day');
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : dayKey(now);
}

export async function stats(req: Request, env: Env, now: number) {
  const day = dayParam(new URL(req.url), now);
  const { pid } = playerId(req);
  const read = () => env.DB.batch([
    env.DB.prepare('SELECT id, day, ip_hash, score, counted FROM runs WHERE pid = ? AND day = ? AND finished = 1').bind(pid, day),
    env.DB.prepare('SELECT score FROM runs WHERE day = ? AND counted = 1 AND finished = 1').bind(day),
    env.DB.prepare('SELECT COUNT(*) AS c FROM runs WHERE day = ? AND counted = 1 AND hard = 1').bind(day),
  ]);
  let [mine, scores, hardRuns] = await read();
  const me = (mine.results as { id: string; day: string; ip_hash: string; score: number; counted: number }[])[0];
  // a finished run left uncounted only because an idle run started first takes its place now
  if (me && !me.counted && await claimCount(env.DB, me)) [, scores, hardRuns] = await read();
  const rows = scores.results as { score: number }[];
  const histogram = Array(BINS).fill(0);
  for (const { score } of rows) histogram[Math.min(BINS - 1, Math.floor(score / BIN))]++;
  const n = rows.length;
  const out: { day: string; n: number; hard: number; histogram: number[]; mine?: { score: number; topPct: number; rank: number; n: number; counted: boolean } } = {
    day, n, hard: (hardRuns.results[0] as { c: number } | undefined)?.c ?? 0, histogram,
  };
  if (me) {
    const better = rows.filter((r) => r.score > me.score).length;
    const total = n + (me.counted ? 0 : 1);
    out.mine = { score: me.score, topPct: Math.max(1, Math.ceil((100 * (better + 1)) / total)), rank: better + 1, n: total, counted: !!me.counted };
  }
  return out;
}

export function cleanNick(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, 12).join('').trim();
}

export async function postBoard(req: Request, env: Env) {
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown; nick?: unknown };
  const { pid } = playerId(req);
  const run = typeof body.runId === 'string'
    ? await env.DB.prepare('SELECT id, day, ip_hash, score, finished, counted FROM runs WHERE id = ? AND pid = ?').bind(body.runId, pid)
      .first<{ id: string; day: string; ip_hash: string; score: number; finished: number; counted: number }>()
    : null;
  if (!run) throw new HttpError(404, 'no such run');
  if (!run.finished) throw new HttpError(409, 'run not finished');
  if (!(await claimCount(env.DB, run))) throw new HttpError(409, 'only the first run of the day can sign');
  const nick = cleanNick(body.nick);
  if (!nick || blocked(nick)) throw new HttpError(400, 'bad nickname');
  try {
    await env.DB.prepare('INSERT INTO leaderboard(day, run_id, ip_hash, nick, score) VALUES (?, ?, ?, ?, ?)')
      .bind(run.day, run.id, run.ip_hash, nick, run.score).run();
  } catch {
    throw new HttpError(409, 'already on the board today');
  }
  return { ok: true };
}

export async function getBoard(req: Request, env: Env, now: number) {
  const day = dayParam(new URL(req.url), now);
  const { pid } = playerId(req);
  const [top, mine] = await env.DB.batch([
    env.DB.prepare('SELECT l.nick, l.score, r.hard FROM leaderboard l JOIN runs r ON r.id = l.run_id WHERE l.day = ? ORDER BY l.score DESC, l.rowid ASC LIMIT 100').bind(day),
    env.DB.prepare(`SELECT l.score, (SELECT COUNT(*) FROM leaderboard o WHERE o.day = l.day AND o.score > l.score) AS above
      FROM leaderboard l JOIN runs r ON r.id = l.run_id WHERE r.pid = ? AND l.day = ?`).bind(pid, day),
  ]);
  const out: { top: { nick: string; score: number; hard: boolean }[]; me?: { rank: number; score: number } } = {
    top: (top.results as { nick: string; score: number; hard: number | null }[]).map((r) => ({ nick: r.nick, score: r.score, hard: !!r.hard })),
  };
  const me = (mine.results as { score: number; above: number }[])[0];
  if (me) out.me = { rank: me.above + 1, score: me.score };
  return out;
}

export async function health(env: Env, now: number) {
  const today = dayKey(now);
  const r = await env.DB.prepare('SELECT COUNT(*) AS n, MAX(day) AS last FROM days WHERE day >= ?').bind(today).first<{ n: number; last: string | null }>();
  return { daysLeft: r?.n ?? 0, lastDay: r?.last ?? '' };
}
