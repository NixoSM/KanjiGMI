# 放課後の漢字テスト: design

Date: 2026-12-03. Owner: Nicola. Status: draft for approval.

## Intent

A daily, competitive browser game in the spirit of Wordle and krillion.io. It tests kanji and 言葉 (vocabulary) knowledge as a **pure skill test**. It is not a learning tool. Everyone gets the same 20 questions each day. The questions get harder as the day's set goes on, and the run ends with a score worth showing off.

The fantasy: you sit in a classroom after school while Sensei writes questions on the blackboard. Every correct answer pushes her further, from kind to smug, angry, scary, ascended, and finally ？？？？？？. How far you pushed her is your result.

## Goals

- Twenty questions per day, the same set for everyone, with difficulty rising from about elementary-school level to the hardest kanji.
- Answer input depends on the question type and difficulty: kana tiles, kanji tiles, or multiple choice.
- **No game over.** Every player sees all 20 questions every day.
- After each answer, show the % of today's players who got that question right.
- At the end, show a results screen and a share card. The card shows a small distribution graph of today's scores, your position on it, and "top x%". There is also a global daily leaderboard with nicknames.
- **Anti-lookup is a hard requirement.** Yomitan and similar tools must not be able to scan the question, copying it must be impossible, and inspect element must reveal nothing useful.
- The UI is in Japanese and English.
- It is desktop first, and mobile works well too.
- The look follows the approved polished mockup (canvas v12): pixel art, the Resurrect 64 palette, the DotGothic16 font, and Sensei's 20 steps.

## Non-goals

- Learning features: explanations, spaced repetition, study lists.
- Accounts or logins.
- An archive of past days at launch. It can come later.
- Monetisation and native apps.

## Anti-goals (a failure even if it technically works)

- Any surface that lets a player look a question up: selectable text, text nodes, readable answer data in the page or network traffic, or answers shipped to the client before they're submitted.
- Any mention of 漢検, Kanken or Kanji Kentei in the product. That data is used internally only.
- A game over, or anything that hides later questions from players who miss.
- A generic, "AI-looking" UI.

## Constraints

- Free to run at small scale.
- Repo: `NixoSM/KanjiGMI` (empty at start). Development branch: `claude/project-thread-wzprkl`.
- Deploying needs Nicola's own Cloudflare account. Everything else can be built and tested without it.
- **Data licences:**
  - Kanji metadata comes from `davidluzgouveia/kanji-data` (MIT). It is derived from KANJIDIC, under CC BY-SA, which needs attribution on an about page.
  - Words and readings come from IPADIC (permissive licence).
  - Word frequency comes from `hermitdave/FrequencyWords` (MIT code; the data is from OpenSubtitles).
- **Difficulty data limitation:** open data gives a kanji's school grade, not its exact Kanken level. Kanken levels are approximated:
  - grade 1 to 6 maps to 10級 to 5級
  - secondary-school jōyō kanji are split across 4級 to 2級 by frequency
  - jinmeiyō kanji map to 準1級
  - everything else maps to 1級

  A word's difficulty is derived from its hardest kanji and its rarity.

## Approaches considered

**Hosting**

| Option | Trade-off |
|---|---|
| **Cloudflare Workers + D1 (chosen, my call)** | One small server and a SQL database on a free tier. Answers stay on the server. Easy to test locally with Wrangler. |
| Static site plus Supabase | Two services to wire up, and the answer checks would live in database functions. |
| Static site only | Cannot keep answers secret and cannot run an honest leaderboard. Rejected. |

**Question source** (Nicola chose on 2026-12-03: **fully hand-written bank**)

| Option | Trade-off |
|---|---|
| Hybrid | Never runs out; sentence questions stay good. Not chosen. |
| Fully generated | Endless, but weaker and odd picks. Not chosen. |
| **Hand-written bank (chosen)** | Best quality per question. It runs out unless someone keeps writing, so the bank needs a refill workflow and a visible "days left" count. |

**Anti-lookup rendering**

