import type { QueueDetails } from '@bcp/shared';
import { eventFinishedBy, eventPhase } from '@bcp/shared';
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  min,
  ne,
  notExists,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client';
import { events, fetchQueue, games, players, teamMatchups } from '../db/schema';
import { isEventBlocked } from './events';
import { storedPairingRounds } from './pairings';
import { eventRounds } from '../lib/rounds';

export type FetchJobKind = (typeof fetchQueue.$inferSelect)['kind'];

/** Priority of work someone is waiting for (a single list, an event page's pairings); normal is 0. */
export const USER_WAITING_PRIORITY = 10;
/** Priority of a single list someone is waiting for. */
export const SINGLE_LIST_PRIORITY = USER_WAITING_PRIORITY;
/** `error_code` of a list BCP says doesn't exist; never retried. */
export const NO_LIST_CODE = 'NO_LIST';

/** Jobs the automatic planner queues sit below everything a person asked for. */
export const AUTO_PRIORITY = -10;
/** Upcoming events use any capacity left after work for events that have started. */
export const UPCOMING_AUTO_PRIORITY = -20;

/** Who asked: a person ('user') or the automatic planner ('auto'). */
export type JobOrigin = 'user' | 'auto';

export type FetchQueueStatus = (typeof fetchQueue.$inferSelect)['status'];

export interface ClaimedJob {
  id: number;
  kind: FetchJobKind;
  eventId: string;
  playerId: string | null;
  listId: string | null;
  round: number | null;
  followUp: string | null;
  priority: number;
  origin: JobOrigin;
  attempts: number;
}

const OPEN = ['queued', 'fetching'] as const;

/**
 * The job's event isn't blocked by an admin: blocked events are never fetched, and their failures
 * don't count (nor are they retried).
 */
const eventNotBlocked = sql`not exists (
  select 1 from ${events}
  where ${events.id} = ${fetchQueue.eventId} and ${events.blockedAt} is not null
)`;
const PAIRINGS_KINDS = ['event', 'pairings-round'] as const;
const ALL_KINDS: readonly FetchJobKind[] = ['list', 'event', 'pairings-round'];

/**
 * A person asking for work that is already queued takes it over: the queued job gets their
 * priority (when higher) and becomes a user job, so switching automatic fetching off keeps it.
 */
async function claimForUser(db: Db, where: SQL, priority: number): Promise<void> {
  await db
    .update(fetchQueue)
    .set({ priority: sql`greatest(${fetchQueue.priority}, ${priority})`, origin: 'user' })
    // Fetching rows too: an event load's follow-up takes its priority and origin from its row.
    .where(and(where, inArray(fetchQueue.status, [...OPEN])));
}

/**
 * Queues lists; a player with an open request is skipped. A user request takes over those
 * players' queued requests (see claimForUser), so a list someone is waiting for jumps the queue.
 * Returns how many rows were newly queued.
 */
export async function enqueueLists(
  db: Db,
  eventId: string,
  items: { playerId: string; listId: string }[],
  priority: number,
  origin: JobOrigin = 'user',
): Promise<number> {
  if (items.length === 0 || (await isEventBlocked(db, eventId))) return 0;
  const inserted = await db
    .insert(fetchQueue)
    .values(items.map((item) => ({ kind: 'list' as const, eventId, ...item, priority, origin })))
    .onConflictDoNothing()
    .returning({ id: fetchQueue.id });
  if (origin === 'user') {
    const where = and(
      eq(fetchQueue.kind, 'list'),
      inArray(
        fetchQueue.playerId,
        items.map((item) => item.playerId),
      ),
    );
    if (where) await claimForUser(db, where, priority);
  }
  return inserted.length;
}

/**
 * Queues a load of the event (details, teams, players and their list ids) with nothing to follow;
 * no-op while a load of it is open (one with pairings to follow stays as it is). Returns whether
 * it queued one.
 */
export async function enqueueEventLoad(
  db: Db,
  eventId: string,
  { priority, origin = 'user' }: { priority: number; origin?: JobOrigin },
): Promise<boolean> {
  if (await isEventBlocked(db, eventId)) return false;
  const inserted = await db
    .insert(fetchQueue)
    .values({ kind: 'event', eventId, priority, origin })
    .onConflictDoNothing()
    .returning({ id: fetchQueue.id });
  return inserted.length > 0;
}

