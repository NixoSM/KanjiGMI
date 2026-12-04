# Sound effects (design, approved by Nicola 2026-12-04)

## Intent
Give the classroom game 16-bit-ish sound. Nicola auditioned 3 options per moment on a listening page and picked one each; the teacher's form changes each get their own sound.

## Approaches
- **Files (picked):** ship the chosen clips as small MP3s, including the ones generated in code, so the game plays exactly what Nicola heard. ~300 KB.
- Runtime Web Audio synthesis for everything: tiny, but pack sounds can't be synthesized and the generated ones would drift from what was approved.
- Hybrid (files + live synthesis): only worth it for the "score plays a tune" idea, which Nicola did not pick.

## Mapping (event → file)
| Event | File | Source |
|---|---|---|
| Run starts (Start pressed) | chime-start | made in code |
| Question appears | chalk | made in code |
| Pick tile | pick | JDWasabi Select 1 |
| Un-pick / backspace | unpick | JDWasabi Cancel 1 |
| Match line connects | link | JDWasabi Bubble 1 |
| Correct | right | ObsydianX confirm_style_3_001 (CC0) |
| Wrong | wrong | ObsydianX error_style_2_002 (CC0) |
| Time up / give up | timeup | Kronbits Retro Negative Short 21 |
| Last 5 s, once per second | tick | Kronbits Retro Beeep 06 |
| Points fly up | gain | Kronbits Retro PickUp 18 |
| Form up: smug / scary / ascended | form-smug, form-scary, form-ascended | made in code (start-bell motif re-voiced) |
| Form up: angry | form-angry | Kronbits Retro Roar LoFi 01 |
| Form up: ?????? | form-void | ObsydianX Horror glitch impact stinger 02 (CC BY 4.0) |
| Results screen | chime-end | made in code |
| Hard mode switched on | hard | ObsydianX Horror drum stinger 01 (CC BY 4.0) |
Form drops back and title screen: silence.

## Rules
- Mute toggle (speaker icon) in the top bar; on by default at medium-low volume; remembered in localStorage.
- Browsers block audio until a gesture: nothing plays before the first click; the start chime plays on Start.
- Form sounds only on moving up a form; reaching ?????? plays only form-void.
- Tick stops as soon as the question is answered.
- About page credits Kronbits, JDWasabi, ObsydianX (horror pack CC BY 4.0 requires it).
- Sources and generator scripts are kept outside the repo (project files `sounds/audition/`); only the final MP3s are committed.

## Left to the builder
Exact volume, preload strategy, where in main.ts each call sits.
