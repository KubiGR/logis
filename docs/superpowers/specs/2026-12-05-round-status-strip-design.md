# Round status strip — design

Status: implemented 2026-12-05. Wide screens: one segmented control per phase under its heading;
phones (below 48em): a `Select` grouped by phase. Without phases the options are unchanged (status
comes only from `phases`). Needs: Event phases (merged first).

## Goal

The Rounds tab's round picker says where each round stands, and groups rounds by phase.

Observable outcome: on WCW the picker reads, for example, "Round 4 · Done", "Shadow Round · Done",
"Round 6 · Live · 382/495", "Round 7 · Upcoming", under the headings "Group Phase" and
"Pod Phase". Events without phases show "Round N" options as today, with Done/Live states when
known.

## Data

- Phase and round status: `EventDetail.phases` (Event phases spec).
- Reported count for a live round: games with a result / games in the round, from the rounds
  response (`RoundsResponse` already has each round's games with `result`).
- Upcoming rounds: phase rounds with no stored games. Today the picker lists only rounds with
  stored games; add upcoming ones from `phases` as disabled options.

## UI

- Keep the `SegmentedControl` on wide screens; on phones (it already wraps badly with 9+ rounds)
  switch to a horizontally scrollable strip or a `Select`. Check at 375 px.
- Phase headings: a small label above each phase's run of rounds, or the phase name in each
  option's tooltip if headings don't fit the control. Pick what reads best at both widths.
- Status text: "Done", "Live · 382/495", "Upcoming". Colours from the theme (no new palette).

## Tests (write first)

- With phases: options carry phase and status text; a live round shows reported/total; upcoming
  rounds show and are disabled.
- Without phases: same options as today.
- Phone width: the control doesn't overflow (assert the scrollable/Select variant renders when
  `useMediaQuery` reports a small screen).

## Out of scope

Live auto-refresh changes (the rounds query already refreshes while pairings are queued).
