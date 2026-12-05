import type { Item, RunState, AnswerResult, Submission, QuestionView } from '../../shared/types';
import { BANDS, GRACE_MS, POSITION_BANDS_FROM, dayKey, limitSec, worth, nextStep } from '../../shared/rules';
import overlay from './overlay.json';
import { makeRng } from './glyphs';
import { makeState, render as renderView, answerGlyphs, figureGlyphs, isCorrect, e2ePick, type QState } from './view';
import { playerId, ipHash } from './ident';
import { claimCount } from './claim';

export interface Env { DB: D1Database; SALT?: string; NOW_OVERRIDE?: string; E2E?: string }

/**
 * One request: the database, the server's clock, and whether this deployment reveals answers (local E2E only).
 *
 * Every D1 call is a round trip to the database's home region, which can be far from the player, so each
 * endpoint reads what it needs in as few calls as it can: an answer is three (the run; its items and rate; the writes).
 * tests/worker/roundtrips.test.ts holds the line.
 */
export interface Ctx { db: D1Database; now: number; e2e: boolean }
export const ctxOf = (env: Env, now: number): Ctx => ({ db: env.DB, now, e2e: env.E2E === '1' });

/**
 * A run row. `q_started_at` is when the current question was opened; zero or negative means it waits unopened
 * after a lazy answer (−when that answer came in), and its clock starts the first time it is shown.
 */
interface RunRow {
  id: string; pid: string; ip_hash: string; day: string; idx: number; step: number; score: number;
  history: string; counted: number; q_started_at: number; q_state: string; finished: number; hard: number;
}

/** What answers.result keeps: everything except glyphs, which are re-rendered from seeds. */
interface Stored { correct: boolean; timeout: boolean; gaveUp?: boolean; pct: number; score: number; gained: number; step: number; done: boolean; seed: number }

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

/* ---------------- reading the day ---------------- */

/** The items at positions `idxs` of `day`, in one query (the day's id list and the items together). */
function itemsStmt(db: D1Database, day: string, idxs: number[]) {
  return db.prepare(`SELECT j.key AS idx, i.data FROM days d JOIN json_each(d.items) j JOIN items i ON i.id = j.value
    WHERE d.day = ? AND j.key IN (${idxs.map(() => '?').join(', ')})`).bind(day, ...idxs);
}

/** A loaded item as it plays: grown decoys from the bundled overlay, and on rebuilt days the slot's band. */
function playable(item: Item, day: string, idx: number): Item {
  // loaded days keep their old decoy lists in D1; the bundled overlay carries the grown ones
  const merged = { ...item, ...(overlay as Record<string, Partial<Item>>)[item.id] };
  // days built by the difficulty score place a word by how hard it plays, not by its kanji: points follow the slot
  return day >= POSITION_BANDS_FROM ? { ...merged, band: BANDS[idx] } : merged;
}

function itemsOf(res: D1Result<{ idx: number; data: string }>, day: string): Map<number, Item> {
  return new Map(res.results.map((r) => [r.idx, playable(JSON.parse(r.data), day, r.idx)]));
}

function need(items: Map<number, Item>, idx: number): Item {
  const it = items.get(idx);
  if (!it) throw new HttpError(500, 'missing item');
  return it;
}

const pctStmt = (db: D1Database, day: string, idx: number) => db.prepare('SELECT n, ok FROM qstats WHERE day = ? AND idx = ?').bind(day, idx);

/** The solve rate shown beside a question is that question's own, so far today; absent before anyone answered it. */
function pctOf(res: D1Result<{ n: number; ok: number }>): number | undefined {
  const q = res.results[0];
  return q && q.n > 0 ? Math.round((100 * q.ok) / q.n) : undefined;
}

const remaining = (item: Item, startedAt: number, now: number) => Math.max(0, limitSec(item.type) * 1000 - (now - startedAt));

function view(ctx: Ctx, item: Item, index: number, st: QState, startedAt: number, hard: boolean, pct: number | undefined): QuestionView {
  const v = renderView(item, index, st, remaining(item, startedAt, ctx.now), hard);
  if (pct !== undefined) v.pct = pct;
  if (ctx.e2e) v._e2e = e2ePick(item, st);
  return v;
}

/* ---------------- showing a question ---------------- */

/**
 * The run's current question, opened (its clock started) if it was waiting, in one batch.
 * `known`: the item, when the caller already has it.
 */
