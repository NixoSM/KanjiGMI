import { describe, it, expect, beforeAll } from 'vitest';
import atlas from '../../worker/src/atlas.json';
import { setAtlas, makeRng } from '../../worker/src/glyphs';
import { makeState, render, isCorrect, answerGlyphs, figureGlyphs } from '../../worker/src/view';
import { toKana, toRomaji } from '../../shared/romaji';
import type { Item } from '../../shared/types';

beforeAll(() => setAtlas(atlas as Record<string, string>));

const KANA = ['そ', 'あ', 'か', 'ま', 'さ', 'た', 'な', 'は', 'や', 'ら', 'わ', 'け', 'せ'];
const yomi: Item = { id: 'y', band: 5, type: 'yomi', prompt: '心', answer: 'こころ', decoys: KANA };
const onna: Item = { id: 'o', band: 5, type: 'yomi', prompt: '女', answer: 'おんな', decoys: KANA };
const kaki: Item = { id: 'k', band: 5, type: 'kaki', prompt: 'こころ', context: '―をこめる', answer: '心', decoys: ['子', '太', '山', '木'], kanji: [...'子太山木林空海女目口手足森'] };
const hub8: Item = { id: 'h', band: 6, type: 'hub', prompt: '', hub: ['□林', '□空', '海□', '木□', '□山', '□子', '□太', '□木'], answer: '森', decoys: ['子', '太', '山', '木', '林', '空', '海'] };
const match: Item = { id: 'm', band: 2, type: 'match', prompt: '', answer: '', pairs: [['森', 'もり'], ['林', 'はやし'], ['空', 'そら']], decoys: [] };
const slice: Item = { id: 's', band: 6, type: 'slice', prompt: '森林', answer: 'しんりん', decoys: KANA };
const fill: Item = { id: 'f', band: 3, type: 'fill', prompt: '森□', reading: 'しんりん', answer: '林', decoys: ['子', '太', '山', '木', '空', '海', '女'] };
const radical: Item = { id: 'r', band: 4, type: 'radical', prompt: '', slot: 'left', wholes: ['林', '林', '林', '林'], parts: ['木', '子', '太', '山'], answer: '木', decoys: ['子', '太', '山', '空', '海', '女', '心'] };
const explode: Item = { id: 'x', band: 4, type: 'explode', prompt: '森林', answer: 'しんりん', parts: ['木', '木', '木', '木', '木'], split: 3, decoys: KANA };
const yoji: Item = { id: 'j', band: 5, type: 'yoji', prompt: '森林木空', reading: 'しんりんきくう', blanks: [0, 1], answer: '森林', decoys: [], kanji: [...'子太山海女目口手足'] };
const yoji4: Item = { ...yoji, id: 'j4', blanks: [0, 1, 2, 3], answer: '森林木空' };
const kun: Item = { id: 'u', band: 6, type: 'yomi', prompt: '心る', answer: 'こころ', okuri: 'る', decoys: KANA };
const kunSlice: Item = { id: 'us', band: 6, type: 'slice', prompt: '森る', answer: 'しん', okuri: 'る', sides: ['top', 'top'], decoys: KANA };
const ALL = [yomi, kaki, hub8, match, slice, fill, radical, explode, yoji];

const view = (it: Item, index: number) => { const st = makeState(it, index, makeRng(7)); return { st, v: render(it, index, st, 1000) }; };
const readable = /[぀-ヿ㐀-鿿]/;

describe('the input ramp', () => {
  it('grows the kana pool until typing starts at index 9', () => {
    expect(view(yomi, 0).v).toMatchObject({ input: 'tiles', answerLen: 3 });
    expect(view(yomi, 0).v.tiles).toHaveLength(5);
    expect(view(yomi, 4).v.tiles).toHaveLength(7);
    expect(view(yomi, 8).v.tiles).toHaveLength(10);
    const typed = view(yomi, 9).v;
    expect(typed.input).toBe('typed');
    expect(typed.tiles).toBeUndefined();
    expect(typed.answerLen).toBe(3);
  });
  it('shows ramp-sized picks for kanji answers', () => {
    expect(view(kaki, 0).v).toMatchObject({ input: 'tiles', answerLen: 1 });
    expect(view(kaki, 0).v.choices).toBeUndefined();
    expect(view(kaki, 0).v.tiles).toHaveLength(12);
    expect(view(kaki, 9).v.tiles).toHaveLength(14);
    const longHub = { ...hub8, decoys: [...'子太山木林空海女目口手足心花人'] };
    expect(view(longHub, 0).v.choices).toHaveLength(9);
    expect(view(longHub, 9).v.choices).toHaveLength(12);
    expect(view(longHub, 13).v.choices).toHaveLength(16);
    expect(view(hub8, 13).v.choices).toHaveLength(8);
    expect(view(hub8, 9).v.layout).toBe('hub8');
  });
  it('still renders and checks a question in flight from before the change', () => {
    const old = { seed: 7, choices: [3, 0, 1, 2] };
    const v = render(kaki, 2, old, 1000);
    expect(v.input).toBe('choices');
    expect(v.choices).toHaveLength(4);
    expect(isCorrect(kaki, old, { choice: 'c1' })).toBe(true);
    expect(isCorrect(kaki, old, { choice: 'c0' })).toBe(false);
  });
});

