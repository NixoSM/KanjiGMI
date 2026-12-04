import { describe, it, expect } from 'vitest';
import { setLang, tr, qLabel, dateLabel, hintFor, playersLabel, T } from '../../client/src/i18n';

describe('one language at a time', () => {
  it('speaks Japanese only when set to Japanese', () => {
    setLang('ja');
    expect(tr(T.answer)).toBe('こたえる');
    expect(qLabel(11)).toBe('第十二問');
    expect(dateLabel('2026-12-03')).toBe('十二月三日（木）');
    expect(hintFor('yomi', 3)).toBe('三文字');
  });
  it('speaks English only when set to English', () => {
    setLang('en');
    expect(tr(T.answer)).toBe('answer');
    expect(qLabel(11)).toBe('Question 12');
    expect(dateLabel('2026-12-03')).toBe('Thu 3 Dec');
    expect(hintFor('yomi', 3)).toBe('three kana');
    // no count on the hardest typed questions
    expect(hintFor('yomi', undefined, true)).toBe(tr(T.typeHint));
    expect(playersLabel(1)).toBe('1 player today');
    expect(playersLabel(3)).toBe('3 players today');
    for (const p of Object.values(T)) expect(p.en).not.toMatch(/·/);
  });
});

describe('untilLabel', () => {
  it('spells out hours and minutes so 4:27 cannot pass for minutes', async () => {
    const { untilLabel } = await import('../../client/src/i18n');
    setLang('en');
    expect(untilLabel((4 * 3600 + 27 * 60 + 5) * 1000)).toBe('4h 27m 05s');
    expect(untilLabel((27 * 60 + 5) * 1000)).toBe('27m 05s');
    setLang('ja');
    expect(untilLabel((4 * 3600 + 27 * 60 + 5) * 1000)).toBe('4時間27分05秒');
    expect(untilLabel(9000)).toBe('09秒');
  });
});
