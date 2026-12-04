import type { Item, RunState, AnswerResult, Submission, QuestionView } from '../../shared/types';
import { BANDS, GRACE_MS, POSITION_BANDS_FROM, dayKey, limitSec, worth, nextStep } from '../../shared/rules';
import overlay from './overlay.json';
import { makeRng } from './glyphs';
import { makeState, render as renderView, answerGlyphs, figureGlyphs, isCorrect, e2ePick, type QState } from './view';
import { playerId, ipHash } from './ident';
import { claimCount } from './claim';

export interface Env { DB: D1Database; SALT?: string; NOW_OVERRIDE?: string; E2E?: string }

interface RunRow {
  id: string; pid: string; ip_hash: string; day: string; idx: number; step: number; score: number;
  history: string; counted: number; q_started_at: number; q_state: string; finished: number; hard: number;
}

/** What answers.result keeps: everything except glyphs, which are re-rendered from seeds. */
interface Stored { correct: boolean; timeout: boolean; gaveUp?: boolean; pct: number; score: number; gained: number; step: number; done: boolean; seed: number }

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function dayItems(db: D1Database, day: string): Promise<string[] | null> {
  const r = await db.prepare('SELECT items FROM days WHERE day = ?').bind(day).first<{ items: string }>();
  return r ? JSON.parse(r.items) : null;
}

async function loadItem(db: D1Database, day: string, idx: number): Promise<Item> {
  const ids = await dayItems(db, day);
  if (!ids || !ids[idx]) throw new HttpError(500, 'missing item');
  const r = await db.prepare('SELECT data FROM items WHERE id = ?').bind(ids[idx]).first<{ data: string }>();
  if (!r) throw new HttpError(500, 'missing item');
  const item: Item = JSON.parse(r.data);
  // loaded days keep their old decoy lists in D1; the bundled overlay carries the grown ones
  const merged = { ...item, ...(overlay as Record<string, Partial<Item>>)[item.id] };
  // days built by the difficulty score place a word by how hard it plays, not by its kanji: points follow the slot
  return day >= POSITION_BANDS_FROM ? { ...merged, band: BANDS[idx] } : merged;
}

const remaining = (item: Item, startedAt: number, now: number) => Math.max(0, limitSec(item.type) * 1000 - (now - startedAt));

let e2e = false;
function render(item: Item, index: number, st: QState, remainingMs: number, hard: boolean) {
  const v = renderView(item, index, st, remainingMs, hard);
  if (e2e) v._e2e = e2ePick(item, st);
  return v;
}

/**
 * A question waits unopened (q_started_at 0) after a lazy answer, while the player looks at the reveal;
 * its clock starts the first time it is shown. Returns the run as it is after opening.
 */
async function open(db: D1Database, run: RunRow, now: number): Promise<RunRow> {
  if (run.finished || run.q_started_at !== 0) return run;
  await db.prepare('UPDATE runs SET q_started_at = ? WHERE id = ? AND idx = ? AND q_started_at = 0').bind(now, run.id, run.idx).run();
  return (await db.prepare('SELECT * FROM runs WHERE id = ?').bind(run.id).first<RunRow>())!;
}

async function current(db: D1Database, run: RunRow, now: number) {
  const item = await loadItem(db, run.day, run.idx);
  return withPct(db, run.day, render(item, run.idx, JSON.parse(run.q_state), remaining(item, run.q_started_at, now), !!run.hard));
}

/** The solve rate shown beside a question is that question's own, so far today. */
async function withPct(db: D1Database, day: string, v: QuestionView): Promise<QuestionView> {
  const q = await db.prepare('SELECT n, ok FROM qstats WHERE day = ? AND idx = ?').bind(day, v.index).first<{ n: number; ok: number }>();
  if (q && q.n > 0) v.pct = Math.round((100 * q.ok) / q.n);
  return v;
}

