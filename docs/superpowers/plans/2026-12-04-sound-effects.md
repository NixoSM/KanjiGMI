# Sound Effects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Play Nicola's 16 chosen sounds at the right game moments, with a remembered mute toggle.
**Architecture:** One module `client/src/sfx.ts`: pure helpers (which form cue, which tick to play) plus an `Sfx` class over Web Audio (decoded buffers, one gain node). `main.ts` calls `sfx.play(cue)` at each moment. MP3s live in `client/assets/sfx/` and are bundled by Vite via `new URL(..., import.meta.url)`.
**Tech Stack:** TypeScript, Vite, Web Audio, vitest (happy-dom).
**Spec:** docs/superpowers/specs/2026-12-04-sound-effects-design.md

## Global Constraints
- Mute stored in localStorage key `kanji-sound` ('0' = muted); default on; master gain 0.5.
- No sound before the first user gesture; the start chime plays inside the Start click.
- Form sounds only when the form rises; reaching `void` plays only `form-void`; drops are silent.
- Tick: once per second for the last 5 s (5,4,3,2,1), never after the answer is sent.
- Credits on about.html in both languages' shared credits list.

## Review Focus
- Audio blocked or AudioContext missing (old Safari, privacy mode): game must run silently, no thrown errors → `Sfx` swallows failures (test: construct with no AudioContext, `play` does not throw).
- Two form jumps in one answer cannot happen (step moves by 1), but resume at a later step must not replay cues → cues only fire from `submit`.
- Tab hidden then shown: timer ticks for seconds already passed must not burst → `tickCue` plays only the second just entered.
- Mute toggled mid-sound: gain set to 0 at once.
- Storage blocked: mute defaults to on and toggling still works for the session.

### Task 1: sfx module + assets
**Files:** Create `client/src/sfx.ts`, `client/assets/sfx/*.mp3`, `tests/client/sfx.test.ts`
**Produces:** `type Cue = 'start'|'chalk'|'pick'|'unpick'|'link'|'right'|'wrong'|'timeup'|'tick'|'gain'|'form-smug'|'form-angry'|'form-scary'|'form-ascended'|'form-void'|'end'|'hard'`; `formCue(before: number, after: number): Cue | undefined`; `tickCue(leftMs: number, lastSec: number): number | undefined` (returns the second 1–5 to play, or undefined); `class Sfx { constructor(urls: Record<Cue,string>); unlock(): void; play(c: Cue): void; muted: boolean; setMuted(m: boolean): void }`.
- [ ] Tests: `formCue(3,4)==='form-smug'`, `formCue(7,8)==='form-angry'`, `formCue(11,12)==='form-scary'`, `formCue(15,16)==='form-ascended'`, `formCue(18,19)==='form-void'`, `formCue(4,3)===undefined`, `formCue(5,6)===undefined`; `tickCue(4900,6)===5`, `tickCue(4800,5)===undefined`, `tickCue(2100,5)===3`, `tickCue(6000,6)===undefined`, `tickCue(0,1)===undefined`; Sfx without AudioContext: `play('right')` does not throw; `setMuted(true)` persists '0' under `kanji-sound`.
- [ ] Implement, run `npx vitest run tests/client/sfx.test.ts`, commit.

### Task 2: wire into main.ts + mute button + credits
**Files:** Modify `client/src/main.ts`, `index.html`, `client/src/style.css`, `client/src/i18n.ts`, `about.html`
- [ ] Calls: begin → `start`; showQuestion → `chalk` and reset tick; pick() → `pick`; erase (non-typed) → `unpick`; matcher pick that completes a line → `link`, otherwise `pick`; submit: correct → `right`, timeout/give-up → `timeup`, else `wrong`; showGain onfinish → `gain`; correct and `formCue(before, r.step)` → play 450 ms after `right`; syncClock → `tickCue`; showResults after a finished run → `end`; hard toggled on → `hard`.
- [ ] Mute button: speaker plate on desktop next to `#langplate`, button in mobile `#topbar`; aria-label from i18n `soundOn`/`soundOff`.
- [ ] Credits line on about.html.
- [ ] `npm run typecheck && npm run test:unit && npm run build`, commit.

### Task 3: browser check
- [ ] Playwright against `vite preview`: no page errors, mute button toggles and persists; screenshot desktop + phone.
