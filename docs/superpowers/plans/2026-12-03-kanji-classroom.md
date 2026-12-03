# 放課後の漢字テスト Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the daily 20-question kanji game (classroom, Sensei, server-checked answers, % stats, results, share card, leaderboard) as one Cloudflare Worker serving the client and the API.

**Architecture:**
- A single Worker serves the Vite-built client as static assets and runs a JSON API under `/api/*`, backed by D1.
- Question content is a hand-written bank. Offline tools check it and assemble it into dated sets, which are loaded as a D1 seed.
- Glyphs come from a font atlas built offline. They are drawn with fresh noise on every request, and the client paints them on a canvas.

**Tech Stack:**
- TypeScript (strict) and Node 22
- Vite 6 and vanilla TS, with no UI framework
- Cloudflare Workers, Workers static assets and D1, via Wrangler 4
- Vitest 3 with `@cloudflare/vitest-pool-workers`
- opentype.js
- Playwright (preinstalled Chromium)

**Spec:** `docs/superpowers/specs/2026-12-03-kanji-classroom-design.md`

## Global Constraints

- **Kanken:** never show 漢検, Kanken or Kanji Kentei anywhere in the client, the API responses or the share text.
- **Characters:** question content (prompt, tiles, choices, revealed answer) reaches the client only as glyph bitmaps. No character codes, ever.
- **No game over:** every run shows all 20 questions. A timeout counts as a miss and the run continues.
- **Day boundary:** the day rolls over at 04:00 JST: `dayKey(t) = UTC date of (t + 9h − 4h)`, formatted `YYYY-MM-DD`.
- **Band per question** (Q1–Q20): `[1,1,2,2,3,3,4,4,5,5,5,6,6,6,7,7,7,8,8,8]`.
- **Timer:** 90 s for bands 1–4, 120 s for bands 5–8, plus 30 s for `bunyomi`. The server allows 3 s of grace.
- **Score:** a correct answer scores `10×band`, plus a bonus of `round(5×band × (1 − elapsed/(limit/3)))` when `elapsed < limit/3`. Wrong or timeout scores 0.
- **Sensei step:** starts at 0. A correct answer is `min(19, step+1)` and a miss is `max(0, step−1)`. Forms by step:
  - kind: 0–3
  - smug: 4–7
  - angry: 8–11
  - scary: 12–15
  - ascended: 16–18
  - void: 19
- **Palette:** Resurrect 64 only, and the DotGothic16 font. UI copy is bilingual (JP line + EN line, as in the mockup).
- **Bank:** 600 items: 60 each for bands 1–4 and 90 each for bands 5–8.
- **Honest stats:**
  - The % stats and the histogram count only runs with `counted=1`, meaning the first run for that pid and that ip_hash that day.
  - The leaderboard allows one entry per (day, ip_hash).
- **Accessibility:** respect `prefers-reduced-motion`.

## Review Focus

- **Reload mid-question:** the run resumes on the same question with the *remaining* time, not a fresh timer, and the tiles stay the same. Test in Task 8.
- **Late answers:** an answer submitted after `limit + 3 s` (slow network, a sleeping laptop) is scored as a timeout, whatever the client says. Test in Task 8.
- **Double-submit:** a double-click or retry of the same answer returns the same result and never scores twice. Test in Task 8.
- **Run across 04:00 JST:** a run started at 03:59 JST stays on its own day and its own questions. Test in Task 8.
- **Repeated kana in a reading:** in a reading like ここ, any tile carrying the right character is accepted, and kana decoys never make a second valid reading. Tests in Tasks 3 and 8.

---

### Task 1: Scaffold, shared types and game rules

**Files:**
- Create:
  - `package.json`, `tsconfig.json`, `vite.config.ts`, `wrangler.toml`, `vitest.config.ts`, `.gitignore`
  - `shared/types.ts`
  - `shared/rules.ts`
- Test: `tests/rules.test.ts`