/**
 * Queues an event's pairings. With rounds, one pairings-round job per round (rounds with an open
 * job are skipped). With `rounds: null` (the event was never synced, so its round count is
 * unknown) one event job whose follow-up queues the rounds when it is done. At the user-waiting
 * priority, the event's queued pairings jobs are raised too, so an event page jumps the queue.
 */
export async function enqueueEventPairings(
  db: Db,
  eventId: string,
  {
    rounds,
    priority,
    origin = 'user',
  }: { rounds: number[] | null; priority: number; origin?: JobOrigin },
): Promise<{ eventQueued: boolean; queuedRounds: number }> {
  if (await isEventBlocked(db, eventId)) return { eventQueued: false, queuedRounds: 0 };
  let result: { eventQueued: boolean; queuedRounds: number };
  if (rounds === null) {
    await db
      .insert(fetchQueue)
      .values({ kind: 'event', eventId, priority, followUp: 'pairings', origin })
      .onConflictDoNothing();
    // Queued before without the follow-up (or both callers raced): make sure pairings follow.
    await db
      .update(fetchQueue)
      .set({ followUp: 'pairings' })
      .where(
        and(
          eq(fetchQueue.eventId, eventId),
          eq(fetchQueue.kind, 'event'),
          inArray(fetchQueue.status, [...OPEN]),
        ),
      );
    result = { eventQueued: true, queuedRounds: 0 };
  } else {
    const inserted =
      rounds.length === 0
        ? []
        : await db
            .insert(fetchQueue)
            .values(
              rounds.map((round) => ({
                kind: 'pairings-round' as const,
                eventId,
                round,
                priority,
                origin,
              })),
            )
            .onConflictDoNothing()
            .returning({ id: fetchQueue.id });
    result = { eventQueued: false, queuedRounds: inserted.length };
  }
  if (origin === 'user') {
    const where = and(
      eq(fetchQueue.eventId, eventId),
      inArray(fetchQueue.kind, [...PAIRINGS_KINDS]),
    );
    if (where) await claimForUser(db, where, priority);
  }
  return result;
}

/** Atomically takes the next due row (highest priority, then oldest) and marks it fetching. */
export async function claimNextJob(db: Db, now: Date): Promise<ClaimedJob | null> {
  const next = sql`(
    select ${fetchQueue.id} from ${fetchQueue}
    where ${fetchQueue.status} = 'queued' and ${fetchQueue.notBefore} <= ${now.toISOString()}::timestamptz
      and ${eventNotBlocked}
    order by ${fetchQueue.priority} desc, ${fetchQueue.queuedAt}, ${fetchQueue.id}
    limit 1
    for update skip locked
  )`;
  const [row] = await db
    .update(fetchQueue)
    .set({ status: 'fetching', attempts: sql`${fetchQueue.attempts} + 1` })
    .where(eq(fetchQueue.id, next))
    .returning({
      id: fetchQueue.id,
      kind: fetchQueue.kind,
      eventId: fetchQueue.eventId,
      playerId: fetchQueue.playerId,
      listId: fetchQueue.listId,
      round: fetchQueue.round,
      followUp: fetchQueue.followUp,
      priority: fetchQueue.priority,
      origin: fetchQueue.origin,
      attempts: fetchQueue.attempts,
    });
  return row ?? null;
}

export async function markJobDone(db: Db, id: number): Promise<void> {
  await db
    .update(fetchQueue)
    .set({ status: 'done', error: null, errorCode: null, finishedAt: new Date() })
    .where(eq(fetchQueue.id, id));
}

export async function markJobFailed(
  db: Db,
  id: number,
  error: string,
  code: string,
): Promise<void> {
  await db
    .update(fetchQueue)
    .set({ status: 'failed', error, errorCode: code, finishedAt: new Date() })
    .where(eq(fetchQueue.id, id));
}

/** Back to the queue after a transient failure, not before `notBefore`. */
export async function retryJobLater(
  db: Db,
  id: number,
  notBefore: Date,
  error: string,
  errorCode: string,
): Promise<void> {
  await db
    .update(fetchQueue)
    .set({ status: 'queued', notBefore, error, errorCode })
    .where(eq(fetchQueue.id, id));
}

/** Back to the queue without counting the attempt (the worker paused; the list wasn't at fault). */
export async function releaseJob(db: Db, id: number): Promise<void> {
  await db
    .update(fetchQueue)
    .set({ status: 'queued', attempts: sql`greatest(${fetchQueue.attempts} - 1, 0)` })
    .where(eq(fetchQueue.id, id));
}

