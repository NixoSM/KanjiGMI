import { test, expect } from 'vitest';
import { toKana, matchesReading } from '../shared/romaji';

const k = (s: string) => toKana(s, true);

test('Nicola examples', () => {
  expect(matchesReading('onnna', ['おんな'])).toBe(true);
  expect(matchesReading('onna', ['おんな'])).toBe(false);
  expect(k('onna').kana).toBe('おんあ');
  expect(matchesReading('cati', ['かち'])).toBe(true);
});

test('n rules', () => {
  expect(k('kanji').kana).toBe('かんじ');
  expect(k('kannji').kana).toBe('かんじ');
  expect(k("kin'yuu").kana).toBe('きんゆう');
  expect(k('kinyuu').kana).toBe('きにゅう');
  expect(k('hon')).toEqual({ kana: 'ほん', rest: '' });
  expect(toKana('hon', false)).toEqual({ kana: 'ほ', rest: 'n' });
});

test('sokuon, digraphs, small kana', () => {
  expect(k('kitte').kana).toBe('きって');
  expect(k('matcha').kana).toBe('まっちゃ');
  expect(k('shisichititsutufuhujizi').kana).toBe('ししちちつつふふじじ');
  expect(k('cacicuceco').kana).toBe('かしくせこ');
  expect(k('xtultuxya').kana).toBe('っっゃ');
  expect(k('wo').kana).toBe('を');
  expect(k('dhi').kana).toBe('でぃ');
  expect(k('fa').kana).toBe('ふぁ');
  expect(k('ra-men').kana).toBe('らーめん');
  expect(k('shinbun').kana).toBe('しんぶん');
  expect(k('kyoukai').kana).toBe('きょうかい');
});

test('input normalisation', () => {
  expect(matchesReading('ONNNA', ['おんな'])).toBe(true);
  expect(matchesReading('オンナ', ['おんな'])).toBe(true);
  expect(matchesReading('おんな', ['おんな'])).toBe(true);
  expect(matchesReading('nihon', ['にほん', 'にっぽん'])).toBe(true);
});

test('leftovers are wrong, never dropped', () => {
  expect(k('kanj')).toEqual({ kana: 'かん', rest: 'j' });
  expect(matchesReading('kanj', ['かんじ'])).toBe(false);
  expect(matchesReading('ka1', ['か'])).toBe(false);
  expect(matchesReading('', ['か'])).toBe(false);
});

test('live display keeps unfinished romaji pending', () => {
  expect(toKana('ky', false)).toEqual({ kana: '', rest: 'ky' });
  expect(toKana('kat', false)).toEqual({ kana: 'か', rest: 't' });
  expect(toKana('katt', false)).toEqual({ kana: 'かっ', rest: 't' });
});