**Interfaces:**
- Produces, in `shared/types.ts`:
  - `type QType = 'yomi'|'bunyomi'|'kaki'|'hub'`
  - `interface Item { id: string; band: 1|2|3|4|5|6|7|8; type: QType; prompt: string; target?: [number, number]; hub?: string[]; answer: string; decoys: string[]; note?: string }`
    - `hub`: compounds with `□` for the blank, e.g. `['□解','理□','□想','誤□']`
    - `answer`: kana for yomi/bunyomi, the word for kaki, one kanji for hub
  - The API view types used by Tasks 8–11:
    - `Glyph = string` (base64 of 32 bytes)
    - `QuestionView { index; band; type; limitSec; remainingMs; lines: (Glyph|null)[][]; underline?: {line:number; from:number; to:number}; tiles?: {id:string; g:Glyph}[]; choices?: {id:string; g:Glyph[]}[]; answerLen?: number }`
    - `AnswerResult { correct; answer: Glyph[]; pct: number; score: number; step: number; next?: QuestionView; done: boolean }`
    - `RunState { runId; day; index; step; score; history: (0|1)[]; question?: QuestionView; done: boolean }`
- Produces, in `shared/rules.ts`:
  - `BANDS: number[]`
  - `dayKey(t: number): string`
  - `limitSec(band, type): number`
  - `scoreFor(band, elapsedMs, limitSec): number`
  - `nextStep(step, correct): number`
  - `formOf(step): 'kind'|'smug'|'angry'|'scary'|'ascended'|'void'`

- [ ] **Step 1: Write the failing tests**

```ts
expect(dayKey(Date.parse('2026-12-03T18:59:00Z'))).toBe('2026-12-03') // 03:59 JST Dec 4
expect(dayKey(Date.parse('2026-12-03T19:00:00Z'))).toBe('2026-12-04') // 04:00 JST Dec 4
expect(limitSec(4,'yomi')).toBe(90); expect(limitSec(5,'yomi')).toBe(120); expect(limitSec(5,'bunyomi')).toBe(150)
expect(scoreFor(3, 0, 90)).toBe(45); expect(scoreFor(3, 30_000, 90)).toBe(30); expect(scoreFor(3, 60_000, 90)).toBe(30)
expect(nextStep(0,false)).toBe(0); expect(nextStep(19,true)).toBe(19); expect(nextStep(5,false)).toBe(4)
expect(formOf(3)).toBe('kind'); expect(formOf(4)).toBe('smug'); expect(formOf(18)).toBe('ascended'); expect(formOf(19)).toBe('void')
expect(BANDS.length).toBe(20)
```

- [ ] **Step 2:** Run `npx vitest run tests/rules.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `shared/rules.ts` from the Global Constraints values.
- [ ] **Step 4:** Run the same test. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: scaffold project and shared game rules`.

### Task 2: Glyph atlas and noisy glyph rendering

**Files:**
- Create:
  - `tools/fetch-font.ts`: downloads `DotGothic16-Regular.ttf` from `raw.githubusercontent.com/google/fonts/main/ofl/dotgothic16/` into `tools/.cache/`
  - `tools/build-atlas.ts`
  - `worker/src/glyphs.ts`
- Generated: `worker/src/atlas.json`
- Test: `tests/glyphs.test.ts`

**Interfaces:**
- Produces:
  - `rasterize(font, ch: string): Uint8Array`: 32 bytes, 16×16, row-major, MSB = leftmost. Sample at pixel centres, nonzero fill.
  - `buildAtlas(chars: Iterable<string>): Record<string, string>`: char to base64.
  - In `worker/src/glyphs.ts`:
    - `glyph(ch: string, rnd: () => number): Glyph`: atlas lookup, then noise. Drop each set pixel with p = 0.06. Add a pixel next to an existing set pixel with p = 0.02. With p = 0.5, shift the whole glyph 1 px in one random direction, clipped to the 16×16 box.
    - `lineGlyphs(text: string, rnd): Glyph[]`
    - `makeRng(seed?: number)`: uses `crypto.getRandomValues` when unseeded.
