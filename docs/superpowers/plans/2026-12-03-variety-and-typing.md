# Question Variety, Typed Answers and Text Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the four-format, tap-only quiz into a nine-format quiz. Reading answers are picked from a kana-tile pool that grows each question until Q9, then typed from Q10 through an in-game input. Sensei's dialogue and all UI copy are rewritten, and the question bank is replaced.

**Architecture:** This extends the existing pipeline. Each new format gets four things: a bank line tag (compiled and checked in `tools/`), a server-side state, render and check step in `worker/src/view.ts`, and a board painter plus input mode in `client/src/`. One shared romaji converter in `shared/romaji.ts` drives both the live display on the client and the answer check on the server. The answer method depends on the question **index**, never on the item, so any bank line works on either side of Q10.

**Tech Stack:** TypeScript, Cloudflare Workers + D1, Vite (no framework), Vitest (+ `@cloudflare/vitest-pool-workers`), Playwright, opentype.js for the glyph atlas.

**Spec:** `docs/superpowers/specs/2026-12-03-variety-and-typing-design.md` (approved 2026-12-03). The launch design `docs/superpowers/specs/2026-12-03-kanji-classroom-design.md` still governs everything this plan doesn't touch.

## Global Constraints

- No question characters may reach the client as text. Question content is glyph bitmaps only, and answers are checked on the server. The e2e test's "no kana/kanji in `/api/run/` bodies" assertion must keep passing.
- Typed kana that the player enters are drawn on a **canvas** with `fillText`, never as DOM text. A text node would let Yomitan scan the player's guess and show the kanji word, which is the same leak in-game typing exists to block.
- No focusable editable element (`input`, `textarea`, `contenteditable`) exists while a typed question is open (Nicola: "Yes, in-game typing only").
- From Q10 on (index ≥ 9), Y/B/S questions are typed. Kanji answers (K/F/H/R/X) are always picks. M is used only in bands 1–4.
- Country-name (ateji) questions must not appear.
- Never mention 漢検 / Kanken / Kanji Kentei in the product.
- The UI shows one language at a time (ja or en), never both.
- Words and readings may come from the photographed book. Context phrases (K) and sentences (B) must be newly written, never copied from it.
- Every glyph used (radicals, components and parts included) must be in the atlas. The checker enforces this.
- Branch: `claude/project-thread-q5ikw7`. Commits end with the session's attribution lines.

## Review Focus

1. **Caps Lock or Shift while typing romaji** (`ONNNA`). The player expects it to be read as lowercase and accepted. The test goes in Task 1.
2. **The timer runs out mid-word with unfinished romaji** (`kanj`). It must be scored wrong, with no error and no crash, and the answer reveal still plays. The test goes in Task 4.
3. **An IME left on on desktop.** A `compositionstart` event fires instead of plain keys. The expected behaviour: nothing is typed, a one-line hint says to switch the IME off, and the game keeps working once it is off. The test goes in Task 7.
4. **Reloading mid-way through a typed question.** The run resumes on the same question with the timer at its remaining time and an empty answer sheet. The typed text isn't kept, and that's fine. The test goes in Task 4 (worker resume renders `input: 'typed'`) and Task 11 (e2e).
5. **A long reading (8+ kana) on a 390 px phone.** The answer sheet and kana keyboard must fit without horizontal scroll, and the kana must stay legible. The test goes in Task 11 (phone project asserts no horizontal overflow on a typed question).

---

### Task 1: Shared romaji → kana converter

**Files:**
- Create: `shared/romaji.ts`
- Test: `tests/romaji.test.ts`

**Interfaces:**
- Produces:
  - `toKana(input: string, final: boolean): { kana: string; rest: string }`. It lowercases the input, turns katakana into hiragana and passes hiragana through. `rest` is the unconverted tail. When `final` is false, a trailing `n` or a romaji prefix stays in `rest` so the client can show it dimmed. When `final` is true, a trailing lone `n` becomes ん, and anything still unconvertible stays in `rest`.
  - `matchesReading(input: string, answers: string[]): boolean`. True iff `toKana(input, true)` gives `rest === ''` and the kana is in `answers`.

