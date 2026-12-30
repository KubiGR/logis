# Event phases — design

Status: implemented 2026-12-05 (`phases` on `GET /api/events/:id`). Needs: nothing. Unblocks: Groups view, Round status strip.

## Goal

Logis keeps the structure BCP gives a phased event — its phases, each phase's rounds with their
status, and the qualifying rules — and serves it with the event, so pages can say "Group Phase:
rounds 1–4 and the Shadow Round; top 4 per group go through".

Observable outcome: `GET /api/events/ej81ECrIXoRh` returns `phases` with WCW's two phases, their
rounds (including 4.5) and statuses; events without phases return `phases: []`.

## What BCP sends

`GET /v2/events/{id}` (already fetched by `BcpSource.getEvent`, stored in `events.raw_detail`) has
`phases`. WCW 2026, abridged:

```json
[
  {
    "phase": 1,
    "label": "Group Phase",
    "type": "group_phase",
    "config": {
      "format": "swiss",
      "qualifiersPerPool": 2,
      "shadowRound": { "playersPerPool": 4, "afterRound": 4 }
    },
    "rounds": [
      {
        "round": 1,
        "label": "Round 1",
        "status": "finalized",
        "started": "…",
        "ended": "…",
        "pairingsPublished": true
      },
      { "round": 4.5, "label": "Shadow Round", "shadow": true, "status": "finalized" }
    ]
  },
  {
    "phase": 2,
    "label": "Pod Phase",
    "type": "pod_phase",
    "config": {
      "championship": {
        "size": 32,
        "shadowRound": { "players": 8, "qualifiers": 4, "afterRound": 6 }
      },
      "bracketByWins": true
    },
    "rounds": [
      { "round": 5, "label": "Round 5", "status": "active" },
      { "round": 6, "label": "Round 6" }
    ]
  }
]
```

Round `status` seen: `finalized`, `active`, or absent (not started). The second shadow round isn't
listed until BCP creates it (expect 6.5).

## Decisions

- Normalise into our own shape; never pass BCP's JSON through to the web app.
- Keep it on `events` as `phases jsonb not null default '[]'`, written only by event detail and kept
  by catalogue upserts (like `extra_rounds` and `round_labels`, see `upsertEventSummaries`).
- Leave `extraRounds` and `roundLabels` as they are (other code uses them); `phases` adds to them.
- On Players & lists, use the phase's shadow flag or cached Shadow Round label to identify
  Shadow Round games. Show each game on the player's card with its round, outcome, score and
  opponent when available. When a player has a completed Shadow Round game, show an Overall
  win–loss–draw record that adds their completed Shadow Round results to the regular record.
  Ranking, record filters, group standings and opponent strength continue to exclude Shadow Round
  results. Explain the two records on Players & lists. Overall placing comes from BCP.
- Top lists also filters on the regular-round record, with one exception (2026-12-30): a player who
  won a Shadow Round is included at X-1 or better and every looser limit, whatever their losses.
  Winning WCW's round 4.5 leads to the 32-player championship bracket, and those 32 placed 1–32,
  so a 5-3 there (6-3 overall) beats a 7-1 outside it. By best record these
  players come first, under headings of their own. X-0 only stays strict. Cards show the
  Overall record, and the page says why players with more losses are listed.
- In individual events with a pod phase, Players & lists defaults to Placing once results are
  available. Consecutive players with the same regular-round record share a compact heading
  within BCP's official order. A player without a matching neighbor gets a heading with their own
  regular-round record. Selecting Record groups matching regular-round records across the field
  and retains BCP placing order within each group.
- On Players & lists, each compact, card-style record heading sticks below the app bar while its
  group scrolls. The gap between record groups is larger than the gap between a heading and its
  first player card. The heading supplies the regular-round record for its player cards. Cards
  display Shadow Round games under one Shadow rounds label.

## Shape (packages/shared)

Shipped as `TournamentPhase` / `TournamentPhaseSchema` in `domain.ts`: `EventPhase` already names
an event's upcoming/running/finished state in `catalog.ts`.

```ts
EventPhase = {
  phase: number;                 // 1, 2, …
  label: string;                 // "Group Phase"
  type: string | null;           // "group_phase", "pod_phase"; unknown types kept as text
  rounds: { round: number; label: string | null; status: 'done' | 'live' | 'upcoming';
            shadow: boolean }[];
  // From config, when present:
  qualifiersPerGroup: number | null;   // group_phase: shadowRound.playersPerPool (4) if a shadow
                                       // round exists, else qualifiersPerPool
  shadowAfterRound: number | null;     // 4 for WCW's group phase, 6 for its pod phase
}
```

Status: `finalized` or an `ended` time → `done` (BCP leaves finished rounds `active`: WCW rounds
3–5 on 2026-12-05), otherwise `active` → `live`, anything else → `upcoming`. Unreadable entries
are skipped, never failing the sync.

## API

`EventDetailSchema` gains `phases: EventPhase[]` (optional in the schema so older fixtures still
parse; the API always sends it).

## Tests (write first)

- Mapper: the WCW `phases` above maps to the shape (labels, `done`/`live`/`upcoming`, `shadow`,
  `qualifiersPerGroup: 4`, `shadowAfterRound: 4`); junk entries (missing round, non-string label,
  unknown config) are skipped or null.
- Runner test (extend `event: fetches a shadow round …` in `apps/api/src/sync/runner.test.ts`):
  `getEventDetail` returns the phases after a sync; a catalogue upsert afterwards keeps them.
- Event without phases → `phases: []`.

## Out of scope

Showing phases in the UI (Round status strip and Groups view specs do that).
