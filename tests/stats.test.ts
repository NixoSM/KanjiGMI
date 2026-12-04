import { describe, it, expect } from 'vitest';
import { resolveDay, assertReadOnly, buildReport, type StatsData } from '../tools/stats';
import type { Item } from '../shared/types';

const NOW = Date.parse('2026-12-04T09:00:00Z'); // 18:00 JST on 2026-12-04

describe('resolveDay', () => {
  it('defaults to the current game day, which rolls at midnight JST', () => {
    expect(resolveDay('', NOW)).toEqual({ day: '2026-12-04', ended: false });
    expect(resolveDay(undefined, Date.parse('2026-12-04T14:59:00Z'))).toEqual({ day: '2026-12-04', ended: false });
    expect(resolveDay('  ', Date.parse('2026-12-04T15:00:00Z'))).toEqual({ day: '2026-12-05', ended: false });
  });
  it('marks past days as ended', () => {
    expect(resolveDay('2026-12-03', NOW)).toEqual({ day: '2026-12-03', ended: true });
  });
  it('refuses malformed input before anything reaches the database', () => {
    expect(() => resolveDay("2026-12-4'; DROP TABLE runs", NOW)).toThrow(/YYYY-MM-DD/);
    expect(() => resolveDay('2026-13-01', NOW)).toThrow(/YYYY-MM-DD/);
  });
  it('refuses future days, whose questions are secret', () => {
    expect(() => resolveDay('2026-12-05', NOW)).toThrow(/future/);
  });
});

describe('assertReadOnly', () => {
  it('lets a SELECT through', () => {
    expect(() => assertReadOnly("SELECT day, score FROM runs WHERE day = '2026-12-04'")).not.toThrow();
  });
  it('refuses anything that could write', () => {
    for (const sql of ['DELETE FROM runs', 'UPDATE runs SET score = 0', 'INSERT INTO runs VALUES (1)', 'DROP TABLE runs',
      'SELECT 1; DELETE FROM runs', 'WITH x AS (SELECT 1) DELETE FROM runs', 'PRAGMA writable_schema = 1', 'REPLACE INTO days VALUES (1, 2)'])
      expect(() => assertReadOnly(sql), sql).toThrow(/read-only/);
  });
});

const items: Item[] = [
  { id: 'a', band: 1, type: 'yomi', prompt: '発作', answer: 'ほっさ' } as Item,
  { id: 'b', band: 1, type: 'hub', prompt: '', hub: ['□空', '天□'], answer: '青' } as Item,
  { id: 'c', band: 2, type: 'match', prompt: '', answer: '', pairs: [['日和', 'ひより'], ['一入', 'ひとしお'], ['発作', 'ほっさ']] } as Item,
];
const data: StatsData = {
  items,
  runs: [
    { counted: 1, finished: 1, score: 900, idx: 3, hard: 1 },
    { counted: 1, finished: 1, score: 500, idx: 3, hard: 0 },
    { counted: 1, finished: 0, score: 100, idx: 1, hard: 1 },
    { counted: 0, finished: 1, score: 2000, idx: 3, hard: 1 },
  ],
  answers: [
    { idx: 0, correct: 1, ms: 10000, timeout: 0, counted: 1 }, { idx: 0, correct: 1, ms: 20000, timeout: 0, counted: 1 },
    { idx: 0, correct: 1, ms: 30000, timeout: 0, counted: 1 }, { idx: 0, correct: 1, ms: 1000, timeout: 0, counted: 0 },
    { idx: 1, correct: 0, ms: 95000, timeout: 1, counted: 1 }, { idx: 1, correct: 0, ms: 40000, timeout: 0, counted: 1 },
    { idx: 1, correct: 0, ms: 68000, timeout: 0, counted: 1 },
    { idx: 2, correct: 1, ms: 5000, timeout: 0, counted: 1 },
  ],
  board: [{ nick: 'a|b<script>`x`', score: 900 }, { nick: 'kei', score: 500 }],
  week: [
    { day: '2026-12-03', counted: 1, finished: 1, score: 300 },
    { day: '2026-12-04', counted: 1, finished: 1, score: 900 }, { day: '2026-12-04', counted: 1, finished: 1, score: 500 },
    { day: '2026-12-04', counted: 0, finished: 1, score: 2000 },
  ],
};

