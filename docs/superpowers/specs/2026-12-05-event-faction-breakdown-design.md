# Event faction breakdown — design

Status: built 2026-12-05 without the region columns (Player groups not merged yet: add them
once its `region` lands). Needs: nothing.

## Goal

A per-event faction table: how each faction is doing at this event, including how many of its
players are still unbeaten (X-0) or have one loss (X-1).

Observable outcome: a "Factions" section on the event's Matchups tab (above the matrix) lists each
faction with players, games, win rate, X-0 and X-1, sortable. At WCW mid-event Space Marines show
about 130 players and 9 at X-0. Clicking a faction filters the Players & lists tab to it.

## Data

- Per player: faction (`players.faction`), W-L-D (`players.wins/losses/draws`), dropped.
- Win rate: wins / (wins + losses + draws) over games **not between two players of the same
  faction** (mirror matches excluded), draws as half. Needs the games (`games` with players'
  factions). Fewer than 10 games: show "—".
- X-0: players with 0 losses and 0 draws; X-1: exactly 1 loss and 0 draws. Count dropped players
  out of both.
- Factions grouped as the Meta page does: reuse its faction normalisation (see
  `apps/api/src/repo/meta.ts` and `packages/shared` faction helpers) so names match the rest of
  Logis.

## API

`GET /api/events/:id/factions` →
`{ rows: { faction: string; parentFaction: string | null; players: number; games: number;
winRate: number | null; xZero: number; xOne: number }[] }`

## UI

- Table with the app's sortable table pattern (see `apps/web/src/features/meta/FactionTable.tsx`),
  default sort by win rate; faction icons as elsewhere.
- Row click → `/events/:id?tab=players&faction=<name>` (the Players tab already reads `faction`
  from the URL: `PlayerSearchSchema` in `features/event/event-search.ts`).

## Tests (write first)

- Shared or repo function: mirror matches excluded, draws as half, the 10-game threshold, X-0/X-1
  counts with draws and drops.
- Route: shape and 404 for unknown events.
- Component: renders rows, sorts, links to the filtered Players tab.

## Out of scope

Detachment and disposition breakdowns (possible follow-up with the same pattern).
