import { describe, it, expect } from 'vitest';
import { shareText } from '../../client/src/share';
import { LINES, MISS, line } from '../../client/src/lines';

const H = [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0] as (0 | 1)[];

describe('shareText', () => {
  it('writes the Japanese card in three lines', () => {
    expect(shareText('2026-12-03', H, 11, 612, 23, 'ja')).toBe(
      '放課後の漢字テスト 12/03\n🟩🟩🟥🟩🟩 🟩🟥🟩🟩🟩 🟩🟩🟥🟥🟩 🟥🟩🟥🟥🟥\n先生：激怒 ｜ 612点 ｜ 上位23%',
    );
  });
  it('writes the English card', () => {
    const t = shareText('2026-12-03', H, 19, 980, 1, 'en').split('\n');
    expect(t[0]).toBe('After-school Kanji Test 12/03');
    expect(t[2]).toBe('Sensei: ??? | 980 pts | top 1%');
  });
  it('never names the exam it is modelled on', () => {
    const all = [shareText('2026-12-03', H, 5, 1, 50, 'ja'), shareText('2026-12-03', H, 5, 1, 50, 'en'), JSON.stringify(LINES), JSON.stringify(MISS)].join();
    expect(all).not.toMatch(/漢検|漢字検定|kanken|kentei/i);
  });
});

describe('Sensei lines', () => {
  it('has a bilingual line for every step and a miss line for every form', () => {
    expect(LINES).toHaveLength(20);
    for (const l of [...LINES, ...Object.values(MISS)]) { expect(l.ja.length).toBeGreaterThan(0); expect(l.en.length).toBeGreaterThan(0); }
    expect(Object.keys(MISS).sort()).toEqual(['angry', 'ascended', 'kind', 'scary', 'smug', 'void']);
    expect(line(3, true)).toBe(LINES[3]);
    expect(line(3, false)).toBe(MISS.kind);
  });
});
