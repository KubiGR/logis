# Player groups, regions and pods — design

Status: implemented (PR pending review). Needs: nothing. Unblocks: Groups view.

## Goal

Every player in a grouped event shows their group and region, and the event's players and rounds
can be filtered by group and by region.

Observable outcome: on WCW's Players & lists tab, Ron Eliyahoo's row shows "Group 13"; choosing
"Group 13" lists only its 59–64 players; choosing region "Western Europe" lists only that region's
players. Events without groups look exactly as today.

## What BCP sends

The **player** record carries it (not the pairing: `groupID` on round 1–4 pairings is null). From
`GET /v1/events/{id}/players` for WCW:

```json
{ "id": "…", "groupID": 13, "groupName": "Southern Europe",
  "extendedGroupName": "Group 13: Southern Europe", "podNum": 5, "countryCode": "ES", … }
```

- `groupID`: the group (1–16 at WCW).
- `groupName`: the region the player entered from (WCW uses regions to seed groups; a group mixes
  regions). Treat it as **region**.
- `podNum`: the pod in the pod phase (null before it).
- `countryCode`: ISO country, often null.

Shadow Round pairings (round 4.5) do carry `groupID` and `shadowRound: true`.

Logis already stores the whole player JSON in `players.raw`; `RawPlayer` in
`apps/api/src/bcp/raw.ts` just doesn't read these fields yet.

## Decisions

- Real columns, not JSON lookups: `players.group_id integer`, `players.region text`,
  `players.pod integer`, `players.country_code text`, all nullable. Read in `RawPlayer` leniently,
  mapped in `mapPlayer`, written by `replaceEventPlayers`.
- Existing events get them on their next player sync. No backfill from `raw` (optional: a one-off
  SQL update from `raw` in the migration is fine if simple).

## API

- `EventPlayerSchema` (`packages/shared/src/api.ts`) gains `group: number | null`,
  `region: string | null`, `pod: number | null`, `countryCode: string | null`.
- `PlayerRefSchema` (rounds view) gains `group: number | null` so round games can be filtered by
  group without a second request.

## UI

- Players & lists tab (`PlayersPanel`): "Group N" in the player's secondary line when set; a
  **Group** select and a **Region** select beside the existing filters, shown only when the event
  has groups/regions. Filters persist in the URL like the existing roster filters: add `group`
  and `region` to `PlayerSearchSchema` in `features/event/event-search.ts`, and filter in
  `players-filter.ts`.
- Rounds tab (`RoundsPanel`): a Group select when the event has groups; it narrows each round's
  games to that group (games where either player is in it).

## Tests (write first)

- Mapper/runner: a player with `groupID`, `groupName`, `podNum`, `countryCode` is stored and comes
  back from `GET /api/events/:id/players`; a player without them gets nulls; a non-number
  `groupID` is null, not a failed sync.
- `PlayersPanel`: group shown on the row; the Group and Region filters narrow the list and are kept
  in the URL; neither filter shows when no player has a group/region.
- `RoundsPanel`: the Group filter narrows games.

## Out of scope

The Groups view (own spec), a region table (could follow the faction breakdown).