async function state(db: D1Database, run: RunRow, now: number): Promise<RunState> {
  run = await open(db, run, now);
  const done = run.finished === 1;
  const st: RunState = {
    runId: run.id, day: run.day, index: run.idx, step: run.step, score: run.score,
    history: [...run.history].map((c) => (c === '1' ? 1 : 0)), hard: !!run.hard, done,
  };
  if (!done) st.question = await current(db, run, now);
  return st;
}

/** Opens the run's current question (starting its clock if it was waiting) and returns it. */
export async function next(req: Request, env: Env, now: number) {
  e2e = env.E2E === '1';
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown };
  let run = await ownRun(req, env, body.runId);
  if (run.finished) throw new HttpError(409, 'run finished');
  run = await open(env.DB, run, now);
  return current(env.DB, run, now);
}

export async function start(req: Request, env: Env, now: number): Promise<{ body: RunState; setCookie?: string }> {
  e2e = env.E2E === '1';
  const { pid, setCookie } = playerId(req);
  const opts = (await req.json().catch(() => ({}))) as { hard?: unknown };
  const hard = opts?.hard === true;
  const day = dayKey(now);
  let run = await env.DB.prepare('SELECT * FROM runs WHERE pid = ? AND day = ?').bind(pid, day).first<RunRow>();
  if (!run) {
    // a reload just after the midnight JST rollover resumes yesterday's unfinished run
    run = await env.DB.prepare('SELECT * FROM runs WHERE pid = ? AND day = ? AND finished = 0 AND q_started_at > ?')
      .bind(pid, dayKey(now - 86400_000), now - 3600_000).first<RunRow>();
  }
  if (!run) {
    if (!(await dayItems(env.DB, day))) throw new HttpError(503, 'no questions today');
    const ip = await ipHash(req, day, env.SALT);
    const other = await env.DB.prepare('SELECT 1 FROM runs WHERE day = ? AND ip_hash = ? LIMIT 1').bind(day, ip).first();
    const item = await loadItem(env.DB, day, 0);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO runs(id, pid, ip_hash, day, counted, q_started_at, q_state, hard) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(pid, day) DO NOTHING')
      .bind(id, pid, ip, day, other ? 0 : 1, now, JSON.stringify(makeState(item, 0, makeRng(), hard)), hard ? 1 : 0).run();
    run = await env.DB.prepare('SELECT * FROM runs WHERE pid = ? AND day = ?').bind(pid, day).first<RunRow>();
  }
  return { body: await state(env.DB, run!, now), setCookie };
}

async function ownRun(req: Request, env: Env, runId: unknown): Promise<RunRow> {
  const { pid } = playerId(req);
  const run = typeof runId === 'string'
    ? await env.DB.prepare('SELECT * FROM runs WHERE id = ? AND pid = ?').bind(runId, pid).first<RunRow>()
    : null;
  if (!run) throw new HttpError(404, 'no such run');
  return run;
}

async function result(db: D1Database, run: RunRow, index: number, s: Stored, now: number): Promise<AnswerResult> {
  const item = await loadItem(db, run.day, index);
  const out: AnswerResult = {
    correct: s.correct, timeout: s.timeout, answer: answerGlyphs(item, s.seed), pct: s.pct,
    score: s.score, gained: s.gained, step: s.step, done: s.done,
  };
  if (s.gaveUp) out.gaveUp = true;
  const figure = figureGlyphs(item, s.seed);
  if (figure) out.figure = figure;
  // an unopened next question is only sent by /api/run/next, which starts its clock
  if (!s.done && run.idx === index + 1 && run.q_started_at !== 0) {
    const next = await loadItem(db, run.day, index + 1);
    out.next = await withPct(db, run.day, render(next, index + 1, JSON.parse(run.q_state), remaining(next, run.q_started_at, now), !!run.hard));
  }
  return out;
}

