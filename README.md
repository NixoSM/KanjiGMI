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

Bands follow the daily curve `[1,1,2,2,3,3,4,4,5,5,5,6,6,6,7,7,7,8,8,8]`; 60 items each in bands 1–4 and 90 each in 5–8 make 30 days.

### Refill

Add lines to `content/src/bandN.txt`, compile, check, rebuild the atlas, then assemble from the first day not yet loaded and append it:

```sh
ASSEMBLE_SECRET=… npm run assemble -- 2027-01-02
npx wrangler d1 execute kanji-classroom --remote --file seed/days.sql
```

`GET /api/health` reports `daysLeft`; watch it.

> `seed/days.sql` decides which questions fall on which day. The repository is public, so the file is git-ignored and the order is keyed by `ASSEMBLE_SECRET`. Keep the secret private, or anyone can read tomorrow's set off the order. Note that `seed/days.sql` as written replaces all items and days, so it suits the first load; for a refill, assemble only the new items, or reload everything from a start date that keeps past days identical (same secret, same bank, same start).

## Deploy (your Cloudflare account)

```sh
npx wrangler login
npx wrangler d1 create kanji-classroom          # paste the database_id into wrangler.toml
npx wrangler secret put SALT                    # any long random string; replaces the placeholder var
npx wrangler d1 migrations apply kanji-classroom --remote
ASSEMBLE_SECRET=<private> npm run assemble -- <launch day, YYYY-MM-DD>
npx wrangler d1 execute kanji-classroom --remote --file seed/days.sql
npm run deploy
```

The day turns over at 04:00 JST. Everything fits the Workers and D1 free tiers at small scale.

## Credits

Kanji metadata from kanji-data (MIT), derived from KANJIDIC (EDRDG, CC BY-SA 4.0); readings checked against IPADIC; question glyphs from BIZ UDGothic (OFL); interface font DotGothic16 (OFL); palette Resurrect 64. Full attributions on `/about.html`.
