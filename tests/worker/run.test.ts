import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:test';
import { call, seed, items, stateOf, rightAnswer, wrongAnswer, T0, DAY, type Client } from './helpers';

const ITEMS = items();
const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...strings(x)]) : [];

beforeEach(seed);

describe('POST /api/run/start', () => {
  it('starts at question 0 with tiles and no readable characters anywhere', async () => {
    const c: Client = { ip: '1.1.1.1', now: T0 };
    const r = await call(c, 'POST', '/api/run/start');
    expect(r.status).toBe(200);
    expect(c.pid).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.json.index).toBe(0);
    expect(r.json.day).toBe(DAY);
    expect(r.json.question.tiles.length).toBe(5);
    expect(r.json.question.answerLen).toBe(3);
    expect(r.json.question._e2e).toBeUndefined();
    const forbidden = new Set([...'心こころそあかま森林空海木子太山もりはしずかだ']);
    for (const s of strings(r.json)) for (const ch of s) expect(forbidden.has(ch)).toBe(false);
  });

  it('resumes mid-question with the same tiles and less time left', async () => {
    const c: Client = { ip: '1.1.1.1', now: T0 };
    const a = await call(c, 'POST', '/api/run/start');
    c.now = T0 + 20_000;
    const b = await call(c, 'POST', '/api/run/start');
    expect(b.json.runId).toBe(a.json.runId);
    expect(b.json.question.tiles.map((t: any) => t.id)).toEqual(a.json.question.tiles.map((t: any) => t.id));
    expect(b.json.question.tiles).toEqual(a.json.question.tiles);
    expect(b.json.question.remainingMs).toBe(30_000 - 20_000);
  });
});