/** Rows left fetching by a process that stopped go back to the queue. */
export async function requeueInterrupted(db: Db): Promise<number> {
  const rows = await db
    .update(fetchQueue)
    .set({ status: 'queued' })
    .where(eq(fetchQueue.status, 'fetching'))
    .returning({ id: fetchQueue.id });
  return rows.length;
}

/** Removes all of an event's queued jobs (lists, its load and pairings); one being fetched finishes. */
export async function cancelQueuedEventJobs(db: Db, eventId: string): Promise<number> {
  const rows = await db
    .delete(fetchQueue)
    .where(and(eq(fetchQueue.eventId, eventId), eq(fetchQueue.status, 'queued')))
    .returning({ id: fetchQueue.id });
  return rows.length;
}

/** Removes an event's queued list jobs; its pairings jobs stay. */
export async function cancelQueuedLists(db: Db, eventId: string): Promise<number> {
  const rows = await db
    .delete(fetchQueue)
    .where(
      and(
        eq(fetchQueue.eventId, eventId),
        eq(fetchQueue.kind, 'list'),
        eq(fetchQueue.status, 'queued'),
      ),
    )
    .returning({ id: fetchQueue.id });
  return rows.length;
}

/**
 * Failed rows (except "no list on BCP") go back to the queue with a fresh attempt count. Only a
 * target's newest row is retried: a failure superseded by a newer request (open or done) stays
 * as history, so retrying never collides with an open row or refetches an older list.
 */
/** No newer job for the same target `(kind, event, player, round)`: this one is its latest try. */
function isNewestTry(db: Db) {
  const newer = alias(fetchQueue, 'newer');
  return notExists(
    db
      .select({ id: newer.id })
      .from(newer)
      .where(
        and(
          eq(newer.kind, fetchQueue.kind),
          eq(newer.eventId, fetchQueue.eventId),
          sql`${newer.playerId} is not distinct from ${fetchQueue.playerId}`,
          sql`${newer.round} is not distinct from ${fetchQueue.round}`,
          gt(newer.id, fetchQueue.id),
        ),
      ),
  );
}

/**
 * Queues failed jobs again (their newest try only; never "no list on BCP"). `eventId`: just that
 * event's; `only: 'pairings'`: just its pairings, leaving its failed lists; `code`: just the
 * failures with that error code.
 */
export async function retryFailedJobs(db: Db, eventId?: string, only?: 'pairings', code?: string) {
  return (
    db
      .update(fetchQueue)
      // A retry is the user asking: an automatic job becomes theirs (see claimForUser).
      .set({
        status: 'queued',
        attempts: 0,
        notBefore: new Date(),
        error: null,
        errorCode: null,
        origin: 'user',
        priority: sql`greatest(${fetchQueue.priority}, 0)`,
      })
      .where(
        and(
          eq(fetchQueue.status, 'failed'),
          or(isNull(fetchQueue.errorCode), ne(fetchQueue.errorCode, NO_LIST_CODE)),
          eventId === undefined ? undefined : eq(fetchQueue.eventId, eventId),
          only === 'pairings' ? inArray(fetchQueue.kind, [...PAIRINGS_KINDS]) : undefined,
          code === undefined ? undefined : eq(fetchQueue.errorCode, code),
          eventNotBlocked,
          isNewestTry(db),
        ),
      )
      .returning({ id: fetchQueue.id, kind: fetchQueue.kind })
  );
}

const publicQueueErrorCodes = new Set([
  'BCP_AUTH',
  'BCP_SCHEMA_MISMATCH',
  'BCP_UNAVAILABLE',
  'EVENT_BLOCKED',
  'NOT_FOUND',
  NO_LIST_CODE,
]);

/** Older retry rows have no code. Keep their recognised BCP validation diagnostic. */
function queueError(error: string | null, code: string | null): string | null {
  if (error === null) return null;
  if (code === null && /^BCP response from \/v1\/[^ ]+ had an unexpected shape(?:$|:)/.test(error))
    return error;
  return code !== null && publicQueueErrorCodes.has(code)
    ? error
    : 'The fetch job encountered an error.';
}

