import { toKana } from '../../shared/romaji';
import { modifyLast, MODIFIERS } from './kanakb';

export interface TypedState { raw: string; kana: string; rest: string }

/**
 * Typing without a text field: keys are read from the window and drawn on a canvas, so the
 * page never holds an editable element a phone or IME could offer kanji suggestions for.
 */
export class TypedInput {
  private raw = '';
  /** an IME is on: keys arrive as compositions, so ask the player to switch it off */
  imeHint = false;
  private onKey = (e: KeyboardEvent) => this.key(e);
  private onComp = () => { this.imeHint = true; this.emit(); };

  constructor(private onChange: (s: TypedState) => void, private onSubmit: () => void, private max = 40) {}

  attach() {
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('compositionstart', this.onComp);
  }
  detach() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('compositionstart', this.onComp);
  }

  private key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const k = e.key;
    if (k === 'Enter' || k === 'Backspace' || /^[a-zA-Z'-]$/.test(k)) {
      e.preventDefault();
      this.press(k);
    }
  }

  /** One key from the hardware keyboard or the kana keyboard. */
  press(k: string) {
    if (k === 'Enter' || k === 'こたえる') { this.onSubmit(); return; }
    this.imeHint = false;
    if (k === 'Backspace' || k === '⌫') this.raw = [...this.raw].slice(0, -1).join('');
    else if (MODIFIERS.includes(k)) {
      const { kana, rest } = toKana(this.raw, false);
      if (!rest) this.raw = modifyLast(kana, k);
    } else if (this.raw.length < this.max) this.raw += k.toLowerCase();
    this.emit();
  }

  private emit() {
    const { kana, rest } = toKana(this.raw, false);
    this.onChange({ raw: this.raw, kana, rest });
  }

  value() { return this.raw; }
  clear() { this.raw = ''; this.imeHint = false; this.emit(); }
}
