/** Bits per side of a glyph bitmap. */
export const GLYPH_RES = 64;

export type QType = 'yomi' | 'bunyomi' | 'slice' | 'match' | 'kaki' | 'fill' | 'hub' | 'radical' | 'explode';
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
  /** yomi/bunyomi/slice: hiragana reading; kaki: the word; fill/hub/explode: one kanji; radical: the radical */
  answer: string;
  /** yomi/bunyomi/slice: every accepted reading (answer is the first) */
  answers?: string[];
  /** match: three word → reading pairs */
  pairs?: [string, string][];
  /** radical: the four leftover parts; explode: the answer's components */
  parts?: string[];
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
  lines: (Glyph | null)[][];
  underline?: { line: number; from: number; to: number };
  tiles?: { id: string; g: Glyph }[];
  choices?: { id: string; g: Glyph[] }[];
  answerLen?: number;
  input: InputMode;
  layout: Layout;
  /** slice: one per kanji, four quarter offsets (glyph px), quarters in TL TR BL BR order */
  slices?: { g: Glyph; off: [number, number][] }[];
  /** explode: components on a 96×64 glyph-pixel field, scale 1 or 2 */
  pieces?: { g: Glyph; x: number; y: number; s: 1 | 2 }[];
  /** radical: leftover parts and where the radical goes */
  parts?: { g: Glyph; slot: Slot }[];
  /** match: words on the left, shuffled readings on the right */
  pairs?: { left: { id: string; g: Glyph[] }[]; right: { id: string; g: Glyph[] }[] };
  /** kaki: the context phrase, null where the word goes */
  contextLine?: (Glyph | null)[];
  /** fill: the word's reading */
  readingLine?: Glyph[];
  /** local end-to-end tests only (E2E=1): the correct submission */
  _e2e?: Submission;
}

export type Layout = 'line' | 'sentence' | 'slice' | 'match' | 'fill' | 'hub4' | 'hub8' | 'radical' | 'explode';

/** What the client posts as an answer (besides runId and index). */
export interface Submission { tiles?: string[]; choice?: string; typed?: string; pairs?: [string, string][] }

export interface AnswerResult {
  correct: boolean;
  timeout: boolean;
  answer: Glyph[];
  pct: number;
  score: number;
  gained: number;
  step: number;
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
  question?: QuestionView;
  done: boolean;
}

export type Form = 'kind' | 'smug' | 'angry' | 'scary' | 'ascended' | 'void';