- [ ] **Step 1: Write the failing tests**

```ts
import { toKana, matchesReading } from '../shared/romaji';
const k = (s: string) => toKana(s, true);
test('Nicola examples', () => {
  expect(matchesReading('onnna', ['おんな'])).toBe(true);
  expect(matchesReading('onna', ['おんな'])).toBe(false);      // おんあ
  expect(k('onna').kana).toBe('おんあ');
  expect(matchesReading('cati', ['かち'])).toBe(true);
});
test('n rules', () => {
  expect(k('kanji').kana).toBe('かんじ');
  expect(k('kannji').kana).toBe('かんじ');
  expect(k("kin'yuu").kana).toBe('きんゆう');
  expect(k('kinyuu').kana).toBe('きにゅう');
  expect(k('hon')).toEqual({ kana: 'ほん', rest: '' });           // trailing n commits
  expect(toKana('hon', false)).toEqual({ kana: 'ほ', rest: 'n' }); // live display keeps it pending
});
test('sokuon, digraphs, small kana', () => {
  expect(k('kitte').kana).toBe('きって');
  expect(k('matcha').kana).toBe('まっちゃ');
  expect(k('shi si chi ti tsu tu fu hu ji zi'.replace(/ /g, '')).kana).toBe('ししちちつつふふじじ');
  expect(k('ca ci cu ce co'.replace(/ /g, '')).kana).toBe('かしくせこ');
  expect(k('xtultuxya').kana).toBe('っっゃ');
  expect(k('wo').kana).toBe('を');
  expect(k('dhi').kana).toBe('でぃ');
  expect(k('fa').kana).toBe('ふぁ');
  expect(k('ra-men').kana).toBe('らーめん');
});
test('input normalisation', () => {
  expect(matchesReading('ONNNA', ['おんな'])).toBe(true);  // Review Focus 1
  expect(matchesReading('オンナ', ['おんな'])).toBe(true);
  expect(matchesReading('おんな', ['おんな'])).toBe(true);
  expect(matchesReading('nihon', ['にほん', 'にっぽん'])).toBe(true);
});
test('leftovers are wrong, never dropped', () => {
  expect(k('kanj')).toEqual({ kana: 'かん', rest: 'j' });
  expect(matchesReading('kanj', ['かんじ'])).toBe(false);
  expect(matchesReading('ka1', ['か'])).toBe(false);
  expect(matchesReading('', ['か'])).toBe(false);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/romaji.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement `toKana` and `matchesReading` in `shared/romaji.ts`.**
  - Algorithm, left to right:
    - `n` followed by `n` or `'` → ん, consuming 2.
    - `n` followed by a consonant other than `y` → ん, consuming 1.
    - A doubled consonant other than `n`, or `tch` → っ, consuming 1.
    - Otherwise, longest match (up to 4 chars) against the table.
    - A tail that is a prefix of some table key (or `n`) is pending.
    - Anything else stops conversion and goes into `rest`.
  - The table is the Microsoft IME romaji table: all gojūon, the digraphs `ky sh ch ty cy j jy zy dy ny hy f fy by py my ry`, `ts`, `th dh tw dw`, `v`, `q`, `x`/`l` small kana (incl. `xtu ltu ltsu xwa xka xke`), `wi we wo wu`, `-`→ー.