- Atlas character set: the hiragana and katakana blocks, `ー々〆ヶ`, the basic CJK punctuation used in prompts (`、。「」（）・…？！`), `□`, plus every character in `content/bank/*.json`. Task 3's checker fails if a character is missing.

- [ ] **Step 1: Write the failing tests**
  - `rasterize` of `一` has set bits only in a single horizontal run of rows, and its popcount is > 8.
  - `rasterize` of `詭` has popcount > 60.
  - `glyph('き', seeded)` decodes to 32 bytes.
  - Two calls with different seeds return different strings.
  - Pixel overlap between the two calls is ≥ 80% of the clean glyph's popcount.
  - `glyph` of a character missing from the atlas throws `missing glyph`.
- [ ] **Step 2:** Run `npx vitest run tests/glyphs.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Flatten the quadratic and cubic curves of the opentype.js path into polygons, then do a winding-number test per pixel centre.
- [ ] **Step 4:** Run the tests, then `npx tsx tools/build-atlas.ts`. Expected: PASS, and `atlas.json` is written with its character count printed.
- [ ] **Step 5:** Commit: `feat: glyph atlas and per-request glyph noise`.

### Task 3: Bank format and checker

**Files:**
- Create:
  - `tools/ipadic.ts`: downloads the `mecab-ipadic-seed` tarball from the npm registry into `tools/.cache/` and parses its UTF-8 CSVs into a `Map<surface, Set<hiragana reading>>`
  - `tools/kanji-levels.ts`: downloads `davidluzgouveia/kanji-data` `kanji.json` and maps it to an approximate level band
  - `tools/check-bank.ts`
  - `content/bank/` (empty band files `band1.json` … `band8.json` = `[]`)
- Test: `tests/check-bank.test.ts`

**Interfaces:**
- Produces `checkItem(item: Item, ctx): string[]` (error list; empty means OK) and the CLI `npx tsx tools/check-bank.ts`.
  - The CLI exits non-zero on any error.
  - It prints counts per band against the targets 60/60/60/60/90/90/90/90.
  - It writes `content/review.md`: one line per item for a human skim.
- **Rules:**
  - id is unique and matches `^b[1-8]-\d{3}$`
  - the band matches the file
  - **yomi:** prompt is kanji and kana with no `□`; answer is hiragana only; the reading is in the IPADIC readings of the prompt. When the word is missing, this is only a warning: a `WARN missing` line in the review sheet.
  - **yomi and bunyomi tiles:** there are at least `max(10, answer.length+4) − answer.length` decoy kana. No arrangement of `answer chars + decoys` of the answer's length, other than the answer, is an IPADIC reading of the target. Check this cheaply: for each IPADIC reading of the target with the same length, test whether it can be built from the multiset.
  - **bunyomi:** `target` is in range, and `prompt.slice(...target)` follows the same reading rule as yomi.
  - **kaki:** prompt is hiragana; exactly 3 decoys; the answer's IPADIC readings include the prompt; no decoy's IPADIC readings include the prompt.
  - **hub:** 4 compounds, each with exactly one `□`; replacing `□` with the answer gives a word present in IPADIC; 7 single-kanji decoys; for each decoy, at most 1 of the 4 compounds is an IPADIC word.
  - Every character is in the font (a cmap lookup).
  - **Level:** the hardest kanji's approximate level band must be ≤ the item's band + 1. Bands are mapped as: school grade 1–2 → 1, 3–4 → 2, 5–6 → 3, then jōyō split by frequency rank into 4–6, jinmeiyō → 7, others → 8. A band that is too low only warns.

- [ ] **Step 1: Write the failing tests**
  - A good yomi item for 詭弁/きべん passes.
  - Answer `きへん` is flagged as a wrong reading.
  - A kaki item whose decoy 機弁 also reads きべん is flagged, given a fake IPADIC map that contains it.
  - A hub item where a decoy completes 2 compounds is flagged.
  - Reading ここ with tiles `こ,こ` plus decoys passes, and duplicate characters are allowed.
  - A duplicate id is flagged.
- [ ] **Step 2:** Run `npx vitest run tests/check-bank.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Inject the IPADIC map, the levels and the font cmap through `ctx` so tests can fake them.
- [ ] **Step 4:** Run the tests. Expected: PASS. `npx tsx tools/check-bank.ts` on the empty bank prints 0/target per band and exits non-zero (bank incomplete).
- [ ] **Step 5:** Commit: `feat: bank format and checker`.

