/** The touch kana keyboard: a 50音 board in chalk, with ゛ ゜ 小 that change the last kana. */

const DAKU: Record<string, string> = {};
const HANDAKU: Record<string, string> = {};
const SMALL: Record<string, string> = {};
const pairs = (from: string, to: string, map: Record<string, string>) => [...from].forEach((c, i) => { map[c] = to[i]; map[to[i]] ??= c; });
pairs('かきくけこさしすせそたちつてとはひふへほう', 'がぎぐげござじずぜぞだぢづでどばびぶべぼゔ', DAKU);
pairs('はひふへほ', 'ぱぴぷぺぽ', HANDAKU);
pairs('あいうえおつやゆよわ', 'ぁぃぅぇぉっゃゅょゎ', SMALL);
// ば ゜ → ぱ, as on a phone's flick keyboard
for (const [b, p] of [['ば', 'ぱ'], ['び', 'ぴ'], ['ぶ', 'ぷ'], ['べ', 'ぺ'], ['ぼ', 'ぽ']]) HANDAKU[b] = p;

/** `text` with its last kana changed by ゛, ゜ or 小; unchanged if that kana has no such form. */
export function modifyLast(text: string, mod: string): string {
  const chars = [...text], last = chars.pop();
  if (!last) return text;
  const map = mod === '゛' ? DAKU : mod === '゜' ? HANDAKU : SMALL;
  return map[last] ? chars.join('') + map[last] : text;
}

export const MODIFIERS = ['゛', '゜', '小'];

/** Columns read right to left, as in a 50音 chart. Empty strings are gaps. */
const ROWS = [
  'わらやまはなたさかあ',
  'をり　みひにちしきい',
  'んるゆむふぬつすくう',
  'ーれ　めへねてせけえ',
  '　ろよもほのとそこお',
];

export function renderKanaKeyboard(root: HTMLElement, press: (key: string) => void): void {
  root.replaceChildren();
  root.classList.add('kanakb');
  const grid = document.createElement('div');
  grid.className = 'kana-grid';
  const add = (parent: HTMLElement, label: string, cls = '') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset.key = label;
    b.tabIndex = -1;
    if (cls) b.className = cls;
    if (label === '　') { b.disabled = true; b.className = 'gap'; }
    b.addEventListener('click', (e) => { e.preventDefault(); if (label !== '　') press(label); });
    parent.append(b);
  };
  for (const row of ROWS) for (const c of row) add(grid, c);
  const side = document.createElement('div');
  side.className = 'kana-side';
  for (const m of MODIFIERS) add(side, m, 'mod');
  add(side, '⌫', 'erase');
  add(side, 'こたえる', 'submit');
  root.append(grid, side);
}
