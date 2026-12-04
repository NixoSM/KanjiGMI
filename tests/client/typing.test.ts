// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { NativeInput, normalizeTyped, type TypedState } from '../../client/src/typing';

describe('normalizeTyped', () => {
  it('turns romaji into kana, keeping an unfinished tail', () => {
    expect(normalizeTyped('chuucho')).toEqual({ kana: 'ちゅうちょ', rest: '', bad: false });
    expect(normalizeTyped('ちゅうch')).toEqual({ kana: 'ちゅう', rest: 'ch', bad: false });
  });
  it('folds katakana, full-width letters and spaces', () => {
    expect(normalizeTyped('チュウチョ')).toMatchObject({ kana: 'ちゅうちょ', bad: false });
    expect(normalizeTyped('ｃｈｕ')).toMatchObject({ kana: 'ちゅ', bad: false });
    expect(normalizeTyped('ちゅう ちょ')).toMatchObject({ kana: 'ちゅうちょ', bad: false });
  });
  it('flags kanji or symbols the keyboard committed', () => {
    expect(normalizeTyped('躊躇').bad).toBe(true);
    expect(normalizeTyped('ちゅう躇').bad).toBe(true);
    expect(normalizeTyped('ka?').bad).toBe(true);
  });
});

describe('NativeInput', () => {
  let el: HTMLInputElement, last: TypedState, submitted: number, t: NativeInput;
  beforeEach(() => {
    document.body.innerHTML = '<input id="a">';
    el = document.querySelector('#a')!;
    submitted = 0;
    t = new NativeInput(el, (s) => { last = s; }, () => { submitted++; });
    t.attach();
  });
  const type = (v: string) => { el.value = v; el.dispatchEvent(new Event('input')); };

  it('is a real text box the phone keyboard can type into, with no autocorrect', () => {
    expect(el.getAttribute('autocomplete')).toBe('off');
    expect(el.getAttribute('autocorrect')).toBe('off');
    expect(el.getAttribute('autocapitalize')).toBe('off');
    expect(el.getAttribute('spellcheck')).toBe('false');
    expect(el.getAttribute('enterkeyhint')).toBe('done');
  });
  it('writes kana into the box as romaji completes', () => {
    type('kan');
    expect(el.value).toBe('かn');
    type('かnji');
    expect(el.value).toBe('かんじ');
    expect(last).toMatchObject({ kana: 'かんじ', rest: '', bad: false });
    expect(t.value()).toBe('かんじ');
  });
  it('leaves the box alone while the keyboard is composing', () => {
    el.dispatchEvent(new Event('compositionstart'));
    type('ちゅう');
    expect(el.value).toBe('ちゅう');
    type('中');
    expect(el.value).toBe('中');
    el.dispatchEvent(new Event('compositionend'));
    expect(last.bad).toBe(true);
  });
  it('submits on Enter, but not mid-composition or when the box holds kanji', () => {
    type('ka');
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(submitted).toBe(1);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    expect(submitted).toBe(1);
    type('火');
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(submitted).toBe(1);
  });
  it('erases the last character and clears', () => {
    type('かんじ');
    t.erase();
    expect(el.value).toBe('かん');
    t.clear();
    expect(el.value).toBe('');
  });
  it('stops listening when detached', () => {
    t.detach();
    type('ka');
    expect(el.value).toBe('ka');
  });
});