- [ ] **Step 4: Run** `npx vitest run tests/romaji.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit.** `feat: shared IME-equivalent romaji converter`

---

### Task 2: Formats, ramp and timing in shared types and rules

**Files:**
- Modify: `shared/types.ts`, `shared/rules.ts`
- Test: `tests/rules.test.ts`

**Interfaces:**
- Produces:
  - `type QType = 'yomi' | 'bunyomi' | 'slice' | 'match' | 'kaki' | 'fill' | 'hub' | 'radical' | 'explode'`
  - `Item` gains these fields:
    - `answers?: string[]`: valid readings, with `answer` = the first one.
    - `hub` may have 4 or 8 entries.
    - `pairs?: [string, string][]` (M: word → reading, 3 pairs).
    - `parts?: string[]`: R gives the 4 leftover parts, X gives the components.
    - `slot?: 'left' | 'right' | 'top' | 'bottom' | 'enclose' | 'hang' | 'wrap'`: where the radical goes, for R.
    - `context?: string`: K's phrase, with `―` marking the word, e.g. `―を交わす`.
  - `decoys` holds the **maximum** list, ranked best first. K has 4 words. F/H/R/X have 7. Y/B/S have kana.
  - `type InputMode = 'tiles' | 'choices' | 'typed' | 'match'`
  - `isTyped(index: number, type: QType): boolean`. True iff `index >= 9 && (type === 'yomi' || type === 'bunyomi' || type === 'slice')`.
  - `kanaExtra(index: number): number`. It returns 2 for index 0–2, 4 for 3–5 and 7 for 6–8. The total pool is capped at 14 by the caller.
  - `choiceCount(index: number, type: QType): number`.
    - K: 4 for index 0–5, 5 from index 6.
    - F/H/R/X: 4 for 0–2, 5 for 3–5, 6 for 6–8, 8 from 9.
  - `limitSec(band: number, type: QType, index: number): number`. The existing values, plus 15 when `isTyped(index, type)`. Every call site passes the index.

- [ ] **Step 1: Write the failing tests** in `tests/rules.test.ts`:
  - `isTyped(8,'yomi')` is false; `isTyped(9,'yomi')`, `isTyped(19,'slice')` and `isTyped(9,'bunyomi')` are true; `isTyped(9,'kaki')` and `isTyped(15,'radical')` are false.
  - `kanaExtra(0)` is 2, `kanaExtra(5)` is 4 and `kanaExtra(8)` is 7.
  - `choiceCount(0,'hub')` is 4, `choiceCount(9,'hub')` is 8 and `choiceCount(9,'kaki')` is 5.
  - `limitSec(5,'yomi',9) === limitSec(5,'yomi',8) + 15`, and `limitSec(5,'kaki',9) === limitSec(5,'kaki',8)`.
- [ ] **Step 2: Run** `npx vitest run tests/rules.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the type changes and the four functions. Update the existing `limitSec` callers in `worker/src/run.ts` and `worker/src/view.ts` to pass the index (the build must typecheck).
- [ ] **Step 4: Run** `npx vitest run tests/rules.test.ts && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: question formats, input ramp and typed time bonus`

---

### Task 3: Bank format, compiler and checker for the new tags

**Files:**
- Modify: `tools/compile-bank.ts`, `tools/check-bank.ts`, `tools/build-atlas.ts`
- Create: `tools/kradfile.ts` (it downloads `kradfile` into `tools/.cache/` the same way `raster.ts` caches the font, and parses `kanji : comp comp …` lines into `Map<string, string[]>`)
- Modify: `about.html` (KRADFILE credit: EDRDG, CC BY-SA 4.0)
- Test: `tests/compile-bank.test.ts`, `tests/check-bank.test.ts`

**Interfaces:**
- Consumes: Task 2 types.
- Produces: `parseLine(line: string): Parsed`. It accepts these line formats (fields are space-separated, and `|` separates alternatives):

