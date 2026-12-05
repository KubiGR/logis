# Groups view — design

Status: shipped (Groups tab). Needs: Event phases, Player groups (both merged first).

As built: each group also carries `provisional` (true until the shadow round has pairings for it).
Once it has, the players in the shadow round are the qualifiers and rank first, so BCP's tie-breaks
at the cut win over ours. Without a `group_phase` phase, every whole round counts and nobody is
marked as qualified.

## Goal

A **Groups** tab on grouped events: one card per group with its standings over the group phase,
the qualifying line, and how each qualifier did in the Shadow Round.

Observable outcome: on WCW, the Groups tab shows 16 cards. Group 13's card lists its players by
group-phase record (4-0 first, then by VP), marks the top 4 as "Shadow Round", and shows each
Shadow Round result, e.g. "Ron Eliyahoo · Shadow Round: L 37–100 vs Jakub Jansa".

Listhammer shows the top 8 per group and a note on who advances, but never the Shadow Round games.

## Data

- Groups and members: `players.group_id` (Player groups spec).
- Group-phase rounds: the rounds of the phase with `type: "group_phase"` (Event phases spec),
  excluding shadow rounds. Record = W-L-D and total game points over those rounds only.
- Qualifiers per group: the phase's `qualifiersPerGroup` (4 at WCW). Ties at the cut: BCP decides;
  show the top N by our order and say "provisional" until the shadow round has pairings.
- Shadow Round: games in the phase's shadow round (4.5). Its pairings carry `groupID`.

## Ranking within a group

Wins desc, then draws desc, then game points desc, then name. Byes count as wins (as `tally` does
in `packages/shared/src/analysis/rounds.ts`).

## API

`GET /api/events/:id/groups` →

```ts
{
  qualifiersPerGroup: number | null;
  groupRounds: number[];          // [1, 2, 3, 4]
  shadowRound: number | null;     // 4.5
  groups: {
    group: number;
    rows: { player: PlayerRef; rank: number; wins: number; losses: number; draws: number;
            points: number; qualified: boolean;
            shadow: { opponent: PlayerRef | null; outcome: Outcome | null;
                      points: [number | null, number | null] } | null }[];
  }[];
}
```

Put the computation in `packages/shared/src/analysis/` next to `buildRounds`, fed by the same
inputs; the route only loads data. 404 when the event has no groups.

## UI

- New tab "Groups" on the event page: add it to `EVENT_TABS` in
  `features/event/event-search.ts` and a panel in `EventPage.tsx`; shown only when the event has
  groups (add `hasGroups` to `EventDetail`).
- Cards in a responsive grid (one column on phones). Each: "Group 13 · 62 players", top 8 rows
  (rank, player name with faction, record, points, Shadow Round result for qualifiers), a divider
  under the qualifiers, "Show all" to expand. Clicking a player opens the existing `ListDrawer`.
- A filter box for player name, like the Rounds tab.

## Tests (write first)

- Shared function: a small fixture with 2 groups × 6 players over 4 rounds plus a shadow round:
  order, ties, qualifiers, shadow results, byes.
- Route: 404 without groups; shape with groups (test DB).
- `GroupsPanel`: cards render, qualifiers marked, Shadow Round result text, "Show all" expands,
  tab hidden for events without groups.

## Out of scope

Pod-phase pods and brackets (a later spec once pod-phase data exists).