| Option | Trade-off |
|---|---|
| **Pre-rasterised glyph bitmaps drawn on a canvas (chosen)** | No characters reach the client at all, only pixel bitmaps. Matches the pixel art. |
| Vector paths in SVG | Also hides characters, but the DOM is readable and lets paths be diffed against a font. |
| A scrambled web font | Defeated easily by mapping the font back. Rejected. |

## Design

### The run

1. The player opens the site and sees the classroom with Sensei at step 0, kind. A short bilingual intro appears with a "はじめる / start" button. One run per player per day.
2. Each question is written on the board with chalk. The client asks the server for question *n* only after question *n−1* has been answered, so later questions are never in the page.
3. The player answers. The server checks it and returns:
   - correct or not
   - the correct answer, as glyph bitmaps
   - the % of today's players who got it right
   - the new score

   Sensei reacts with her speech bubble, and the pinned slip and raised hands show the %.
4. Sensei's step moves +1 on a correct answer. On a miss she shows a gloat frame, then drops back one step (never below 0). Her form is driven by her step, so the form you reach is your result.
5. After question 20: the results screen, the share card and the leaderboard.

**Per-question timer** (Nicola asked for a lenient one, 2026-12-03): a countdown (のこり) of 90 seconds for the easier bands (1–4) and 120 seconds for bands 5–8, plus 30 extra seconds for 文の読み. The speed bonus applies only within the first third of the time, so nobody feels rushed to score well. When time runs out it counts as a miss, and the run continues.

### Difficulty curve (my call)

| Question | Approx. level |
|---|---|
| Q1–2 | 7–6級 |
| Q3–4 | 5級 |
| Q5–6 | 4級 |
| Q7–8 | 3級 |
| Q9–11 | 準2級 |
| Q12–14 | 2級 |
| Q15–17 | 準1級 |
| Q18–20 | 1級 |

### Question types at launch

| Type | Shown | Input | Source |
|---|---|---|---|
| 読み (reading) | a word in kanji | kana tiles: the answer kana plus decoys, entered in order | bank |
| 文の読み (reading in context) | a sentence with the target underlined | kana tiles | bank |
| 書き (writing) | a reading in kana | 4 choices: the correct spelling plus homophones and lookalikes | bank |
| 熟語パズル (hub) | 4 compounds around a blank centre kanji | kanji tiles (1 correct, 7 decoys) | bank |

Each daily set mixes the types. There are no two of the same type in a row, and the hardest band leans on 読み and 文の読み.

### Scoring (my call)

- A correct answer scores `10 × band`, where band runs from 1 to 8, plus a speed bonus of up to 50% of that amount for the time left.
- A miss or timeout scores 0.
- The maximum is roughly 1,000. The server computes everything; the client only displays it.

### Anti-lookup

- **Glyph atlas:** at build time, every character DotGothic16 covers (about 7,000) is rasterised at its native 16 px with opentype.js. Each glyph becomes a bit-packed 16×16 bitmap, about 220 KB in total. The atlas is stored on the server only.
- **Per request:** the Worker builds a question's glyphs from the atlas and applies fresh random chalk noise to each request (dropped and added pixels, a 1 px jitter). The same character never produces the same bytes twice, so a script can't map bitmaps back to characters through a hash table. *(My call, so that even inspect element plus a script gets nothing reusable.)*
- **API:** sends bitmaps with opaque, per-player shuffled tile ids. It never sends character codes.
- **Client:** draws the glyphs on a canvas. One glyph pixel is 3 CSS px, so a glyph is 48 CSS px, matching the mockup's 48 px board text. There are no text nodes, `user-select` is off, and the context menu is disabled on the board.
- **Answers:** submitted as tile ids and checked on the server.
- **Known limit (stated honestly):** OCR on a screenshot, or a phone camera, cannot be blocked. The timer and the obscure 1級 items make that slow and costly.

### Server (Cloudflare Worker + D1)

**Tables**

- `days` and `questions`: the generated sets, uploaded ahead of time.
- `runs`: player id, day, step, score, timestamps.
- `answers`: run, question index, choice, correct, time taken.
- `leaderboard`: day, run, nickname, score.

