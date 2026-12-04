import { describe, it, expect } from 'vitest';
import { parseLine, kanaDecoys, hubDecoys, fillDecoys, radicalDecoys, lookalikes, kakiKanji } from '../tools/compile-bank';

describe('compile-bank', () => {
  it('parses each line type', () => {
    expect(parseLine('Y 相殺 そうさい')).toEqual({ type: 'yomi', prompt: '相殺', answer: 'そうさい' });
        expect(parseLine('H 理□ □決 分□ 見□ = 解')).toEqual({ type: 'hub', prompt: '', hub: ['理□', '□決', '分□', '見□'], answer: '解' });
    expect(parseLine('B 彼の言い分は【詭弁】に過ぎない。 きべん')).toEqual({ type: 'bunyomi', prompt: '彼の言い分は詭弁に過ぎない。', target: [6, 8], answer: 'きべん' });
  });
  it('makes near-miss kana decoys that never spell another reading', () => {
    expect(['いえ', 'あおい', 'ういうい', 'えいゆう'].flatMap((w) => kanaDecoys(w, new Set([w]), 'seed')).filter((c) => 'ぁぃぅぇぉゎ'.includes(c))).toEqual([]);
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
  it('parses an exploded word: its pieces and its reading', () => {
    expect(parseLine('X 同盟 = 冂 一 口 | 日 月 皿 / どうめい')).toEqual({ type: 'explode', prompt: '同盟', parts: ['冂', '一', '口', '日', '月', '皿'], split: 3, answer: 'どうめい' });
    expect(parseLine('X 時計 = 日 寺 | 言 十 / とけい|どけい')).toMatchObject({ split: 2, answer: 'とけい', answers: ['とけい', 'どけい'] });
  });
});

describe('compile-bank: decoys for picked kanji', () => {
  const comps = new Map<string, Set<string>>([
    ['海', new Set(['氵', '毋', '母', '乞'])], ['梅', new Set(['木', '毋', '母', '乞'])], ['毎', new Set(['毋', '母', '乞'])],
    ['洗', new Set(['氵', '先'])], ['先', new Set(['先'])], ['樹', new Set(['木', '士', '口', '寸', '豆'])],
    ['村', new Set(['木', '寸'])], ['械', new Set(['木', '戈'])], ['鼓', new Set(['士', '豆', '支'])], ['林', new Set(['木'])],
    ['対', new Set(['寸', '文'])], ['吉', new Set(['士', '口'])], ['樺', new Set(['木', '士', '口', '寸', '豆', '十'])],
  ]);
  it('fills the box with homophones that make no word', () => {
    const info = new Map([['遇', ['ぐう']], ['偶', ['ぐう']], ['宮', ['きゅう', 'ぐう']], ['隅', ['ぐう']], ['愚', ['ぐ']], ['具', ['ぐ']], ['空', ['くう']], ['山', ['さん']], ['川', ['せん']], ['花', ['か']], ['雪', ['せつ']], ['雨', ['う']]]);
    const d = fillDecoys('待□', '遇', info, (w) => w === '待遇' || w === '待宮', 'seed');
    expect(d).toHaveLength(7);
    expect(d).not.toContain('宮');
    expect(d.slice(0, 2).sort()).toEqual(['偶', '隅']);
  });
  it('offers radicals that complete no other kanji with the parts', () => {
    const d = radicalDecoys(['毎', '先'], '氵', comps, 'seed');
    expect(d).toHaveLength(7);
    expect(d).not.toContain('木');
    expect(d).not.toContain('氵');
  });
  it('ranks lookalikes by shared pieces', () => {
    expect(lookalikes('樹', comps, (k) => k !== '樺').slice(0, 2).sort()).toEqual(['吉', '村']);
    expect(lookalikes('樹', comps, () => true)[0]).toBe('樺');
  });
  it('grows the fill decoys with lookalikes after the homophones', () => {
    const info = new Map([['遇', ['ぐう']], ['偶', ['ぐう']], ['隅', ['ぐう']], ['愚', ['ぐ']], ['空', ['くう']], ['山', ['さん']], ['川', ['せん']], ['花', ['か']], ['雪', ['せつ']], ['雨', ['う']], ['禺', ['ぐ']], ['寓', ['ぐう']], ['遭', ['そう']], ['過', ['か']]]);
    const look = new Map<string, Set<string>>([['遇', new Set(['辶', '禺'])], ['寓', new Set(['宀', '禺'])], ['遭', new Set(['辶', '曲', '日'])], ['過', new Set(['辶', '咼'])], ['禺', new Set(['禺'])]]);
    const d = fillDecoys('待□', '遇', info, (w) => w === '待遇', 'seed', 10, look);
    expect(d).toHaveLength(10);
    expect(new Set(d).size).toBe(10);
    expect(d.slice(0, 3).sort()).toEqual(['偶', '寓', '隅']);
    expect(d.slice(3, 6)).toEqual(expect.arrayContaining(['禺']));
  });
});

describe('compile-bank: build-the-word kanji', () => {
  const readings = new Map<string, Set<string>>([['躊躇', new Set(['ちゅうちょ'])], ['柱著', new Set(['ちゅうちょ'])], ['注緒', new Set(['ちゅうお'])]]);
  const onyomi = new Map([['躊', ['ちゅう']], ['躇', ['ちょ']], ['柱', ['ちゅう']], ['注', ['ちゅう']], ['駐', ['ちゅう']], ['著', ['ちょ']], ['緒', ['しょ', 'ちょ']], ['貯', ['ちょ']],
    ['猪', ['ちょ']], ['鋳', ['ちゅう']], ['籌', ['ちゅう']], ['抽', ['ちゅう']], ['昼', ['ちゅう']], ['宙', ['ちゅう']], ['忠', ['ちゅう']], ['仲', ['ちゅう']], ['沖', ['ちゅう']]]);
  const comps = new Map<string, Set<string>>([['躊', new Set(['足', '寿'])], ['躇', new Set(['足', '者', '艹'])], ['踏', new Set(['足', '水', '日'])], ['著', new Set(['艹', '者'])], ['緒', new Set(['糸', '者'])]]);
  const k = kakiKanji('躊躇', 'ちゅうちょ', ['躊著', '籌躇', '躊緒', '鋳躇'], onyomi, comps, readings, 'seed', 12);
  it('makes 12 distinct decoy kanji, none from the answer', () => {
    expect(k).toHaveLength(12);
    expect(new Set(k).size).toBe(12);
    expect(k).not.toContain('躊');
    expect(k).not.toContain('躇');
  });
  it('puts the hand-written traps first', () => expect(k.slice(0, 4).sort()).toEqual(['著', '籌', '緒', '鋳'].sort()));
  it('never lets another pair of tiles spell the reading', () => {
    expect(k.includes('柱') && k.includes('著')).toBe(false);
  });
});

describe('compile-bank: okurigana, 四字熟語, slice sides', () => {
  it('splits a kun reading into the asked stem and the given okurigana', () => {
    expect(parseLine('Y 慮る おもんばか+る|おもんぱか+る')).toMatchObject({ type: 'yomi', prompt: '慮る', answer: 'おもんばか', answers: ['おもんばか', 'おもんぱか'], okuri: 'る' });
    expect(parseLine('B 彼を【唆し】た。 そそのか+し')).toMatchObject({ type: 'bunyomi', target: [2, 4], answer: 'そそのか', okuri: 'し' });
  });
  it('parses trap kana, misreadings and fixed slice sides', () => {
    expect(parseLine('Y 一段落 いちだんらく ~ひと !ひとだんらく')).toMatchObject({ hint: ['ひ', 'と'], wrong: ['ひとだんらく'] });
    expect(parseLine('S 間遠 まどお @top,left')).toMatchObject({ type: 'slice', sides: ['top', 'left'] });
  });
  it('parses a 四字熟語 with its blanks and decoys', () => {
    expect(parseLine('J 匍匐前進 ほふくぜんしん 0,1 葡 萄 蔔')).toMatchObject({ type: 'yoji', prompt: '匍匐前進', reading: 'ほふくぜんしん', blanks: [0, 1], answer: '匍匐', kanji: ['葡', '萄', '蔔'] });
  });
  it('puts hand-picked trap kana first among the tile decoys', () => {
    expect(kanaDecoys('いちだんらく', new Set(['いちだんらく', 'ひとだんらく']), 's', ['ひ', 'と']).slice(0, 2)).toEqual(['ひ', 'と']);
  });
});