```
Y 日本 にほん|にっぽん
B 文に【傍線】を引く。 ぼうせん
S 奔放 ほんぽう                        sliced word, read it
M 晦 つごもり 朔 ついたち 十六夜 いざよい  three word/reading pairs
K あいさつ ―を交わす 挨拶 愛殺 哀察 相札 合刷   reading, context, answer, 4 decoys (same reading not required to be words)
F 待□ たいぐう 遇 偶 隅 寓 宮 愚 遭 禺     word with □, reading, answer, 7 decoys
H 質□ □力 計□ 減□ 重□ 器□ 小□ 音□ = 量 / 7 decoys optional (else generated)
R left 毎 先 十 包 = 氵 / 亻 扌 木 冫 礻 糸 言   slot, 4 parts, answer radical, 7 decoys
X 樹 = 木 士 口 寸 䒑 / 7 decoys             answer, its components, 7 decoys
```

The checker adds these rules, each with an error message naming the item id:
- M: 3 distinct words and 3 distinct readings, each word reads its reading (IPADIC), and the band is ≤ 4.
- K: exactly 4 decoys, every decoy is a different string from the answer, and the item is listed in `content/review.md` under "K: check the context phrase excludes every decoy".
- F: exactly 1 □. The word with the answer filled in is an IPADIC word that reads as given. No decoy fills the □ to make an IPADIC word with any reading.
- H: 4 or 8 arms. No decoy completes more than one arm. Every arm with the answer is an IPADIC word.
- R: 4 parts and 7 decoys. Answer + part forms a kanji per KRADFILE. No decoy + part forms a kanji (via KRADFILE reverse lookup).
- X: the components ⊆ KRADFILE(answer). No decoy's KRADFILE set ⊇ the listed components.
- S: the word is 2–3 kanji, and it reads like Y.
- All types: every character is in the atlas (`hasGlyph`), and `answers` contains only hiragana for Y/B/S/M.
- Band targets are unchanged (`TARGETS`). At least 5 distinct types per band. M only in bands 1–4.
- `bankChars` also collects `parts`, `pairs` and `context`, so the atlas covers them.

- [ ] **Step 1: Write the failing tests:**
  - A `parseLine` case per tag above (parsed fields exactly as in the examples). `parseLine('Y 日本 にほん|にっぽん')` gives `answer: 'にほん', answers: ['にほん','にっぽん']`.
  - Checker cases using a stub `CheckCtx`:
    - an M item in band 5 is rejected
    - an F item whose decoy 偶 makes the word 待偶 known is rejected
    - an R item whose decoy 亻 + 先 is a known kanji in the stub KRADFILE map is rejected
    - an X item whose decoy contains all the components is rejected
    - a band with only 4 types is rejected
- [ ] **Step 2: Run** `npx vitest run tests/compile-bank.test.ts tests/check-bank.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the parsing, the `CheckCtx.components: Map<string,string[]>` from `tools/kradfile.ts`, and the rules. The kana decoys for S are generated the way Y's are. If the KRADFILE download is blocked in the environment, commit a trimmed copy (only the kanji the bank uses) to `tools/data/kradfile-subset.txt` with its licence header, and load that instead.
- [ ] **Step 4: Run** the same tests. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: bank tags S M F R X, H8 and alternatives, with checker rules`

---

### Task 4: Worker state, render and check for every format

**Files:**
- Modify: `worker/src/view.ts`, `worker/src/run.ts`, `shared/types.ts` (`QuestionView`)
- Test: `tests/worker/run.test.ts`, `tests/worker/board.test.ts` (or a new `tests/worker/view.test.ts`)

