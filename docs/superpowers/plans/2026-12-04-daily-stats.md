# Daily stats Action Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A manually run "Stats" Action that prints a read-only report for one game day.
**Architecture:** `tools/stats.ts` holds pure functions (day resolution, SQL guard, report builder) plus a CLI that runs SELECTs through `wrangler d1 execute --json` and prints Markdown. The workflow finds the database id read-only and appends the Markdown to `$GITHUB_STEP_SUMMARY`.
**Tech Stack:** TypeScript (tsx), vitest, wrangler, GitHub Actions.
**Spec:** docs/superpowers/specs/2026-12-04-daily-stats-design.md

## Global Constraints
- Only SELECT statements reach D1. No `ci-db.sh`, no migrations in the Stats workflow.
- Word/answer hidden for days `>= dayKey(now)`; days `> dayKey(now)` refused.
- No pid / ip_hash selected or printed.

## Review Focus
- A malformed `day` input (e.g. `2026-12-4; DROP`) → refused before any query.
- A day with questions but no players → report says so, no division by zero.
- Nicknames containing `|`, `<`, backticks → table not broken, no HTML.
- Unfinished runs today are partly people still playing → labelled as such.
- A day with no questions loaded → clear message, exit 0.

### Task 1: Pure core (`tools/stats.ts`, test `tests/stats.test.ts`)
- `resolveDay(input: string | undefined, now: number): { day: string; ended: boolean }` — throws on bad format or future day.
- `assertReadOnly(sql: string): void` — throws unless a single statement starting with SELECT/WITH and without write keywords.
- `buildReport(d: StatsData, opts: { day: string; ended: boolean }): string` — Markdown sections Players, Scores, Questions, Board, Last 7 days.
- [ ] Write failing tests for each (values above + Review Focus), run, implement, run, commit.

### Task 2: CLI + workflow
- `main()` in `tools/stats.ts`, run when executed directly: queries via `execFileSync('npx', ['wrangler','d1','execute','kanji-classroom','--remote','--json','--command', sql])`, every SQL through `assertReadOnly`.
- `.github/workflows/stats.yml`, `npm run stats`.
- [ ] Typecheck, unit tests, dry run of the CLI against local D1 seeded by `npm run e2e:seed`, commit, PR.