### Task 4: Write the bank, bands 1–4 (240 items)

**Files:** Modify `content/bank/band1.json` … `band4.json`.

- **Type mix per band:**

  | Bands | yomi | kaki | hub | bunyomi |
  |---|---|---|---|---|
  | 1–2 | 40% | 30% | 20% | 10% |
  | 3–4 | 35% | 30% | 20% | 15% |

- **Words:** natural, common in adult life, nothing childish, no proper nouns.
- **Sentences:** natural adult Japanese, 12–28 characters.
- **Decoys:**
  - kana decoys favour near-misses: voiced or unvoiced pairs, small つ, long vowels
  - kaki decoys are homophones or lookalikes that are *not* valid spellings
- [ ] **Step 1:** Write the items.
- [ ] **Step 2:** Run `npx tsx tools/check-bank.ts`. Expected: bands 1–4 show 60/60 with 0 errors. Every `WARN` gets a look and a fix, or stays as a known warning in `review.md`.
- [ ] **Step 3:** Commit: `content: bank bands 1-4`.

### Task 5: Write the bank, bands 5–6 (180 items)

Same as Task 4. Mix for bands 5–6: yomi 35%, kaki 25%, hub 15%, bunyomi 25%. Expected: 90/90 per band with 0 errors. Commit: `content: bank bands 5-6`.

### Task 6: Write the bank, bands 7–8 (180 items)

Same as Task 4. Mix for bands 7–8: yomi 40%, kaki 15%, hub 10%, bunyomi 35%. Use genuinely hard but real vocabulary, such as 齟齬, 揶揄, 忖度 and 蹉跌. Expected: 90/90 per band with 0 errors. Then run `npx tsx tools/build-atlas.ts` again. Commit: `content: bank bands 7-8`.

### Task 7: Assembler and seed

**Files:**
- Create:
  - `tools/assemble.ts`
  - `migrations/0001_init.sql`
- Generated: `seed/days.sql`
- Test: `tests/assemble.test.ts`

