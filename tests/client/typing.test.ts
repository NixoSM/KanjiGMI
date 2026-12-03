// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { TypedInput } from '../../client/src/typing';
import { renderKanaKeyboard, modifyLast } from '../../client/src/kanakb';

type S = { raw: string; kana: string; rest: string };
const key = (k: string, mods: Partial<KeyboardEventInit> = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true, ...mods }));

describe('TypedInput', () => {
  let last: S, submitted: number, t: TypedInput;
  beforeEach(() => {
    submitted = 0;
    t = new TypedInput((s) => { last = s; }, () => { submitted++; });
    t.attach();
  });
  const type = (s: string) => [...s].forEach((c) => key(c));

  it('turns IME-style romaji into kana as you type', () => {
    type('onnna');
    expect(last).toMatchObject({ kana: 'おんな', rest: '' });
    t.detach();
  });
  it('keeps an unfinished tail dimmed', () => {
    type('kanj');
    expect(last).toMatchObject({ kana: 'かん', rest: 'j' });
    t.detach();
  });
  it('erases the last typed letter', () => {
    type('kaa'); key('Backspace');
    expect(last).toMatchObject({ raw: 'ka', kana: 'か' });
    t.detach();
  });
  it('treats Shift as lowercase and ignores Ctrl combos', () => {
    key('A', { shiftKey: true }); key('a', { ctrlKey: true });
    expect(t.value()).toBe('a');
    t.detach();
  });
  it('submits on Enter and swallows keys it handles', () => {
    type('ka');
    const e = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    window.dispatchEvent(e);
    expect(submitted).toBe(1);
    expect(e.defaultPrevented).toBe(true);
    t.detach();
  });
  it('flags an IME left on, then clears the flag on a plain key', () => {
    window.dispatchEvent(new Event('compositionstart'));
    expect(t.imeHint).toBe(true);
    expect(t.value()).toBe('');
    key('k');
    expect(t.imeHint).toBe(false);
    expect(t.value()).toBe('k');
    t.detach();
  });
  it('stops listening when detached', () => {
    t.detach(); key('a');
    expect(t.value()).toBe('');
  });
  it('creates no editable element, so no keyboard can suggest kanji', () => {
    const root = document.createElement('div');
    document.body.append(root);
    renderKanaKeyboard(root, (k) => t.press(k));
    expect(document.querySelectorAll('input,textarea,[contenteditable]')).toHaveLength(0);
    t.detach();
  });
});

describe('the kana keyboard', () => {
  it('adds dakuten, handakuten and small kana to the last kana', () => {
    expect(modifyLast('か', '゛')).toBe('が');
    expect(modifyLast(modifyLast('は', '゛'), '゜')).toBe('ぱ');
    expect(modifyLast('つ', '小')).toBe('っ');
    expect(modifyLast('ゃ', '小')).toBe('や');
    expect(modifyLast('ab', '゛')).toBe('ab');
  });
  it('pushes kana and the modifiers through press', () => {
    const t = new TypedInput(() => {}, () => {});
    const root = document.createElement('div');
    renderKanaKeyboard(root, (k) => t.press(k));
    const tap = (label: string) => [...root.querySelectorAll('button')].find((b) => b.dataset.key === label)!.click();
    tap('か'); tap('゛'); tap('は'); tap('゛'); tap('゜');
    expect(t.value()).toBe('がぱ');
    tap('⌫');
    expect(t.value()).toBe('が');
  });
});

import { paintSheet, PENCIL } from '../../client/src/sheet';
describe('paintSheet', () => {
  it('writes the kana and the dimmed tail with fillText, never into the page', () => {
    const texts: [string, string][] = [];
    const ctx: any = { fillStyle: '', font: '', textBaseline: '', fillRect() {}, measureText: (s: string) => ({ width: s.length * 10 }), fillText(s: string) { texts.push([s, ctx.fillStyle]); } };
    paintSheet({ width: 400, height: 60, getContext: () => ctx } as any, 'かん', 'j', true);
    expect(texts).toEqual([['かん', PENCIL], ['j', expect.not.stringMatching(PENCIL)]]);
  });
});