describe('typed answers', () => {
  const st = makeState(onna, 9, makeRng(1));
  it('accepts IME-equivalent romaji only', () => {
    expect(isCorrect(onna, st, { typed: 'onnna' })).toBe(true);
    expect(isCorrect(onna, st, { typed: 'onna' })).toBe(false);
    expect(isCorrect(onna, st, { typed: 'onnn' })).toBe(false);
  });
  it('accepts any listed reading', () => {
    const alt: Item = { ...onna, answer: 'にほん', answers: ['にほん', 'にっぽん'] };
    expect(isCorrect(alt, makeState(alt, 9, makeRng(1)), { typed: 'nippon' })).toBe(true);
  });
  it('round-trips kana through the e2e romaji helper', () => {
    for (const k of ['こころ', 'おんな', 'きって', 'しんりん', 'きゅうけい', 'らーめん']) expect(toKana(toRomaji(k), true)).toEqual({ kana: k, rest: '' });
  });
});

describe('matching', () => {
  const st = makeState(match, 2, makeRng(3));
  const right = st.match!.map((r, i) => [`l${i}`, `r${st.match!.indexOf(i)}`]) as [string, string][];
  it('is right only with all three pairs', () => {
    const pairs: [string, string][] = [0, 1, 2].map((i) => [`l${i}`, `r${st.match!.indexOf(i)}`]);
    expect(isCorrect(match, st, { pairs })).toBe(true);
    const swapped: [string, string][] = [pairs[0], [pairs[1][0], pairs[2][1]], [pairs[2][0], pairs[1][1]]];
    expect(isCorrect(match, st, { pairs: swapped })).toBe(false);
    expect(right).toHaveLength(3);
  });
  it('reveals the real kanji behind a radical, half-erased or exploded puzzle, and nothing for the rest', () => {
    expect(figureGlyphs(radical, 1)).toHaveLength(4);
    expect(figureGlyphs(slice, 1)).toHaveLength(2);
    expect(figureGlyphs(explode, 1)).toHaveLength(2);
    expect(figureGlyphs(yomi, 1)).toBeUndefined();
  });
  it('keeps the kana count secret on the hardest typed questions (bands 7 and 8)', () => {
    expect(view({ ...yomi, band: 6 }, 12).v.answerLen).toBe(3);
    expect(view({ ...yomi, band: 7 }, 14).v.answerLen).toBeUndefined();
    expect(view({ ...slice, band: 8 }, 18).v.answerLen).toBeUndefined();
    expect(view({ ...yomi, band: 7 }, 5).v.answerLen).toBe(3); // tiles still need the count
  });
  it('reveals each word followed by its reading', () => {
    expect(answerGlyphs(match, 1)).toHaveLength('森もり・林はやし・空そら'.length);
  });
});

describe('layouts', () => {
  it('wipes half of every kanji in a sliced word, the same half for every player', () => {
    const v = view(slice, 3).v;
    expect(v.layout).toBe('slice');
    expect(v.slices).toHaveLength(2);
    const sides = v.slices!.map((s) => s.side);
    expect(new Set(sides).size).toBe(2);
    for (const s of v.slices!) {
      expect(['top', 'bottom', 'left', 'right']).toContain(s.side);
      expect(s.keep).toBeGreaterThan(10);
      expect(s.keep).toBeLessThan(22);
      // no bit survives in the wiped part (keep is in layout units: 2 bits each)
      const b = Uint8Array.from(atob(s.g), (c) => c.charCodeAt(0));
      const on = (r: number, c: number) => (b[r * 8 + (c >> 3)] >> (7 - (c & 7))) & 1;
      const k = s.keep * 2;
      let wiped = 0;
      for (let r = 0; r < 64; r++) for (let c = 0; c < 64; c++) {
        const gone = s.side === 'top' ? r >= k : s.side === 'bottom' ? r < 64 - k : s.side === 'left' ? c >= k : c < 64 - k;
        if (gone) wiped += on(r, c);
      }
      expect(wiped).toBe(0);
    }
    const other = render(slice, 3, makeState(slice, 3, makeRng(99)), 1000);
    expect(other.slices!.map((s) => s.side)).toEqual(sides);
  });
  it('asks for the reading of an exploded word, with its pieces apart on the field', () => {
    const early = view(explode, 3).v, late = view(explode, 12).v;
    expect(early).toMatchObject({ layout: 'explode', input: 'tiles', answerLen: 4 });
    expect(late).toMatchObject({ layout: 'explode', input: 'typed' });
    expect(early.choices).toBeUndefined();
    const p = early.pieces!;
    expect(p).toHaveLength(5);
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const a = p[i], b = p[j];
      expect(a.x + 32 <= b.x || b.x + 32 <= a.x || a.y + 32 <= b.y || b.y + 32 <= a.y).toBe(true);
    }
    // each kanji's pieces stay together: the first kanji's group sits wholly left of the second's, with a gap
    const right0 = Math.max(...p.slice(0, 3).map((q) => q.x + 32)), left1 = Math.min(...p.slice(3).map((q) => q.x));
    expect(left1 - right0).toBeGreaterThanOrEqual(16);
  });
  it('gives each format its layout and never sends characters', () => {
    const want = { yomi: 'line', kaki: 'line', hub: 'hub8', match: 'match', slice: 'slice', fill: 'fill', radical: 'radical', explode: 'explode', yoji: 'yoji' } as const;
    for (const it of ALL) {
      const v = view(it, 3).v;
      expect(v.layout).toBe(want[it.type as keyof typeof want]);
      expect(JSON.stringify(v)).not.toMatch(readable);
    }
    expect(view(radical, 3).v.parts).toHaveLength(4);
    expect(view(match, 3).v.pairs!.left).toHaveLength(3);
    expect(view(fill, 3).v.readingLine).toHaveLength(4);
    expect(view(kaki, 3).v.contextLine).toHaveLength(5);
  });
});

