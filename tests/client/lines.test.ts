import { describe, it, expect } from 'vitest';
import { LINES, MISS, CLOSING, INTRO, line, daySeed } from '../../client/src/lines';
import { ASK, FORM_NAME, hintFor, setLang } from '../../client/src/i18n';
import { formOf } from '../../shared/rules';
import type { Form, QType } from '../../shared/types';

const FORMS: Form[] = ['kind', 'smug', 'angry', 'scary', 'ascended', 'void'];
const TYPES: QType[] = ['yomi', 'bunyomi', 'slice', 'match', 'kaki', 'fill', 'hub', 'radical', 'explode', 'yoji'];
const all = [...LINES.flat(), ...Object.values(MISS).flat(), ...Object.values(CLOSING).flat(), INTRO];

describe("Sensei's lines", () => {
  it('has three variants for each of the twenty steps', () => {
    expect(LINES).toHaveLength(20);
    for (const v of LINES) {
      expect(v).toHaveLength(3);
      for (const l of v) { expect(l.ja.length).toBeGreaterThan(0); expect(l.en.length).toBeGreaterThan(0); }
    }
  });
  it('has three misses and three goodbyes per form', () => {
    for (const f of FORMS) { expect(MISS[f]).toHaveLength(3); expect(CLOSING[f]).toHaveLength(3); }
  });
  it('picks the variant from the day seed', () => {
    expect(line(3, true, 4)).toBe(LINES[3][1]);
    expect(line(9, false, 5)).toBe(MISS[formOf(9)][2]);
  });
  it('seeds from the day, steadily', () => {
    expect(daySeed('2026-12-03')).toBe(daySeed('2026-12-03'));
    expect(new Set(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'].map((d) => daySeed(d) % 3)).size).toBeGreaterThan(1);
  });
  it('keeps each language pure', () => {
    for (const l of all) {
      expect(l.ja, l.ja).not.toMatch(/[A-Za-z]/);
      expect(l.en, l.en).not.toMatch(/[぀-ヿ㐀-鿿]/);
    }
  });
  it('never repeats a line', () => {
    const ja = all.map((l) => l.ja).filter((s) => !/^＿+$/.test(s));
    expect(new Set(ja).size).toBe(ja.length);
  });
});

describe('prompts and form names', () => {
  it('asks something for every format, in both languages', () => {
    for (const t of TYPES) { expect(ASK[t].ja).toBeTruthy(); expect(ASK[t].en).toBeTruthy(); }
    setLang('en');
    for (const t of TYPES) expect(hintFor(t, 3, false)).toBeTruthy();
    expect(hintFor('yomi', 3, true)).toMatch(/romaji/);
  });
  it('no longer calls the ascended form "died and went to heaven"', () => {
    expect(FORM_NAME.ascended.ja).not.toBe('昇天');
  });
});
