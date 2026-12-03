import { describe, it, expect, beforeAll } from 'vitest';
import atlas from '../../worker/src/atlas.json';
import { setAtlas, makeRng } from '../../worker/src/glyphs';
import { makeState, render, isCorrect, answerGlyphs } from '../../worker/src/view';
import { toKana, toRomaji } from '../../shared/romaji';
import type { Item } from '../../shared/types';

beforeAll(() => setAtlas(atlas as Record<string, string>));

const KANA = ['そ', 'あ', 'か', 'ま', 'さ', 'た', 'な', 'は', 'や', 'ら', 'わ', 'け', 'せ'];
const yomi: Item = { id: 'y', band: 5, type: 'yomi', prompt: '心', answer: 'こころ', decoys: KANA };
const onna: Item = { id: 'o', band: 5, type: 'yomi', prompt: '女', answer: 'おんな', decoys: KANA };
const kaki: Item = { id: 'k', band: 5, type: 'kaki', prompt: 'こころ', context: '―をこめる', answer: '心', decoys: ['子', '太', '山', '木'] };
const hub8: Item = { id: 'h', band: 6, type: 'hub', prompt: '', hub: ['□林', '□空', '海□', '木□', '□山', '□子', '□太', '□木'], answer: '森', decoys: ['子', '太', '山', '木', '林', '空', '海'] };
const match: Item = { id: 'm', band: 2, type: 'match', prompt: '', answer: '', pairs: [['森', 'もり'], ['林', 'はやし'], ['空', 'そら']], decoys: [] };
const slice: Item = { id: 's', band: 6, type: 'slice', prompt: '森林', answer: 'しんりん', decoys: KANA };
const fill: Item = { id: 'f', band: 3, type: 'fill', prompt: '森□', reading: 'しんりん', answer: '林', decoys: ['子', '太', '山', '木', '空', '海', '女'] };
const radical: Item = { id: 'r', band: 4, type: 'radical', prompt: '', slot: 'left', wholes: ['林', '林', '林', '林'], parts: ['木', '子', '太', '山'], answer: '木', decoys: ['子', '太', '山', '空', '海', '女', '心'] };
const explode: Item = { id: 'x', band: 4, type: 'explode', prompt: '', answer: '森', parts: ['木', '木', '木'], decoys: ['子', '太', '山', '空', '海', '女', '心'] };
const ALL = [yomi, kaki, hub8, match, slice, fill, radical, explode];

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
    expect(view(kaki, 0).v.choices).toHaveLength(4);
    expect(view(kaki, 9).v.choices).toHaveLength(5);
    expect(view(hub8, 0).v.choices).toHaveLength(4);
    expect(view(hub8, 9).v.choices).toHaveLength(8);
    expect(view(hub8, 9).v.layout).toBe('hub8');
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
  it('reveals each word followed by its reading', () => {
    expect(answerGlyphs(match, 1)).toHaveLength('森もり・林はやし・空そら'.length);
  });
});

describe('layouts', () => {
  it('slices every kanji into four offset quarters', () => {
    const v = view(slice, 3).v;
    expect(v.layout).toBe('slice');
    expect(v.slices).toHaveLength(2);
    for (const s of v.slices!) {
      expect(s.off).toHaveLength(4);
      expect(s.off.flat().every((n) => n >= -3 && n <= 3)).toBe(true);
      expect(s.off.flat().some((n) => n !== 0)).toBe(true);
    }
  });
  it('scatters exploded pieces without overlap', () => {
    const p = view(explode, 3).v.pieces!;
    expect(p).toHaveLength(3);
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const a = p[i], b = p[j], sa = 32 * a.s, sb = 32 * b.s;
      expect(a.x + sa <= b.x || b.x + sb <= a.x || a.y + sa <= b.y || b.y + sb <= a.y).toBe(true);
    }
  });
  it('gives each format its layout and never sends characters', () => {
    const want = { yomi: 'line', kaki: 'line', hub: 'hub8', match: 'match', slice: 'slice', fill: 'fill', radical: 'radical', explode: 'explode' } as const;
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
