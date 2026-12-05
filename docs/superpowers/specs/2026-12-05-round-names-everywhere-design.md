# Round names everywhere — design

Status: not started. Needs: nothing. Small.

## Goal

Wherever Logis names a round, it uses BCP's name when there is one ("Shadow Round"), as the Rounds
tab (#11) and the player drawer (#12) already do.

Observable outcome: the Queue page lists WCW's 4.5 job as "WCW 2026 · Shadow Round", not
"Round 4.5"; team views keep their compact "R1 · Bracket" for rounds without a name.

## Where

- `apps/web/src/features/fetch-queue/QueuePage.tsx` (`Round ${job.round}`): the queue rows come
  from `/api/fetch-queue/details`; add `roundLabel: string | null` to `QueueJobSchema`
  (`packages/shared/src/api.ts`), filled from `events.round_labels` in the queue query
  (`apps/api/src/repo/fetch-queue.ts`, `queuedInOrder` or the details route).
- `apps/web/src/features/analysis/StandingsPanel.tsx` and `TeamPage.tsx` (`R${round}`): use
  `event.pairings.roundLabels` with `roundName()` from `features/analysis/format.ts`; keep the
  short "R" form when there's no label. Team events rarely have names, so this is for consistency.
- `docs/backlog.md`: mark round names done and correct the phased-events entry (groups come from
  the player record, not pairings; see the Player groups spec).

## Tests (write first)

- Queue details route: a pairings job for round 4.5 of an event with `{"4.5": "Shadow Round"}`
  carries `roundLabel`; QueuePage shows it.
- StandingsPanel/TeamPage: a labelled round shows its name; others keep "R2 · Bracket".
