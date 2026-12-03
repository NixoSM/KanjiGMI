/** Matching: pick a word and a reading (either order) to draw a chalk line between them. */
export class MatchInput {
  private lines: [string, string][] = [];
  private hold?: string;
  constructor(readonly left: string[], readonly right: string[]) {}

  pick(id: string) {
    const isL = this.left.includes(id), isR = this.right.includes(id);
    if (!isL && !isR) return;
    const h = this.hold;
    if (!h || this.left.includes(h) === isL) { this.hold = id; return; }
    const [l, r] = isL ? [id, h] : [h, id];
    this.lines = this.lines.filter(([a, b]) => a !== l && b !== r);
    this.lines.push([l, r]);
    this.hold = undefined;
  }
  held() { return this.hold; }
  pairs(): [string, string][] { return this.lines.map((p) => [...p] as [string, string]); }
  canSubmit() { return this.lines.length === this.left.length; }
  /** Erase: drop the dot in hand, else the last line. */
  undo() { if (this.hold) this.hold = undefined; else this.lines.pop(); }
  clear() { this.lines = []; this.hold = undefined; }
}