describe('POST /api/run/answer', () => {
  async function started(ip = '1.1.1.1') {
    const c: Client = { ip, now: T0 };
    const r = await call(c, 'POST', '/api/run/start');
    return { c, runId: r.json.runId as string };
  }

  it('scores a correct answer', async () => {
    const { c, runId } = await started();
    c.now += 5_000;
    const r = await call(c, 'POST', '/api/run/answer', { runId, index: 0, ...(await rightAnswer(runId, ITEMS[0])) });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ correct: true, timeout: false, step: 1, done: false });
    expect(r.json.score).toBeGreaterThan(10);
    expect(r.json.answer).toHaveLength(3);
    expect(r.json.pct).toBe(100);
    expect(r.json.next.index).toBe(1);
    expect(r.json.next).toMatchObject({ input: 'tiles', answerLen: 1 });
    expect(r.json.next.tiles).toHaveLength(12);
  });

  it('shows each question with its own solve rate so far', async () => {
    const a = await started('1.1.1.1');
    const first = await call(a.c, 'POST', '/api/run/start');
    expect(first.json.question.pct).toBeUndefined();
    await call(a.c, 'POST', '/api/run/answer', { runId: a.runId, index: 0, ...(await wrongAnswer(a.runId, ITEMS[0])) });
    const b = await started('2.2.2.2');
    const opened = await call(b.c, 'POST', '/api/run/start');
    expect(opened.json.question).toMatchObject({ index: 0, pct: 0 });
    const r = await call(b.c, 'POST', '/api/run/answer', { runId: b.runId, index: 0, ...(await rightAnswer(b.runId, ITEMS[0])) });
    expect(r.json.pct).toBe(50);
    // the next question carries question 1's rate (nobody has answered it), not question 0's
    expect(r.json.next.index).toBe(1);
    expect(r.json.next.pct).toBeUndefined();
  });

  it('accepts the two こ tiles in either order', async () => {
    const { c, runId } = await started();
    const st = await stateOf(runId);
    const ko = st.tiles!.flatMap((ch, i) => (ch === 'こ' ? [`t${i}`] : []));
    const ro = `t${st.tiles!.indexOf('ろ')}`;
    expect(ko).toHaveLength(2);
    const r = await call(c, 'POST', '/api/run/answer', { runId, index: 0, tiles: [ko[1], ko[0], ro] });
    expect(r.json.correct).toBe(true);
  });

  it('rejects using the same tile twice', async () => {
    const { c, runId } = await started();
    const st = await stateOf(runId);
    const ko = `t${st.tiles!.indexOf('こ')}`, ro = `t${st.tiles!.indexOf('ろ')}`;
    const r = await call(c, 'POST', '/api/run/answer', { runId, index: 0, tiles: [ko, ro, ko] });
    expect(r.json.correct).toBe(false);
  });

  it('is idempotent for a resent answer', async () => {
    const { c, runId } = await started();
    const body = { runId, index: 0, ...(await rightAnswer(runId, ITEMS[0])) };
    const a = await call(c, 'POST', '/api/run/answer', body);
    c.now += 1_000;
    const b = await call(c, 'POST', '/api/run/answer', body);
    expect(b.status).toBe(200);
    // identical, except that the next question's clock has kept running
    const { next: na, ...ra } = a.json, { next: nb, ...rb } = b.json;
    expect(rb).toEqual(ra);
    expect({ ...nb, remainingMs: 0 }).toEqual({ ...na, remainingMs: 0 });
    expect(na.remainingMs - nb.remainingMs).toBe(1_000);
    const s = await call(c, 'POST', '/api/run/start');
    expect(s.json.score).toBe(a.json.score);
    expect(s.json.index).toBe(1);
  });

  it('does not move Sensei up on a wrong answer', async () => {
    const { c, runId } = await started();
    const r = await call(c, 'POST', '/api/run/answer', { runId, index: 0, ...(await wrongAnswer(runId, ITEMS[0])) });
    expect(r.json).toMatchObject({ correct: false, step: 0, score: 0, gained: 0 });
    expect(r.json.answer).toHaveLength(3);
  });

  it('rejects an out-of-order index and a stranger\'s run', async () => {
    const { c, runId } = await started();
    expect((await call(c, 'POST', '/api/run/answer', { runId, index: 3, tiles: [] })).status).toBe(409);
    const other: Client = { ip: '2.2.2.2', now: T0 };
    expect((await call(other, 'POST', '/api/run/answer', { runId, index: 0, tiles: [] })).status).toBe(404);
  });

  it('turns a late correct answer into a timeout, measured by the server', async () => {
    const { c, runId } = await started();
    for (let i = 0; i < 8; i++) {
      const r = await call(c, 'POST', '/api/run/answer', { runId, index: i, ...(await wrongAnswer(runId, ITEMS[i])) });
      expect(r.status).toBe(200);
    }
    // index 8 is a band-5 bunyomi: limit 30 s, grace 3 s
    c.now += 31_000;
    const ok = await call(c, 'POST', '/api/run/answer', { runId, index: 8, ...(await rightAnswer(runId, ITEMS[8])) });
    expect(ok.json).toMatchObject({ correct: true, timeout: false });
    c.now += 34_000;
    const late = await call(c, 'POST', '/api/run/answer', { runId, index: 9, ...(await rightAnswer(runId, ITEMS[9])) });
    expect(late.json).toMatchObject({ correct: false, timeout: true, gained: 0 });
  });

  it('keeps the day a run started on across the midnight JST rollover', async () => {
    const c: Client = { ip: '1.1.1.1', now: Date.parse('2026-12-10T14:59:50Z') };
    // that instant is 23:59 JST on 12-10, still day 12-10
    const s = await call(c, 'POST', '/api/run/start');
    expect(s.json.day).toBe(DAY);
    c.now = Date.parse('2026-12-10T15:00:10Z');
    const r = await call(c, 'POST', '/api/run/answer', { runId: s.json.runId, index: 0, ...(await rightAnswer(s.json.runId, ITEMS[0])) });
    expect(r.json.correct).toBe(true);
    expect(r.json.next.index).toBe(1);
  });

  it('resumes a run after a reload across the midnight JST rollover', async () => {
    const c: Client = { ip: '1.1.1.1', now: Date.parse('2026-12-10T14:59:50Z') };
    const s = await call(c, 'POST', '/api/run/start');
    c.now = Date.parse('2026-12-10T15:00:10Z');
    const again = await call(c, 'POST', '/api/run/start');
    expect(again.json.runId).toBe(s.json.runId);
    expect(again.json.day).toBe(DAY);
    expect(again.json.question.remainingMs).toBe(10_000);
  });

  it('finishes after 20 answers and refuses a 21st', async () => {
    const { c, runId } = await started();
    let last: any;
    for (let i = 0; i < 20; i++) {
      last = await call(c, 'POST', '/api/run/answer', { runId, index: i, ...(await rightAnswer(runId, ITEMS[i])) });
      expect(last.json.correct).toBe(true);
    }
    expect(last.json.done).toBe(true);
    expect(last.json.next).toBeUndefined();
    expect(last.json.step).toBe(19);
    expect((await call(c, 'POST', '/api/run/answer', { runId, index: 20, tiles: [] })).status).toBe(409);
    const s = await call(c, 'POST', '/api/run/start');
    expect(s.json).toMatchObject({ done: true, index: 20 });
    expect(s.json.question).toBeUndefined();
    expect(s.json.history).toEqual(Array(20).fill(1));
  });

  it('counts only the first run per IP in the % correct', async () => {
    const a = await started('9.9.9.9');
    const b = await started('9.9.9.9');
    expect(b.runId).not.toBe(a.runId);
    await call(a.c, 'POST', '/api/run/answer', { runId: a.runId, index: 0, ...(await rightAnswer(a.runId, ITEMS[0])) });
    const r = await call(b.c, 'POST', '/api/run/answer', { runId: b.runId, index: 0, ...(await wrongAnswer(b.runId, ITEMS[0])) });
    expect(r.json.pct).toBe(100);
    const db = (env as any).DB as D1Database;
    expect(await db.prepare('SELECT n, ok FROM qstats WHERE idx = 0').first()).toEqual({ n: 1, ok: 1 });
  });
});

