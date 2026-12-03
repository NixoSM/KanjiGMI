import { describe, it, expect } from 'vitest';
import { checkItem, checkBank, type CheckCtx } from '../tools/check-bank';
import type { Item } from '../shared/types';

const readings = new Map<string, Set<string>>([
  ['詭弁', new Set(['きべん'])], ['機弁', new Set(['きべん'])], ['此処', new Set(['ここ'])],
  ['理解', new Set(['りかい'])], ['解決', new Set(['かいけつ'])], ['分解', new Set(['ぶんかい'])], ['見解', new Set(['けんかい'])],
  ['理論', new Set(['りろん'])], ['論決', new Set(['ろんけつ'])],
  ['人気', new Set(['にんき', 'ひとけ'])],
]);
const ctx: CheckCtx = { readings, level: () => 3, hasGlyph: () => true };
const yomi = (over: Partial<Item> = {}): Item => ({ id: 'b3-001', band: 3, type: 'yomi', prompt: '詭弁', answer: 'きべん', decoys: ['ぎ', 'へ', 'ぺ', 'い', 'ぶ', 'び', 'け'], ...over });

describe('checkItem', () => {
  it('accepts a good reading item', () => expect(checkItem(yomi(), ctx)).toEqual([]));
  it('flags a wrong reading', () => expect(checkItem(yomi({ answer: 'きへん' }), ctx).join()).toMatch(/reading/));
  it('flags too few kana decoys', () => expect(checkItem(yomi({ decoys: ['ぎ'] }), ctx).join()).toMatch(/decoys/));
  it('flags tiles that also spell another valid reading', () => {
    const it2 = yomi({ prompt: '人気', answer: 'にんき', decoys: ['ひ', 'と', 'け', 'ち', 'あ', 'さ', 'た'] });
    expect(checkItem(it2, ctx).join()).toMatch(/also spell/);
  });
  it('allows repeated kana in a reading', () => {
    expect(checkItem(yomi({ id: 'b3-002', prompt: '此処', answer: 'ここ', decoys: ['ご', 'そ', 'こ', 'け', 'か', 'き', 'く', 'が'] }), ctx)).toEqual([]);
  });
  it('flags a writing decoy that is also a valid spelling', () => {
    const k: Item = { id: 'b3-003', band: 3, type: 'kaki', prompt: 'きべん', answer: '詭弁', decoys: ['機弁', '危弁', '詭便'] };
    expect(checkItem(k, ctx).join()).toMatch(/decoy .*valid/);
  });
  it('flags a hub decoy that completes two compounds', () => {
    const h: Item = { id: 'b3-004', band: 3, type: 'hub', prompt: '', hub: ['理□', '□決', '分□', '見□'], answer: '解', decoys: ['論', '朝', '海', '空', '山', '川', '花'] };
    expect(checkItem(h, ctx).join()).toMatch(/decoy 論/);
  });
  it('accepts a sentence item with an in-range target', () => {
    const b: Item = { id: 'b3-005', band: 3, type: 'bunyomi', prompt: '彼の言い分は詭弁に過ぎない。', target: [6, 8], answer: 'きべん', decoys: ['ぎ', 'へ', 'ぺ', 'い', 'ぶ', 'び', 'け'] };
    expect(checkItem(b, ctx)).toEqual([]);
  });
  it('flags a hardest kanji above the band', () => {
    expect(checkItem(yomi(), { ...ctx, level: () => 7 }).join()).toMatch(/level/);
  });
});

describe('checkBank', () => {
  it('flags duplicate ids and a band mismatch', () => {
    const r = checkBank({ 3: [yomi(), yomi()], 4: [yomi({ id: 'b4-001' })] }, ctx);
    expect(r.errors.join()).toMatch(/duplicate id b3-001/);
    expect(r.errors.join()).toMatch(/band/);
  });
});
