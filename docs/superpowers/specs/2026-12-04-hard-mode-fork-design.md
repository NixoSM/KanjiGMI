# Hard mode as a fork at the start — design (short)

Approved by Nicola on 2026-12-04. Nobody picked hard mode. The switch was a small grey "Hard mode: off" next to a big red Start, so it read like a status, not a choice.

- **Goal:** every player makes a visible choice between normal and 難 before the run, and knows what 難 changes and what it pays.
- **Approaches:** (a) a two-door start, chosen; (b) keep the toggle, but make it louder and default it on, rejected because a default-on hard mode would silently punish new players; (c) ask in a modal after Start, rejected as an extra step and a dialog in a pixel classroom.
- **Design:**
  - The title notebook shows two start buttons of equal size. はじめる / Start: "readings typed from Q10, with hints". 難ではじめる / Start on 難: "every reading typed, no hints, ×1.15 points". The 難 door is red with the hanko, and the normal one is plain. There is no toggle and no remembered default.
  - Under the doors: "今日の難挑戦者 N人" / "N chose 難 today", from `GET /api/day/stats` (`hard` = runs started today in hard mode, counted runs only). With 0 it says "まだ誰も難を選んでいない" / "Nobody has dared 難 yet today".
  - Sensei's title line taunts: 「難にする勇気は……ないわよね？」 / "Hard mode? No, you wouldn't dare."
  - The Stats report gains a "Hard mode" line: how many players started on 難 and how many finished.
- **Constraints:** an existing run today resumes in its own mode, whichever door is pressed. JP/EN never both, except the 難 hanko. Keys: Enter still starts normal (the focused door).
- **Left to the builder:** spacing and the door styling within the existing notebook look.
