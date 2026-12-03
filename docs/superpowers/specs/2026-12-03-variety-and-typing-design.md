# Question variety, typed answers, and a text pass: design

Date: 2026-12-03. Owner: Nicola. Status: approved by Nicola on 2026-12-03.
Builds on `2026-12-03-kanji-classroom-design.md` (the launch design). Anything not mentioned here stays as it is in that design.

## Intent and the why

The live game works, but Nicola finds it dull for two reasons:

1. **Too little variety.** There are only four question types (読み, 文の読み, 書き, 熟語パズル), and a whole day feels the same.
2. **Too much tapping.** Every question, even the hardest, is answered with buttons. A skill test should get stricter as it goes on: at first you recognise the answer, and by the end you have to produce it yourself.

Nicola also wants the teacher's dialogue to be natural, funny Japanese, with English lines that are funny on their own terms instead of translations. And every string in the game has to be logically and grammatically correct in both languages.

## Goals

- **New question formats.** Most come from the puzzle book Nicola photographed (大人の常識 漢字ドリル, 58 photos), so a day's 20 questions use at least 6 different formats.
- **An answer-method ramp** (Nicola's spec):
  - Q1 to Q9: pick from hiragana tiles. The tile pool grows question by question.
  - Q10 to Q20: every reading answer is **typed**.
  - Typed answers accept kana, or **romaji that an IME would turn into exactly the right kana**. `onnna` → おんな is accepted, `onna` → おんあ is not; `cati` → かち is accepted.
- **Kanji answers stay as picks for the whole run** (Nicola chose option A). Typing them would give the answer away, because an IME converts the reading into the kanji. Their decoys get harder: homophones, and kanji or words with a related meaning, not only lookalikes.
- **Rewrite all of Sensei's dialogue** in natural, funny Japanese and separate, funny English. Review every other UI string in both languages.
- **Replace the question bank** and every loaded day, today included. Nicola approved this on 2026-12-03: "You can change today's quiz too. I am the only person who played it so far."
- **Board graphics** that fit the new formats. Nicola gave a free hand: "If you need to change the graphics to better fit these puzzles… go ahead."

## Non-goals

- Country names written in kanji (国名の当て字). Nicola ruled them out.
- Typed kanji answers, and IME conversion inside the game.
- Learning features (explanations, definitions after answers). It is still a pure skill test.
- Changes to scoring, Sensei's 20 steps, the results screen, the share card or the leaderboard, beyond copy fixes.

## Anti-goals

- Any typed question whose answer an IME would give away.
- Any new format that sends characters to the client. Every new layout is still glyph bitmaps, and answers are still checked on the server.
- English lines that read like translations, or Japanese that reads like a textbook or a machine.
- Copying the book's own text. Words and their readings are facts and can be used. The book's definitions and context phrases are its authors' writing, so we write our own.

## Constraints

- Existing stack: Cloudflare Worker + D1, Vite + TypeScript client, 32×32 BIZ UDGothic glyph bitmaps, a hand-written bank compiled from `content/src/bandN.txt`.
- The repo is public. The daily order stays keyed by the private `ASSEMBLE_SECRET`, and `seed/days.sql` stays git-ignored.
- Loading questions is append-only today. Replacing loaded days needs a new mode in the loader (see Rollout).
- Development branch: `claude/project-thread-q5ikw7`.

## Approaches

| Approach | Trade-off | |
|---|---|---|
| **1. Extend the current pipeline** | Each new format becomes a new bank line type, a server-side layout and a client input mode. It reuses the tested glyph, anti-lookup and scoring code. | **Chosen.** Nicola handed over the how, and this was Claude's recommendation. |
| 2. A generic puzzle-layout engine | Formats would be data (cells, blanks, arrows), so adding one later needs no code. Too much machinery for about 9 formats, and slower to ship. | Rejected |
| 3. Phased: input ramp and dialogue first, formats later | Gets typing out faster, but delays the variety, which was the main complaint. | Rejected |

Option A, chosen by Nicola for kanji answers after Q10, was weighed against two alternatives: building the kanji from parts, and typing the reading of the missing kanji. Typing that reading is ambiguous whenever a kanji has several readings.

## Design

### Formats

Tag = the letter at the start of a bank line. The hub puzzle and the sentence reading already exist; the rest are new or reworked.

| Tag | Format | The board shows | Answer, Q1–9 | Answer, Q10–20 |
|---|---|---|---|---|
| Y | 読み (reading) | a word | kana tiles | typed |
| B | 文の読み (reading in a sentence) | a sentence with the target underlined | kana tiles | typed |
| S | 細切れ (sliced word) | a 2–3 kanji word, each glyph cut into a 2×2 grid with the quarters slid out of place | kana tiles | typed |
| M | 読み合わせ (matching) | 3 words on the left, their 3 readings shuffled on the right | connect each word to a reading | not used after Q9 |
| K | 書き (writing) | a reading plus a short context phrase, e.g. `――を交わす` for あいさつ | pick (count per ramp) | pick (count per ramp) |
| F | 穴埋め (fill the box) | a word with one kanji replaced by □, plus the word's reading | pick (count per ramp) | pick 1 of 8 |
| H | 熟語パズル (hub) | 4 compounds around a blank (early) or an 8-arm star (late) | pick (count per ramp) | pick 1 of 8 |
| R | 部首 (shared radical) | 4 kanji with the same radical blanked out; the remaining part is shown with a dashed box where the radical goes | pick (count per ramp) | pick 1 of 8 |
| X | バラバラ (exploded kanji) | one kanji's components scattered and rotated slightly across the board | pick (count per ramp) | pick 1 of 8 |

Notes:
- **S** is the one book format that turns a picture puzzle into a reading answer. It lets the second half stay typed and still be visual. The slicing works on the 32×32 bitmap, so it costs no new glyph data.
- **X** is built from component characters listed in the bank line (for example 樹 = 木 士 口 寸 䒑), each drawn as its own glyph at a random offset and small rotation. Every component must exist in the font, and the checker enforces it.
- **R** needs radical glyphs (氵 亻 扌 木 宀 辶 言 口 刂 冫 彳 …) and the leftover parts (兆, 召, 支, 隹 …). Both come from the font. A part that has no standalone code point can't be used; the checker rejects it.
- **M** is the only format with no single string answer. It is checked as a set of 3 pairs, all or nothing.

### Decoys for kanji answers (K, F, H, X)

Each decoy must be wrong, plausible and unambiguous. In order of preference:

1. **Same reading** (homophones): 遇 偶 隅 寓 for the ぐう in 待遇.
2. **Related meaning:** 寡黙 against 沈黙, or a decoy that is a real word with a similar sense.
3. **Lookalikes** only as a last resort.

Decoys are hand-written in the bank and are not generated. How the rules apply depends on the format (settled after the builder check, my call):

- **K (writing a whole word):** decoys are real homophone words (機能 against 昨日 for きのう), and the context phrase is what makes only one of them fit. The checker does not reject same-reading words for K. Instead it requires every decoy to share the reading, so the reading alone can't rule any of them out, and lists each item in the review sheet for a human check that the phrase really excludes the decoys. Related-meaning words with a different reading aren't used for K, because reading the prompt would rule them out.
- **F, H (one kanji):** decoys are kanji with the same on'yomi first, then kanji with a related meaning. The checker rejects a decoy that makes a valid IPADIC word in the blank (F) or in any arm of the hub (H).
- **R, X:** checked against KRADFILE kanji-component data (CC BY-SA, credited on the about page next to KANJIDIC). A decoy radical must not form a real kanji with any of the four leftover parts (R), and a decoy kanji must not contain the whole set of listed components (X).

### The answer-method ramp

The question number sets the counts, not the format (my call). Every bank line holds the maximum number of decoys (K: 4 wrong words; F, H, R, X: 7 wrong kanji or radicals), ranked best first. The server trims each list to the count for that question number, so the same line works on either side of Q10.

| Question | Kana tiles shown (answer + decoys) | K word choices | F, H, R, X choices |
|---|---|---|---|
| Q1–3 | answer length + 2 | 4 | 4 |
| Q4–6 | answer length + 4 | 4 | 5 |
| Q7–9 | answer length + 7 (max 14) | 5 | 6 |
| Q10–20 | typed | 5 | 8 |

**Day composition** (my call): at least 6 formats per day. No format twice in a row. Of Q10–20, at least 8 of the 11 questions are typed (Y, B, S), so the second half really is a typing test, as Nicola asked. The hard tail still includes kanji picks (F, H, R, X) with the strongest decoys.

### Typed answers

- **Input: in-game typing only** (Nicola chose this on 2026-12-03). A normal text field would let the keyboard's own kanji suggestions confirm a guessed reading (type しゅんじゅん, see 逡巡 pop up), so there is no real editable field at all.
  - **Desktop:** the page catches `keydown` events for romaji letters, `-`, `'`, Backspace and Enter while a typed question is open. Because no input element has focus, the system IME never engages. The answer sheet on the desk shows the kana live, with any unfinished romaji in a dimmer colour after it (`かん` + dim `j`). If an IME composition starts anyway (`compositionstart`), it is ignored and a hint says to switch the IME off.
  - **Phones and tablets:** an in-game kana keyboard drawn in the game's style replaces the system keyboard. The layout is a 50音 grid with keys for ゛゜ and small kana, Backspace and Answer (my call; a flick layout is a possible later upgrade). Devices with a hardware keyboard can still type romaji.
  - Typing kana directly through a system IME is therefore not supported. That is the price of blocking the suggestion leak.
- **The conversion rule** (Nicola's spec, made precise): the input is accepted if converting it with standard Microsoft IME / Google IME romaji rules gives exactly the answer kana. Concretely:
  - Standard tables, including `shi/si`, `chi/ti`, `tsu/tu`, `fu/hu`, `ji/zi`, `ca cu co`→か く こ, `ci ce`→し せ, `qa`→くぁ, `x`/`l` small kana (`xtu`, `ltu`, `xya`), `wo`→を, `dhi`→でぃ and the other standard digraphs.
  - Doubled consonants give っ (`kitte` → きって). `nn` → ん. `n'` → ん. `n` before any consonant except `n` and `y` → ん (`kanji` → かんじ, `kannji` → かんじ, `onna` → おんあ ✗, `onnna` → おんな ✓).
  - **A single `n` at the very end becomes ん** (my call). Both IMEs commit a trailing `n` as ん when you press Enter, so `hon` → ほん counts.
  - `-` → ー.
  - Katakana input is normalised to hiragana before comparing (my call; the answers are hiragana).
  - Leftover romaji that isn't a full kana (`kanj`) means the answer is wrong. It is never silently dropped.
- **Several valid readings:** a bank answer can list alternatives separated by `|` (`にほん|にっぽん`). Any one of them is accepted. The checker warns when IPADIC knows readings the bank doesn't list.
- **Where it's checked:** the client sends the raw typed string and the server converts and compares it, using the same shared converter the client uses for display. The client never knows the answer.
- **Timer:** typed questions get 15 extra seconds (my call), since typing is slower than tapping.

### Board and UI graphics

The board keeps its chalk look. Each new format gets a layout. All of them are drawn from glyph bitmaps on the canvas:

- **Sliced (S):** the four quarters of each kanji sit slightly out of line, like torn paper stuck back on crooked. The chalk noise varies per request as before.
- **Exploded (X):** components float at random offsets and angles, with a faint chalk smudge where Sensei rubbed the board.
- **Hub (H, 8 arms):** a star with chalk arrows into the centre box, as in the book but drawn by hand on the board.
- **Shared radical (R):** a 2×2 grid of the leftover parts, each with a dashed chalk box where the radical goes.
- **Matching (M):** two columns. Clicking a word and then a reading draws a chalk line between them. Clicking a line erases it. On phones it works by tapping.
- **The answer area:** today's notebook tray turns into three looks that match the input.
  - Kana tiles stay as tiles. The tray widens as the pool grows.
  - Kanji choices become cards.
  - Typing becomes the answer sheet: ruled paper with your kana in a pencil-coloured font and a blinking pencil caret. On touch devices the in-game kana keyboard sits under it.
- Desktop first, and every layout must still fit the 390×844 phone viewport, as the current e2e tests check.

These are Claude's calls. Nicola gets screenshots of every layout before release and can push back.

### Dialogue and text pass

- **Sensei's lines:** rewrite all 20 step lines, the 6 miss lines, the intro and the 6 closing lines.
  - **Japanese:** natural speech for a young female teacher whose register shifts with her form. Kind form uses gentle ね/わよ. Smug form is condescending. Angry form is clipped and sputtering. Scary form is quiet and wrong. Ascended form is serene, overblown and slightly ridiculous.
  - **English:** written for English speakers on its own terms, with jokes that land in English. Today's "Too sweet by half!" is a literal rendering of 甘い, and is exactly what we're avoiding.
  - **Variety:** 3 alternatives per step and per miss form, picked by the day's seed, so a regular player doesn't hear the same line every day (my call).
- **Every other string:** all of `client/src/i18n.ts`, `about.html`, `README` text shown to players, prompts (`ASK`), hints and form names gets a pass for grammar, logic and consistency.
  - Example: `昇天` for the ascended form literally means "died and went to heaven". It reads as a joke about her dying, which is probably not intended. It will be replaced (for example with `覚醒` or `降臨`) unless Nicola likes the joke.
  - A short list of every change, old → new, goes to Nicola for review.
- **Honest limit:** Claude's Japanese is strong but not native. Lines that rely on nuance are flagged in the review list for a native read.

### Content

- **A new bank:** 30 days × 20 = 600 items across the 8 bands, rewritten for the new format mix.
  - Words and readings may come from the photographed book (Nicola allowed it) and from Claude's own choices. Context phrases (K) and sentences (B) are always newly written.
- **The checker is extended** for each new tag:
  - component and part glyphs exist
  - matching sets have 3 distinct readings
  - decoys are not valid alternatives
  - typed answers survive a round trip through the romaji converter
- **Assembler:** applies the day-composition rules above.

### Rollout

1. Build and test on the branch.
2. Add a **replace mode** to the loader: delete days on or after a given date, together with their items, runs, answers and leaderboard rows, then insert the new days. Right now only Nicola has played, and only today. Replacing today wipes Nicola's run for today.
3. Ask Nicola before running replace on production. It deletes live data.
4. Deploy through the existing GitHub Actions workflow.

### Testing

- **Unit tests:**
  - the romaji converter, including Nicola's examples (`onnna` ✓, `onna` ✗, `cati` ✓), trailing `n`, っ, small kana, katakana input and leftover romaji
  - the ramp table
  - the day-composition rules
  - each new format's checker rules and `isCorrect`
- **Worker tests:** typed and matching answers through `/api/run/answer`.
- **Playwright:** a full 20-question run on desktop and phone that types the answers from Q10 on.

## Left to the builder

- Exact pixel layouts and the animation of the sliced and exploded boards.
- The band of each format: easy kana-reading formats early, R and X spread through the middle and late bands.
- Which radicals and components are usable, limited by font coverage.
- Wording of the per-format prompts on the board, in both languages, following the text-pass rules.
