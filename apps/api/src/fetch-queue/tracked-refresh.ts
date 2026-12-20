import { eventFinishedBy } from '@bcp/shared';
import type { Db } from '../db/client';
import type { Logger } from '../logger';
import { findEvent, type EventRow } from '../repo/events';
import {
  AUTO_PRIORITY,
  dueRoundScoreRefreshes,
  enqueueEventLoad,
  enqueueEventPairings,
  eventPairingsJobs,
  failedTargets,
  roundFetchIsFinal,
} from '../repo/fetch-queue';
import { trackedEventRefresh, type TrackerRefresh } from '../repo/service-trackers';
import { latestEventSyncRuns } from '../repo/sync-runs';
import type { SyncRunner } from '../sync/runner';
import { eventRounds } from '../lib/rounds';

/** How long a tracked event's data is good for, by the refresh its clients asked for. */
export const TRACKED_REFRESH_MS: Record<TrackerRefresh, number> = {
  live: 15 * 60_000,
  standard: 2 * 60 * 60_000,
};
/**
 * A live event that finished is reloaded this often for this long after, so Logis sees when an
 * organizer reopens it or moves its end date on BCP (a club league that ran past its listed end).
 */
export const FINISHED_RECHECK_MS = 60 * 60_000;
export const FINISHED_RECHECK_WINDOW_MS = 30 * 24 * 60 * 60_000;
/** How often the planner looks; under the live interval so a live event is never late by much. */
export const TRACKED_PLAN_INTERVAL_MS = 5 * 60_000;
const OPTIONS = { priority: AUTO_PRIORITY, origin: 'auto' as const };

interface Deps {
  db: Db;
  runner: SyncRunner;
}

/**
 * First load of an event Logis never loaded: as a sync run, the way opening it by link does.
 * One that failed (a restart cut it off, BCP was down) is tried again an interval later. One BCP
 * answered 404 for is not: a typo'd id would cost BCP requests forever. A new PUT tries again.
 */
async function loadIfDue(deps: Deps, eventId: string, intervalMs: number, now: Date) {
  const { event: last } = await latestEventSyncRuns(deps.db, eventId);
  if (last?.errorCode === 'NOT_FOUND') return;
  // A run still queued or running has no finish time: leave it be.
  const finishedAt = last?.finishedAt ? new Date(last.finishedAt).getTime() : null;
  if (last && (finishedAt === null || now.getTime() - finishedAt < intervalMs)) return;
  await deps.runner.start({ kind: 'event', eventId });
}

/**
 * Queues what a loaded tracked event needs: its detail and roster once stale, and every round not
 * fetched within the interval, until the event is over and its pairings final. A finished live
 * event's detail is still reloaded hourly for 30 days (FINISHED_RECHECK_MS). Failed jobs are
 * left for an admin to retry, as for every other event.
 */
async function queueDueWork(db: Db, event: EventRow, refresh: TrackerRefresh, now: Date) {
  const upcoming = event.startDate > now;
  if (event.lastSyncedAt === null || (upcoming && refresh !== 'live')) return;
  const intervalMs = TRACKED_REFRESH_MS[refresh];
  const jobs = await eventPairingsJobs(db, event.id);
  const cutoff = eventFinishedBy(event);
  const finished = event.ended || cutoff <= now;
  const age = now.getTime() - event.lastSyncedAt.getTime();
  const stale = age >= intervalMs;
  const recheck =
    refresh === 'live' &&
    age >= FINISHED_RECHECK_MS &&
    now.getTime() - cutoff.getTime() < FINISHED_RECHECK_WINDOW_MS;
  if (!jobs.loadFailed && stale && (!finished || event.lastSyncedAt < cutoff || recheck)) {
    await enqueueEventLoad(db, event.id, OPTIONS);
  }
  if (upcoming || jobs.queuedRounds > 0) return;
  const scoreRefreshes = finished ? await dueRoundScoreRefreshes(db, [event], now) : null;
  const roundsWithMissingScores = scoreRefreshes?.get(event.id) ?? [];
  if (finished && event.pairingsSyncedAt) {
    if (roundsWithMissingScores.length > 0)
      await enqueueEventPairings(db, event.id, { ...OPTIONS, rounds: roundsWithMissingScores });
    return;
  }

  const { doneRounds } = await failedTargets(db, event.id);
  const failed = new Set(jobs.failedRounds);
  const rounds = eventRounds(event).filter((round) => {
    if (failed.has(round)) return false;
    if (roundsWithMissingScores.includes(round)) return true;
    const fetched = doneRounds.get(round) ?? null;
    if (finished && roundFetchIsFinal(event, fetched, false, now)) return false;
    return fetched === null || now.getTime() - fetched.getTime() >= intervalMs;
  });
  if (rounds.length > 0) await enqueueEventPairings(db, event.id, { ...OPTIONS, rounds });
}

/** One pass over every tracked event. Never fetches itself: the sync runner and fetch queue do. */
export async function planTrackedRefresh(deps: Deps, now: Date): Promise<void> {
  for (const [eventId, refresh] of await trackedEventRefresh(deps.db)) {
    const event = await findEvent(deps.db, eventId);
    if (event?.blockedAt || event?.removedFromBcpAt) continue;
    if (!event?.lastSyncedAt) await loadIfDue(deps, eventId, TRACKED_REFRESH_MS[refresh], now);
    else await queueDueWork(deps.db, event, refresh, now);
  }
}

/** Runs planTrackedRefresh now and every few minutes, one pass at a time. */
export class TrackedRefreshPlanner {
  readonly #deps: Deps & { logger: Logger };
  #timer: NodeJS.Timeout | undefined;
  #running: Promise<void> = Promise.resolve();

  constructor(deps: Deps & { logger: Logger }) {
    this.#deps = deps;
  }

  start(): void {
    this.#plan();
    this.#timer = setInterval(() => {
      this.#plan();
    }, TRACKED_PLAN_INTERVAL_MS);
  }

  async stop(): Promise<void> {
    clearInterval(this.#timer);
    await this.#running;
  }

  #plan(): void {
    this.#running = this.#running
      .then(() => planTrackedRefresh(this.#deps, new Date()))
      .catch((error: unknown) => {
        this.#deps.logger.warn({ err: error }, 'Could not plan tracked events; will try again');
      });
  }
}