async function replay(env: Env, runId: string, index: number, now: number): Promise<AnswerResult> {
  const a = await env.DB.prepare('SELECT result FROM answers WHERE run_id = ? AND idx = ?').bind(runId, index).first<{ result: string }>();
  const run = await env.DB.prepare('SELECT * FROM runs WHERE id = ?').bind(runId).first<RunRow>();
  if (!a || !run) throw new HttpError(409, 'out of order');
  return result(env.DB, run, index, JSON.parse(a.result), now);
}

export async function answer(req: Request, env: Env, now: number): Promise<AnswerResult> {
  e2e = env.E2E === '1';
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown; index?: unknown; lazy?: unknown } & Submission;
  if (body.typed !== undefined && (typeof body.typed !== 'string' || body.typed.length > 40)) throw new HttpError(400, 'bad typed answer');
  const run = await ownRun(req, env, body.runId);
  const index = body.index;
  if (typeof index !== 'number' || !Number.isInteger(index)) throw new HttpError(400, 'bad index');
  if (index === run.idx - 1) return replay(env, run.id, index, now);
  if (run.finished || index !== run.idx) throw new HttpError(409, 'out of order');
  if (run.q_started_at === 0) throw new HttpError(409, 'question not opened');

  const item = await loadItem(env.DB, run.day, index);
  const st: QState = JSON.parse(run.q_state);
  const limit = limitSec(item.type);
  const elapsed = now - run.q_started_at;
  const gaveUp = body.giveUp === true;
  const timeout = !gaveUp && elapsed > limit * 1000 + GRACE_MS;
  const correct = !timeout && !gaveUp && isCorrect(item, st, body);
  const gained = correct ? worth(item.band, Math.min(elapsed, limit * 1000), limit, !!run.hard) : 0;
  const lazy = body.lazy === true;
  const step = nextStep(run.step, correct);
  const score = run.score + gained;
  const done = index + 1 >= BANDS.length;

  let nextState = '{}';
  if (!done) nextState = JSON.stringify(makeState(await loadItem(env.DB, run.day, index + 1), index + 1, makeRng(), !!run.hard));

  const db = env.DB;
  // the first run on this connection to answer takes the counted place from a run that never answered
  if (!run.counted && index === 0) await claimCount(db, run);
  const stmts = [
    db.prepare('UPDATE runs SET idx = ?, step = ?, score = ?, history = history || ?, q_started_at = ?, q_state = ?, finished = ? WHERE id = ? AND idx = ?')
      .bind(index + 1, step, score, correct ? '1' : '0', lazy && !done ? 0 : now, nextState, done ? 1 : 0, run.id, index),
  ];
  if (run.counted) {
    stmts.push(db.prepare('INSERT INTO qstats(day, idx, n, ok) VALUES (?, ?, 1, ?) ON CONFLICT(day, idx) DO UPDATE SET n = n + 1, ok = ok + excluded.ok')
      .bind(run.day, index, correct ? 1 : 0));
  }
  const q = await db.prepare('SELECT n, ok FROM qstats WHERE day = ? AND idx = ?').bind(run.day, index).first<{ n: number; ok: number }>();
  const n = (q?.n ?? 0) + (run.counted ? 1 : 0), ok = (q?.ok ?? 0) + (run.counted && correct ? 1 : 0);
  const pct = n > 0 ? Math.round((100 * ok) / n) : correct ? 100 : 0;
  const stored: Stored = { correct, timeout, pct, score, gained, step, done, seed: st.seed, ...(gaveUp ? { gaveUp } : {}) };
  stmts.push(db.prepare('INSERT INTO answers(run_id, idx, correct, ms, result) VALUES (?, ?, ?, ?, ?)')
    .bind(run.id, index, correct ? 1 : 0, elapsed, JSON.stringify(stored)));
  try {
    await db.batch(stmts);
  } catch (e) {
    if (/constraint|unique/i.test(String(e))) return replay(env, run.id, index, now); // a concurrent duplicate won the race
    throw e;
  }
  const fresh = (await db.prepare('SELECT * FROM runs WHERE id = ?').bind(run.id).first<RunRow>())!;
  return result(db, fresh, index, stored, now);
}
