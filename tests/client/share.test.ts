import { describe, it, expect } from 'vitest';
import { shareText } from '../../client/src/share';
import { LINES, MISS, line } from '../../client/src/lines';

const H = [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0] as (0 | 1)[];

describe('shareText', () => {
  it('writes the Japanese card in three lines', () => {
    expect(shareText('2026-12-03', H, 11, 612, { rank: 23, n: 100, topPct: 23 }, 'ja')).toBe(
      '放課後の漢字テスト 12/03\n🟩🟩🟥🟩🟩 🟩🟥🟩🟩🟩 🟩🟩🟥🟥🟩 🟥🟩🟥🟥🟥\n先生：激怒 ｜ 612点 ｜ 上位23%',
    );
  });
  it('writes the English card', () => {
    const t = shareText('2026-12-03', H, 19, 980, { rank: 1, n: 120, topPct: 1 }, 'en').split('\n');
    expect(t[0]).toBe('After-school Kanji Test 12/03');
    expect(t[2]).toBe('Sensei: ??? | 980 pts | top 1%');
  });
  it('gives a rank instead of a percentage while the class is small', () => {
    expect(shareText('2026-12-03', H, 11, 903, { rank: 1, n: 1, topPct: 100 }, 'en').split('\n')[2]).toBe('Sensei: angry | 903 pts | #1 of 1');
    expect(shareText('2026-12-03', H, 11, 903, { rank: 2, n: 7, topPct: 29 }, 'ja').split('\n')[2]).toBe('先生：激怒 ｜ 903点 ｜ 7人中2位');
  });
  it('leaves the place out when the ranking could not be read, rather than claiming #1 of 1', () => {
    expect(shareText('2026-12-03', H, 11, 612, undefined, 'en').split('\n')[2]).toBe('Sensei: angry | 612 pts');
    expect(shareText('2026-12-03', H, 11, 612, undefined, 'ja').split('\n')[2]).toBe('先生：激怒 ｜ 612点');
  });
  it('marks a hard run', () => {
    expect(shareText('2026-12-03', H, 11, 612, { rank: 23, n: 100, topPct: 23 }, 'ja', true).split('\n')[0]).toBe('放課後の漢字テスト 12/03 【難】');
    expect(shareText('2026-12-03', H, 11, 612, { rank: 23, n: 100, topPct: 23 }, 'en', true).split('\n')[0]).toBe('After-school Kanji Test 12/03 [HARD]');
  });
  it('never names the exam it is modelled on', () => {
    const all = [shareText('2026-12-03', H, 5, 1, { rank: 50, n: 100, topPct: 50 }, 'ja'), shareText('2026-12-03', H, 5, 1, { rank: 50, n: 100, topPct: 50 }, 'en'), JSON.stringify(LINES), JSON.stringify(MISS)].join();
    expect(all).not.toMatch(/漢検|漢字検定|kanken|kentei/i);
  });
});

describe('Sensei lines', () => {
  it('has a bilingual line for every step and a miss line for every form', () => {
    expect(LINES).toHaveLength(20);
    for (const l of [...LINES.flat(), ...Object.values(MISS).flat()]) { expect(l.ja.length).toBeGreaterThan(0); expect(l.en.length).toBeGreaterThan(0); }
    expect(Object.keys(MISS).sort()).toEqual(['angry', 'ascended', 'kind', 'scary', 'smug', 'void']);
    expect(line(3, true)).toBe(LINES[3][0]);
    expect(line(3, false)).toBe(MISS.kind[0]);
  });
});