describe('E2E hook', () => {
  it('reveals the right tile ids only when E2E=1', async () => {
    const { call: _c } = await import('./helpers');
    const c: Client = { ip: '7.7.7.7', now: T0 };
    const r = await call(c, 'POST', '/api/run/start', undefined, { E2E: '1' });
    const want = await rightAnswer(r.json.runId, ITEMS[0]);
    expect(r.json.question._e2e).toEqual(want);
  });
});

describe('typed questions from Q10', () => {
  async function atTen() {
    const c: Client = { ip: '9.9.9.9', now: T0 };
    const r = await call(c, 'POST', '/api/run/start');
    const runId = r.json.runId as string;
    for (let i = 0; i < 9; i++) { c.now += 1000; await call(c, 'POST', '/api/run/answer', { runId, index: i, ...(await rightAnswer(runId, ITEMS[i])) }); }
    return { c, runId };
  }
  it('renders index 9 as typed and accepts IME-equivalent romaji', async () => {
    const { c, runId } = await atTen();
    c.now += 1000;
    const s = await call(c, 'POST', '/api/run/start');
    expect(s.json.question).toMatchObject({ index: 9, input: 'typed', answerLen: 3 });
    expect(s.json.question.tiles).toBeUndefined();
    expect(s.json.question.remainingMs).toBeLessThan(s.json.question.limitSec * 1000);
    const r = await call(c, 'POST', '/api/run/answer', { runId, index: 9, typed: 'kokoro' });
    expect(r.json.correct).toBe(true);
  });
  it('scores unfinished romaji as wrong when time runs out', async () => {
    const { c, runId } = await atTen();
    c.now += 10 * 60_000;
    const r = await call(c, 'POST', '/api/run/answer', { runId, index: 9, typed: 'kokor' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ correct: false, timeout: true });
  });
  it('rejects an over-long typed answer', async () => {
    const { c, runId } = await atTen();
    expect((await call(c, 'POST', '/api/run/answer', { runId, index: 9, typed: 'a'.repeat(41) })).status).toBe(400);
  });
});

