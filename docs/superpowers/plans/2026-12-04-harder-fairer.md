# Harder and Fairer Daily Quiz Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shorter timers, many more distractors, build-the-word kaki, give up, a native text box, hard mode and a live points indicator, all live on merge without reloading days.

**Architecture:** Rules live in `shared/rules.ts` (used by worker and client). New decoy lists are generated into the bank by `tools/compile-bank.ts`, then mirrored into a bundled `worker/src/overlay.json` that `loadItem` merges over D1 items. The client swaps the canvas-only typing for a real input and gains hard-mode, give-up and points UI.

**Tech Stack:** TypeScript, Cloudflare Workers + D1, Vite, Vitest (+ workers pool), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-harder-fairer-design.md`

## Global Constraints

- Reading types (yomi, bunyomi, slice, explode, match): 30 s. Picks (kaki, fill, hub, radical): 120 s.
- Choices for fill/hub/radical: 9 (index ≤ 5), 12 (index ≤ 11), 16 (otherwise). Kaki tiles: 12 (index ≤ 8), 14 otherwise.
- Worth: 15 × band for elapsed ≤ 5000 ms, linear to 10 × band at the limit; hard × 1.15, `Math.round`.
- No Load questions, no `replace_from`; old q_state JSON must still render and check.
- Glyphs stay bitmaps; JP/EN never both; no idioms in teacher English.

## Review Focus

- A run in flight at deploy (old q_state with `choices` sized for 8, or kana `tiles` before Q10) must keep rendering and checking: covered in Task 3 tests.
- An old client that never sends `lazy` must still get `next` and a running clock: Task 3 test.
- `POST /api/run/next` called twice must not reset the clock: Task 3 test.
- Typed box with IME-committed kanji, katakana or mixed romaji: Task 5 unit tests on `normalizeTyped`.
- Hard flag sent on resume must not flip an existing run's mode: Task 3 test.

---

### Task 1: Rules

**Files:** Modify `shared/rules.ts`, `shared/types.ts`; Test `tests/rules.test.ts`

**Produces:** `limitSec(type: QType): number` (band and index params removed; update callers), `isTyped(index, type, hard = false)`, `choiceCount(index, type)` per constraints, `kakiTiles(index): number`, `worth(band, elapsedMs, limitSec, hard): number`, `scoreFor` removed in favour of `worth`, `HARD_MULT = 1.15`, `FLAT_MS = 5000`. Types: `Item.kanji?: string[]`, `Submission.giveUp?: true`, `QuestionView.worth: { full: number; base: number; flatMs: number }` (full and base already include the hard multiplier), `RunState.hard: boolean`, `AnswerResult.gaveUp?: boolean`.

- [ ] Tests: `limitSec('yomi') === 30`, `limitSec('match') === 30`, `limitSec('fill') === 120`; `choiceCount(0,'fill') === 9`, `(6,'hub') === 12`, `(12,'radical') === 16`; `kakiTiles(8) === 12`, `kakiTiles(9) === 14`; `isTyped(0,'yomi',true)`, `!isTyped(0,'yomi')`, `!isTyped(0,'kaki',true)`; `worth(4, 0, 30, false) === 60`, `worth(4, 5000, 30, false) === 60`, `worth(4, 30000, 30, false) === 40`, `worth(4, 17500, 30, false) === 50`, `worth(4, 0, 30, true) === 69`.
- [ ] Run `npx vitest run tests/rules.test.ts` → fails; implement; passes. Fix compile errors in callers (`npm run typecheck`). Commit.

### Task 2: Decoys in the bank, overlay and atlas

**Files:** Modify `tools/compile-bank.ts`, `tools/check-bank.ts`, `tools/build-atlas.ts`; Create `tools/overlay.ts`, `worker/src/overlay.json`; Regenerate `content/bank/*.json`, `worker/src/atlas.json`; Test `tests/compile-bank.test.ts`, `tests/check-bank.test.ts`

**Produces:** fill/hub/radical `decoys.length === 15` (existing 7 first, in order); kaki `kanji: string[]` of 12 decoy kanji; `overlay.json` = `Record<id, { decoys?: string[]; kanji?: string[] }>` for kaki/fill/hub/radical; `npm run overlay` script.

- [ ] Tests: `fillDecoys` / `hubDecoys` / `radicalDecoys` accept a `count` (default 15) and keep returning words that don't complete the prompt; `kakiKanji(answer, prompt, decoyWords, onyomi, comps, readings, seed)` returns 12 distinct kanji, none in the answer, no ordered selection of `answer.length` tiles (other than the answer) found in `readings` with the prompt's reading; hand decoy-word kanji come first. Lookalikes rank by shared components with the answer kanji, within `level ≤ band + 2`.
- [ ] check-bank: fill/hub/radical need 15 decoys; kaki needs 12 `kanji` and the no-other-spelling rule; glyph check covers `kanji`.
- [ ] Run compile-bank, check-bank (0 errors), overlay, atlas. Test `overlay.json` equals what `tools/overlay.ts` builds from the bank. Note the worker bundle size from `npx wrangler deploy --dry-run --outdir /tmp/x`. Commit.

### Task 3: Worker — overlay, kaki tiles, give up, hard mode, lazy open

**Files:** Create `migrations/0002_hard.sql`; Modify `worker/src/run.ts`, `worker/src/view.ts`, `worker/src/board.ts`, `worker/src/index.ts`; Test `tests/worker/run.test.ts`, `tests/worker/board.test.ts`

**Consumes:** Task 1 rules, Task 2 overlay. **Produces:** `POST /api/run/next`, `start` body `{hard}`, `answer` body `{giveUp, lazy}`, leaderboard rows `{nick, score, hard}`.

- [ ] Tests (workers pool):
  - kaki renders `input: 'tiles'`, `tiles.length === 12` at index ≤ 8, picking the answer's kanji in order is correct, wrong order is wrong.
  - fill at index 13 renders 16 choices (overlay merged over a D1 item with 7 decoys).
  - old q_state `{seed, choices:[...8]}` for a fill item still renders 8 choices and checks.
  - `giveUp: true` → `correct:false, gaveUp:true, gained:0`, step goes down.
  - hard run: Q1 yomi is `input:'typed'` with `answerLen` undefined; correct answer gains `worth(..., true)`; `start` with `hard:true` on an existing normal run keeps `hard:false`.
  - `lazy:true` answer has no `next`; answering the unopened question → 409; `/api/run/next` returns the view and starts the clock; a second call returns the same remaining (≤), not reset; non-lazy answer still includes `next`.
  - `start` on an unopened run opens it.
  - leaderboard rows carry `hard`.
- [ ] Implement; `npm run test:worker` passes. Commit.

### Task 4: Client — hard mode, give up, lazy next, points indicator

**Files:** Modify `client/src/main.ts`, `client/src/api.ts`, `client/src/i18n.ts`, `client/src/lines.ts`, `client/src/share.ts`, `client/src/style.css`, `index.html`; Create `client/src/worth.ts`; Test `tests/client/worth.test.ts`, `tests/client/share.test.ts`, `tests/client/i18n.test.ts`

**Produces:** `worthNow(w: QuestionView['worth'], limitSec, remainingMs): number` (client mirror of `worth` from the view's numbers); `countUp(from, to, ms, set)` helper.

- [ ] Tests: `worthNow({full:60,base:40,flatMs:5000}, 30, 30000) === 60`, `(…, 12500) === 50`, `(…, 0) === 40`; share text includes 難 (ja) / HARD (en) for hard runs and not otherwise; hint for hard typed questions never names a kana count.
- [ ] Title: hard-mode toggle button (`aria-pressed`) with one line of explanation, remembered in localStorage, sent with `api.start`. Board rows and results show the mark.
- [ ] Notebook: `#giveup` button, two taps within 3 s, then `submit` with `giveUp`. Sensei line `T.gaveUp` (ja: 「あきらめるの？」, en: "Giving up already?").
- [ ] Answers send `lazy:true`; on advance call `api.next(runId)` then `showQuestion`.
- [ ] Indicator: `+NN` under the clock on the timer plate (desktop) and in the top bar (phone), updated with the clock. On a correct answer, a chalk `+NN` rises from the notebook to the score plate (~700 ms, ease-out, fade), then the score counts up; reduced motion skips the motion.
- [ ] Discord line on the title and results screens (Nicola, 2026-12-04): en "If you love reading visual novels in Japanese, join <VN Club Resurrection>", ja 「日本語でビジュアルノベルを読むのが好きなら、<VN Club Resurrection>へどうぞ」; the name links to https://discord.gg/vXNvyxU44k (new tab, rel=noopener).
- [ ] `npm run test:unit`, `npm run typecheck` pass. Commit.

### Task 5: Client — native text box, kaki tiles and many choices

**Files:** Replace `client/src/typing.ts` (native input); Delete `client/src/kanakb.ts`; Modify `client/src/main.ts`, `client/src/style.css`, `index.html`, `client/src/board.ts` / `layouts.ts` (kanji slots for kaki, choice grid); Test `tests/client/typing.test.ts`

**Produces:** `normalizeTyped(raw: string): { kana: string; rest: string; bad: boolean }`.

- [ ] Tests: `'chuucho'` → kana ちゅうちょ; `'チュウチョ'` → ちゅうちょ; `'ちゅうch'` → kana ちゅう, rest ch; `'躊躇'` → bad; `'ちゅう 'ちょ` trims spaces.
- [ ] `<input id="answerbox">` styled as the answer sheet, `autocomplete=off autocorrect=off autocapitalize=off spellcheck=false lang=ja enterkeyhint=done`; romaji converted in place when not composing; Enter submits; focused on desktop when a typed question shows; "kana only" note when bad. Remove kana keyboard and IME hint.
- [ ] Kaki: tiles show kanji, board slots fill with picked kanji. Choices: 9/12/16 lay out as a grid that fits desktop and phone notebooks (number keys still pick 1–9).
- [ ] Unit + e2e (`npm run e2e:seed && npm run e2e`) pass; screenshots desktop + phone of kaki, 16-choice fill, typed box, hard title, give up, indicator. Commit.

### Task 6: Ship

- [ ] Full `npm test`, `npm run typecheck`, `npm run check-bank`, e2e. Push, open PR, check the deployed game in Nicola's browser pane after merge.
