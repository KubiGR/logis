import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../db/client';
import { events, fetchQueue, games, syncRuns } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { findEvent } from '../repo/events';
import { trackEvent } from '../repo/service-trackers';
import { SyncRunner } from '../sync/runner';
import { ALL_EVENTS, sampleSource, silentLogger } from '../test/helpers';
import { planTrackedRefresh } from './tracked-refresh';

let db: Db;
let close: () => Promise<void>;
let runner: SyncRunner;
const now = new Date('2026-12-05T14:00:00Z');
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  runner = new SyncRunner({
    db,
    source: sampleSource(),
    logger: silentLogger,
    eventRule: ALL_EVENTS,
  });
});
afterAll(() => close());
beforeEach(async () => {
  await runner.idle();
  await resetDb(db);
  vi.restoreAllMocks();
});

/** A first load of `eventId` that ended `minutes` ago (or is still running when status says so). */
async function firstLoad(
  eventId: string,
  status: 'failed' | 'running',
  minutes: number,
  errorCode: 'NOT_FOUND' | 'INTERNAL' | null = null,
) {
  await db.insert(syncRuns).values({
    kind: 'event',
    eventId,
    params: { kind: 'event', eventId },
    status,
    errorCode,
    startedAt: minutesAgo(minutes + 1),
    finishedAt: status === 'failed' ? minutesAgo(minutes) : null,
  });
}

/** A 3-round RTT that started at 10:00 today and runs until 20:00. */
async function runningRtt(id: string, lastSyncedAt: Date) {
  await db.insert(events).values({
    id,
    name: 'Salouga RTT',
    startDate: new Date('2026-12-05T10:00:00Z'),
    endDate: new Date('2026-12-05T20:00:00Z'),
    playerCount: 12,
    isTeamEvent: false,
    isOnline: false,
    roundCount: 3,
    ended: false,
    hideLists: false,
    lastSyncedAt,
  });
}

async function roundsFetched(id: string, finishedAt: Date) {
  await db.insert(fetchQueue).values(
    [1, 2, 3].map((round) => ({
      kind: 'pairings-round' as const,
      eventId: id,
      round,
      status: 'done' as const,
      queuedAt: finishedAt,
      finishedAt,
    })),
  );
}

const queued = () =>
  db
    .select({
      kind: fetchQueue.kind,
      eventId: fetchQueue.eventId,
      round: fetchQueue.round,
      origin: fetchQueue.origin,
      priority: fetchQueue.priority,
    })
    .from(fetchQueue)
    .where(eq(fetchQueue.status, 'queued'))
    .orderBy(asc(fetchQueue.eventId), asc(fetchQueue.kind), asc(fetchQueue.round));

