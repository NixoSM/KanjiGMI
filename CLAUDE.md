# 放課後の漢字テスト — working notes for Claude

A daily 20-question kanji test in a pixel-art classroom. Live at `kanji.houkago-test.workers.dev`
(Cloudflare Worker + D1). Pushing to `main` deploys (Actions › Deploy). The repository is **public**.

## Map

```
shared/        rules both sides agree on — imported by worker, client and tools
  types.ts       Item (a bank question), QuestionView (what the page gets), AnswerResult, RunState
  rules.ts       day key (midnight JST), timers, points, Sensei's steps/forms, FORMATS, typed-from-Q10
  difficulty.ts  predicted solve rate (logistic fit on real days) and the target curve
  romaji.ts      IME-exact romaji → kana; radicals.ts radical forms; rng.ts seeded RNG
worker/src/    the API (one fetch handler, index.ts routes)
  run.ts         start / answer / next — one Ctx per request; D1 round-trip budget, see below
  view.ts        Item + private QState → QuestionView (glyph bitmaps, opaque tile ids) and answer checks
  glyphs.ts      64×64 bitmaps from atlas.json, chalk noise, slice/radical cuts — question text never leaves
  board.ts       stats, leaderboard, health; claim.ts which run counts on a shared connection (IP)
  overlay.json   grown decoys merged over items already loaded in D1 (regen: npm run overlay)
client/src/    Vite + TypeScript, no framework
  main.ts        the screen controller: intro, question loop, reveal, results
  board.ts / layouts.ts   paint a QuestionView on the blackboard canvas (pure geometry in layouts.ts)
  stage.ts + client/art/  the classroom scene and Sensei (hand-pixelled grids, Resurrect 64 palette)
  typing.ts sheet.ts input.ts match.ts  the four ways to answer; i18n.ts lines.ts  all words
content/src/bandN.txt  the hand-written bank → `npx tsx tools/compile-bank.ts` → content/bank/*.json
tools/         compile-bank, check-bank, assemble (days → seed/days.sql), build-atlas, stats, overlay
tests/         vitest (unit, tests/client with happy-dom), tests/worker (Miniflare D1), tests/e2e (Playwright)
```

Flow: `POST /api/run/start` → RunState with the first QuestionView → `POST /api/run/answer` (lazy: no next
question) → reveal → `POST /api/run/next` opens the next question and starts its clock.

## Commands

```sh
npm run typecheck && npm test        # always before a PR (CI runs these on every PR)
npm run e2e:seed && npm run e2e      # Playwright against wrangler dev with E2E=1 (reveals answers; never in prod)
npx tsx tools/compile-bank.ts && npm run check-bank && npm run atlas   # after editing the bank
```

## Rules that must not break (Nicola's rulings)

- **Anti-lookup**: no question text in the DOM, the network or the bundle. The worker sends bitmaps with fresh
  noise and opaque ids; answers are checked server-side. The e2e test asserts no kana/kanji in any API body.
- **Every day has every format** (yomi, bunyomi, slice, match, kaki, fill, hub, radical, explode, yoji; 2–3
  四字熟語). A Record over QType in `FORMATS` makes a new format fail to compile until it is listed.
- **Exactly one valid answer** per puzzle: players include 漢検1級 challengers. Check alternate readings
  (`answers`), slice uniqueness (`npm run slice-unique`), and that kun-yomi okurigana accept stem or full word.
- From Q10 readings are typed (kana or IME-exact romaji); kanji answers stay picks. Hard mode types from Q1.
- One UI language at a time (日本語 / English), never both. Never name 漢検/Kanken in the product.
- A miss never moves Sensei back: her step = number of right answers (capped at 19).
- The public repo means public Action logs: never print today's or future words or answers there.
- `seed/days.sql` and `ASSEMBLE_SECRET` decide the schedule: never commit or print them.
- **Ask Nicola before** running Load questions with `replace_from` (it deletes runs and boards), and before
  any change that is visible to players in production beyond what they asked for.

## Performance budgets

- D1 round trips (each can cross a continent): start ≤ 4 (resume ≤ 2), answer ≤ 3, next ≤ 2, stats ≤ 1,
  leaderboard ≤ 1. `tests/worker/roundtrips.test.ts` enforces them: read in `db.batch`, never re-read a row
  you just wrote. Smart Placement (wrangler.toml) runs the Worker next to the database.
- Client: build notebook buttons once per question; Sensei's idle repaints only the moving rectangle.

## Gotchas

- Items already in D1 keep their old JSON (loads use INSERT OR IGNORE): grow decoys through `overlay.json`,
  and keep render paths for old item shapes (radical parts without forms, 8-arm hubs) unless D1 is checked.
- A run's `q_started_at` ≤ 0 means the current question waits unopened (−time of the answer before it).
- Days from `POSITION_BANDS_FROM` (2026-12-06) score by slot (`BANDS[idx]`), not by the item's band.
- The cloud container can't reach the live site or Actions secrets; check production through the browser
  pane on Nicola's PC. `gh api` works for PRs and workflow dispatch.
- Design specs (the why behind each feature) are in `docs/superpowers/specs/`.