/** What a job is about, for the Queue page. */
const jobColumns = {
  id: fetchQueue.id,
  kind: fetchQueue.kind,
  eventId: fetchQueue.eventId,
  eventName: events.name,
  playerName: players.name,
  round: fetchQueue.round,
  // round_labels is keyed like String(round) in JS ("4.5", "1"), which is how Postgres prints a real.
  roundLabel: sql<string | null>`${events.roundLabels} ->> (${fetchQueue.round}::text)`,
};

/**
 * The Queue page's detail: current failures (newest tries only) grouped by error code, the
 * retryable ones first (most first) and the final "no list on BCP" last, each with up to
 * `perReason` jobs, newest first; and the next `next` jobs in the order the worker takes them.
 */
export async function queueDetails(
  db: Db,
  { perReason = 50, next = 25 }: { perReason?: number; next?: number } = {},
): Promise<QueueDetails> {
  const [failed, upcoming] = await Promise.all([
    db
      .select({
        ...jobColumns,
        error: fetchQueue.error,
        errorCode: fetchQueue.errorCode,
        attempts: fetchQueue.attempts,
        failedAt: fetchQueue.finishedAt,
      })
      .from(fetchQueue)
      .innerJoin(events, eq(events.id, fetchQueue.eventId))
      .leftJoin(players, eq(players.id, fetchQueue.playerId))
      .where(and(eq(fetchQueue.status, 'failed'), eventNotBlocked, isNewestTry(db)))
      .orderBy(desc(fetchQueue.finishedAt), desc(fetchQueue.id)),
    db
      .select({
        ...jobColumns,
        status: fetchQueue.status,
        origin: fetchQueue.origin,
        error: fetchQueue.error,
        errorCode: fetchQueue.errorCode,
        notBefore: fetchQueue.notBefore,
      })
      .from(fetchQueue)
      .innerJoin(events, eq(events.id, fetchQueue.eventId))
      .leftJoin(players, eq(players.id, fetchQueue.playerId))
      .where(and(inArray(fetchQueue.status, [...OPEN]), eventNotBlocked))
      // The one being fetched first, then the claim order (see claimNextJob).
      .orderBy(
        sql`${fetchQueue.status} = 'fetching' desc`,
        desc(fetchQueue.priority),
        fetchQueue.queuedAt,
        fetchQueue.id,
      )
      .limit(next),
  ]);
  const groups = new Map<string, typeof failed>();
  for (const row of failed) {
    const code = row.errorCode ?? 'UNKNOWN';
    groups.set(code, [...(groups.get(code) ?? []), row]);
  }
  const failures = [...groups]
    .map(([code, rows]) => ({
      code,
      final: code === NO_LIST_CODE,
      count: rows.length,
      jobs: rows.slice(0, perReason).map(({ errorCode, error, failedAt, ...job }) => ({
        ...job,
        error: queueError(error, errorCode),
        failedAt: failedAt?.toISOString() ?? null,
      })),
    }))
    .sort((a, b) => Number(a.final) - Number(b.final) || b.count - a.count);
  return {
    failures,
    next: upcoming.map(({ notBefore, error, ...job }) => ({
      ...job,
      error: queueError(error, job.errorCode),
      retryAt: job.status === 'queued' && error !== null ? notBefore.toISOString() : null,
      status: job.status === 'fetching' ? ('fetching' as const) : ('queued' as const),
    })),
  };
}

/**
 * The newest job per target `(kind, event, player, round)`; nulls compare equal in DISTINCT ON.
 * A target's queue state is its newest job; older failures that were retried or superseded
 * don't count.
 */
function newestJobPerTarget(db: Db, where?: SQL) {
  return db
    .selectDistinctOn(
      [fetchQueue.kind, fetchQueue.eventId, fetchQueue.playerId, fetchQueue.round],
      {
        kind: fetchQueue.kind,
        eventId: fetchQueue.eventId,
        playerId: fetchQueue.playerId,
        round: fetchQueue.round,
        status: fetchQueue.status,
        priority: fetchQueue.priority,
        origin: fetchQueue.origin,
        error: fetchQueue.error,
        errorCode: fetchQueue.errorCode,
        finishedAt: fetchQueue.finishedAt,
      },
    )
    .from(fetchQueue)
    .where(where)
    .orderBy(
      fetchQueue.kind,
      fetchQueue.eventId,
      fetchQueue.playerId,
      fetchQueue.round,
      desc(fetchQueue.id),
    );
}