async function question(ctx: Ctx, run: RunRow, known?: Item): Promise<QuestionView> {
  const { db, now } = ctx;
  const opening = run.q_started_at <= 0;
  const stmts: D1PreparedStatement[] = [pctStmt(db, run.day, run.idx)];
  if (!known) stmts.push(itemsStmt(db, run.day, [run.idx]));
  if (opening) stmts.push(db.prepare('UPDATE runs SET q_started_at = ? WHERE id = ? AND idx = ? AND q_started_at <= 0').bind(now, run.id, run.idx));
  const res = await db.batch(stmts);
  const item = known ?? need(itemsOf(res[1] as D1Result<{ idx: number; data: string }>, run.day), run.idx);
  if (opening) {
    if (res[res.length - 1].meta.changes) run.q_started_at = now;
    // another request opened it a moment ago: its clock counts
    else run.q_started_at = (await db.prepare('SELECT q_started_at FROM runs WHERE id = ?').bind(run.id).first<number>('q_started_at')) ?? now;
  }
  return view(ctx, item, run.idx, JSON.parse(run.q_state), run.q_started_at, !!run.hard, pctOf(res[0] as D1Result<{ n: number; ok: number }>));
}

async function state(ctx: Ctx, run: RunRow, first?: Item): Promise<RunState> {
  const done = run.finished === 1;
  const st: RunState = {
    runId: run.id, day: run.day, index: run.idx, step: run.step, score: run.score,
    history: [...run.history].map((c) => (c === '1' ? 1 : 0)), hard: !!run.hard, done,
  };
  if (!done) st.question = await question(ctx, run, run.idx === 0 ? first : undefined);
  return st;
}

async function ownRun(req: Request, db: D1Database, runId: unknown): Promise<RunRow> {
  const { pid } = playerId(req);
  const run = typeof runId === 'string'
    ? await db.prepare('SELECT * FROM runs WHERE id = ? AND pid = ?').bind(runId, pid).first<RunRow>()
    : null;
  if (!run) throw new HttpError(404, 'no such run');
  return run;
}

/* ---------------- endpoints ---------------- */

/** Opens the run's current question (starting its clock if it was waiting) and returns it. */
export async function next(req: Request, ctx: Ctx): Promise<QuestionView> {
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown };
  const run = await ownRun(req, ctx.db, body.runId);
  if (run.finished) throw new HttpError(409, 'run finished');
  return question(ctx, run);
}

export async function start(req: Request, ctx: Ctx, salt: string | undefined): Promise<{ body: RunState; setCookie?: string }> {
  const { db, now } = ctx;
  const { pid, setCookie } = playerId(req);
  const opts = (await req.json().catch(() => ({}))) as { hard?: unknown };
  const hard = opts?.hard === true;
  const day = dayKey(now);
  // today's run, or else yesterday's if it is unfinished and was played in the last hour:
  // a reload just after the midnight JST rollover resumes it
  let run = await db.prepare(`SELECT * FROM runs WHERE pid = ? AND (day = ? OR (day = ? AND finished = 0 AND ABS(q_started_at) > ?))
    ORDER BY day DESC LIMIT 1`).bind(pid, day, dayKey(now - 86400_000), now - 3600_000).first<RunRow>();
  let first: Item | undefined;
  if (!run) {
    const ip = await ipHash(req, day, salt);
    const [found, other] = await db.batch([
      itemsStmt(db, day, [0]),
      db.prepare('SELECT 1 FROM runs WHERE day = ? AND ip_hash = ? LIMIT 1').bind(day, ip),
    ]);
    first = itemsOf(found as D1Result<{ idx: number; data: string }>, day).get(0);
    if (!first) throw new HttpError(503, 'no questions today');
    const [, made] = await db.batch([
      db.prepare('INSERT INTO runs(id, pid, ip_hash, day, counted, q_started_at, q_state, hard) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(pid, day) DO NOTHING')
        .bind(crypto.randomUUID(), pid, ip, day, other.results.length ? 0 : 1, now, JSON.stringify(makeState(first, 0, makeRng(), hard)), hard ? 1 : 0),
      db.prepare('SELECT * FROM runs WHERE pid = ? AND day = ?').bind(pid, day),
    ]);
    run = (made.results as RunRow[])[0];
  }
  return { body: await state(ctx, run!, first), setCookie };
}

function result(ctx: Ctx, item: Item, s: Stored, next?: QuestionView): AnswerResult {
  const out: AnswerResult = {
    correct: s.correct, timeout: s.timeout, answer: answerGlyphs(item, s.seed), pct: s.pct,
    score: s.score, gained: s.gained, step: s.step, done: s.done,
  };
  if (s.gaveUp) out.gaveUp = true;
  const figure = figureGlyphs(item, s.seed);
  if (figure) out.figure = figure;
  if (next) out.next = next;
  return out;
}