**Interfaces:**
- Produces `assemble(bank: Item[], start: string, maxDays?: number): {day: string; items: string[]}[]`. It is deterministic. Each day follows `BANDS`, has no two adjacent items of the same type, and uses every item at most once. Days stop when any band runs out.
- The CLI writes `seed/days.sql`, with `INSERT`s into `items(id, data)` and `days(day, items)`, starting from `LAUNCH_DATE` (a CLI argument, default today's `dayKey`). It prints `N days assembled (last: YYYY-MM-DD)`.
- **Schema** (`migrations/0001_init.sql`):

```sql
CREATE TABLE items(id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE days(day TEXT PRIMARY KEY, items TEXT NOT NULL);
CREATE TABLE runs(id TEXT PRIMARY KEY, pid TEXT NOT NULL, ip_hash TEXT NOT NULL, day TEXT NOT NULL, idx INTEGER NOT NULL DEFAULT 0,
  step INTEGER NOT NULL DEFAULT 0, score INTEGER NOT NULL DEFAULT 0, history TEXT NOT NULL DEFAULT '', counted INTEGER NOT NULL,
  q_started_at INTEGER NOT NULL, q_state TEXT NOT NULL, finished INTEGER NOT NULL DEFAULT 0, UNIQUE(pid, day));
CREATE TABLE answers(run_id TEXT NOT NULL, idx INTEGER NOT NULL, correct INTEGER NOT NULL, ms INTEGER NOT NULL, result TEXT NOT NULL, PRIMARY KEY(run_id, idx));
CREATE TABLE qstats(day TEXT NOT NULL, idx INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, ok INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, idx));
CREATE TABLE leaderboard(day TEXT NOT NULL, run_id TEXT PRIMARY KEY, ip_hash TEXT NOT NULL, nick TEXT NOT NULL, score INTEGER NOT NULL, UNIQUE(day, ip_hash));
```

`q_state` holds the current question's private state as JSON: the tile id→char map and the choice id→index map.

- [ ] **Step 1: Write the failing tests**
  - With a synthetic bank of 3 days' worth, `assemble` returns 3 days.
  - Each day has 20 ids whose bands equal `BANDS`.
  - No id repeats.
  - No two adjacent items share a type.
  - The same input gives the same output.
  - Removing one band-8 item gives 2 days.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Use a seeded shuffle per band, then a greedy fill with a type-adjacency swap.
- [ ] **Step 4:** Run the tests, then the CLI on the real bank. Expected: PASS, and `30 days assembled`.
- [ ] **Step 5:** Commit: `feat: assemble bank into dated days`.

### Task 8: Worker, starting a run and answering

**Files:**
- Create:
  - `worker/src/index.ts`: router
  - `worker/src/run.ts`
  - `worker/src/view.ts`: Item to `QuestionView`, plus `q_state`
  - `worker/src/ident.ts`: pid cookie and ip_hash
- Test: `tests/worker/run.test.ts`, using `@cloudflare/vitest-pool-workers` with migrations applied and a small seed

**Interfaces:**
- **`POST /api/run/start`**
  - Reads or sets the cookie `pid` (random UUID; `HttpOnly; Secure; SameSite=Lax; Max-Age=400 days`).
  - `ip_hash` = SHA-256(`CF-Connecting-IP` + day + `env.SALT`).
  - Creates or resumes the run for (pid, today) and returns `RunState`.
  - `counted=1` only if no other run exists today with the same ip_hash.
- **`POST /api/run/answer`**
  - Body: `{runId, index, tiles?: string[], choice?: string}`. Returns `AnswerResult`.
  - If `index` is the previous index, it returns the stored `answers.result` (idempotent).
  - Any other mismatch returns 409.
- **`view(item, rnd): {view: QuestionView, state: QState}`**
  - Tiles: answer characters plus decoys, shuffled, with ids `t0`…`tn` after the shuffle.
  - Choices: shuffled `c0`…`c3`.
  - hub: `lines` = the 4 compounds, with `null` for the blank.
  - kaki: `lines` = [prompt kana].
  - bunyomi: the whole sentence, with an underline span.
  - The answer is revealed only in `AnswerResult.answer`.
- Timing comes from the server only: `elapsed = now − q_started_at`. Any `elapsed > limit + 3000` counts as a timeout.
- `qstats` is updated only when `counted=1`.

- [ ] **Step 1: Write the failing tests**
  - Start returns index 0 and a question with tiles. No property anywhere in the JSON contains a character from the item's prompt or answer (deep-scan the strings).
  - Answering correctly with the right tile ids gives `correct:true`, step 1 and score > 0.
  - Swapping two `こ` tiles in a ここ reading is still correct.
  - Resending the same answer returns an identical body and does not change the score.
  - A wrong answer: step stays 0, score is unchanged.
  - With fake time 151 s on a band-5 bunyomi item, a correct answer comes back as a timeout (`correct:false`).
  - Calling start again mid-question returns the same tiles and a `remainingMs` lower than the limit.
  - A run started at 18:59Z and answered at 19:01Z keeps its original `day`.
  - After 20 answers, `done:true`, and a 21st answer returns 409.
  - A second pid from the same IP gets `counted=0`, and its answers do not change `qstats`.
- [ ] **Step 2:** Run `npx vitest run tests/worker`. Expected: FAIL.
- [ ] **Step 3:** Implement. Inject the clock through `env.NOW_OVERRIDE` in tests only.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: worker run and answer API`.

### Task 9: Worker stats, leaderboard and health

**Files:**
- Create: `worker/src/board.ts`
- Modify: `worker/src/index.ts`
- Test: `tests/worker/board.test.ts`

**Interfaces:**
- **`GET /api/day/stats`:** `{day, n, histogram: number[] (bins of 50 points, 0..1500), mine?: {score, topPct}}`
  - `topPct = ceil(100 × (count of counted runs with score > mine) + 1) / n` (as a %; at least 1)
- **`POST /api/leaderboard`:** body `{runId, nick}`. The run must be finished. `nick` is trimmed to 1–12 characters, with control characters removed, and checked against a small blocklist (`worker/src/blocklist.ts`). Returns 409 if this ip_hash already posted today.
- **`GET /api/leaderboard`:** `{top: {nick, score}[] (≤100), me?: {rank, score}}`
- **`GET /api/health`:** `{daysLeft: number, lastDay: string}`

- [ ] **Step 1: Write the failing tests**
  - Histogram counts only counted runs.
  - With 10 finished runs and mine the best, `topPct` = 10 (top 10%).
  - A posted nickname of `"  ab\u0007c "` is stored as `abc`.
  - A second post from the same IP gets 409.
  - The leaderboard is sorted by score descending.
  - Health reports `daysLeft` from today to the last day.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: stats, leaderboard, health`.

### Task 10: Client, classroom scene and Sensei on canvas

**Files:**
- Create:
  - `index.html`
  - `client/src/main.ts`
  - `client/src/stage.ts`: a 240×150 logical canvas, an integer pixel scale, and a layout switch at a viewport width of 900 px
  - `client/src/sensei.ts`: wraps `client/art/art.js` `compose(step, frame)`
  - `client/src/scene.ts`: wraps `client/art/scene.js` `scene(step, pct)`
  - `client/src/style.css`
- Test: `tests/client/stage.test.ts`

**Interfaces:**
- Produces:
  - `drawScene(ctx, step, pct)`
  - `drawSensei(ctx, step, frame)`
  - `startIdle(step)`: the two-frame idle per form, with the durations from the mockup
    - kind 1.6 s, smug 1.2 s, angry 0.16 s, scary 2.6 s, ascended 1 s, void 1.7 s
    - the second frame is never shown when the user prefers reduced motion
  - `layout(): 'desktop'|'mobile'`
- The art files are plain scripts today. Convert them to ES modules that export `compose`, `scene` and `DATA`. The sprite grids are imported as `?raw` strings.

- [ ] **Step 1:** Write the failing test: `pixelScale(1440, 900)` = 6, `pixelScale(1280, 800)` = 5, `pixelScale(390, 844)` = 3 on the mobile crop, and `layout()` follows the 900 px threshold.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement, and check visually against the canvas v12 Play and PlayMobile boards (screenshots at step 0, 11 and 19).
- [ ] **Step 4:** Run the tests and `npx vite build`. Expected: PASS, and the build succeeds.
- [ ] **Step 5:** Commit: `feat: classroom scene and Sensei on canvas`.

### Task 11: Client, board, input, timer and the run loop

**Files:**
- Create:
  - `client/src/api.ts`
  - `client/src/board.ts`: glyph painting on the board canvas, with the chalk colours `#f3f1e7`, the target in `#fbff86` and an underline
  - `client/src/input.ts`: tiles and choices in the notebook
  - `client/src/timer.ts`
  - `client/src/lines.ts`: Sensei's bilingual lines, at least one correct line per step 0–19, plus one miss line per form
  - `client/src/i18n.ts`
- Test: `tests/client/input.test.ts`, `tests/client/board.test.ts`

**Interfaces:**
- Consumes: the Task 1 view types and the Task 8 endpoints.
- Produces:
  - `paintGlyph(ctx, g: Glyph, x, y, scale, color)`
  - `InputModel { pick(id), erase(), canSubmit(): boolean, value(): string[] }`. For tiles: a pick appends and disables that tile; erase pops the last pick; submit is enabled when picks equal `answerLen`. For choices: a single pick.
  - Keyboard:
    - digits 1–9 and 0 pick tiles 1–10
    - Backspace erases
    - Enter answers
    - choices are picked with 1–4
- **Loop:** start → render question → answer → show the result for at least 1.6 s:
  - the bubble line
  - the revealed answer glyphs
  - the pinned slip with the % and the raised hands
  - Sensei's step change; on a miss, the gloat line first
- Board canvas: `user-select:none`, and the context menu is prevented.

- [ ] **Step 1: Write the failing tests**
  - Given a 4-tile model with `answerLen` 3: after 3 picks `canSubmit` is true; a 4th pick is ignored; erase re-enables the last tile.
  - `paintGlyph` with a single-bit glyph at (0,0) paints exactly one `scale×scale` block, using a fake 2D context.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Also check that no question character ends up in the DOM: assert in the Task 13 e2e test that `document.body.innerText` contains no prompt characters.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: board, input, timer, run loop`.

### Task 12: Client, results, share and leaderboard

**Files:**
- Create:
  - `client/src/results.ts`
  - `client/src/share.ts`
  - `client/src/leaderboard.ts`
  - `client/about.html`: rules, plus the data attributions for KANJIDIC/EDRDG (CC BY-SA), IPADIC, kanji-data, DotGothic16 (OFL) and Resurrect 64
- Test: `tests/client/share.test.ts`

**Interfaces:**
- `shareText(day, history: (0|1)[], step, score, topPct, lang): string`. Expected Japanese output:
  - line 1: `放課後の漢字テスト 12/03`
  - line 2: 20 squares, 🟩 for 1 and 🟥 for 0, with a space after every 5
  - line 3: `先生：激怒 ｜ 612点 ｜ 上位23%`

  English uses `Sensei: angry | 612 pts | top 23%`. The text contains no question content.
- `renderCard(canvas, ...)`: a 1200×630 PNG with these elements:
  - the final-form Sensei at 8× on her mood sky
  - a 20-magnet row
  - the score
  - a distribution bar chart (bins from `/api/day/stats`) with your bin in `#fbff86` and the other bars in `#547e64`
  - top x%
- **Results screen layout:** the board shows "放課後" in chalk, with the score, the graph and the leaderboard. Sensei stays in her final form with a closing line, and the notebook holds the share buttons (copy text, save image) and the nickname entry.

- [ ] **Step 1:** Write the failing test: `shareText('2026-12-03', [1,1,0,…], 11, 612, 23, 'ja')` returns exactly the 3 lines above for a given history. No 漢検 appears in any output.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: results, share card, leaderboard`.

### Task 13: End-to-end, deploy docs and PR

**Files:**
- Create:
  - `tests/e2e/run.spec.ts` (Playwright, against `wrangler dev` with a local D1 seeded with a test bank)
  - `README.md`: setup, refilling the bank, and deploying with `wrangler d1 create`, `wrangler d1 migrations apply --remote`, `wrangler d1 execute --remote --file seed/days.sql` and `wrangler deploy`
- Modify: `package.json` scripts: `dev`, `test`, `e2e`, `check-bank`, `assemble`, `deploy`

- [ ] **Step 1:** Write the e2e test. At 1440×900 and at 390×844, play all 20 questions. For each, pick tiles from the test hook `window.__TEST_ANSWERS__`, which is enabled only when `env.E2E=1`. Expected:
  - the results screen appears
  - the share text matches its pattern
  - no prompt character is ever in `innerText`
  - none is ever in any `/api` response body
- [ ] **Step 2:** Run `npx playwright test --trace off`. Expected: PASS on both viewports.
- [ ] **Step 3:** Take screenshots of question 1, question 12 and the results screen, desktop and mobile, for the PR.
- [ ] **Step 4:** Commit, push, and open a PR to `main` with the screenshots.
