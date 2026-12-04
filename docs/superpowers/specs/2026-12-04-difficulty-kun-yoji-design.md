# Difficulty score, kun-yomi words and 四字熟語 — design

Nicola's brief (2026-12-04, project thread "Improve quiz difficulty and variety").

## Why

Difficulty was graded by kanji level per band. A word can be easy kanji and hard to read (相殺, 美人局) or rare kanji and easy to guess (夭逝: 逝去 and 妖 lead you there). The format matters as much as the word: typing a half-erased reading is far harder than picking kana under a fully visible word.

## Difficulty score (0–100), `tools/difficulty/score.py`

- **Rarity, 0–40**: log-scaled rank of the exact spelling and reading. JPDB v2.2 is counted twice because it tells kanji spellings from kana ones; BCCWJ and Aozora jukugo count once; geometric mean of whatever exists. Frequency can mislead (some lists merge the kana and the rare kanji spelling of a word), which is why JPDB weighs more.
- **Trap, 0–20**: hand tag 0–3. The reading departs from the one the kanji suggest (相殺 さい, not さつ). The two-choice lists in Nicola's second book feed these.
- **No way in, 0–20**: hand tag 0–3. 熨す 3, 具わる 2 (meaning of 具 helps), 夭逝 1.
- **Format, 0–20**: tiles 0 < match 2 < kaki/fill 3 < 四字熟語 6–10 < typed 8 < explode typed 12 < half-erased typed 14. Erasing the half that tells a kanji apart from its lookalikes (夭/天) is set per item with fixed slice sides.

The score orders hand-placed days. Generated days still use the bands (next step: tag the bank and let the score drive the bands).

## Kun-yomi words (okurigana)

- Bank syntax: `Y 慮る おもんばか+る|おもんぱか+る`. The stem is asked; the kana after `+` are given.
- The board draws the okurigana in blue chalk. The answer row prints the same kana after the slots, and the typed answer sheet prints it after the caret, so it is visible that only the stem is asked. Typing the whole word also counts.
- The eraser never touches okurigana. Tiles ask for the stem only.

## 四字熟語 (`J` lines, type `yoji`)

- Four boxes in a row: given characters in chalk, blanks dashed, filled left to right from kanji tiles. 90 s.
- Pool: 8 tiles for 1–2 blanks, 5 for 3. With all four blank the reading goes on the board, and the pool grows to 12, packed with homophones (Nicola's suggestion).
- 2–3 per day. Decoys are hand-picked.

## Hand-placed days

- `content/pins.json`: date → 20 item ids in question order. `assemble` puts a pinned day on its date and lays the generated days around it, never reusing a pinned item.
- Replacing may now start tomorrow. In that case the seed only adds items (`INSERT OR IGNORE`), so the day being played keeps its items unchanged. Replacing also skips every item a kept day already showed (`--kept`, read from D1 in the Load questions workflow).
- The repo is public, so a pinned day is readable before it goes live.

## Smaller fixes

- `~ひと` puts hand-picked trap kana first among the tile decoys. `!ひとだんらく` marks a dictionary reading that the game counts as the classic misreading.
- The build-the-word gap was sized for one kanji when tiles replaced choices, so the revealed word overlapped the context phrase. It is now sized from the answer length.
