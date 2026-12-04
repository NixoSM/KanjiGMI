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
  slice: { ja: '半分消された言葉を読め', en: 'read the half-erased word' },
  match: { ja: '漢字と読みを線で結べ', en: 'match each word to its reading' },
  kaki: { ja: '正しい漢字を選べ', en: 'pick the right spelling' },
  fill: { ja: '□に入る漢字を選べ', en: 'fill in the box' },
  hub: { ja: '□に共通して入る漢字は', en: 'one kanji fits every box' },
  radical: { ja: '□に共通して入る部首は', en: 'one piece fits every box' },
  explode: { ja: '部品から熟語を組み立てて読め', en: 'rebuild the word, then read it' },
  yoji: { ja: '四字熟語を完成させよ', en: 'complete the four-kanji idiom' },
};

const COUNT = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const EN_COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const kanaHint = (n: number) => `${COUNT[n] ?? n}文字 · ${EN_COUNT[n] ?? n} kana`;

export const FORM_NAME: Record<Form, { ja: string; en: string }> = {
  kind: { ja: 'やさしい', en: 'kind' },
  smug: { ja: 'ドヤ顔', en: 'smug' },
  angry: { ja: '激怒', en: 'angry' },
  scary: { ja: '戦慄', en: 'scary' },
  ascended: { ja: '覚醒', en: 'ascended' },
  void: { ja: '？？？', en: '???' },
};

export const FORM_COLOR: Record<Form, string> = {
  kind: '#ed8099', smug: '#905ea9', angry: '#e83b3b', scary: '#c7dcd0', ascended: '#fbff86', void: '#e83b3b',
};

/* ---------------- one language at a time ---------------- */

export type Lang = 'ja' | 'en';
export interface Pair { ja: string; en: string }
const KEY = 'kanji-lang';

function initialLang(): Lang {
  try { const s = localStorage.getItem(KEY); if (s === 'ja' || s === 'en') return s; } catch { /* storage blocked */ }
  return typeof navigator !== 'undefined' && /^ja\b/i.test(navigator.language) ? 'ja' : 'en';
}
let current: Lang = typeof window === 'undefined' ? 'ja' : initialLang();

export const getLang = () => current;
export function setLang(l: Lang) {
  current = l;
  try { localStorage.setItem(KEY, l); } catch { /* storage blocked */ }
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}
export const tr = (p: Pair) => p[current];

/** Question title: 第十二問 / Question 12 */
export const qLabel = (index: number) => (current === 'ja' ? qTitle(index) : `Question ${index + 1}`);
/** Board date: 十二月三日（木） / Thu 3 Dec */
export function dateLabel(day: string): string {
  if (current === 'ja') return boardDate(day);
  const d = new Date(day + 'T00:00:00Z');
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
}
const HINT: Partial<Record<QType, Pair>> = {
  kaki: { ja: '読みに合う書き方はひとつ', en: 'only one spelling fits the reading' },
  hub: { ja: 'どの熟語にも入る一字', en: 'the same kanji completes every word' },
  fill: { ja: '読みに合う一字', en: 'one kanji, to match the reading' },
  radical: { ja: '四つの□に同じ部品が入る', en: 'the same piece goes in all four boxes' },
  match: { ja: 'ことばと読みをタップ（キー１〜３・４〜６）', en: 'tap a word, then its reading (keys 1-3, 4-6)' },
  yoji: { ja: '空いた□を左から順に埋める', en: 'fill the boxes from left to right' },
};
/** The line under the board. `typed`: the answer is typed (Q10 onwards). */
export const hintFor = (type: QType, n: number | undefined, typed = false) => {
  const h = HINT[type];
  if (h) return tr(h);
  if (n === undefined) return tr(T.typeHint);
  const count = current === 'ja' ? `${COUNT[n] ?? n}文字` : `${EN_COUNT[n] ?? n} kana`;
  return typed ? `${count}${current === 'ja' ? '　' : ', '}${tr(T.typeHint)}` : count;
};

