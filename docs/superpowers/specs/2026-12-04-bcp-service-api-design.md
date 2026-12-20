# BCP service API for other apps — design

Status: design agreed 2026-12-04. Logis side built (branch `feature/bcp-service-api`); Yafka not yet switched.

## Purpose

Yafka (the club site) needs BCP standings and pairings for the events it tracks, including club RTTs.
Today it gets them two ways, both brittle:

- For events in the Logis catalogue, a cron script runs `psql` inside `logis-db-1` against Logis's
  tables (`scripts/logis-bcp-snapshot.sql` in yafka-site) and runs a TypeScript snippet inside
  `logis-app-1` to queue refreshes (`scripts/queue-logis-bcp.ts`). Any Logis schema or container
  rename breaks it silently.
- For RTTs and small events, which Logis deletes at startup (`deleteSmallEvents`), Yafka calls BCP
  itself (`server/bcp-fetch.js`), without Logis's token, rate limiter, schema checks or cache.

This design gives other apps a small, versioned HTTP API on Logis so that **Logis is the only thing
that talks to BCP** and Yafka never touches Logis's internals.

Out of scope: a separate service or database. If a third consumer appears, or Logis releases start
breaking clients, this API becomes the contract of an extracted service; nothing below assumes that.

## Decisions

- **Logis owns BCP access, caching and refresh timing.** Clients say _which_ events they care about;
  Logis decides _when_ to fetch them, inside its existing rate limit and fetch queue.
- **Tracked events are kept regardless of size.** An event with at least one tracker is exempt from
  `deleteSmallEvents`. Small tracked events stay out of the finder, search, rankings and meta, which
  already filter by `EventSizeRule`, so Logis users see no change.
- **The snapshot is the format Yafka already parses** (`parseBcpImport` in yafka-site's
  `server/bcp-results.js`), so Yafka's import path doesn't change.
- **Service tokens, not user sessions.** One bearer token per client app. Routes live under
  `/api/v1/`, apart from the browser app's unversioned `/api/*`.
- **Breaking changes go to `/api/v2/`.** Adding an optional field to a response is not breaking;
  clients ignore fields they don't know.

## Authentication

```
Authorization: Bearer <token>
```

