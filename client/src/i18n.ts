import type { Form, QType } from '../../shared/types';

const DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
/** 1–99 in kanji numerals: 12 → 十二. */
export function kanjiNum(n: number): string {
  if (n < 10) return DIGITS[n];
  const t = Math.floor(n / 10), o = n % 10;
  return (t > 1 ? DIGITS[t] : '') + '十' + (o ? DIGITS[o] : '');
}
export const qTitle = (index: number) => `第${kanjiNum(index + 1)}問`;

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
/** 2026-12-03 → 十二月三日（木） */
export function boardDate(day: string): string {
  const d = new Date(day + 'T00:00:00Z');
  return `${kanjiNum(d.getUTCMonth() + 1)}月${kanjiNum(d.getUTCDate())}日（${WEEK[d.getUTCDay()]}）`;
}

export const ASK: Record<QType, { ja: string; en: string }> = {
  yomi: { ja: '読みを書け', en: 'write the reading' },
  bunyomi: { ja: '傍線部の読みを書け', en: 'read the underlined word' },
  kaki: { ja: '漢字を選べ', en: 'choose the kanji' },
  hub: { ja: '□に入る漢字は', en: 'one kanji fits every □' },
};

const COUNT = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const EN_COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const kanaHint = (n: number) => `${COUNT[n] ?? n}文字 · ${EN_COUNT[n] ?? n} kana`;

export const FORM_NAME: Record<Form, { ja: string; en: string }> = {
  kind: { ja: '優しい', en: 'kind' },
  smug: { ja: 'ドヤ顔', en: 'smug' },
  angry: { ja: '激怒', en: 'angry' },
  scary: { ja: '恐怖', en: 'scary' },
  ascended: { ja: '昇天', en: 'ascended' },
  void: { ja: '？？？', en: '???' },
};

export const FORM_COLOR: Record<Form, string> = {
  kind: '#ed8099', smug: '#905ea9', angry: '#e83b3b', scary: '#c7dcd0', ascended: '#fbff86', void: '#e83b3b',
};