**Interfaces:**
- Consumes: `isTyped`, `kanaExtra`, `choiceCount`, `limitSec(band,type,index)` (Task 2) and `matchesReading` (Task 1).
- Produces, for the client:
  - `makeState(item: Item, index: number, rnd: Rng): QState`.
    - Kana pool = answer kana + the first `kanaExtra(index)` decoys, capped at 14 tiles.
    - Choices = answer + the first `choiceCount − 1` decoys.
    - M shuffles the readings.
  - `QuestionView` gains:
    - `input: InputMode`
    - `layout: 'line' | 'sentence' | 'slice' | 'match' | 'fill' | 'hub4' | 'hub8' | 'radical' | 'explode'`
    - `slices?: { g: Glyph; off: [number, number][] }[]`: one per kanji, four quarter offsets in glyph pixels, each in −3..3, never all zero.
    - `pieces?: { g: Glyph; x: number; y: number; s: 1 | 2 }[]`: X components on a 96×64 glyph-pixel field.
    - `parts?: { g: Glyph; slot: Item['slot'] }[]`: R.
    - `pairs?: { left: { id: string; g: Glyph[] }[]; right: { id: string; g: Glyph[] }[] }`: M.
    - `contextLine?: (Glyph | null)[]`: K's phrase with `null` where `―` is.
    - `readingLine?: Glyph[]`: F's reading.
  - Every glyph keeps per-request chalk noise.
  - Answer body: `{ runId, index, tiles?: string[], choice?: string, typed?: string, pairs?: [string, string][] }`.
    - `typed` is the raw keystroke string, at most 40 chars, otherwise HTTP 400.
    - `pairs` holds left-id → right-id.
  - `isCorrect(item, st, body)`:
    - typed questions use `matchesReading(body.typed, item.answers ?? [item.answer])`
    - M is correct iff all 3 pairs are right
    - the rest work as today
  - `e2ePick` adds `typed` (a romaji spelling of the answer, from a kana→romaji helper in the test-only path) and `pairs`.

- [ ] **Step 1: Write the failing tests:**
  - Ramp: the same Y item rendered at index 0 has `input:'tiles'` and `answerLen + 2` tiles; at index 8 it has `+7`; at index 9 it has `input:'typed'`, no `tiles`, and `answerLen` is present.
  - A K item at index 9 has 5 choices, and an H item at index 9 has 8 tiles.
  - Typed answers through `/api/run/answer`: `typed:'onnna'` on an item `おんな` is correct; `'onna'` is wrong; `'kanj'` on `かんじ` is wrong. Review Focus 2: an expired timer plus `typed:'kanj'` gives `{correct:false, timeout:true}` and a 200 status.
  - `typed` of 41 chars gives a 400.
  - M: the right 3 pairs are correct; 2 right and 1 swapped is wrong.
  - Review Focus 4: `start` on a run whose current question is typed returns `question.input === 'typed'` with a `remainingMs` below the limit.
  - No body contains `[぀-ヿ㐀-鿿]` for any of the 9 types.
- [ ] **Step 2: Run** `npm run test:worker`. Expected: FAIL.
- [ ] **Step 3: Implement.** One render branch per layout. `slices` offsets come from the request rng. X positions are placed without overlapping bounding boxes (try random positions, up to 50 attempts per piece).
- [ ] **Step 4: Run** `npm run test:worker && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: worker renders and checks all nine formats with the index ramp`

---

### Task 5: Assembler composition rules and the replace loader

**Files:**
- Modify: `tools/assemble.ts`, `.github/workflows/load-questions.yml`, `README.md` (the Refill section)
- Test: `tests/assemble.test.ts`

**Interfaces:**
- Consumes: Task 2 `QType`.
- Produces:
  - `assemble(...)` with these rules, all checked per day:
    - at least 6 distinct types
    - no type twice in a row
    - among indices 9–19, at least 8 items of type yomi/bunyomi/slice
    - match only at indices 0–7 (bands 1–4)
  - `seedSql(bank, days, opts: { append?: boolean; replaceFrom?: string })`. With `replaceFrom: 'YYYY-MM-DD'` it starts with deletes, in this order:
    - `DELETE FROM leaderboard WHERE day >= X; DELETE FROM qstats WHERE day >= X; DELETE FROM answers WHERE run_id IN (SELECT id FROM runs WHERE day >= X); DELETE FROM runs WHERE day >= X; DELETE FROM days WHERE day >= X;`
    - then `INSERT OR REPLACE INTO items` and the inserts for the days.
  - The CLI gets a `--replace-from <date>` flag.
  - The workflow gets an optional `replace_from` input. When it is set, the workflow assembles from that date with `--replace-from` and skips the "after last day" logic.

