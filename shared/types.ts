/** Bits per side of a glyph bitmap. */
export const GLYPH_RES = 64;

export type QType = 'yomi' | 'bunyomi' | 'slice' | 'match' | 'kaki' | 'fill' | 'hub' | 'radical' | 'explode' | 'yoji';
export type InputMode = 'tiles' | 'choices' | 'typed' | 'match';
export type Slot = 'left' | 'right' | 'top' | 'bottom' | 'enclose' | 'hang' | 'wrap';
export type Band = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/** One hand-written question. Characters never leave the server. */
export interface Item {
  id: string;
  band: Band;
  type: QType;
  /** yomi: the word; bunyomi: the sentence; kaki: the reading in hiragana; hub: '' */
  prompt: string;
  /** bunyomi: [start, end) of the target in prompt */
  target?: [number, number];
  /** hub: 4 compounds with □ for the blank */
  hub?: string[];
  /** yomi/bunyomi/slice/explode: hiragana reading; kaki: the word; fill/hub: one kanji; radical: the radical */
  answer: string;
  /** yomi/bunyomi/slice/explode: every accepted reading (answer is the first) */
  answers?: string[];
  /** match: three word → reading pairs */
  pairs?: [string, string][];
  /** radical: the four leftover parts; explode: the pieces of both kanji of the word (prompt) */
  parts?: string[];
  /** explode: how many of `parts` belong to the first kanji */
  split?: number;
  /** radical: where the missing radical goes */
  slot?: Slot;
  /** fill: the whole word's reading */
  reading?: string;
  /** radical: the four whole kanji (checker only; never sent) */
  wholes?: string[];
  /** kaki: context phrase, ― marks the word */
  context?: string;
  /** kana decoys (readings), or the maximum ranked list of wrong options (kaki 4, others 7) */
  decoys: string[];
  /** kaki: decoy kanji mixed with the answer's own kanji on the tiles, ranked */
  kanji?: string[];
  /** yomi/bunyomi/slice: kana that end the word and are given, not asked (慮る: る); `answer` is the stem before them */
  okuri?: string;
  /** yoji: which of the four characters are blank (0-based); `answer` is the blank characters in order */
  blanks?: number[];
  /** readings the dictionary lists but the game counts as the classic misreading (一段落: ひとだんらく); never accepted */
  wrong?: string[];
  /** slice: which part of each character survives the eraser, overriding the default rotation */
  sides?: Side[];
  note?: string;
}

/** base64 of 512 bytes: 64x64 bitmap, row-major, MSB leftmost. Drawn into a box of 32 layout units. */
export type Glyph = string;

export interface QuestionView {
  index: number;
  band: number;
  type: QType;
  limitSec: number;
  remainingMs: number;
  /** what a correct answer is worth: `full` up to `flatMs`, then falling linearly to `base` at the limit */
  worth: { full: number; base: number; flatMs: number };
  lines: (Glyph | null)[][];
  underline?: { line: number; from: number; to: number };
  tiles?: { id: string; g: Glyph }[];
  choices?: { id: string; g: Glyph[] }[];
  answerLen?: number;
  input: InputMode;
  layout: Layout;
  /** slice: one per kanji, already wiped on the server except the `keep` layout units on `side` */
  slices?: { g: Glyph; side: Side; keep: number }[];
  /** explode: the pieces of both kanji mixed on one field (layout units) */
  pieces?: { g: Glyph; x: number; y: number; s: 1 | 2 }[];
  /** radical: leftover parts and where the radical goes */
  parts?: { g: Glyph; slot: Slot; size?: number }[];
  /** match: words on the left, shuffled readings on the right */
  pairs?: { left: { id: string; g: Glyph[] }[]; right: { id: string; g: Glyph[] }[] };
  /** kaki: the context phrase, null where the word goes */
  contextLine?: (Glyph | null)[];
  /** fill: the word's reading */
  readingLine?: Glyph[];
  /** the given okurigana: painted dim at the end of the word (the last `okuri.n` glyphs of the word) and printed after the answer */
  okuri?: { n: number; g: Glyph[] };
  /** share of today's counted players who got this question right so far; absent before anyone answered it */
  pct?: number;
  /** local end-to-end tests only (E2E=1): the correct submission */
  _e2e?: Submission;
}

/** Which part of a sliced kanji survives the eraser. */
export type Side = 'top' | 'bottom' | 'left' | 'right';

export type Layout = 'line' | 'sentence' | 'slice' | 'match' | 'fill' | 'hub4' | 'hub8' | 'radical' | 'explode' | 'yoji';

/** What the client posts as an answer (besides runId and index). */
export interface Submission { tiles?: string[]; choice?: string; typed?: string; pairs?: [string, string][]; giveUp?: boolean }

export interface AnswerResult {
  correct: boolean;
  timeout: boolean;
  gaveUp?: boolean;
  answer: Glyph[];
  /** radical, slice, explode: the real kanji to draw in place of the puzzle */
  figure?: Glyph[];
  pct: number;
  score: number;
  gained: number;
  step: number;
  /** absent when the client asked for a lazy answer: it fetches the next question with /api/run/next */
  next?: QuestionView;
  done: boolean;
}

export interface RunState {
  runId: string;
  day: string;
  index: number;
  step: number;
  score: number;
  history: (0 | 1)[];
  hard: boolean;
  question?: QuestionView;
  done: boolean;
}

export type Form = 'kind' | 'smug' | 'angry' | 'scary' | 'ascended' | 'void';
