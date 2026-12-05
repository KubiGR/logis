# Title race and recent results — design

Status: implemented (feat/live-title-race). Needs: nothing.

## Goal

While an event runs, its page shows who can still win and what just happened.

Observable outcome: on a running event, a "Live" section above the tabs shows (1) the **title
race**: unbeaten players (no losses) with their current-round game and score, or "playing"; and
(2) **recent results**: the last 10 reported games, newest first. Both disappear when the event
ends.

## Data

- Unbeaten: players with `losses = 0` and not dropped (draws allowed: say "X-0-1").
- Shadow Round eligibility: once a Shadow Round has stored pairings, the title race only includes
  players paired in the latest posted Shadow Round who have no recorded Shadow Round loss.
  Use the event’s phase metadata to identify these rounds and their stored game results to
  identify losses, since BCP’s overall record can omit them. A scheduled Shadow Round without
  pairings leaves the previous field in use.
- Current round: the highest round with stored games; a game without `result` is "playing".
- Recent results: needs when a result arrived. BCP pairings have `updated_at`; we store the
  pairing JSON in `games.raw`. Add `games.reported_at timestamptz` set when a game first gets a
  result in `replaceRoundPairings` (`apps/api/src/repo/pairings.ts`); keep it on later upserts.
  Don't use `updated_at` from BCP (it changes on unrelated edits).

## API

`GET /api/events/:id/live` →

```ts
{
  round: number | null;
  titleRace: { player: PlayerRef; wins: number; draws: number;
               game: { opponent: PlayerRef | null; points: [number | null, number | null];
                       tableNo: number | null; done: boolean } | null }[];
  recent: { game: GameView; round: number; reportedAt: string }[];   // newest first, max 10
}
```

404 when the event has ended (`events.ended`) or not started.

## UI

- `LiveSection` component under the event page header, only for running events (`ended` false on
  `EventDetail` and pairings stored). Title race as compact cards (two players, score or "playing"); recent
  results as a list. Collapsible on phones.
- Refresh every 60 s while visible (react-query `refetchInterval`), paused when the tab is hidden.

## Tests (write first)

- Repo: `reported_at` is set when a result first appears and kept when the same game is upserted
  again; a game going back to no result clears it.
- Route: unbeaten selection (draws allowed, dropped excluded), current-round game, recent order and
  limit; Shadow Round eligibility before and after pairings are posted, including losses missing
  from the overall record; 404 for ended events.
- Component: renders both lists; hidden for ended events; "playing" for games without a result.

## Out of scope

Push notifications; following specific players.