- [ ] **Step 1: Write the failing tests:**
  - Assembling a synthetic bank (all 9 types, enough per band) for 30 days satisfies the four day rules on every day.
  - `seedSql(..., {replaceFrom:'2026-12-03'})` starts with exactly the five deletes above, in that order, and contains no unconditional `DELETE FROM items`.
  - The existing append test still passes.
- [ ] **Step 2: Run** `npx vitest run tests/assemble.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Generalise `TYPES` and `mixes()` to the 9 types. Add the typed-tail constraint as a filter on candidate mixes for bands 5–8, plus a final check in `order()`. Retry with noise as today.
- [ ] **Step 4: Run** `npx vitest run tests/assemble.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: day composition rules and a replace-from loader mode`

---

### Task 6: Board painters for the new layouts

**Files:**
- Modify: `client/src/board.ts` (`BoardState` gains the `QuestionView` layout fields; `paintBoard` dispatches on `layout`)
- Create: `client/src/layouts.ts`. It holds the pure geometry: `layoutBoxes(view: QuestionView, widthGp: number): Box[]`, where `Box = { kind: 'glyph' | 'quarter' | 'box' | 'arrow' | 'line'; x: number; y: number; w: number; h: number; ref?: string }`. Units are glyph pixels.
- Test: `tests/client/board.test.ts`

**Interfaces:**
- Consumes: the Task 4 `QuestionView` fields.
- Produces: `layoutBoxes`, used by `paintBoard` and by the match input (Task 8) for hit-testing.

The visual rules (spec "Board and UI graphics"):
- **slice:** the quarters are drawn at their offsets, with a 1 px darker chalk seam.
- **explode:** pieces at their positions, scale `s`, plus a faint smudge rectangle behind them.
- **hub8:** a star with 8 arms and arrows into a dashed centre box.
- **radical:** a 2×2 grid; each part drawn with a dashed box at its `slot`.
- **match:** two columns with dots, plus drawn chalk lines for the current picks.
- **fill:** the word with a dashed box at the null slot, and the reading line above it.
- **K:** the reading plus the context line, with a chalk underline at the null slot.

- [ ] **Step 1: Write the failing tests:**
  - For each layout, every box fits inside the board width at the phone width (`widthGp` for 390 px) and the desktop width.
  - Boxes never overlap, apart from `line`/`arrow` boxes.
  - hub8 produces 8 arrow boxes; radical produces 4 dashed boxes.
- [ ] **Step 2: Run** `npx vitest run tests/client/board.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `layoutBoxes`, and the painter branches using the existing `paintGlyph`.
- [ ] **Step 4: Run** `npx vitest run tests/client/board.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: chalk layouts for sliced, exploded, hub8, radical, match, fill and context`

---

### Task 7: In-game typing, the answer sheet and the kana keyboard

**Files:**
- Create: `client/src/typing.ts`. `class TypedInput`: `constructor(onChange: (s: { raw: string; kana: string; rest: string }) => void, onSubmit: () => void)`, `attach(): void`, `detach(): void`, `press(key: string): void`, `value(): string`.
- Create: `client/src/kanakb.ts`. `renderKanaKeyboard(root: HTMLElement, press: (key: string) => void): void`. A 50音 grid with keys ゛ ゜ 小, ⌫ and こたえる. ゛/゜/小 modify the last kana (か→が, は→ば→ぱ, つ→っ, や→ゃ …), applied to the raw buffer.
- Create: `client/src/sheet.ts`. `paintSheet(cv: HTMLCanvasElement, kana: string, rest: string, caretOn: boolean): void`. Ruled paper, the kana in pencil colour via `fillText` with DotGothic16, `rest` dimmed, and a caret.
- Modify: `client/src/style.css`, `index.html` (`#sheet` canvas, `#kanakb` container)
- Test: `tests/client/typing.test.ts`

