import type { InputMode } from '../../shared/types';

/** What the player has picked so far. Tiles fill slots in order; choices hold a single pick. */
export class InputModel {
  private picks: string[] = [];
  constructor(readonly kind: InputMode, readonly ids: string[], readonly answerLen: number) {}

  pick(id: string) {
    if (!this.ids.includes(id)) return;
    if (this.kind === 'choices') { this.picks = [id]; return; }
    if (this.picks.includes(id) || this.picks.length >= this.answerLen) return;
    this.picks.push(id);
  }
  erase() { this.picks.pop(); }
  clear() { this.picks = []; }
  used(id: string) { return this.picks.includes(id); }
  canSubmit() { return this.kind === 'choices' ? this.picks.length === 1 : this.picks.length === this.answerLen; }
  value() { return [...this.picks]; }
  /** Number keys: 1–9 then 0 for the tenth tile. */
  keyToId(key: string): string | undefined {
    if (!/^[0-9]$/.test(key)) return undefined;
    return this.ids[key === '0' ? 9 : Number(key) - 1];
  }
}
