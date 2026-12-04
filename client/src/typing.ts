import { toKana } from '../../shared/romaji';

export interface TypedState { raw: string; kana: string; rest: string; bad: boolean }

/**
 * What the box holds, as kana: romaji converted the way an IME would, katakana folded to hiragana, full-width
 * letters and spaces cleaned. `rest` is romaji that may still complete; `bad` means something that is not kana
 * or romaji (kanji the keyboard committed, a symbol), which can't be sent.
 */
export function normalizeTyped(raw: string): { kana: string; rest: string; bad: boolean } {
  const s = raw.normalize('NFKC').replace(/\s+/g, '');
  const { kana, rest } = toKana(s, false);
  return { kana, rest, bad: !/^[a-z'-]*$/.test(rest) };
}

/**
 * The answer box: a real text field, so a phone shows its own keyboard and a desktop takes romaji or an IME.
 * The painted answer sheet behind it shows the writing; the field itself is see-through.
 */
export class NativeInput {
  private composing = false;
  private onInput = () => { if (!this.composing) this.tidy(); this.emit(); };
  private onStart = () => { this.composing = true; };
  private onEnd = () => { this.composing = false; this.tidy(); this.emit(); };
  private onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.isComposing || this.composing) return;
    e.preventDefault();
    if (!this.state().bad) this.onSubmit();
  };

  constructor(private el: HTMLInputElement, private onChange: (s: TypedState) => void, private onSubmit: () => void, max = 40) {
    for (const [k, v] of Object.entries({ autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', lang: 'ja', inputmode: 'text' })) el.setAttribute(k, v);
    el.maxLength = max;
  }

  attach() {
    this.el.value = '';
    this.el.addEventListener('input', this.onInput);
    this.el.addEventListener('compositionstart', this.onStart);
    this.el.addEventListener('compositionend', this.onEnd);
    this.el.addEventListener('keydown', this.onKey);
    this.emit();
  }
  detach() {
    this.el.removeEventListener('input', this.onInput);
    this.el.removeEventListener('compositionstart', this.onStart);
    this.el.removeEventListener('compositionend', this.onEnd);
    this.el.removeEventListener('keydown', this.onKey);
    this.composing = false;
  }

  /** Writes finished romaji back into the box as kana, so the box always shows what will be sent. */
  private tidy() {
    const { kana, rest, bad } = normalizeTyped(this.el.value);
    if (bad) return;
    const next = kana + rest;
    if (next !== this.el.value) this.el.value = next;
  }

  private state(): TypedState { return { raw: this.el.value, ...normalizeTyped(this.el.value) }; }
  private emit() { this.onChange(this.state()); }

  /** What to send: the kana and any unfinished romaji (the server decides whether a lone n is ん). */
  value() { const s = this.state(); return s.kana + s.rest; }
  erase() { this.el.value = [...this.el.value].slice(0, -1).join(''); this.emit(); }
  clear() { this.el.value = ''; this.emit(); }
  focus() { this.el.focus({ preventScroll: true }); }
}