/** A resent answer: what was stored, and the next question if it is already open (an unopened one comes from /next). */
async function replay(ctx: Ctx, run: RunRow, index: number): Promise<AnswerResult> {
  const { db } = ctx;
  const withNext = !run.finished && run.idx === index + 1 && run.q_started_at > 0;
  const [a, its, pct] = await db.batch([
    db.prepare('SELECT result FROM answers WHERE run_id = ? AND idx = ?').bind(run.id, index),
    itemsStmt(db, run.day, withNext ? [index, index + 1] : [index]),
    pctStmt(db, run.day, index + 1),
  ]);
  const stored = (a.results as { result: string }[])[0];
  if (!stored) throw new HttpError(409, 'out of order');
  const items = itemsOf(its as D1Result<{ idx: number; data: string }>, run.day);
  const next = withNext
    ? view(ctx, need(items, index + 1), index + 1, JSON.parse(run.q_state), run.q_started_at, !!run.hard, pctOf(pct as D1Result<{ n: number; ok: number }>))
    : undefined;
  return result(ctx, need(items, index), JSON.parse(stored.result), next);
}

export async function answer(req: Request, ctx: Ctx): Promise<AnswerResult> {
  const { db, now } = ctx;
  const body = (await req.json().catch(() => ({}))) as { runId?: unknown; index?: unknown; lazy?: unknown } & Submission;
  if (body.typed !== undefined && (typeof body.typed !== 'string' || body.typed.length > 40)) throw new HttpError(400, 'bad typed answer');
  const run = await ownRun(req, db, body.runId);
  const index = body.index;
  if (typeof index !== 'number' || !Number.isInteger(index)) throw new HttpError(400, 'bad index');
  if (index === run.idx - 1) return replay(ctx, run, index);
  if (run.finished || index !== run.idx) throw new HttpError(409, 'out of order');
  if (run.q_started_at <= 0) throw new HttpError(409, 'question not opened');

  const done = index + 1 >= BANDS.length;
  // lazy: the next question waits unopened until /api/run/next, and its clock starts then
  const lazy = body.lazy === true;
  const reads = await db.batch([
    itemsStmt(db, run.day, done ? [index] : [index, index + 1]),
    pctStmt(db, run.day, index),
    ...(!done && !lazy ? [pctStmt(db, run.day, index + 1)] : []),
  ]);
  const items = itemsOf(reads[0] as D1Result<{ idx: number; data: string }>, run.day);
  const item = need(items, index);
  const st: QState = JSON.parse(run.q_state);
  const limit = limitSec(item.type);
  const elapsed = now - run.q_started_at;
  const gaveUp = body.giveUp === true;
  const timeout = !gaveUp && elapsed > limit * 1000 + GRACE_MS;
  const correct = !timeout && !gaveUp && isCorrect(item, st, body);
  const gained = correct ? worth(item.band, Math.min(elapsed, limit * 1000), limit, !!run.hard) : 0;
  const step = nextStep(run.step, correct);
  const score = run.score + gained;
  const nextItem = done ? undefined : need(items, index + 1);
  const nextState = nextItem ? makeState(nextItem, index + 1, makeRng(), !!run.hard) : undefined;

  // the first run on this connection to answer takes the counted place from a run that never answered
  if (!run.counted && index === 0) await claimCount(db, run);
  // the rate with this answer counted in; an uncounted run alone so far sees its own result
  const q = (reads[1] as D1Result<{ n: number; ok: number }>).results[0];
  const n = (q?.n ?? 0) + (run.counted ? 1 : 0), ok = (q?.ok ?? 0) + (run.counted && correct ? 1 : 0);
  const pct = n > 0 ? Math.round((100 * ok) / n) : correct ? 100 : 0;
  const stored: Stored = { correct, timeout, pct, score, gained, step, done, seed: st.seed, ...(gaveUp ? { gaveUp } : {}) };
  const stmts = [
    db.prepare('UPDATE runs SET idx = ?, step = ?, score = ?, history = history || ?, q_started_at = ?, q_state = ?, finished = ? WHERE id = ? AND idx = ?')
      .bind(index + 1, step, score, correct ? '1' : '0', lazy && !done ? -now : now, JSON.stringify(nextState ?? {}), done ? 1 : 0, run.id, index),
    db.prepare('INSERT INTO answers(run_id, idx, correct, ms, result) VALUES (?, ?, ?, ?, ?)')
      .bind(run.id, index, correct ? 1 : 0, elapsed, JSON.stringify(stored)),
  ];
  if (run.counted) {
    stmts.push(db.prepare('INSERT INTO qstats(day, idx, n, ok) VALUES (?, ?, 1, ?) ON CONFLICT(day, idx) DO UPDATE SET n = n + 1, ok = ok + excluded.ok')
      .bind(run.day, index, correct ? 1 : 0));
  }
  try {
    await db.batch(stmts);
  } catch (e) {
    if (/constraint|unique/i.test(String(e))) return replay(ctx, await ownRun(req, db, run.id), index); // a concurrent duplicate won the race
    throw e;
  }
  const next = nextItem && !lazy
    ? view(ctx, nextItem, index + 1, nextState!, now, !!run.hard, pctOf(reads[2] as D1Result<{ n: number; ok: number }>))
    : undefined;
  return result(ctx, item, stored, next);
}