const SCORE_REFRESH_INTERVAL_MS = 60 * 60_000;
const SCORE_REFRESH_WINDOW_MS = 7 * 24 * SCORE_REFRESH_INTERVAL_MS;

/** Completed round jobs due for a score refresh. Complete, empty and bye-only rounds stay idle. */
export async function dueRoundScoreRefreshes(
  db: Db,
  candidates: Pick<
    typeof events.$inferSelect,
    'id' | 'startDate' | 'endDate' | 'blockedAt' | 'removedFromBcpAt'
  >[],
  now: Date,
): Promise<Map<string, number[]>> {
  const cutoff = now.getTime() - SCORE_REFRESH_WINDOW_MS;
  const eventIds = candidates
    .filter(
      (event) =>
        event.startDate <= now &&
        event.blockedAt === null &&
        event.removedFromBcpAt === null &&
        (event.endDate ?? event.startDate).getTime() >= cutoff,
    )
    .map((event) => event.id);
  const rounds = new Map<string, number[]>();
  if (eventIds.length === 0) return rounds;

  const latest = newestJobPerTarget(
    db,
    and(eq(fetchQueue.kind, 'pairings-round'), inArray(fetchQueue.eventId, eventIds)),
  ).as('latest_round_job');
  const due = await db
    .select({ eventId: latest.eventId, round: latest.round })
    .from(latest)
    .where(
      and(
        eq(latest.status, 'done'),
        lte(latest.finishedAt, new Date(now.getTime() - SCORE_REFRESH_INTERVAL_MS)),
        or(
          exists(
            db
              .select({ id: games.id })
              .from(games)
              .where(
                and(
                  eq(games.eventId, latest.eventId),
                  eq(games.round, latest.round),
                  isNotNull(games.playerBId),
                  or(isNull(games.result), isNull(games.gamePointsA), isNull(games.gamePointsB)),
                ),
              ),
          ),
          exists(
            db
              .select({ id: teamMatchups.id })
              .from(teamMatchups)
              .where(
                and(
                  eq(teamMatchups.eventId, latest.eventId),
                  eq(teamMatchups.round, latest.round),
                  isNotNull(teamMatchups.teamBId),
                  or(isNull(teamMatchups.pointsA), isNull(teamMatchups.pointsB)),
                ),
              ),
          ),
        ),
      ),
    );
  for (const { eventId, round } of due) {
    if (round === null) continue;
    const pendingRounds = rounds.get(eventId);
    if (pendingRounds) pendingRounds.push(round);
    else rounds.set(eventId, [round]);
  }
  return rounds;
}

interface JobTotals {
  queued: number;
  fetching: number;
  failed: number;
}

/** All waiting jobs, including automatic jobs and jobs in retry backoff. */
export async function queueBacklog(db: Db) {
  const [row] = await db
    .select({ waiting: count(), oldestQueuedAt: min(fetchQueue.queuedAt) })
    .from(fetchQueue)
    .where(and(eq(fetchQueue.status, 'queued'), eventNotBlocked));
  return row ?? { waiting: 0, oldestQueuedAt: null };
}

/** Open and failed jobs, summed and per kind (every kind present, zeros included). */
export async function queueTotals(
  db: Db,
): Promise<JobTotals & { byKind: Record<FetchJobKind, JobTotals> }> {
  const open = await db
    .select({ kind: fetchQueue.kind, status: fetchQueue.status, n: count() })
    .from(fetchQueue)
    // Automatic jobs are counted apart (autoJobSummary): they'd drown the user's own work.
    .where(and(inArray(fetchQueue.status, [...OPEN]), eq(fetchQueue.origin, 'user')))
    .groupBy(fetchQueue.kind, fetchQueue.status);
  // A blocked event's failures don't count: nothing will fetch it again.
  const newest = await newestJobPerTarget(db, eventNotBlocked);
  const of = (kind: FetchJobKind, status: FetchQueueStatus) =>
    open.find((row) => row.kind === kind && row.status === status)?.n ?? 0;
  const totalsOf = (kind: FetchJobKind): JobTotals => ({
    queued: of(kind, 'queued'),
    fetching: of(kind, 'fetching'),
    failed: newest.filter((row) => row.kind === kind && isRetryableFailure(row)).length,
  });
  const byKind = {
    list: totalsOf('list'),
    event: totalsOf('event'),
    'pairings-round': totalsOf('pairings-round'),
  };
  const sum = (key: keyof JobTotals) =>
    ALL_KINDS.reduce((total, kind) => total + byKind[kind][key], 0);
  return { queued: sum('queued'), fetching: sum('fetching'), failed: sum('failed'), byKind };
}

