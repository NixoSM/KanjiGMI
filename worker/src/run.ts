import type { Item, RunState, AnswerResult, Submission } from '../../shared/types';
import { BANDS, GRACE_MS, dayKey, limitSec, scoreFor, nextStep } from '../../shared/rules';
import { makeRng } from './glyphs';
import { makeState, render as renderView, answerGlyphs, figureGlyphs, isCorrect, e2ePick, type QState } from './view';
import { playerId, ipHash } from './ident';

export interface Env { DB: D1Database; SALT?: string; NOW_OVERRIDE?: string; E2E?: string }

interface RunRow {
  id: string; pid: string; ip_hash: string; day: string; idx: number; step: number; score: number;
  history: string; counted: number; q_started_at: number; q_state: string; finished: number;
}

/** What answers.result keeps: everything except glyphs, which are re-rendered from seeds. */
interface Stored { correct: boolean; timeout: boolean; pct: number; score: number; gained: number; step: number; done: boolean; seed: number }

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
  return JSON.parse(r.data);
}

const remaining = (item: Item, index: number, startedAt: number, now: number) => Math.max(0, limitSec(item.band, item.type, index) * 1000 - (now - startedAt));

let e2e = false;
function render(item: Item, index: number, st: QState, remainingMs: number) {
  const v = renderView(item, index, st, remainingMs);
  if (e2e) v._e2e = e2ePick(item, st);
  return v;
}

async function state(db: D1Database, run: RunRow, now: number): Promise<RunState> {
  const done = run.finished === 1;
  const st: RunState = {
    runId: run.id, day: run.day, index: run.idx, step: run.step, score: run.score,
    history: [...run.history].map((c) => (c === '1' ? 1 : 0)), done,
  };
  if (!done) {
    const item = await loadItem(db, run.day, run.idx);
    st.question = render(item, run.idx, JSON.parse(run.q_state), remaining(item, run.idx, run.q_started_at, now));
  }
  return st;
}

export async function start(req: Request, env: Env, now: number): Promise<{ body: RunState; setCookie?: string }> {
  e2e = env.E2E === '1';
  const { pid, setCookie } = playerId(req);
  const day = dayKey(now);
  let run = await env.DB.prepare('SELECT * FROM runs WHERE pid = ? AND day = ?').bind(pid, day).first<RunRow>();
  if (!run) {
    // a reload just after the 04:00 JST rollover resumes yesterday's unfinished run
    run = await env.DB.prepare('SELECT * FROM runs WHERE pid = ? AND day = ? AND finished = 0 AND q_started_at > ?')
      .bind(pid, dayKey(now - 86400_000), now - 3600_000).first<RunRow>();
  }
  if (!run) {
    if (!(await dayItems(env.DB, day))) throw new HttpError(503, 'no questions today');
    const ip = await ipHash(req, day, env.SALT);
    const other = await env.DB.prepare('SELECT 1 FROM runs WHERE day = ? AND ip_hash = ? LIMIT 1').bind(day, ip).first();
    const item = await loadItem(env.DB, day, 0);
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO runs(id, pid, ip_hash, day, counted, q_started_at, q_state) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(pid, day) DO NOTHING')
      .bind(id, pid, ip, day, other ? 0 : 1, now, JSON.stringify(makeState(item, 0, makeRng()))).run();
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
  const figure = figureGlyphs(item, s.seed);
  if (figure) out.figure = figure;
  if (!s.done) {
    const next = await loadItem(db, run.day, index + 1);
    out.next = render(next, index + 1, JSON.parse(run.q_state), remaining(next, index + 1, run.q_started_at, now));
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
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown; index?: unknown } & Submission;
  if (body.typed !== undefined && (typeof body.typed !== 'string' || body.typed.length > 40)) throw new HttpError(400, 'bad typed answer');
  const run = await ownRun(req, env, body.runId);
  const index = body.index;
  if (typeof index !== 'number' || !Number.isInteger(index)) throw new HttpError(400, 'bad index');
  if (index === run.idx - 1) return replay(env, run.id, index, now);
  if (run.finished || index !== run.idx) throw new HttpError(409, 'out of order');

  const item = await loadItem(env.DB, run.day, index);
  const st: QState = JSON.parse(run.q_state);
  const limit = limitSec(item.band, item.type, index);
  const elapsed = now - run.q_started_at;
  const timeout = elapsed > limit * 1000 + GRACE_MS;
  const correct = !timeout && isCorrect(item, st, body);
  const gained = correct ? scoreFor(item.band, Math.min(elapsed, limit * 1000), limit) : 0;
  const step = nextStep(run.step, correct);
  const score = run.score + gained;
  const done = index + 1 >= BANDS.length;

  let nextState = '{}';
  if (!done) nextState = JSON.stringify(makeState(await loadItem(env.DB, run.day, index + 1), index + 1, makeRng()));

  const db = env.DB;
  const stmts = [
    db.prepare('UPDATE runs SET idx = ?, step = ?, score = ?, history = history || ?, q_started_at = ?, q_state = ?, finished = ? WHERE id = ? AND idx = ?')
      .bind(index + 1, step, score, correct ? '1' : '0', now, nextState, done ? 1 : 0, run.id, index),
  ];
  if (run.counted) {
    stmts.push(db.prepare('INSERT INTO qstats(day, idx, n, ok) VALUES (?, ?, 1, ?) ON CONFLICT(day, idx) DO UPDATE SET n = n + 1, ok = ok + excluded.ok')
      .bind(run.day, index, correct ? 1 : 0));
  }
  const q = await db.prepare('SELECT n, ok FROM qstats WHERE day = ? AND idx = ?').bind(run.day, index).first<{ n: number; ok: number }>();
  const n = (q?.n ?? 0) + (run.counted ? 1 : 0), ok = (q?.ok ?? 0) + (run.counted && correct ? 1 : 0);
  const pct = n > 0 ? Math.round((100 * ok) / n) : correct ? 100 : 0;
  const stored: Stored = { correct, timeout, pct, score, gained, step, done, seed: st.seed };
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