describe('harder and fairer', () => {
  async function started(body?: unknown, ip = '9.9.9.9') {
    const c: Client = { ip, now: T0 };
    const r = await call(c, 'POST', '/api/run/start', body);
    return { c, runId: r.json.runId as string, r };
  }

  it('builds the kanji answer from tiles in order', async () => {
    const { c, runId } = await started();
    await call(c, 'POST', '/api/run/answer', { runId, index: 0, ...(await wrongAnswer(runId, ITEMS[0])) });
    const st = await stateOf(runId);
    expect(st.tiles).toHaveLength(12);
    expect(st.tiles).toContain('心');
    const right = await call(c, 'POST', '/api/run/answer', { runId, index: 1, tiles: [`t${st.tiles!.indexOf('心')}`] });
    expect(right.json.correct).toBe(true);
  });

  it('pays full points for 5 s, then less, and never below the base', async () => {
    const { c, runId } = await started();
    c.now += 5_000;
    const a = await call(c, 'POST', '/api/run/answer', { runId, index: 0, ...(await rightAnswer(runId, ITEMS[0])) });
    expect(a.json.gained).toBe(15);
    c.now += 30_000;
    const b = await call(c, 'POST', '/api/run/answer', { runId, index: 1, ...(await rightAnswer(runId, ITEMS[1])) });
    expect(b.json.gained).toBeLessThan(15);
    expect(b.json.gained).toBeGreaterThanOrEqual(10);
    expect(a.json.next.worth).toEqual({ full: 15, base: 10, flatMs: 5000 });
  });

  it('on rebuilt days pays by the slot, not by the word\'s kanji band', async () => {
    const db = (env as any).DB as D1Database;
    await db.prepare('UPDATE items SET data = ? WHERE id = ?').bind(JSON.stringify({ ...ITEMS[0], band: 8 }), ITEMS[0].id).run();
    const { c, runId } = await started();
    c.now += 5_000;
    const a = await call(c, 'POST', '/api/run/answer', { runId, index: 0, ...(await rightAnswer(runId, ITEMS[0])) });
    expect(a.json.gained).toBe(15);
  });

  it('gives up: the answer is shown, no points, Sensei keeps her form', async () => {
    const { c, runId } = await started();
    await call(c, 'POST', '/api/run/answer', { runId, index: 0, ...(await rightAnswer(runId, ITEMS[0])) });
    const r = await call(c, 'POST', '/api/run/answer', { runId, index: 1, giveUp: true, ...(await rightAnswer(runId, ITEMS[1])) });
    expect(r.json).toMatchObject({ correct: false, gaveUp: true, gained: 0, step: 1, timeout: false });
    expect(r.json.answer).toHaveLength(1);
  });

  it('hard mode: typed from Q1 with no length, ×1.15 points, and never switched on a resumed run', async () => {
    const { c, runId, r } = await started({ hard: true });
    expect(r.json.hard).toBe(true);
    expect(r.json.question).toMatchObject({ input: 'typed', worth: { full: 17, base: 12, flatMs: 5000 } });
    expect(r.json.question.answerLen).toBeUndefined();
    const a = await call(c, 'POST', '/api/run/answer', { runId, index: 0, typed: 'kokoro' });
    expect(a.json.gained).toBe(17);
    const plain = await started(undefined, '8.8.8.8');
    const again = await call(plain.c, 'POST', '/api/run/start', { hard: true });
    expect(again.json.hard).toBe(false);
    expect(again.json.question.input).toBe('tiles');
  });

  it('starts the next clock only when the next question is opened', async () => {
    const { c, runId } = await started();
    const a = await call(c, 'POST', '/api/run/answer', { runId, index: 0, lazy: true, ...(await rightAnswer(runId, ITEMS[0])) });
    expect(a.json.correct).toBe(true);
    expect(a.json.next).toBeUndefined();
    expect((await call(c, 'POST', '/api/run/answer', { runId, index: 1, ...(await rightAnswer(runId, ITEMS[1])) })).status).toBe(409);
    // a resent lazy answer still has no next question
    expect((await call(c, 'POST', '/api/run/answer', { runId, index: 0, lazy: true, ...(await rightAnswer(runId, ITEMS[0])) })).json.next).toBeUndefined();
    c.now += 4_000;
    const n = await call(c, 'POST', '/api/run/next', { runId });
    expect(n.json).toMatchObject({ index: 1, remainingMs: 120_000 });
    c.now += 3_000;
    const n2 = await call(c, 'POST', '/api/run/next', { runId });
    expect(n2.json.remainingMs).toBe(117_000);
    expect((await call({ ip: '7.7.7.7', now: c.now }, 'POST', '/api/run/next', { runId })).status).toBe(404);
  });

  it('opens a waiting question on a reload', async () => {
    const { c, runId } = await started();
    await call(c, 'POST', '/api/run/answer', { runId, index: 0, lazy: true, ...(await rightAnswer(runId, ITEMS[0])) });
    c.now += 60_000;
    const s = await call(c, 'POST', '/api/run/start');
    expect(s.json.question).toMatchObject({ index: 1, remainingMs: 120_000 });
  });
});