/**
 * Open pairings work for an event, and failures: rounds whose newest pairings-round job failed
 * (by number), and whether the event's newest event job (the load that queues the rounds) failed.
 * `failed` counts both; `queuedRounds` is the open round jobs, without the event load.
 */
export async function eventPairingsJobs(
  db: Db,
  eventId: string,
): Promise<{
  queued: number;
  queuedRounds: number;
  failed: number;
  failedRounds: number[];
  loadFailed: boolean;
}> {
  const open = await db
    .select({ kind: fetchQueue.kind })
    .from(fetchQueue)
    .where(
      and(
        eq(fetchQueue.eventId, eventId),
        inArray(fetchQueue.kind, [...PAIRINGS_KINDS]),
        inArray(fetchQueue.status, [...OPEN]),
      ),
    );
  const newest = await newestJobPerTarget(
    db,
    and(eq(fetchQueue.eventId, eventId), inArray(fetchQueue.kind, [...PAIRINGS_KINDS])),
  );
  const failed = newest.filter((row) => row.status === 'failed');
  return {
    queued: open.length,
    queuedRounds: open.filter((row) => row.kind === 'pairings-round').length,
    failed: failed.length,
    failedRounds: failed
      .flatMap((row) => (row.kind === 'pairings-round' && row.round !== null ? [row.round] : []))
      .sort((a, b) => a - b),
    loadFailed: failed.some((row) => row.kind === 'event'),
  };
}

/**
 * Whether a round's fetch is final: it happened after the event finished by its dates, or the
 * round has stored pairings and the event has finished. A round fetched while the event ran and
 * stored nothing (not played yet) is not final: fetching it again may find pairings.
 */
export function roundFetchIsFinal(
  event: { startDate: Date; endDate: Date | null; ended: boolean },
  fetchedAt: Date | null,
  stored: boolean,
  now: Date,
): boolean {
  if (fetchedAt !== null && fetchedAt >= eventFinishedBy(event)) return true;
  return stored && eventPhase(event, now) === 'finished';
}

/**
 * Sets `events.pairings_synced_at` when no pairings job of the event is open and every round
 * of the event (see eventRounds) has a newest pairings-round job that is done and final (see
 * roundFetchIsFinal).
 * Returns whether it did.
 */
export async function markPairingsSyncedIfComplete(
  db: Db,
  eventId: string,
  now = new Date(),
): Promise<boolean> {
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event || event.roundCount === 0) return false;
  const { queued } = await eventPairingsJobs(db, eventId);
  if (queued > 0) return false;
  const [newest, stored] = await Promise.all([
    newestJobPerTarget(
      db,
      and(eq(fetchQueue.eventId, eventId), eq(fetchQueue.kind, 'pairings-round')),
    ),
    storedPairingRounds(db, eventId),
  ]);
  const done = new Map(
    newest.filter((row) => row.status === 'done').map((row) => [row.round, row.finishedAt]),
  );
  for (const round of eventRounds(event)) {
    if (!done.has(round)) return false;
    if (!roundFetchIsFinal(event, done.get(round) ?? null, stored.has(round), now)) return false;
  }
  await db.update(events).set({ pairingsSyncedAt: now }).where(eq(events.id, eventId));
  return true;
}

/** Queued rows in the order the worker will claim them (`userOnly`: leave out automatic ones). */
export async function queuedInOrder(
  db: Db,
  { userOnly = false }: { userOnly?: boolean } = {},
): Promise<
  {
    id: number;
    kind: FetchJobKind;
    eventId: string;
    playerId: string | null;
    followUp: string | null;
  }[]
> {
  return db
    .select({
      id: fetchQueue.id,
      kind: fetchQueue.kind,
      eventId: fetchQueue.eventId,
      playerId: fetchQueue.playerId,
      followUp: fetchQueue.followUp,
    })
    .from(fetchQueue)
    .where(
      userOnly
        ? and(eq(fetchQueue.status, 'queued'), eq(fetchQueue.origin, 'user'))
        : eq(fetchQueue.status, 'queued'),
    )
    .orderBy(desc(fetchQueue.priority), fetchQueue.queuedAt, fetchQueue.id);
}

