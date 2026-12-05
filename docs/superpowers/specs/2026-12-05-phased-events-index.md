# Phased events and follow-ups: feature specs

Status: specs written 2026-12-05, none started. One spec per agent; each lists what it needs first.

Context: WCW 2026 (BCP event `ej81ECrIXoRh`, 1,009 players) runs in phases: a group phase
(16 groups, rounds 1–4, then Shadow Round 4.5 for the top 4 of each group) and a pod phase
(rounds 5–8, with another shadow round after round 6). Logis already fetches round 4.5 (#9) and
shows BCP's round names such as "Shadow Round" on the Rounds tab and in the player drawer (#11,
#12). Listhammer's live page (listhammer.info/wcw-2026) is the model for what to show next; Logis
can do better because it has the Shadow Round games, which Listhammer doesn't show.

## The specs

| #   | Spec                                                                              | Needs | Size |
| --- | --------------------------------------------------------------------------------- | ----- | ---- |
| 1   | [Event phases](2026-12-05-event-phases-design.md)                                 | —     | M    |
| 2   | [Player groups, regions and pods](2026-12-05-player-groups-design.md)             | —     | M    |
| 3   | [Groups view](2026-12-05-groups-view-design.md)                                   | 1, 2  | L    |
| 4   | [Round status strip](2026-12-05-round-status-strip-design.md)                     | 1     | S–M  |
| 5   | [Title race and recent results](2026-12-05-live-title-race-design.md)             | —     | M    |
| 6   | [Event faction breakdown](2026-12-05-event-faction-breakdown-design.md)           | —     | M    |
| 7   | [Phone keyboard over search results](2026-12-05-mobile-search-keyboard-design.md) | —     | M    |
| 8   | [Round names everywhere](2026-12-05-round-names-everywhere-design.md)             | —     | S    |

**Wave 1 (in parallel):** 1, 2, 5, 6, 7, 8. **Wave 2:** 3 and 4, once 1 (and 2 for 3) are merged.

Not in Logis: Yafka can't import WCW (its importer rejects more than 500 players, 1,400 games and
non-whole rounds such as 4.5). That needs a decision first: keep only club members' games from big
events, or raise the limits. Not specced here.

## Rules for every agent

- **Read first:** `AGENTS.md`, the user's `~/.claude/CLAUDE.md` workflow, and the spec. The local
  `/root/projects/logis` checkout has someone's uncommitted work: never edit it. Work in your own
  worktree off `origin/main` (`git worktree add -b feature/<name> ../logis-<name> origin/main`),
  then `pnpm install --frozen-lockfile`.
- **Test first.** Each spec's "Tests" section lists the failing tests to write before the code. Test
  through the public interface: API routes or repo functions with the test database
  (`createTestDb`), web components with `renderWithRouter`/`renderWithProviders` and
  `stubFetchRoutes`. Note `stubFetchRoutes` matches by **prefix**: list `/api/events/X/rounds`
  before `/api/events/X`.
- **BCP shapes:** add fields to the `Raw*` zod schemas in `apps/api/src/bcp/raw.ts` leniently
  (`nullish()`, or `z.unknown().optional().transform(...)` for optional extras). A field we can't
  read must never fail an event sync. Real WCW responses are described in each spec; you may query
  BCP's public API to check (headers: `client-id: web-app`, `env: bcp`).
- **Migrations:** `cd apps/api && pnpm exec drizzle-kit generate --name <name>`. Parallel branches
  will pick the same number. Before merging, rebase on `origin/main`; if a migration landed
  meanwhile, delete yours (SQL file, snapshot, journal entry) and generate it again.
- **Check:** `pnpm check` (typecheck, lint, format, tests). Two web tests are known to time out
  under full-suite load and pass alone: `EventPage.test.tsx › restores a filtered roster…` and
  `PlayersPanel.test.tsx › marks a top-ranked player…`. Any other failure is yours.
- **Ship:** one PR per spec against `main` with a Why / What / Verification body. Merge only when
  the user says so. After merge, Portainer redeploys in about 8–10 minutes (a short 502 while it
  restarts); the user's browser is signed in to `https://logis.dranidis.com` for checking.
- **UI:** Mantine components and the app's existing patterns; check the phone layout. Load the
  `frontend-ui-engineering` skill for UI work.
- When a spec's behaviour ships, update its Status line, and `docs/backlog.md` if it lists it.
