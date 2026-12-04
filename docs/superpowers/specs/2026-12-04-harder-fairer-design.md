# Harder and fairer daily quiz — design

Approved by Nicola on 2026-12-04 (project thread "Make the daily quiz harder and fairer").

## Why

The game is live with real players (32 on 2026-12-04). The stats showed that the pick questions are too easy (Q17, a write-the-word pick, was solved by 100%), and the timers are long enough that you can look things up. Nicola wants the daily run harder and fairer, without wiping players' runs or the leaderboard.

## Goals

1. **Timers.** Reading-recall questions (yomi, bunyomi, slice, explode, match) get 30 s. Common-kanji picks (kaki, fill, hub, radical) get 120 s.
2. **More distractors.** Fill, hub and radical show 9 options for Q1–6, 12 for Q7–12 and 16 for Q13–20. Decoys are ranked: first the hand-written or homophone decoys already in the bank, then lookalikes (shared components) and more homophones. Every decoy is dictionary-checked so it never also completes the word (hub: never more than one compound; radical: never makes another kanji).
3. **Build the word (kaki).** No whole-word options. The answer's kanji are mixed into single-kanji tiles (12 tiles for Q1–9, 14 from Q10), and you tap them in order. Decoy kanji come from the hand-written decoy words, homophones and lookalikes of each answer kanji. No other ordered pick of tiles may spell a dictionary word that reads the prompt.
4. **Give up.** One button, two taps ("Give up" then "Sure?" within 3 s). It shows the answer and counts as a miss (0 points, Sensei steps back, like a timeout), with its own Sensei line.
5. **Native text box.** Typed answers use a real `<input>` on every device, so phones use their own keyboard. The kana keyboard and the "switch off your IME" hint go away. It accepts hiragana, katakana (folded to hiragana) and romaji (converted live in the box). If the box holds anything else, such as kanji the IME committed, a "kana only" note shows and the answer cannot be sent. Nicola accepts that the IME's suggestions confirm a guessed reading.
6. **Hard mode.** A switch on the title screen, chosen once per day and locked once the run starts. Every reading question (yomi, bunyomi, slice, explode) is typed from Q1, never with letter slots or a kana count. Picks and matching stay as they are. Each correct answer earns ×1.15 (rounded). Hard runs show a 難 / HARD mark on the leaderboard, the results and the share card.
7. **Points indicator.** A correct answer is worth 15 × band for the first 5 s. After that, the value falls linearly to 10 × band at the time limit (`worth()` in `shared/rules.ts`, ×1.15 in hard mode). A live "+NN" next to the clock shows what a correct answer is worth right now. After a correct answer, a sober chalk "+NN" rises from the notebook to the score plate, and the score counts up. With reduced motion, the score just changes.

## Fairness fix found while designing (my call)

Today the next question's clock starts when the server answers the previous one, but the client shows the reveal for 2.6–4.6 s first. The player loses that time from every question. That is tolerable at 90 s, but it would eat the whole 5 s full-points window. New clients now send `lazy: true` with an answer. The server then leaves the next question unopened (`q_started_at = 0`) and does not send it. The client asks for it with `POST /api/run/next` once the player moves on, and that request starts the clock. The next question's glyphs are not sent before then, so the reveal can't be used to study it. Old clients still loaded during the deploy keep today's behaviour.

## Constraints

- No Load questions and no `replace_from`. Loaded days (D1 `items`) keep their old decoy lists, so the worker bundles an overlay (`worker/src/overlay.json`, generated from the bank) of the new decoy lists by item id. `loadItem` merges it over the D1 copy. The bank JSON holds the same lists, so future loads agree with it.
- Every new decoy kanji must be in the glyph atlas, so the atlas is rebuilt from the bank.
- Anti-lookup stays: glyphs stay bitmaps. The text box holds only what the player types.
- Q-state changes stay backward compatible with runs in flight during the deploy (old q_state JSON still renders and checks).
- JP/EN never both. Teacher English avoids idioms.

## Approaches considered

- **Overlay in the worker bundle (chosen).** Live on merge, no DB writes, no wipe. It costs one generated file that must be kept in sync (a test checks it matches the bank).
- Rewrite items with an "INSERT OR REPLACE" refresh in Load questions: one manual Action run and a DB write. Today's in-progress questions would change decoys mid-question.
- Generate decoys at runtime in the worker: there's no dictionary in the worker, so decoys couldn't be checked against real words. Rejected.

## Data and API changes

- Migration `0002_hard.sql`: `runs.hard INTEGER NOT NULL DEFAULT 0`.
- `POST /api/run/start` takes `{ hard?: boolean }`, used only when it creates the run. `RunState.hard`.
- `POST /api/run/answer` takes `giveUp?: true` and `lazy?: true`. `AnswerResult` gains `gaveUp`.
- `POST /api/run/next { runId }` → `QuestionView` (opens the question and starts its clock).
- `GET /api/leaderboard` rows gain `hard`.
- `QuestionView` gains `worth: { full, base, flatMs }`, so the client draws the indicator from the same numbers the server scores with.
- `Item.kanji?: string[]` (kaki decoy kanji). Fill/hub/radical `decoys` grow to 15.

## Left to the builder

The exact look of the indicator and the animation (sober, chalk, in keeping with the pixel classroom), the grid layout for 9/12/16 choices, and the text-box styling on the answer sheet.
