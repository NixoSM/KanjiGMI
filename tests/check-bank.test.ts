import { describe, it, expect } from 'vitest';
import { checkItem, checkBank, checkPinnedDays, type CheckCtx } from '../tools/check-bank';
import { dayOk, FORMATS } from '../shared/rules';
import type { Item } from '../shared/types';

const readings = new Map<string, Set<string>>([
  ['詭弁', new Set(['きべん'])], ['機弁', new Set(['きべん'])], ['此処', new Set(['ここ'])],
  ['理解', new Set(['りかい'])], ['解決', new Set(['かいけつ'])], ['分解', new Set(['ぶんかい'])], ['見解', new Set(['けんかい'])],
  ['理論', new Set(['りろん'])], ['論決', new Set(['ろんけつ'])],
  ['人気', new Set(['にんき', 'ひとけ'])],
]);
const ctx: CheckCtx = { readings, level: () => 3, hasGlyph: () => true, components: new Map() };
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
  it('allows homophone words as writing decoys', () => {
    const k: Item = { id: 'b3-003', band: 3, type: 'kaki', prompt: 'きべん', context: '―を弄する', answer: '詭弁', decoys: ['機弁', '危弁', '詭便', '奇弁'], kanji: [...'危奇便鬼器紀記帰起軌期季'] };
    expect(checkItem(k, ctx)).toEqual([]);
  });
  it('rejects a writing decoy that is a word with another reading', () => {
    const k: Item = { id: 'b3-003', band: 3, type: 'kaki', prompt: 'きべん', context: '―を弄する', answer: '詭弁', decoys: ['理解', '危弁', '詭便', '奇弁'] };
    expect(checkItem(k, ctx).join()).toMatch(/decoy 理解/);
  });
  it('flags tiles that spell another word with the reading', () => {
    const k: Item = { id: 'b3-003', band: 3, type: 'kaki', prompt: 'きべん', context: '―を弄する', answer: '詭弁', decoys: ['機弁', '危弁', '詭便', '奇弁'], kanji: [...'機奇便鬼器紀記帰起軌期季'] };
    expect(checkItem(k, ctx).join()).toMatch(/also spell 機弁/);
  });
  it('wants 15 decoys on a pick', () => {
    const h: Item = { id: 'b3-004', band: 3, type: 'hub', prompt: '', hub: ['理□', '□決', '分□', '見□'], answer: '解', decoys: ['朝', '海'] };
    expect(checkItem(h, ctx).join()).toMatch(/15 distinct decoys/);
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

describe('checkItem: new formats', () => {
  const r2 = new Map<string, Set<string>>([
    ['晦', new Set(['つごもり'])], ['朔', new Set(['ついたち'])], ['十六夜', new Set(['いざよい'])],
    ['待遇', new Set(['たいぐう'])], ['待偶', new Set(['たいぐう'])],
  ]);
  const comps = new Map<string, Set<string>>([
    ['海', new Set(['氵', '毋', '乙'])], ['毎', new Set(['毋', '乙'])], ['侮', new Set(['亻', '毋', '乙'])],
    ['樹', new Set(['木', '士', '口', '寸'])], ['檀', new Set(['木', '亠', '回', '旦'])], ['澍', new Set(['氵', '木', '士', '口', '寸'])],
  ]);
  const c2: CheckCtx = { readings: r2, level: () => 2, hasGlyph: () => true, components: comps };
  const match = (band: 1 | 5): Item => ({ id: `b${band}-001`, band, type: 'match', prompt: '', answer: '', pairs: [['晦', 'つごもり'], ['朔', 'ついたち'], ['十六夜', 'いざよい']], decoys: [] });
  it('accepts a matching set in band 1', () => expect(checkItem(match(1), c2)).toEqual([]));
  it('rejects a matching set above band 4', () => expect(checkItem(match(5), c2).join()).toMatch(/band/));
  it('rejects a fill decoy that also makes a word', () => {
    const f: Item = { id: 'b3-001', band: 3, type: 'fill', prompt: '待□', reading: 'たいぐう', answer: '遇', decoys: ['偶', '隅', '寓', '宮', '愚', '遭', '禺'] };
    expect(checkItem(f, c2).join()).toMatch(/decoy 偶/);
  });
  it('needs a glyph for each whole kanji of a radical item, since the reveal draws them', () => {
    const r: Item = { id: 'b3-002', band: 3, type: 'radical', prompt: '', slot: 'left', wholes: ['海', '海', '海', '侮'], parts: ['毎', '毎', '毎', '毎'], answer: '氵', decoys: ['扌', '木', '冫', '礻', '糸', '言', '土'] };
    expect(checkItem(r, { ...c2, hasGlyph: (ch) => ch !== '侮' }).join()).toMatch(/no glyph for 侮/);
  });
  it('rejects a radical decoy that forms a kanji with a part', () => {
    const r: Item = { id: 'b3-002', band: 3, type: 'radical', prompt: '', slot: 'left', wholes: ['海', '海', '海', '海'], parts: ['毎', '毎', '毎', '毎'], answer: '氵', decoys: ['亻', '扌', '木', '冫', '礻', '糸', '言'] };
    expect(checkItem(r, c2).join()).toMatch(/decoy 亻/);
  });
  const x = (prompt: string, parts: string[], split = 4): Item => ({ id: 'b3-003', band: 3, type: 'explode', prompt, parts, split, answer: 'じゅもく', decoys: ['あ', 'い', 'う', 'え', 'お', 'か', 'き'] });
  it('accepts an exploded two-kanji word', () => expect(checkItem(x('樹木', ['木', '士', '口', '寸', '木']), { ...c2, readings: new Map([['樹木', new Set(['じゅもく'])]]) })).toEqual([]));
  it('rejects an exploded word that is not two kanji', () => expect(checkItem(x('樹', ['木', '士', '口', '寸']), c2).join()).toMatch(/two kanji/));
  it('rejects an exploded word with too few pieces', () => expect(checkItem(x('樹木', ['樹', '木'], 1), c2).join()).toMatch(/pieces/));
  it('rejects an exploded word whose pieces are not split between its two kanji', () => expect(checkItem(x('樹木', ['木', '士', '口', '寸', '木'], 5), c2).join()).toMatch(/split/));
  it('checks the exploded word\'s reading', () => expect(checkItem(x('樹木', ['木', '士', '口', '寸', '木']), { ...c2, readings: new Map([['樹木', new Set(['きぎ'])]]) }).join()).toMatch(/not a known reading/));
});

describe('checkBank: variety', () => {
  it('rejects a band with fewer than 5 types', () => {
    const ctx2: CheckCtx = { ...ctx, components: new Map() };
    const r = checkBank({ 3: [yomi()] }, ctx2);
    expect(r.errors.join()).toMatch(/types/);
  });
});

describe('checkPinnedDays', () => {
  const order: Item['type'][] = ['fill', 'yomi', 'kaki', 'yoji', 'radical', 'match', 'slice', 'bunyomi', 'hub', 'yoji',
    'bunyomi', 'yomi', 'explode', 'slice', 'yoji', 'yomi', 'slice', 'bunyomi', 'slice', 'yomi'];
  const mk = (types: Item['type'][]) => new Map(types.map((type, i) => [`p${i}`, { id: `p${i}`, band: 1, type, prompt: '', answer: '' } as Item]));
  const ids = order.map((_, i) => `p${i}`);
  it('accepts a day with every format', () => {
    expect(checkPinnedDays({ '2026-12-05': ids }, mk(order), dayOk)).toEqual([]);
  });
  it('names the formats a hand-placed day forgot', () => {
    const noHub = order.map((t) => (t === 'hub' ? 'kaki' : t === 'radical' ? 'fill' : t));
    const errs = checkPinnedDays({ '2026-12-05': ids }, mk(noHub), dayOk);
    expect(errs.join()).toMatch(/missing format\(s\) hub, radical/);
  });
  it('counts the 四字熟語', () => {
    const one = order.map((t, i) => (t === 'yoji' && i !== 3 ? 'kaki' : t));
    expect(checkPinnedDays({ d: ids }, mk(one), dayOk).join()).toMatch(/1 四字熟語/);
  });
  it('lists every QType as a format', () => {
    expect(new Set(FORMATS).size).toBe(10);
  });
});
