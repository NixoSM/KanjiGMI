import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:test';
import { call, seed, items, rightAnswer, T0, DAY, type Client } from './helpers';

const db = () => (env as any).DB as D1Database;

/** Inserts a finished run directly, so the board can be tested without playing 20 questions. */
async function finished(c: Client, score: number, counted = 1): Promise<string> {
  const r = await call(c, 'POST', '/api/run/start');
  await db().prepare('UPDATE runs SET score = ?, finished = 1, idx = 20, counted = ? WHERE id = ?').bind(score, counted, r.json.runId).run();
  return r.json.runId;
}

/** Starts a run and answers its first question for real. */
async function answerFirst(c: Client): Promise<string> {
  const r = await call(c, 'POST', '/api/run/start');
  const a = await call(c, 'POST', '/api/run/answer', { runId: r.json.runId, index: 0, ...(await rightAnswer(r.json.runId, items()[0])) });
  expect(a.status).toBe(200);
  return r.json.runId;
}
const countedOf = async (id: string) => (await db().prepare('SELECT counted FROM runs WHERE id = ?').bind(id).first<{ counted: number }>())!.counted;

beforeEach(seed);

describe('who counts on a shared connection', () => {
  it('a run left on question 1 gives its place to the first run on that connection to answer', async () => {
    const idle: Client = { ip: '8.0.0.1', now: T0 };
    const idleRun = (await call(idle, 'POST', '/api/run/start')).json.runId; // e.g. an in-app browser tab
    const b: Client = { ip: '8.0.0.1', now: T0 + 1000 };
    const bRun = await answerFirst(b);
    expect(await countedOf(bRun)).toBe(1);
    expect(await countedOf(idleRun)).toBe(0);
    expect((await call(b, 'GET', '/api/day/stats')).json.n).toBe(0); // b has not finished yet
    await db().prepare('UPDATE runs SET finished = 1, idx = 20 WHERE id = ?').bind(bRun).run();
    expect((await call(b, 'GET', '/api/day/stats')).json.mine.counted).toBe(true);
    expect((await call(b, 'POST', '/api/leaderboard', { runId: bRun, nick: 'b' })).status).toBe(200);
  });

  it('a later run never takes the place of one that answered first', async () => {
    const a: Client = { ip: '8.0.0.2', now: T0 };
    const aRun = await answerFirst(a);
    const b: Client = { ip: '8.0.0.2', now: T0 + 1000 };
    const bRun = await answerFirst(b);
    expect(await countedOf(aRun)).toBe(1);
    expect(await countedOf(bRun)).toBe(0);
    await db().prepare('UPDATE runs SET finished = 1, idx = 20 WHERE id = ?').bind(bRun).run();
    expect((await call(b, 'GET', '/api/day/stats')).json.mine.counted).toBe(false);
    expect((await call(b, 'POST', '/api/leaderboard', { runId: bRun, nick: 'b' })).status).toBe(409);
  });

  it('repairs a finished run that was marked uncounted only because an idle run started first', async () => {
    const idle: Client = { ip: '8.0.0.3', now: T0 };
    const idleRun = (await call(idle, 'POST', '/api/run/start')).json.runId;
    const b: Client = { ip: '8.0.0.3', now: T0 };
    const bRun = await finished(b, 922, 0);
    await db().prepare('INSERT INTO answers(run_id, idx, correct, ms, result) VALUES (?, 0, 1, 1000, ?)').bind(bRun, '{}').run();
    const st = await call(b, 'GET', '/api/day/stats');
    expect(st.json.mine.counted).toBe(true);
    expect(st.json.n).toBe(1);
    expect(await countedOf(idleRun)).toBe(0);
    expect((await call(b, 'POST', '/api/leaderboard', { runId: bRun, nick: 'friend' })).status).toBe(200);
    // a replay in yet another browser cannot sign afterwards
    const c: Client = { ip: '8.0.0.3', now: T0 };
    const cRun = await finished(c, 1500, 0);
    expect((await call(c, 'POST', '/api/leaderboard', { runId: cRun, nick: 'again' })).status).toBe(409);
  });
});

describe('GET /api/day/stats', () => {
  it('builds the histogram from counted, finished runs only', async () => {
    await finished({ ip: '1.0.0.1', now: T0 }, 120);
    await finished({ ip: '1.0.0.2', now: T0 }, 140);
    await finished({ ip: '1.0.0.3', now: T0 }, 999, 0);
    const r = await call({ ip: '1.0.0.9', now: T0 }, 'GET', '/api/day/stats');
    expect(r.json.day).toBe(DAY);
    expect(r.json.n).toBe(2);
    expect(r.json.histogram).toHaveLength(30);
    expect(r.json.histogram[2]).toBe(2);
    expect(r.json.histogram.reduce((a: number, b: number) => a + b, 0)).toBe(2);
    expect(r.json.mine).toBeUndefined();
  });

  it('puts the best of 10 runs in the top 10%', async () => {
    for (let i = 0; i < 9; i++) await finished({ ip: `2.0.0.${i}`, now: T0 }, 100 + i * 10);
    const me: Client = { ip: '2.0.0.99', now: T0 };
    await finished(me, 500);
    const r = await call(me, 'GET', '/api/day/stats');
    expect(r.json.n).toBe(10);
    expect(r.json.mine).toEqual({ score: 500, topPct: 10, rank: 1, n: 10, counted: true });
  });
});

