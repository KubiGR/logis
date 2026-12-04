import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../db/client';
import { events, fetchQueue } from '../db/schema';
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
});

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

  it('leaves untracked, upcoming and blocked events alone', async () => {
    await runningRtt('UNTRACKED', minutesAgo(300));
    await runningRtt('BLOCKED', minutesAgo(300));
    await db.update(events).set({ blockedAt: now }).where(eq(events.id, 'BLOCKED'));
    await trackEvent(db, 'yafka', 'BLOCKED', 'live', now);
    await runningRtt('UPCOMING', minutesAgo(300));
    await db
      .update(events)
      .set({ startDate: new Date('2026-12-12T10:00:00Z'), endDate: null })
      .where(eq(events.id, 'UPCOMING'));
    await trackEvent(db, 'yafka', 'UPCOMING', 'live', now);
    await planTrackedRefresh({ db, runner }, now);
    expect(await queued()).toEqual([]);
  });

  it('stops once a finished event was loaded after its end with final pairings', async () => {
    await runningRtt('DONE', new Date('2026-12-04T09:00:00Z'));
    await db
      .update(events)
      .set({
        startDate: new Date('2026-11-28T10:00:00Z'),
        endDate: new Date('2026-11-28T20:00:00Z'),
        ended: true,
        pairingsSyncedAt: new Date('2026-12-04T09:00:00Z'),
      })
      .where(eq(events.id, 'DONE'));
    await roundsFetched('DONE', new Date('2026-12-04T09:00:00Z'));
    await trackEvent(db, 'yafka', 'DONE', 'live', now);
    await planTrackedRefresh({ db, runner }, now);
    expect(await queued()).toEqual([]);
  });
});