**Rules:**
- `attach` listens to `keydown` on `window`. It accepts `a–z`, `A–Z`, `-`, `'`, Backspace and Enter, ignores modifier combos, and calls `preventDefault` on keys it handles.
- On `compositionstart` it sets a flag that makes the client show `T.imeOff` (Task 9). A plain key afterwards clears the flag.
- The kana keyboard is shown when `matchMedia('(pointer: coarse)').matches`. Hardware keys still work alongside it.
- No focusable editable element is created (Global Constraints).

- [ ] **Step 1: Write the failing tests** (jsdom or happy-dom, as the existing client tests use):
  - Pressing `o n n n a` gives the onChange value `{kana:'おんな', rest:''}`.
  - `k a n j` gives `{kana:'かん', rest:'j'}`.
  - Backspace removes the last raw char.
  - Shift+`A` counts as `a`; Ctrl+`a` is ignored.
  - Review Focus 3: a dispatched `compositionstart` sets `imeHint === true` and types nothing, and a following `k` clears it.
  - Kana keyboard: か then ゛ gives が; は ゛ ゜ gives ぱ; つ 小 gives っ.
  - After `attach`, `document.querySelectorAll('input,textarea,[contenteditable]')` is empty.
- [ ] **Step 2: Run** `npx vitest run tests/client/typing.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the three modules. The kana keyboard pushes kana straight into the raw buffer; `toKana` passes hiragana through.
- [ ] **Step 4: Run** `npx vitest run tests/client/typing.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: in-game typing with live kana sheet and touch kana keyboard`

---

### Task 8: Wire the input modes into the run loop

**Files:**
- Modify: `client/src/main.ts`, `client/src/input.ts` (`InputModel` takes `kind: InputMode`), `client/src/api.ts`
- Create: `client/src/match.ts`. `class MatchInput`: `pick(id: string): void`, `pairs(): [string, string][]`, `canSubmit(): boolean`, `clear(): void`.
- Test: `tests/client/input.test.ts`

**Interfaces:**
- Consumes: `TypedInput`, `paintSheet` and `renderKanaKeyboard` (Task 7), `layoutBoxes` (Task 6), the Task 4 answer body.
- Produces: `showQuestion` picks the tray, cards, sheet or match by `view.input`. `submit` sends `typed` or `pairs`. A timeout submits whatever is there.

- [ ] **Step 1: Write the failing tests:**
  - `MatchInput`: pick left `l0` then right `r2` gives the pair `[l0,r2]`; picking `l0` again then `r1` replaces it; `canSubmit` is only true with 3 pairs.
  - `InputModel('tiles', ids, n)` behaves as before. The tile tray accepts up to 14 ids, and number keys still map to 1–9, 0.
- [ ] **Step 2: Run** `npx vitest run tests/client/input.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the `MatchInput` class and the main.ts wiring. Detach `TypedInput` whenever the question changes or the results show.
- [ ] **Step 4: Run** `npm run test:unit && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: tile, choice, typed and match inputs in the run loop`

---

### Task 9: Dialogue rewrite and the UI text pass

**Files:**
- Modify: `client/src/lines.ts`, `client/src/i18n.ts`, `about.html`
- Create: `content/text-review.md`. Every changed string as old → new, ja and en, with a ⚑ on any line whose nuance needs a native read.
- Test: `tests/client/i18n.test.ts`, a new `tests/client/lines.test.ts`

**Interfaces:**
- Produces:
  - `LINES: Line[][]`: 20 steps × 3 variants.
  - `MISS: Record<Form, Line[]>`: 3 each.
  - `INTRO: Line`.
  - `CLOSING: Record<Form, Line[]>`: 3 each.
  - `line(step: number, correct: boolean, daySeed: number): Line`, which picks the variant `daySeed % 3`.
  - `ASK` and `hintFor` cover all 9 types.
  - New strings `T.imeOff` (ja: `IMEをオフにしてローマ字で入力してね`, or better if the pass finds better) and `T.typeHint`.
  - The ascended form name `昇天` is replaced (spec: e.g. `覚醒`/`降臨`).