describe('四字熟語', () => {
  it('shows the given characters, a box per blank, and kanji tiles; the reading only when all four are blank', () => {
    const { v } = view(yoji, 9);
    expect(v).toMatchObject({ type: 'yoji', layout: 'yoji', input: 'tiles', answerLen: 2, limitSec: 90 });
    expect(v.lines[0].map((g) => g === null)).toEqual([true, true, false, false]);
    expect(v.tiles).toHaveLength(8);
    expect(v.readingLine).toBeUndefined();
    const four = view(yoji4, 15).v;
    expect(four.readingLine).toBeDefined();
    expect(four.tiles).toHaveLength(12);
  });
  it('is right only with the blanks picked in order', () => {
    const st = makeState(yoji, 9, makeRng(3));
    const id = (ch: string) => `t${st.tiles!.indexOf(ch)}`;
    expect(isCorrect(yoji, st, { tiles: [id('森'), id('林')] })).toBe(true);
    expect(isCorrect(yoji, st, { tiles: [id('林'), id('森')] })).toBe(false);
  });
});

describe('okurigana', () => {
  it('sends the given kana for the board and the answer row, and counts only the stem', () => {
    const { v } = view(kun, 9);
    expect(v.okuri?.n).toBe(1);
    expect(v.okuri?.g).toHaveLength(1);
    expect(v.answerLen).toBe(3);
  });
  it('accepts the stem with or without the okurigana', () => {
    const st = makeState(kun, 9, makeRng(1));
    expect(isCorrect(kun, st, { typed: 'kokoro' })).toBe(true);
    expect(isCorrect(kun, st, { typed: 'kokororu' })).toBe(true);
    expect(isCorrect(kun, st, { typed: 'kokorora' })).toBe(false);
  });
  it('asks for the stem on tiles', () => {
    const st = makeState(kun, 2, makeRng(1));
    const free = st.tiles!.map((ch, i) => ({ ch, id: `t${i}` }));
    const ids = [...'こころ'].map((ch) => free.splice(free.findIndex((f) => f.ch === ch), 1)[0].id);
    expect(isCorrect(kun, st, { tiles: ids })).toBe(true);
  });
  it('never erases okurigana on a half-erased word, and keeps the chosen sides', () => {
    const { v } = view(kunSlice, 12);
    expect(v.slices!.map((s) => s.side)).toEqual(['top', 'top']);
    expect(v.slices![1].keep).toBe(32);
    expect(v.slices![0].keep).toBeLessThan(32);
  });
});

describe('tile answers', () => {
  it('accepts tiles spelling any accepted reading of the same length (一段落)', () => {
    const it1: Item = { id: 'd', band: 1, type: 'yomi', prompt: '一段落', answer: 'いちだんらく', answers: ['いちだんらく', 'ひとだんらく'], decoys: ['ひ', 'と', 'た', 'り', ...KANA] };
    const st = makeState(it1, 0, makeRng(3));
    expect(st.tiles).toBeDefined();
    const spell = (w: string) => { const free = st.tiles!.map((ch, i) => ({ ch, id: `t${i}` })); return { tiles: [...w].map((ch) => free.splice(free.findIndex((f) => f.ch === ch), 1)[0].id) }; };
    expect(isCorrect(it1, st, spell('いちだんらく'))).toBe(true);
    expect(isCorrect(it1, st, spell('ひとだんらく'))).toBe(true);
    expect(isCorrect({ ...it1, answers: undefined }, st, spell('ひとだんらく'))).toBe(false);
  });
});
