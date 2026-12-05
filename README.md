# 放課後の漢字テスト · After-school Kanji Test

A daily, competitive kanji test in a pixel-art classroom. Everyone gets the same 20 questions a day, from elementary-school words to the deep end. Each right answer pushes Sensei one step further: kind, smug, angry, scary, ascended, ？？？.

- Cloudflare Worker + D1 for the API, Vite + TypeScript (no framework) for the client.
- Question content never reaches the page as text: the Worker sends 32×32 glyph bitmaps with fresh chalk noise per request, and answers as opaque tile ids, checked server-side.

## Develop

```sh
npm install                # .npmrc sets legacy-peer-deps
npm run e2e:seed           # local D1: migrations + 30 days starting today
npm run build && npm run dev:worker    # http://127.0.0.1:8787 (Worker serves dist/ and /api)
# or, for client hot reload: npm run dev:worker in one shell, npm run dev in another (Vite proxies /api)
```

Tests:

```sh
npm test            # unit tests + Worker tests (local D1 in Miniflare)
npm run typecheck
npm run e2e         # Playwright, desktop 1440×900 and phone 390×844, against wrangler dev with E2E=1
```

`E2E=1` makes the Worker reveal the correct tile ids so the browser test can play. **Never set it in production.**

## The question bank

Questions are hand-written in a compact format in `content/src/bandN.txt`, compiled to `content/bank/bandN.json`, and checked mechanically:

```
Y 躊躇 ちゅうちょ                       読み: word, reading
K ちゅうちょ 躊躇 躊著 籌躇 躊緒          書き: reading, answer, three wrong spellings
H 憂□ □屈 □積 陰□ = 鬱                 熟語パズル: four compounds around one kanji
B 毎日続く長話に【辟易】している。 へきえき  文の読み: sentence with the target in 【】, reading
```

```sh
npx tsx tools/compile-bank.ts   # src → bank JSON (adds kana and kanji decoys)
npm run check-bank              # readings vs IPADIC, decoys, levels, glyphs; writes content/review.md
npm run atlas                   # rebuild the glyph atlas after adding characters
```

The checker fails on errors and on a band with fewer items than its target. Warnings (words missing from IPADIC, jukujikun on easy kanji) are listed in `content/review.md` for a human look. **A native-speaker skim of bands 7–8 before launch is strongly recommended.**

Every format appears on every day (see `FORMATS` in `shared/rules.ts` and `CLAUDE.md`). `tools/assemble.ts` builds the days: each slot takes an item whose predicted solve rate (`shared/difficulty.ts`, a model fitted on real solve rates) is close to the day's target curve, from about 88% at Q1 to about 10% at Q20. A band (`bandN.txt`) is the word's kanji level, used for decoys and checks; from 2026-12-06 a question's points follow its slot, not its band. Days placed by hand go in `content/pins.json`; words in `content/retired.txt` are never scheduled again.

### Refill

Add lines to `content/src/bandN.txt`, compile, check and rebuild the atlas, then assemble only the new items, starting the day after the last loaded day (`GET /api/health` shows `lastDay` and `daysLeft`):

```sh
npx wrangler d1 execute kanji-classroom --remote --json --command "SELECT id FROM items" > used.json
ASSEMBLE_SECRET=<private> npm run assemble -- 2027-01-02 --exclude used.json
npx wrangler d1 execute kanji-classroom --remote --file seed/days.sql   # append-only: adds days and items, deletes nothing
npm run deploy                                                          # the new characters' glyphs ship in the Worker
```

With `--exclude`, `seed/days.sql` contains only inserts. Without it, it starts with `DELETE FROM days; DELETE FROM items;` and is only for the first load.

After rewriting the bank, `npm run assemble -- --replace-from 2026-12-03` writes a seed that deletes that day and every later one (with their runs, answers, stats and leaderboard rows) before loading a fresh schedule from that day; earlier days are kept. In Actions, fill **replace_from** on **Load questions**. It cannot be undone. The date must be today or tomorrow (from tomorrow, items already loaded are only added to, never rewritten), and it should run right after deploying a change to the item format, because runs started under the old format can't be continued.

> `seed/days.sql` decides which questions fall on which day. The repository is public, so the file is git-ignored and the order is keyed by `ASSEMBLE_SECRET`. Keep the secret private, or anyone can work out tomorrow's set. `npm run e2e:seed` overwrites `seed/days.sql` with an order keyed by a public test secret: never upload that one.

## Deploy (your Cloudflare account)

The easy way is GitHub Actions; nothing needs to be installed on your computer.

1. In Cloudflare, create an API token from the **Edit Cloudflare Workers** template and add the permission **Account · D1 · Edit**. Copy your **Account ID**.
2. In GitHub, under **Settings > Secrets and variables > Actions**, add four repository secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SALT` (any long random string) and `ASSEMBLE_SECRET` (another long random string; keep it private, it decides the day order).
3. **Actions > Deploy > Run workflow** builds the game, creates the database on the first run, and puts it online at `kanji.<your-subdomain>.workers.dev`. It also runs by itself on every push to `main`.
4. **Actions > Load questions > Run workflow** loads the question days (pick the launch date the first time). Run it again after adding questions to the bank; it only ever appends days after the last one loaded.
5. **Actions > Stats > Run workflow** shows how a day went: players, scores, each question's solve rate and time, and the board. Leave the day empty for today. It only reads. Words and answers appear only once the day is over, because this repo's run pages are public.

By hand instead:

```sh
npx wrangler login
npx wrangler d1 create kanji-classroom          # paste the database_id into wrangler.toml
npx wrangler secret put SALT                    # any long random string; replaces the placeholder var
npx wrangler d1 migrations apply kanji-classroom --remote
ASSEMBLE_SECRET=<private> npm run assemble -- <launch day, YYYY-MM-DD>
npx wrangler d1 execute kanji-classroom --remote --file seed/days.sql
npm run deploy
```

The day turns over at midnight JST. Everything fits the Workers and D1 free tiers at small scale.

## Credits

Kanji metadata from kanji-data (MIT), derived from KANJIDIC (EDRDG, CC BY-SA 4.0); readings checked against IPADIC; question glyphs from BIZ UDGothic (OFL); interface font DotGothic16 (OFL); palette Resurrect 64. Full attributions on `/about.html`.
