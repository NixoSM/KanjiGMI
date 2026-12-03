import { describe, it, expect } from 'vitest';
import { parseLine, kanaDecoys, hubDecoys } from '../tools/compile-bank';

describe('compile-bank', () => {
  it('parses each line type', () => {
    expect(parseLine('Y 相殺 そうさい')).toEqual({ type: 'yomi', prompt: '相殺', answer: 'そうさい' });
    expect(parseLine('K きけん 危険 危検 気険 危権')).toEqual({ type: 'kaki', prompt: 'きけん', answer: '危険', decoys: ['危検', '気険', '危権'] });
    expect(parseLine('H 理□ □決 分□ 見□ = 解')).toEqual({ type: 'hub', prompt: '', hub: ['理□', '□決', '分□', '見□'], answer: '解' });
    expect(parseLine('B 彼の言い分は【詭弁】に過ぎない。 きべん')).toEqual({ type: 'bunyomi', prompt: '彼の言い分は詭弁に過ぎない。', target: [6, 8], answer: 'きべん' });
  });
  it('makes near-miss kana decoys that never spell another reading', () => {
    const d = kanaDecoys('にんき', new Set(['にんき', 'ひとけ']), 'seed');
    expect(d.length).toBe(7);
    expect(d).not.toContain('ひ');
    expect(d.some((x) => ['ぎ', 'に', 'ん'].includes(x) || x === 'ぎ')).toBe(true);
  });
  it('picks hub decoys that complete at most one compound', () => {
    const words = new Set(['理解', '解決', '分解', '見解', '理論', '論決']);
    const d = hubDecoys(['理□', '□決', '分□', '見□'], '解', ['論', '朝', '海', '空', '山', '川', '花', '雪', '雨'], (w) => words.has(w), 'seed');
    expect(d.length).toBe(7);
    expect(d).not.toContain('論');
  });
});