describe('planTrackedRefresh', () => {
  it('loads a tracked event Logis has never loaded', async () => {
    await trackEvent(db, 'yafka', 'EVTTEAM0001', 'standard', now);
    await planTrackedRefresh({ db, runner }, now);
    await runner.idle();
    expect((await findEvent(db, 'EVTTEAM0001'))?.lastSyncedAt).not.toBeNull();
  });

  it('retries a first load that failed for another reason, but only an interval later', async () => {
    const start = vi.spyOn(runner, 'start');
    await trackEvent(db, 'yafka', 'SOON', 'live', now);
    await firstLoad('SOON', 'failed', 10, 'INTERNAL');
    await trackEvent(db, 'yafka', 'LATER', 'live', now);
    await firstLoad('LATER', 'failed', 16, 'INTERNAL');
    await planTrackedRefresh({ db, runner }, now);
    expect(start.mock.calls.map(([request]) => request)).toEqual([
      { kind: 'event', eventId: 'LATER' },
    ]);
  });

  it('never retries an event BCP said it does not have', async () => {
    const start = vi.spyOn(runner, 'start');
    await trackEvent(db, 'yafka', 'TYPO', 'live', now);
    await firstLoad('TYPO', 'failed', 600, 'NOT_FOUND');
    await planTrackedRefresh({ db, runner }, now);
    expect(start).not.toHaveBeenCalled();
  });

  it('leaves a first load that is still running alone', async () => {
    const start = vi.spyOn(runner, 'start');
    await trackEvent(db, 'yafka', 'BUSY', 'live', now);
    await firstLoad('BUSY', 'running', 0);
    await planTrackedRefresh({ db, runner }, now);
    expect(start).not.toHaveBeenCalled();
  });

  it('refreshes a running live event, and its rounds, after 15 minutes', async () => {
    await runningRtt('LIVE', minutesAgo(16));
    await roundsFetched('LIVE', minutesAgo(16));
    await trackEvent(db, 'yafka', 'LIVE', 'live', now);
    await planTrackedRefresh({ db, runner }, now);
    const auto = { eventId: 'LIVE', origin: 'auto', priority: -10 };
    expect(await queued()).toEqual([
      { ...auto, kind: 'event', round: null },
      { ...auto, kind: 'pairings-round', round: 1 },
      { ...auto, kind: 'pairings-round', round: 2 },
      { ...auto, kind: 'pairings-round', round: 3 },
    ]);
  });

  it('leaves a live event alone within 15 minutes, and a standard one within 2 hours', async () => {
    await runningRtt('LIVE', minutesAgo(10));
    await roundsFetched('LIVE', minutesAgo(10));
    await trackEvent(db, 'yafka', 'LIVE', 'live', now);
    await runningRtt('STANDARD', minutesAgo(100));
    await roundsFetched('STANDARD', minutesAgo(100));
    await trackEvent(db, 'yafka', 'STANDARD', 'standard', now);
    await planTrackedRefresh({ db, runner }, now);
    expect(await queued()).toEqual([]);
  });

  it('refreshes a standard event after 2 hours', async () => {
    await runningRtt('STANDARD', minutesAgo(121));
    await roundsFetched('STANDARD', minutesAgo(121));
    await trackEvent(db, 'yafka', 'STANDARD', 'standard', now);
    await planTrackedRefresh({ db, runner }, now);
    expect((await queued()).map((job) => job.kind)).toEqual([
      'event',
      'pairings-round',
      'pairings-round',
      'pairings-round',
    ]);
  });

  it('leaves a failed load for an admin to retry, but still fetches the rounds', async () => {
    await runningRtt('FAILED', minutesAgo(16));
    await roundsFetched('FAILED', minutesAgo(16));
    await db.insert(fetchQueue).values({
      kind: 'event',
      eventId: 'FAILED',
      status: 'failed',
      queuedAt: minutesAgo(16),
      finishedAt: minutesAgo(16),
    });
    await trackEvent(db, 'yafka', 'FAILED', 'live', now);
    await planTrackedRefresh({ db, runner }, now);
    expect((await queued()).map((job) => job.kind)).toEqual([
      'pairings-round',
      'pairings-round',
      'pairings-round',
    ]);
  });

  it('refreshes only the roster and event details for a stale upcoming live event', async () => {
    for (const [id, refresh, age] of [
      ['STALE', 'live', 16],
      ['FRESH', 'live', 10],
      ['STANDARD', 'standard', 300],
    ] as const) {
      await runningRtt(id, minutesAgo(age));
      await db
        .update(events)
        .set({ startDate: new Date('2027-01-02T07:30:00Z'), endDate: null })
        .where(eq(events.id, id));
      await trackEvent(db, 'yafka', id, refresh, now);
    }

    await planTrackedRefresh({ db, runner }, now);
    await planTrackedRefresh({ db, runner }, now);

    expect(await queued()).toEqual([
      { eventId: 'STALE', kind: 'event', round: null, origin: 'auto', priority: -10 },
    ]);
  });

  it('leaves untracked and blocked events alone', async () => {
    await runningRtt('UNTRACKED', minutesAgo(300));
    await runningRtt('BLOCKED', minutesAgo(300));
    await db.update(events).set({ blockedAt: now }).where(eq(events.id, 'BLOCKED'));
    await trackEvent(db, 'yafka', 'BLOCKED', 'live', now);
    await planTrackedRefresh({ db, runner }, now);
    expect(await queued()).toEqual([]);
  });

  it('refreshes a finished tracked round with an unreported game after it was marked synced', async () => {
    const eventId = 'INCOMPLETE';
    await runningRtt(eventId, minutesAgo(30));
    await db
      .update(events)
      .set({
        startDate: minutesAgo(600),
        endDate: minutesAgo(480),
        ended: true,
        pairingsSyncedAt: minutesAgo(90),
      })
      .where(eq(events.id, eventId));
    await roundsFetched(eventId, minutesAgo(90));
    await db.insert(games).values({
      id: 'PENDING',
      eventId,
      round: 2,
      playerAId: 'P1',
      playerBId: 'P2',
      raw: {},
    });
    await trackEvent(db, 'yafka', eventId, 'live', now);

    await planTrackedRefresh({ db, runner }, now);
    expect(await queued()).toEqual([
      { eventId, kind: 'pairings-round', round: 2, origin: 'auto', priority: -10 },
    ]);
  });

  /** A tracked event that ended at `endDate`, last loaded at `syncedAt` with final pairings. */
  async function finished(id: string, refresh: 'live' | 'standard', endDate: Date, syncedAt: Date) {
    await runningRtt(id, syncedAt);
    await db
      .update(events)
      .set({
        startDate: new Date(endDate.getTime() - 10 * 3_600_000),
        endDate,
        ended: true,
        pairingsSyncedAt: syncedAt,
      })
      .where(eq(events.id, id));
    await roundsFetched(id, syncedAt);
    await trackEvent(db, 'yafka', id, refresh, now);
  }

  it('stops once a finished event was loaded after its end with final pairings', async () => {
    await finished(
      'DONE',
      'live',
      new Date('2026-10-28T20:00:00Z'),
      new Date('2026-11-04T09:00:00Z'),
    );
    await finished(
      'STANDARD',
      'standard',
      new Date('2026-11-28T20:00:00Z'),
      new Date('2026-12-04T09:00:00Z'),
    );
    await planTrackedRefresh({ db, runner }, now);
    expect(await queued()).toEqual([]);
  });

  it('reloads a live event that finished in the last 30 days hourly, so a reopening or a later end date is seen', async () => {
    await finished('REOPENED', 'live', new Date('2026-11-28T20:00:00Z'), minutesAgo(61));
    await finished('CHECKED', 'live', new Date('2026-11-28T20:00:00Z'), minutesAgo(30));
    await planTrackedRefresh({ db, runner }, now);
    expect(await queued()).toEqual([
      { eventId: 'REOPENED', kind: 'event', round: null, origin: 'auto', priority: -10 },
    ]);
  });
});