**Endpoints**

- `POST /api/run/start`: creates or resumes today's run and returns run state and question 0.
- `POST /api/run/answer`: takes `{runId, index, tileIds | choiceId}` and returns correct, the answer bitmaps, the %, the score, Sensei's step and the next question.
- `GET /api/day/stats`: the score histogram for the distribution graph.
- `POST /api/leaderboard`: submits a nickname for a finished run.
- `GET /api/leaderboard`: returns the top 100 and your own rank.

**Rules**

- The player id is a random id the server issues and keeps in a cookie.
- One run per id per day. The server measures time per question.
- **Honesty (my call):** the "% correct" figures and the histogram count only the first run per id and per hashed IP per day. The leaderboard accepts one entry per hashed IP per day, and nicknames are length-limited and filtered. Cloudflare Turnstile can be added later if cheating shows up.
- The daily rollover is at **04:00 JST** (my call), so late-night players in Japan aren't cut off at midnight.

### Client

- Vite and TypeScript, with no UI framework. A single fixed 240×150 logical canvas scene is scaled with integer pixel ratios.
- **Desktop:** the 1440×900 layout from the mockup.
- **Mobile:** the 390-wide layout (cropped scene, board panel, notebook).
- Sensei and the scene port the hand-pixelled sources from the mockup, drawn to canvas. The sources are `art.js`, `scene.js` and the sprite grids, kept in the project files under `art-src/`; they will be copied into the repo under `client/art/`. The mockup is the canvas at https://claude.ai/artifact/XmMbpapVi19u1C4eCnMm4q (v12, page "Classroom (v3, polished)").
- Chrome text (buttons, labels, the bubble) is normal text, in JP/EN. Only question content is glyph bitmaps.
- Respects reduced motion. Tiles have keyboard support: number keys and arrows, Enter to answer, Backspace to erase.

### Results screen and share card (not yet mocked; designed during the build, in the same style)

**Results screen**

- Sensei in the final form you reached.
- 20 magnets showing your right/wrong pattern.
- Your score and the distribution graph with your marker.
- "top x%".
- Leaderboard entry and the top list.

**Share card**

- A text share, Wordle style: an emoji row for the 20 answers plus the form reached, the score and top x%. It contains no question content.
- An optional PNG card rendered from the canvas.

### Content pipeline (hand-written bank)

- **The bank:** every question is hand-written, in `content/bank/*.json` (one file per band). Each item holds:
  - its type, prompt, answer and decoys
  - its band and an approximate level
  - for 文の読み, the sentence and the target span

  Claude writes the launch bank: **30 days × 20 questions = 600 items**, with each band filled in proportion to the curve.
- **The checker:** `tools/check-bank` validates every item mechanically before it can ship:
  - readings match IPADIC (words missing from IPADIC are flagged for a human look)
  - the answer is unique, and decoys are not valid alternatives (for example, no homophone choice that also fits the reading)
  - every glyph exists in the font atlas
  - the band matches the hardest kanji's approximate level
- **The assembler:** `tools/assemble` turns the bank into dated sets. It keeps the band curve, mixes types and never reuses an item. It outputs the D1 seed.
- **Refill:** adding items means dropping JSON into the bank and re-running check and assemble. `/api/health` and a warning in the deploy output report how many days are left, so the bank never silently runs dry.
- **Honest risk:** 600 hand-written items, especially at 準1級 and 1級, will contain some mistakes even after the mechanical checks. A native-speaker skim of the hardest bands before launch is strongly recommended. The checker produces a review sheet to make that quick.

### Testing

- Unit tests for the bank checker, the assembler rules, scoring, the band curve and glyph packing.
- Worker endpoint tests on local D1.
- A Playwright smoke run through all 20 questions on desktop and mobile.

## Left to the builder

- Exact decoy selection heuristics.
- Sensei's speech-bubble lines per step and per miss (bilingual).
- Layout fine-tuning between the mockup and the live canvas.
- The about page with data attributions.
