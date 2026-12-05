import { describe, it, expect, beforeEach } from 'vitest';
import { env } from 'cloudflare:test';
import { call, seed, items, rightAnswer, T0, type Client } from './helpers';

/**
 * Every D1 call is a round trip to the database's home region, which can be a continent away from the
 * player. These budgets keep the per-question loop fast; raise one only with a reason.
 */
function counting(db: D1Database) {
  const real = new WeakMap<object, D1PreparedStatement>();
  let calls = 0;
  const wrap = (s: D1PreparedStatement): D1PreparedStatement => {
    const p = new Proxy(s, {
      get(t, k) {
        const v = (t as any)[k];
        if (k === 'bind') return (...a: unknown[]) => wrap(v.apply(t, a));
        if (k === 'first' || k === 'all' || k === 'run' || k === 'raw') return (...a: unknown[]) => { calls++; return v.apply(t, a); };
        return typeof v === 'function' ? v.bind(t) : v;
      },
    });
    real.set(p, s);
    return p;
  };
  const proxy = new Proxy(db, {
    get(t, k) {
      if (k === 'prepare') return (sql: string) => wrap(t.prepare(sql));
      if (k === 'batch') return (stmts: D1PreparedStatement[]) => { calls++; return t.batch(stmts.map((s) => real.get(s) ?? s)); };
      const v = (t as any)[k];
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  return { db: proxy, calls: () => calls, reset: () => { calls = 0; } };
}

beforeEach(seed);

describe('D1 round trips per request', () => {
  it('stays within budget for the per-question loop', async () => {
    const counter = counting((env as any).DB);
    const vars = { DB: counter.db } as unknown as Record<string, string>;
    const c: Client = { ip: '3.3.3.3', now: T0 };
    const s = await call(c, 'POST', '/api/run/start', undefined, vars);
    expect(s.status).toBe(200);
    expect(counter.calls()).toBeLessThanOrEqual(4); // a new run: find, check the day, create, show
    counter.reset();
    await call(c, 'POST', '/api/run/start', undefined, vars);
    expect(counter.calls()).toBeLessThanOrEqual(2); // a resume: find, show

    const runId = s.json.runId;
    const sub = await rightAnswer(runId, items()[0]);
    c.now += 3000;
    counter.reset();
    const a = await call(c, 'POST', '/api/run/answer', { runId, index: 0, lazy: true, ...sub }, vars);
    expect(a.json.correct).toBe(true);
    expect(counter.calls()).toBeLessThanOrEqual(3); // the run; its items and rate; the writes

    counter.reset();
    const n = await call(c, 'POST', '/api/run/next', { runId }, vars);
    expect(n.json.index).toBe(1);
    expect(counter.calls()).toBeLessThanOrEqual(2); // the run; open, item and rate

    counter.reset();
    await call(c, 'GET', '/api/day/stats', undefined, vars);
    expect(counter.calls()).toBeLessThanOrEqual(1);
    counter.reset();
    await call(c, 'GET', '/api/leaderboard', undefined, vars);
    expect(counter.calls()).toBeLessThanOrEqual(1);
  });

  it('resumes yesterday\'s run after midnight even while its next question waits unopened', async () => {
    const c: Client = { ip: '4.4.4.4', now: T0 + 12 * 3600_000 - 60_000 }; // 23:59 JST
    const s = await call(c, 'POST', '/api/run/start');
    const runId = s.json.runId;
    c.now += 5_000;
    await call(c, 'POST', '/api/run/answer', { runId, index: 0, lazy: true, ...(await rightAnswer(runId, items()[0])) });
    c.now += 120_000; // 00:01 JST the next day: a reload
    const r = await call(c, 'POST', '/api/run/start');
    expect(r.json.runId).toBe(runId);
    expect(r.json.question).toMatchObject({ index: 1, remainingMs: 120_000 });
  });
});