- Config: `SERVICE_TOKENS`, comma-separated `name:sha256hex` pairs, e.g.
  `yafka:3f2a…`. Logis stores and compares only the SHA-256 of the token (constant-time compare).
  The client keeps the plain token as a secret (`LOGIS_API_TOKEN` in Yafka's Komodo Stack).
- `/api/v1/*` accepts only service tokens: no cookies, so the origin check in `authMiddleware`
  doesn't apply, and a browser session can't call it.
- The token's `name` is the **client**. Trackers belong to a client; one client can't see or remove
  another's.
- Missing or unknown token → `401 UNAUTHORIZED`. Rotating a token means adding the new hash next to
  the old one, switching the client, then removing the old hash.

## Errors

The existing Logis error body and codes (`ApiErrorCodeSchema` in `packages/shared`):

```json
{ "error": { "code": "NOT_FOUND", "message": "Event abc is not tracked" } }
```

`BCP_RATE_LIMITED` and `RATE_LIMITED` responses carry `Retry-After`.

## Endpoints

BCP event IDs everywhere match `^[a-zA-Z0-9_-]{1,80}$`; anything else → `400 VALIDATION_ERROR`.

### `PUT /api/v1/tracked/{bcpId}` — start tracking

Idempotent. Body (optional):

```json
{ "refresh": "standard" }
```

| `refresh`            | While the event is running, refresh about every | Use for                                     |
| -------------------- | ----------------------------------------------- | ------------------------------------------- |
| `standard` (default) | 2 hours                                         | events members play in elsewhere            |
| `live`               | 15 minutes                                      | events the club runs and players watch live |

Before the start date, `live` tracking refreshes event details and registrations about every
15 minutes. `standard` tracking keeps the first load until the start. Pairing refreshes begin at
the start for both modes. Once finished, the event is loaded once more after its end and then
left alone, except that a `live` event's details are reloaded hourly for 30 days after its end, so
an organizer reopening it or moving its end date on BCP brings it back to running (and `complete`
back to `false`).

If Logis has never loaded the event, this queues an event load at `AUTO_PRIORITY` and returns
straight away. It never fetches from BCP inside the request.

Response `200` (already tracked by this client) or `201` (new tracker): a **tracker** object:

```json
{
  "bcpId": "nkWrq0lPAP",
  "refresh": "live",
  "trackedSince": "2026-12-04T10:00:00Z",
  "state": "pending"
}
```

`state` is one of:

| `state`   | Meaning                                                                                                                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pending` | Queued; no data yet.                                                                                                                                                                                                           |
| `ready`   | A snapshot is available.                                                                                                                                                                                                       |
| `failed`  | The last load failed. A first load is tried again an interval later, unless BCP said it has no such event (then only a new `PUT` retries); a failed refresh job waits for an admin's Retry in Logis, as for every other event. |
| `removed` | BCP no longer has the event (`removedFromBcpAt`). Not retried.                                                                                                                                                                 |
| `blocked` | A Logis admin blocked the event. Not fetched.                                                                                                                                                                                  |

### `DELETE /api/v1/tracked/{bcpId}` — stop tracking

`204`, also when this client wasn't tracking it. A small event with no trackers left is deleted at
the next startup, as today.

### `GET /api/v1/tracked` — this client's trackers

`200`: `{ "items": [tracker, …] }`, ordered by `trackedSince`. Lets the client reconcile its own list
with Logis after a restore or a missed `PUT`.

### `GET /api/v1/events/{bcpId}/snapshot` — the data

Returns the event only if this client tracks it, big or small. Tracking is the only way in, so
every event a client reads is on a refresh schedule, is never pruned, and shows up in what Logis
knows that client depends on.

| Status              | When                                                                   |
| ------------------- | ---------------------------------------------------------------------- |
| `200`               | Snapshot follows.                                                      |
| `202`               | Tracked but not loaded yet. Body is the tracker.                       |
| `304`               | `If-None-Match` matched the current `ETag`.                            |
| `404 NOT_FOUND`     | Not tracked by this client.                                            |
| `410 NOT_FOUND`     | BCP removed the event.                                                 |
| `409 EVENT_BLOCKED` | A Logis admin blocked it (Logis's existing status for blocked events). |

Headers: `ETag` (a hash of the `snapshot` and `complete`, so it changes when the data does or the event becomes complete) and
`Cache-Control: no-cache`.

Body:

```json
{
  "syncedAt": "2026-12-04T12:10:00Z",
  "pairingsSyncedAt": "2026-12-04T12:11:30Z",
  "complete": false,
  "snapshot": {
    "event": {
      "bcpId": "…",
      "name": "…",
      "startDate": "…",
      "endDate": null,
      "city": "Thessaloniki",
      "country": "Greece",
      "ended": false
    },
    "players": [
      {
        "id": "…",
        "name": "…",
        "faction": "Aeldari",
        "bcpUserId": "…",
        "placing": 1,
        "wins": 3,
        "draws": 0,
        "losses": 0,
        "dropped": false
      }
    ],
    "teams": [{ "id": "…", "name": "…", "placing": 1, "wins": 2, "draws": 0, "losses": 0 }],
    "games": [
      {
        "id": "…",
        "round": 1,
        "table": 1,
        "playerAId": "…",
        "playerBId": "…",
        "vpA": 85,
        "vpB": 60,
        "gamePointsA": 20,
        "gamePointsB": 0,
        "result": "a_win"
      }
    ],
    "teamGames": [
      {
        "id": "…",
        "round": 1,
        "table": 1,
        "playerAId": "<team id>",
        "playerBId": "<team id>",
        "gamePointsA": 60,
        "gamePointsB": 40
      }
    ]
  }
}
```

- `syncedAt` / `pairingsSyncedAt`: Logis's `lastSyncedAt` / `pairingsSyncedAt`; either can be null.
- `complete`: the event has ended, was loaded after its end, and every round's pairings are final
  (`roundFetchIsFinal`). A client can stop polling a complete event, except one it tracks `live`, which can reopen.

Field rules for `snapshot` (the meaning of today's `logis-bcp-snapshot.sql`, now owned by Logis):

| Field                                    | Rule                                                                                                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `event.startDate`, `endDate`             | ISO 8601 UTC. `endDate` null when BCP has none.                                                                                                                                                        |
| `event.city`, `country`, every `faction` | Text or null, never `""`.                                                                                                                                                                              |
| `players`                                | Includes players who left the roster but still appear in pairings, with `dropped: true`, `placing: null`, their name and faction from their latest pairing, and their record counted from those games. |
| `placing`                                | Integer ≥ 1 or null. BCP's `0` becomes null.                                                                                                                                                           |
| `bcpUserId`                              | BCP account ID, or omitted/null when BCP hides it.                                                                                                                                                     |
| `games[].playerBId`                      | Null for a bye.                                                                                                                                                                                        |
| `games[].result`                         | `a_win`, `b_win`, `draw` or null (not reported yet).                                                                                                                                                   |
| `vp*`, `gamePoints*`, `table`            | Numbers or null.                                                                                                                                                                                       |
| `teamGames[].playerAId/BId`              | **Team** IDs, named like this to keep today's format.                                                                                                                                                  |
| Order                                    | `players` by placing (nulls last) then id; `teams` likewise; `games`/`teamGames` by round, table (nulls last), id.                                                                                     |
| Empty                                    | Missing lists are `[]`, never omitted.                                                                                                                                                                 |

Yafka rejects a snapshot over 500 players, 150 teams, 1,400 games or 500 team games. Logis doesn't
enforce these; they are noted so neither side is surprised.

### `GET /api/v1/events/{bcpId}/players/{playerId}/list` — one player's army list

Added 2026-12-05 for Yafka's list quick view, which shows a member their league opponent's list.
`playerId` is a `snapshot.players[].id`. Only for events this client tracks.

| Status          | When                                                                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200`           | `{ playerId, faction, detachments[], text, fetchedAt }`: the list Logis stored from BCP. `text` can be null when BCP gave none; `Cache-Control: no-cache`. |
| `404 NO_LIST`   | The player is in the event, but Logis holds no list for them (BCP has none yet, or it isn't fetched).                                                      |
| `404 NOT_FOUND` | Not tracked by this client, or the event has no such player.                                                                                               |

Lists come from Logis's usual list fetching; this route never asks BCP.

## Network

Yafka and Logis run on the same host in different Compose projects. Add an external Docker network
(`bcp-api`) that Logis's `app` and Yafka's `app` both join. Both services are called `app`, so
Logis's joins with the alias `logis-api`, and Yafka calls `http://logis-api:3000/api/v1/…`
(`LOGIS_API_URL`). The API never goes through the Cloudflare tunnel,
so it isn't reachable from the internet, and the token is a second line of defence.

## Changes in Logis

1. `service_trackers` table: `client`, `event_id`, `refresh`, `tracked_since`; primary key
   `(client, event_id)`. No FK to `events`: a client can track an event before Logis has loaded it.
2. `deleteSmallEvents` skips events with a tracker.
3. Service-token middleware for `/api/v1/*`, and `SERVICE_TOKENS` in `config.ts`.
4. A planner tick (every 5 minutes, whether or not auto-fetch is on) that queues due loads and rounds
   for tracked events, using today's `queue-logis-bcp.ts` rules with the `live` interval added. Its
   jobs are `auto` jobs at `AUTO_PRIORITY`, as the cron's were.
5. The snapshot built in `repo/service-snapshot.ts`, ported from `logis-bcp-snapshot.sql`, with tests
   that cover dropped players, byes, team events and unreported games.
6. The four routes, with route tests for each status in the tables above.

## Changes in Yafka (yafka-site)

1. On **Track BCP event** / **Add club event**: `PUT /tracked/{id}` (`live` for club events).
   On untrack: `DELETE`.
2. Replace `scripts/yafka-bcp-sync.sh` with a sync inside the app (or a cron that runs
   `bcp-sync-cli.js sync-all`): for each tracked event, `GET …/snapshot` with the last `ETag`,
   pass a `200` body's `snapshot` to the existing `saveBcpSnapshot`, and stop polling once `complete`.
3. Delete `server/bcp-fetch.js`, `scripts/logis-bcp-snapshot.sql`, `scripts/queue-logis-bcp.ts` and
   `scripts/export-logis-bcp.sh`. Update `SPEC-results.md` / `SPEC-storage.md` and the README's
   BCP sync section.

## Rollout

1. Ship Logis's API with no clients. Check it with `curl` and a test token.
2. Yafka calls `PUT` for every event it already tracks, then switches its sync to the API. Keep the
   old cron disabled but in place for a week.
3. Remove the old scripts and `bcp-fetch.js`.

## Settled (2026-12-04)

- **BCP account use:** the account owner is fine with club RTTs being read under Logis's BCP login.
- **`live` interval:** 15 minutes, matching today's Yafka cron.
- **Track-only access:** a client reads only events it tracks; no reading catalogue events
  without a tracker.
