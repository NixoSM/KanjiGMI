import { describe, it, expect } from 'vitest';
import { parseLine, kanaDecoys, hubDecoys } from '../tools/compile-bank';

describe('compile-bank', () => {
  it('parses each line type', () => {
    expect(parseLine('Y 相殺 そうさい')).toEqual({ type: 'yomi', prompt: '相殺', answer: 'そうさい' });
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

describe('compile-bank: new tags', () => {
  it('parses alternatives on a reading', () => {
    expect(parseLine('Y 日本 にほん|にっぽん')).toEqual({ type: 'yomi', prompt: '日本', answer: 'にほん', answers: ['にほん', 'にっぽん'] });
  });
  it('parses a sliced word', () => {
    expect(parseLine('S 奔放 ほんぽう')).toEqual({ type: 'slice', prompt: '奔放', answer: 'ほんぽう' });
  });
  it('parses a matching set', () => {
    expect(parseLine('M 晦 つごもり 朔 ついたち 十六夜 いざよい')).toEqual({ type: 'match', prompt: '', answer: '', pairs: [['晦', 'つごもり'], ['朔', 'ついたち'], ['十六夜', 'いざよい']] });
  });
  it('parses a writing item with context', () => {
    expect(parseLine('K あいさつ ―を交わす 挨拶 愛殺 哀察 相札 合刷')).toEqual({ type: 'kaki', prompt: 'あいさつ', context: '―を交わす', answer: '挨拶', decoys: ['愛殺', '哀察', '相札', '合刷'] });
  });
  it('parses a fill-the-box item', () => {
    expect(parseLine('F 待□ たいぐう 遇 偶 隅 寓 宮 愚 遭 禺')).toEqual({ type: 'fill', prompt: '待□', reading: 'たいぐう', answer: '遇', decoys: ['偶', '隅', '寓', '宮', '愚', '遭', '禺'] });
  });
  it('parses an 8-arm hub with optional decoys', () => {
    expect(parseLine('H 質□ □力 計□ 減□ 重□ 器□ 小□ 音□ = 量')).toEqual({ type: 'hub', prompt: '', hub: ['質□', '□力', '計□', '減□', '重□', '器□', '小□', '音□'], answer: '量' });
    expect(parseLine('H 理□ □決 分□ 見□ = 解 / 論 朝 海 空 山 川 花').decoys).toEqual(['論', '朝', '海', '空', '山', '川', '花']);
  });
  it('parses a shared-radical item', () => {
    expect(parseLine('R left 海:毎 洗:先 汁:十 泡:包 = 氵 / 亻 扌 木 冫 礻 糸 言')).toEqual({ type: 'radical', prompt: '', slot: 'left', wholes: ['海', '洗', '汁', '泡'], parts: ['毎', '先', '十', '包'], answer: '氵', decoys: ['亻', '扌', '木', '冫', '礻', '糸', '言'] });
  });
  it('parses an exploded kanji', () => {
    expect(parseLine('X 樹 = 木 士 口 寸 / 欄 横 権 稽 撤 楯 檀')).toEqual({ type: 'explode', prompt: '', answer: '樹', parts: ['木', '士', '口', '寸'], decoys: ['欄', '横', '権', '稽', '撤', '楯', '檀'] });
  });
});