The writing rules come from the spec's "Dialogue and text pass": natural speech for a young female teacher whose register shifts with her form; English lines funny on their own terms, never translations; one language at a time. The void form stays as underscores.

- [ ] **Step 1: Write the failing tests:**
  - `LINES.length === 20` and every step has 3 variants with non-empty `ja` and `en` (except void).
  - `line(3, true, 4)` returns `LINES[3][1]`.
  - The `ja` strings contain no ASCII letters, and the `en` strings contain no kana or kanji.
  - `ASK` has a key for every `QType`.
  - `FORM_NAME.ascended.ja !== '昇天'`.
- [ ] **Step 2: Run** `npx vitest run tests/client`. Expected: FAIL.
- [ ] **Step 3: Write** the lines and the text pass, and write `content/text-review.md`. Pass `daySeed` from `main.ts` (a hash of `run.day`).
- [ ] **Step 4: Run** `npx vitest run tests/client`. Expected: PASS.
- [ ] **Step 5: Commit.** `content: Sensei's dialogue rewrite and UI text pass`

---

### Task 10: The new question bank

**Files:**
- Rewrite: `content/src/band1.txt` … `band8.txt`. Regenerate `content/bank/*.json` and `worker/src/atlas.json`.
- Output: `content/review.md` (generated)

**Interfaces:**
- Consumes: the Task 3 tags and checker.

Targets per band: as `TARGETS` (60 ×4, 90 ×4), at least 5 types per band, no country names.

| Bands | Typical mix |
|---|---|
| 1–4 | Y, B, S, M, K, F, H4, and a few R/X |
| 5–8 | Y, B and S, about 70%, so the typed tail can be filled; the rest K, F, H8, R, X |

- [ ] **Step 1:** Write bands 1–4. Run `npx tsx tools/compile-bank.ts && npm run check-bank`. Expected: 0 errors. Commit with `content: bank bands 1-4 (new formats)`.
- [ ] **Step 2:** Write bands 5–6. Run the same check. Expected: 0 errors. Commit.
- [ ] **Step 3:** Write bands 7–8. Run the same check. Expected: 0 errors. Run `npm run atlas` and commit.
- [ ] **Step 4:** Run `ASSEMBLE_SECRET=check npx tsx tools/assemble.ts 2026-12-03`. Expected: `30 days assembled (last: 2027-01-01)`. Delete the generated `seed/days.sql`.

---

### Task 11: End-to-end run, screenshots and release

**Files:**
- Modify: `tests/e2e/run.spec.ts`
- Output: screenshots in `/mnt/project-files/variety/` (every layout, the typed sheet on desktop, the kana keyboard on the phone)

- [ ] **Step 1: Update the e2e test.**
  - `answerCurrent` handles `typed` by pressing `page.keyboard.type(romaji)` (desktop). On the phone project it clicks `#kanakb` keys.
  - It handles `pairs` by clicking the left and right items.
  - Extend `allowed` for the new board prompts.
  - Review Focus 5: on the phone project, on a typed question, assert `document.documentElement.scrollWidth <= innerWidth`.
  - Review Focus 4: reload on the first typed question and assert the sheet is empty and `#qno` is unchanged.
- [ ] **Step 2: Run** `npm run e2e:seed && npm run build && npm run e2e`. Expected: both projects pass.
- [ ] **Step 3:** Take the screenshots (deviceScaleFactor 2) and post them, together with `content/text-review.md`, to Nicola.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS. Open the PR.
- [ ] **Step 5:** After the merge, ask Nicola before running **Load questions** with `replace_from = <today's JST date>` (it deletes live runs; the spec's Rollout step 3).