describe('buildReport', () => {
  const ended = buildReport(data, { day: '2026-12-03', ended: true });
  const live = buildReport(data, { day: '2026-12-04', ended: false });

  it('counts players from first runs only and lists repeats apart', () => {
    expect(ended).toContain('Players: **3**');
    expect(ended).toContain('Finished: **2**');
    expect(ended).toContain('Repeat plays (not counted): 1');
    expect(ended).toMatch(/Stopped at Q2: 1/);
  });
  it('counts the players who chose hard mode', () => {
    expect(ended).toContain('Hard mode (難): **2** started, 1 finished');
  });
  it('warns that unfinished runs today may still be playing', () => {
    expect(live).toMatch(/still playing/);
    expect(ended).not.toMatch(/still playing/);
  });
  it('summarises scores of counted finished runs', () => {
    expect(ended).toContain('Median: **700**');
    expect(ended).toContain('Best: **900**');
    expect(ended).not.toContain('2000');
  });
  it('gives per-question solve rate, median time and timeouts from counted runs', () => {
    expect(ended).toMatch(/\| 1 \| yomi \| 1 \| 発作 → ほっさ \| 3 \| 100% \| 20s \| 0 \|/);
    expect(ended).toMatch(/\| 2 \| hub \| 1 \| □空・天□ → 青 \| 3 \| 0% \| 68s \| 1 \|/);
    expect(ended).toContain('日和=ひより');
  });
  it('marks the word being read inside a sentence question', () => {
    const r = buildReport({ items: [{ id: 's', band: 5, type: 'bunyomi', prompt: '部長が更迭された。', target: [3, 5], answer: 'こうてつ' } as Item], runs: [], answers: [], board: [], week: [] }, { day: '2026-12-03', ended: true });
    expect(r).toContain('部長が【更迭】された。 → こうてつ');
  });
  it('does not flag questions with fewer than 3 answers', () => {
    expect(ended).toMatch(/\| 3 \| match \|[^\n]*\| 1 \| 100% \| 5s \| 0 \|  \|/);
  });
  it('flags questions nearly everyone or nearly nobody solves', () => {
    expect(ended).toMatch(/\| 1 \|.*too easy\?/);
    expect(ended).toMatch(/\| 2 \|.*check it/);
  });
  it('hides words and answers for a day that has not ended', () => {
    expect(live).not.toContain('発作');
    expect(live).not.toContain('青');
    expect(live).toMatch(/hidden until the day ends/);
  });
  it('escapes nicknames so they cannot break the table or inject HTML', () => {
    expect(ended).toContain('a\\|b&lt;script&gt;\\`x\\`');
    expect(ended).not.toContain('<script>');
    expect(ended).toContain('Signed the board: **2**');
  });
  it('shows the last 7 days', () => {
    expect(ended).toMatch(/\| 2026-12-04 \| 2 \| 2 \| 700 \|/);
    expect(ended).toMatch(/\| 2026-12-03 \| 1 \| 1 \| 300 \|/);
  });
  it('copes with a day nobody played', () => {
    const r = buildReport({ items, runs: [], answers: [], board: [], week: [] }, { day: '2026-12-03', ended: true });
    expect(r).toContain('Nobody played');
    expect(r).not.toMatch(/NaN|Infinity/);
  });
  it('says so when no questions are loaded for the day', () => {
    const r = buildReport({ items: null, runs: [], answers: [], board: [], week: [] }, { day: '2026-11-01', ended: true });
    expect(r).toMatch(/No questions were loaded for 2026-11-01/);
  });
});
