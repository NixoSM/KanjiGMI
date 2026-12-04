# Daily stats Action — design

**Why:** Nicola wants to see how a day went (who played, how they scored, which questions are too easy or broken) without Cloudflare access from the cloud container. Chosen approach (Nicola, 2026-12-04): a manually run GitHub Action.

## Approaches
- **Stats GitHub Action (picked).** Reuses the deploy's Cloudflare secrets; report lands on the run page. No code in the live Worker.
- Private admin page in the Worker: nicer to open, but adds a secret-protected endpoint to the live game and more surface to get wrong.
- Browser pane reading public pages: only sees what players see (no per-question times, no dropout).

## Behaviour
- `workflow_dispatch`, input `day` (YYYY-MM-DD, Japan date). Empty = today (day rolls at 04:00 JST, `dayKey`).
- Report written to the job summary (Markdown): players (started, finished, first-of-the-day vs repeat plays, where unfinished runs stopped), scores (median, mean, best, text histogram) for counted finished runs, per-question table (type, level, solved %, median time, timeouts, flags for ≥95 % and ≤5 %), board (signed count, top 10), last 7 days (players, finished, median).
- Stats use counted runs (first run per connection per day), matching the in-game solve rates.

## Constraints
- Never writes: only SELECT statements, enforced in code (`assertReadOnly`); the workflow skips database creation and migrations.
- Repo is public, so run pages are public: the word and answer are shown only for days that have ended; today shows number, type and level only. Future days are refused. Raw query output never goes to the log.
- No player ids or IP hashes in the report. Nicknames shown (already public on the in-game board), escaped.
- Limitation: the Cloudflare token itself can write; a read-only token would be a real guarantee (optional, later).