describe('hard-mode count', () => {
  it('counts the players who started on 難 today, first runs only', async () => {
    await call({ ip: '4.0.0.1', now: T0 }, 'POST', '/api/run/start', { hard: true });
    await call({ ip: '4.0.0.2', now: T0 }, 'POST', '/api/run/start');
    await call({ ip: '4.0.0.1', now: T0 }, 'POST', '/api/run/start', { hard: true }); // same IP again: not counted
    const r = await call({ ip: '4.0.0.9', now: T0 }, 'GET', '/api/day/stats');
    expect(r.json.hard).toBe(1);
  });
});

describe('leaderboard', () => {
  it('cleans the nickname', async () => {
    const c: Client = { ip: '3.0.0.1', now: T0 };
    const runId = await finished(c, 300);
    const r = await call(c, 'POST', '/api/leaderboard', { runId, nick: '  ab\u0007c ' });
    expect(r.status).toBe(200);
    const g = await call(c, 'GET', '/api/leaderboard');
    expect(g.json.top).toEqual([{ nick: 'abc', score: 300, hard: false }]);
    expect(g.json.me).toEqual({ rank: 1, score: 300 });
  });

  it('rejects empty, blocked and over-long names, and unfinished runs', async () => {
    const c: Client = { ip: '3.0.0.2', now: T0 };
    const s = await call(c, 'POST', '/api/run/start');
    expect((await call(c, 'POST', '/api/leaderboard', { runId: s.json.runId, nick: 'ok' })).status).toBe(409);
    const runId = await finished(c, 10);
    expect((await call(c, 'POST', '/api/leaderboard', { runId, nick: '   ' })).status).toBe(400);
    expect((await call(c, 'POST', '/api/leaderboard', { runId, nick: 'xNIGGERx' })).status).toBe(400);
    const long = await call(c, 'POST', '/api/leaderboard', { runId, nick: 'あいうえおかきくけこさしすせそ' });
    expect(long.status).toBe(200);
    expect((await call(c, 'GET', '/api/leaderboard')).json.top[0].nick).toBe('あいうえおかきくけこさし');
  });

  it('accepts one entry per IP per day', async () => {
    const a: Client = { ip: '4.0.0.1', now: T0 };
    const b: Client = { ip: '4.0.0.1', now: T0 };
    const ra = await finished(a, 200);
    const rb = await finished(b, 250); // forced counted=1 to hit the per-IP rule itself
    expect((await call(a, 'POST', '/api/leaderboard', { runId: ra, nick: 'one' })).status).toBe(200);
    expect((await call(b, 'POST', '/api/leaderboard', { runId: rb, nick: 'two' })).status).toBe(409);
  });

  it('lets only the first (counted) run of the day sign', async () => {
    await answerFirst({ ip: '4.0.0.9', now: T0 }); // another browser on this connection played first
    const c: Client = { ip: '4.0.0.9', now: T0 };
    const runId = await finished(c, 999, 0);
    expect((await call(c, 'POST', '/api/leaderboard', { runId, nick: 'again' })).status).toBe(409);
  });

  it('sorts by score, highest first', async () => {
    for (const [i, s] of [[1, 50], [2, 400], [3, 220]] as const) {
      const c: Client = { ip: `5.0.0.${i}`, now: T0 };
      const runId = await finished(c, s);
      await call(c, 'POST', '/api/leaderboard', { runId, nick: `p${i}` });
    }
    const g = await call({ ip: '5.0.0.9', now: T0 }, 'GET', '/api/leaderboard');
    expect(g.json.top.map((e: any) => e.score)).toEqual([400, 220, 50]);
    expect(g.json.me).toBeUndefined();
  });
});

describe('GET /api/health', () => {
  it('reports how many days of questions are left', async () => {
    await db().prepare('INSERT INTO days(day, items) VALUES (?, ?), (?, ?), (?, ?)')
      .bind('2026-12-09', '[]', '2026-12-11', '[]', '2026-12-12', '[]').run();
    const r = await call({ ip: '6.0.0.1', now: T0 }, 'GET', '/api/health');
    expect(r.json).toEqual({ daysLeft: 3, lastDay: '2026-12-12' });
  });
});