export interface LatestQueueRow {
  status: FetchQueueStatus;
  error: string | null;
  errorCode: string | null;
}

/**
 * A failure that counts as "failed" (and that retry-failed requeues): any but "no list on BCP",
 * which is final.
 */
export function isRetryableFailure(row: Pick<LatestQueueRow, 'status' | 'errorCode'>): boolean {
  return row.status === 'failed' && row.errorCode !== NO_LIST_CODE;
}

export async function latestQueueRowsByPlayer(
  db: Db,
  eventId: string,
): Promise<Map<string, LatestQueueRow>> {
  const rows = await newestJobPerTarget(
    db,
    and(eq(fetchQueue.kind, 'list'), eq(fetchQueue.eventId, eventId)),
  );
  const byPlayer = new Map<string, LatestQueueRow>();
  for (const row of rows) {
    if (row.playerId === null) continue;
    byPlayer.set(row.playerId, { status: row.status, error: row.error, errorCode: row.errorCode });
  }
  return byPlayer;
}

/** Drops the automatic planner's queued jobs (a job being fetched finishes). */
export async function deleteQueuedAutoJobs(db: Db): Promise<number> {
  const deleted = await db
    .delete(fetchQueue)
    .where(and(eq(fetchQueue.origin, 'auto'), eq(fetchQueue.status, 'queued')))
    .returning({ id: fetchQueue.id });
  return deleted.length;
}

/** Open automatic jobs, and how many events they belong to. */
export async function autoJobSummary(db: Db): Promise<{ jobs: number; events: number }> {
  const [row] = await db
    .select({ jobs: count(), events: countDistinct(fetchQueue.eventId) })
    .from(fetchQueue)
    .where(and(eq(fetchQueue.origin, 'auto'), inArray(fetchQueue.status, [...OPEN])));
  return { jobs: row?.jobs ?? 0, events: row?.events ?? 0 };
}

/** Raises pending automatic work once the event reaches its start time. */
export async function promoteStartedAutoJobs(db: Db, now: Date): Promise<void> {
  await db
    .update(fetchQueue)
    .set({ priority: AUTO_PRIORITY })
    .where(
      and(
        eq(fetchQueue.origin, 'auto'),
        eq(fetchQueue.priority, UPCOMING_AUTO_PRIORITY),
        eq(fetchQueue.status, 'queued'),
        inArray(
          fetchQueue.eventId,
          db.select({ id: events.id }).from(events).where(lte(events.startDate, now)),
        ),
      ),
    );
}

/**
 * Targets whose newest job failed (any failure, "no list" included): the planner leaves them
 * for the user's Retry, except for early automatic list attempts once the event starts.
 */
export async function failedTargets(
  db: Db,
  eventId: string,
  startedAt?: Date,
): Promise<{
  players: Set<string>;
  event: boolean;
  pairings: boolean;
  doneRounds: Map<number, Date | null>;
}> {
  const rows = await newestJobPerTarget(db, eq(fetchQueue.eventId, eventId));
  const failed = rows.filter((row) => row.status === 'failed');
  const failedList = (row: (typeof failed)[number]) =>
    row.kind === 'list' &&
    !(
      startedAt &&
      row.origin === 'auto' &&
      row.priority === UPCOMING_AUTO_PRIORITY &&
      row.finishedAt &&
      row.finishedAt < startedAt
    );
  return {
    players: new Set(
      failed.flatMap((row) => (failedList(row) && row.playerId !== null ? [row.playerId] : [])),
    ),
    event: failed.some((row) => row.kind === 'event'),
    pairings: failed.some((row) => row.kind === 'pairings-round'),
    /** Rounds already fetched (their newest job is done), with when. */
    doneRounds: new Map(
      rows.flatMap((row) =>
        row.kind === 'pairings-round' && row.status === 'done' && row.round !== null
          ? [[row.round, row.finishedAt] as const]
          : [],
      ),
    ),
  };
}

/** A job's current priority and origin (a user may have taken it over since it was claimed). */
export async function jobPriorityAndOrigin(
  db: Db,
  id: number,
): Promise<{ priority: number; origin: JobOrigin } | null> {
  const [row] = await db
    .select({ priority: fetchQueue.priority, origin: fetchQueue.origin })
    .from(fetchQueue)
    .where(eq(fetchQueue.id, id));
  return row ?? null;
}