export const T = {
  title: { ja: '放課後の漢字テスト', en: 'After-school Kanji Test' },
  score: { ja: '得点', en: 'SCORE' },
  left: { ja: 'のこり', en: 'TIME' },
  duty: { ja: '日直　あなた', en: 'on duty: you' },
  erase: { ja: 'けす', en: 'erase' },
  answer: { ja: 'こたえる', en: 'answer' },
  next: { ja: 'つぎへ', en: 'next' },
  finish: { ja: '放課後へ', en: 'finish' },
  start: { ja: 'はじめる', en: 'Start' },
  langSwitch: { ja: 'English', en: '日本語' },
  langSwitchLabel: { ja: 'Switch to English', en: '日本語に切り替える' },
  soundOn: { ja: '音：オン（押すと消音）', en: 'Sound on (click to mute)' },
  soundOff: { ja: '音：オフ（押すと鳴る）', en: 'Sound off (click to unmute)' },
  kanaOnly: { ja: 'かなで書いてね（漢字は受けつけません）', en: 'Kana only: write the reading, not the kanji' },
  typeHint: { ja: 'ローマ字かかなで入力', en: 'typed in romaji or kana' },
  sheet: { ja: '解答用紙（ここに読みを入力）', en: 'answer sheet (type the reading here)' },
  keysHelp: { ja: '数字キーで選んで Enter でこたえる。十問目からは読みをキーボードで入力', en: 'Number keys pick, Enter answers. From question 10 you type the readings' },
  worth: { ja: '配点', en: 'WORTH' },
  giveUp: { ja: '白紙で出す', en: 'Give up' },
  giveUpSure: { ja: '本当に？', en: 'Sure?' },
  gaveUp: { ja: 'あきらめるの？', en: 'Giving up already?' },
  nextIn: { ja: '次の問題まで', en: 'New questions in' },
  hardMark: { ja: '難モード', en: 'Hard mode (難)' },
  /** the hanko stands in for {} */
  startHard: { ja: '{}ではじめる', en: 'Start on {}' },
  doorHelp: { ja: '十問目から読みを入力、ヒントあり', en: 'Readings typed from question 10, with hints' },
  hardDoorHelp: { ja: '一問目から全部入力、ヒントなし、点数1.15倍', en: 'Every reading typed, no hints, ×1.15 points' },
  hardLocked: { ja: '今日の挑戦はもう始まっています', en: "Today's run has already started" },
  clubPre: { ja: '日本語でビジュアルノベルを読むのが好きなら、', en: 'If you love reading visual novels in Japanese, join ' },
  clubPost: { ja: 'へどうぞ', en: '' },
  about: { ja: 'あそびかた・クレジット', en: 'How to play and credits' },
  // the emote is drawn after this line, Discord-style
  intro: { ja: 'あなたがどれだけGMIか、先生に証明する時が来た', en: "It's time to prove to your teacher how GMI you are" },
  afterSchool: { ja: '放課後', en: 'After school' },
  pts: { ja: '点', en: ' pts' },
  rankUnknown: { ja: '順位を集計中', en: 'ranking unavailable' },
  todaysBoard: { ja: '今日の名簿', en: "Today's board" },
  nobody: { ja: 'まだ誰もいません', en: 'Nobody yet' },
  copy: { ja: '結果をコピー', en: 'Copy result' },
  image: { ja: '画像を保存', en: 'Save image' },
  nick: { ja: '名前', en: 'Nickname' },
  sign: { ja: '名簿に書く', en: 'Sign the board' },
  signHint: { ja: '下に名前を書いて、名簿に載せましょう。', en: 'Type a name below to put your score on the board.' },
  nickFirst: { ja: '先に名前を書いてください', en: 'Type a name first' },
  copied: { ja: 'コピーしました', en: 'Copied' },
  signed: { ja: '書きました', en: 'Signed' },
  alreadyOn: { ja: '名簿に記入済み', en: 'Already on the board' },
  alreadyToday: { ja: 'この回線では今日すでに挑戦済みです(名簿は一回線一名)', en: 'This connection already played today. One board entry per connection' },
  badNick: { ja: 'その名前は使えません', en: 'Pick another name' },
  lineDropped: { ja: '…あら、通信が途切れたみたい。もう一度。', en: 'Hm, the line dropped. Try again.' },
  noSet: { ja: '今日の問題は、まだ黒板に書いていないの。', en: "Today's questions aren't on the board yet." },
  resume: { ja: 'さあ、続きよ。', en: 'Now then, where were we.' },
  tile: { ja: 'タイル', en: 'tile' },
  timeUp: { ja: '時間切れ。', en: "Time's up." },
  tiles: { ja: '文字タイル', en: 'tiles' },
  choices: { ja: '選択肢', en: 'choices' },
  blackboard: { ja: '黒板', en: 'blackboard' },
  question: { ja: '問題（チョークで描かれています）', en: 'the question, drawn in chalk' },
  notebook: { ja: 'ノート', en: 'your notebook' },
  used: { ja: '（使用済み）', en: ', used' },
  choice: { ja: '選択肢', en: 'choice' },
} satisfies Record<string, Pair>;

/** The hard-mode hanko: the same 難 in both languages, it is a stamp rather than a word. */
export const SEAL = '難';

export interface Place { rank: number; n: number; topPct: number }
/** below this many players a percentage is noise ("top 100%" when alone), so show the rank */
export const SMALL_CLASS = 20;
export const placeLabel = (p: Place, lang: Lang = current) =>
  p.n < SMALL_CLASS
    ? (lang === 'ja' ? `${p.n}人中${p.rank}位` : `#${p.rank} of ${p.n}`)
    : (lang === 'ja' ? `上位${p.topPct}%` : `top ${p.topPct}%`);
export const senseiLabel = (f: Form) => (current === 'ja' ? `先生：${FORM_NAME[f].ja}` : `Sensei: ${FORM_NAME[f].en}`);
export const playersLabel = (n: number) => (current === 'ja' ? `今日の受験者 ${n}人` : `${n} player${n === 1 ? '' : 's'} today`);
export const hardCountLabel = (n: number) => (n === 0
  ? (current === 'ja' ? 'まだ誰も難を選んでいない' : 'Nobody has dared 難 yet today')
  : (current === 'ja' ? `今日の難挑戦者 ${n}人` : `${n} chose 難 today`));
export const rankLabel = (r: number) => (current === 'ja' ? `あなた ${r}位` : `You are #${r}`);
/** pct undefined: nobody has answered this question yet today */
export const slipLabel = (index: number, pct?: number) => current === 'ja'
  ? { what: `${qTitle(index)}　正解率`, sub: pct === undefined ? '今日はまだ誰も解いていない' : `今日のクラスの${pct}%が正解` }
  : { what: `Q${index + 1} · solve rate`, sub: pct === undefined ? 'Nobody has answered it yet today' : `${pct}% of today's class got it` };

/** A countdown spelled out (4h 27m 05s, 4時間27分05秒), so 4:27 is never read as minutes. */
export function untilLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  const ss = String(s % 60).padStart(2, '0');
  const [uh, um, us, sep] = current === 'ja' ? ['時間', '分', '秒', ''] : ['h', 'm', 's', ' '];
  return [h ? `${h}${uh}` : '', h || m ? `${m}${um}` : '', `${ss}${us}`].filter(Boolean).join(sep);
}
