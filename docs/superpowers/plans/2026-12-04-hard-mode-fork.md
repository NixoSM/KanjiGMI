# Hard mode fork — plan

**Spec:** `docs/superpowers/specs/2026-12-04-hard-mode-fork-design.md`

1. **Server count.** `worker/src/board.ts` `stats()` adds `hard: number` (`SELECT COUNT(*) FROM runs WHERE day = ? AND counted = 1 AND hard = 1`). Test in `tests/worker/board.test.ts`: one hard start and one normal start → `hard === 1`.
2. **Stats report.** `tools/stats.ts` selects `hard` in the runs query and prints `- Hard mode (難): **N** started, M finished`. Test in `tests/stats.test.ts`.
3. **Client.** `client/src/main.ts` `showIntro`: two doors `#begin` (normal) and `#beginhard`, a `.doorhelp` line under each, and a `#hardcount` line filled from `api.stats(today)`. `begin(hard: boolean)`. Remove the toggle and its localStorage key. New strings in `i18n.ts`; the intro line in `lines.ts`. CSS for `.doors`.
4. **e2e.** Update the hard-mode test to click `#beginhard`, and assert the count line exists. Run unit, worker, typecheck and e2e, then open a PR.
