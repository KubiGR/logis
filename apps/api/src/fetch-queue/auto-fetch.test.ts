import { eq } from 'drizzle-orm';
import { afterAll, assert, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../db/client';
import { events, fetchQueue, games, teamMatchups } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { setAutoFetchEnabled } from '../repo/app-settings';
import { setEventBlocked, upsertEventSummaries } from '../repo/events';
import { markJobFailed } from '../repo/fetch-queue';
import { syncEvent } from '../sync/jobs';
import { syncRoundPairings } from '../sync/round-pairings';
import { SyncRunner } from '../sync/runner';
import { ALL_EVENTS, sampleSource, silentLogger } from '../test/helpers';
import { AutoFetchPlanner } from './auto-fetch';

let db: Db;
let close: () => Promise<void>;
let now: Date;
const source = sampleSource();
const BIG = { minRounds: 4, minPlayers: 20 };

function planner(eventRule = ALL_EVENTS, days = 60) {
  return new AutoFetchPlanner({
    db,
    runner: new SyncRunner({ db, source, logger: silentLogger, eventRule }),
    logger: silentLogger,
    eventRule,
    days,
    intervalMs: 600_000,
    catalogIntervalMs: 21_600_000,
    now: () => now,
  });
}

const jobs = () => db.select().from(fetchQueue).orderBy(fetchQueue.id);

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());
beforeEach(async () => {
  await resetDb(db);
  now = new Date('2026-04-20T12:00:00Z');
  // EVTSINGLE01 (Apr 10, big, never synced), EVTTEAM0001 (Mar 28, small), EVTSMALL001 (Apr 12).
  await upsertEventSummaries(
    db,
    (await source.listEvents({ from: '2026-01-01', to: '2026-12-31' }, null)).items,
  );
});

describe('AutoFetchPlanner', () => {
  it('queues an event job (pairings to follow) for a big finished event never synced', async () => {
    const result = await planner(BIG).planOnce();
    expect(result).toEqual({ events: 1, jobs: 1 });
    expect(await jobs()).toMatchObject([
      {
        eventId: 'EVTSINGLE01',
        kind: 'event',
        followUp: 'pairings',
        priority: -10,
        origin: 'auto',
      },
    ]);
  });

  it('skips an event an admin blocked', async () => {
    await setEventBlocked(db, 'EVTSINGLE01', new Date());
    expect(await planner(BIG).planOnce()).toEqual({ events: 0, jobs: 0 });
    expect(await jobs()).toEqual([]);
  });

  it('queues the rounds and every missing list of a synced event, once', async () => {
    await syncEvent({ db, source }, 'EVTTEAM0001');
    const auto = planner();
    await auto.planOnce();
    const team = (await jobs()).filter((j) => j.eventId === 'EVTTEAM0001');
    expect(team.filter((j) => j.kind === 'pairings-round').map((j) => j.round)).toEqual([1, 2]);
    expect(team.filter((j) => j.kind === 'list')).toHaveLength(7);
    expect(team.every((j) => j.priority === -10 && j.origin === 'auto')).toBe(true);

    const before = (await jobs()).length;
    expect((await auto.planOnce()).jobs).toBe(0);
    expect(await jobs()).toHaveLength(before);
  });

  it('does not queue again what failed; failures wait for the user’s Retry', async () => {
    await syncEvent({ db, source }, 'EVTTEAM0001');
    const auto = planner();
    await auto.planOnce();
    for (const job of await jobs()) {
      if (job.eventId === 'EVTTEAM0001' && (job.playerId === 'PL-ADA' || job.round === 1)) {
        await markJobFailed(db, job.id, 'boom', 'BCP_UNAVAILABLE');
      } else {
        await db.delete(fetchQueue).where(eq(fetchQueue.id, job.id));
      }
    }
    await auto.planOnce();
    const requeued = (await jobs()).filter(
      (j) => j.status === 'queued' && j.eventId === 'EVTTEAM0001',
    );
    expect(requeued.some((j) => j.playerId === 'PL-ADA')).toBe(false);
    expect(requeued.some((j) => j.kind === 'pairings-round')).toBe(false);
    expect(requeued.filter((j) => j.kind === 'list')).toHaveLength(6);
  });

  describe('rounds fetched while the event ran (EVTTEAM0001: Mar 28–29, 2 rounds)', () => {
    const doneRounds = (finishedAt: Date) =>
      db.insert(fetchQueue).values(
        [1, 2].map((round) => ({
          kind: 'pairings-round' as const,
          eventId: 'EVTTEAM0001',
          round,
          status: 'done' as const,
          finishedAt,
          priority: -10,
          origin: 'auto' as const,
        })),
      );
    const synced = async () =>
      (await db.select().from(events).where(eq(events.id, 'EVTTEAM0001')))[0]?.pairingsSyncedAt;

    beforeEach(async () => {
      await syncEvent({ db, source }, 'EVTTEAM0001');
      await db
        .update(events)
        .set({ ended: false, roundCount: 2 })
        .where(eq(events.id, 'EVTTEAM0001'));
    });

    it('fetches an empty round again once the event is over, then marks it complete', async () => {
      await doneRounds(new Date('2026-03-28T15:00:00Z'));
      await planner().planOnce();
      const again = (await jobs()).filter(
        (j) => j.kind === 'pairings-round' && j.status === 'queued',
      );
      expect(again.map((j) => j.round)).toEqual([1, 2]);

      // Fetched after the event, still empty: BCP has nothing; leave it and call it complete.
      await db.delete(fetchQueue).where(eq(fetchQueue.status, 'queued'));
      await doneRounds(now);
      await planner().planOnce();
      expect((await jobs()).some((j) => j.kind === 'pairings-round' && j.status === 'queued')).toBe(
        false,
      );
      expect(await synced()).toBeInstanceOf(Date);
    });

    it('marks an event complete whose rounds are all stored, without fetching them again', async () => {
      for (const round of [1, 2]) {
        await syncRoundPairings(
          { db, source, logger: silentLogger },
          { id: 'EVTTEAM0001', isTeamEvent: true },
          round,
        );
      }
      await doneRounds(new Date('2026-03-28T15:00:00Z'));
      await planner().planOnce();
      expect((await jobs()).some((j) => j.kind === 'pairings-round' && j.status === 'queued')).toBe(
        false,
      );
      expect(await synced()).toBeInstanceOf(Date);
    });
  });

  it('refreshes old successful rounds with missing scores on small events', async () => {
    const eventId = 'EVTTEAM0001';
    const end = new Date(now.getTime() - 3 * 3_600_000);
    const old = new Date(now.getTime() - 2 * 3_600_000);
    await db
      .update(events)
      .set({
        startDate: new Date(end.getTime() - 2 * 3_600_000),
        endDate: end,
        ended: true,
        roundCount: 6,
        lastSyncedAt: old,
        pairingsSyncedAt: old,
      })
      .where(eq(events.id, eventId));
    await db.insert(fetchQueue).values(
      [1, 2, 3, 4, 5, 6].map((round) => ({
        kind: 'pairings-round' as const,
        eventId,
        round,
        status: round === 6 ? ('failed' as const) : ('done' as const),
        finishedAt: round === 3 ? now : old,
      })),
    );
    await db.insert(games).values(
      [1, 2, 3, 5, 6].map((round) => ({
        id: `G${round}`,
        eventId,
        round,
        playerAId: 'P1',
        playerBId: round === 5 ? null : 'P2',
        result: 'a_win' as const,
        gamePointsA: 90,
        gamePointsB: round === 2 ? 60 : null,
        raw: {},
      })),
    );
    await db.insert(teamMatchups).values({
      id: 'T4',
      eventId,
      round: 4,
      teamAId: 'A',
      teamBId: 'B',
      pointsA: 10,
      raw: {},
    });
    const auto = planner(BIG);
    await auto.planOnce();
    const queuedRounds = async () =>
      (await jobs())
        .filter((job) => job.eventId === eventId && job.status === 'queued')
        .map((job) => job.round);
    expect((await queuedRounds()).sort()).toEqual([1, 4]);
    await auto.planOnce();
    expect((await queuedRounds()).sort()).toEqual([1, 4]);

    // An updated score ends refreshes for that round even after the job ages again.
    await db.update(games).set({ gamePointsB: 55 }).where(eq(games.id, 'G1'));
    for (const queued of (await jobs()).filter(
      (job) => job.eventId === eventId && job.status === 'queued',
    )) {
      await db
        .update(fetchQueue)
        .set({ status: 'done', finishedAt: now })
        .where(eq(fetchQueue.id, queued.id));
    }
    await auto.planOnce();
    expect(await queuedRounds()).toEqual([]);
    now = new Date(now.getTime() + 61 * 60_000);
    await auto.planOnce();
    expect((await queuedRounds()).sort()).toEqual([3, 4]);
    await db.delete(fetchQueue).where(eq(fetchQueue.status, 'queued'));
    now = new Date(end.getTime() + 8 * 86_400_000);
    await auto.planOnce();
    expect(await queuedRounds()).toEqual([]);
  });

  it('skips the catalogue refresh while BCP rejects the login (the queue is paused for it)', async () => {
    const runner = new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS });
    const start = vi.spyOn(runner, 'start');
    const auto = new AutoFetchPlanner({
      db,
      runner,
      logger: silentLogger,
      eventRule: ALL_EVENTS,
      days: 60,
      intervalMs: 600_000,
      catalogIntervalMs: 21_600_000,
      now: () => now,
      loginRejected: () => Promise.resolve(true),
    });
    await auto.refreshCatalogue();
    expect(start).not.toHaveBeenCalled();
  });

  it('does nothing while switched off', async () => {
    await setAutoFetchEnabled(db, false);
    expect(await planner(BIG).planOnce()).toEqual({ events: 0, jobs: 0 });
    expect(await jobs()).toEqual([]);
  });

  it('leaves out events outside the window, and small ones', async () => {
    now = new Date('2026-09-27T12:00:00Z');
    expect((await planner().planOnce()).jobs).toBe(0);

    now = new Date('2026-04-12T15:00:00Z'); // EVTSMALL001 is on today, but small
    await planner(BIG).planOnce();
    expect((await jobs()).some((j) => j.eventId === 'EVTSMALL001')).toBe(false);

    await db.delete(fetchQueue);
    now = new Date('2026-04-20T12:00:00Z');
    await planner(ALL_EVENTS, 5).planOnce(); // only events of the last 5 days: none
    expect((await jobs()).some((j) => j.eventId === 'EVTSINGLE01')).toBe(false);
  });

  describe('a running event (EVTTEAM0001 runs 28–29 Mar)', () => {
    const running = new Date('2026-03-28T15:00:00Z');
    const team = async () => (await jobs()).filter((j) => j.eventId === 'EVTTEAM0001');
    const loadedAt = (at: Date) =>
      db.update(events).set({ lastSyncedAt: at, ended: false }).where(eq(events.id, 'EVTTEAM0001'));

    beforeEach(async () => {
      now = running;
      // The sample marks it ended; this one hasn't yet.
      await db.update(events).set({ ended: false }).where(eq(events.id, 'EVTTEAM0001'));
    });

    it('is loaded without its pairings (rounds keep coming until it ends)', async () => {
      await planner().planOnce();
      const queued = await team();
      expect(queued.map((j) => [j.kind, j.followUp])).toEqual([['event', null]]);
    });

    it('gets its missing lists queued once loaded, but no pairings', async () => {
      await syncEvent({ db, source }, 'EVTTEAM0001');
      await loadedAt(new Date('2026-03-28T14:30:00Z'));
      await planner().planOnce();
      const queued = await team();
      expect(queued.filter((j) => j.kind === 'list')).toHaveLength(7);
      expect(queued.some((j) => j.kind !== 'list')).toBe(false);
    });

    it('is loaded again once its last load is an hour old, for lists added since', async () => {
      await syncEvent({ db, source }, 'EVTTEAM0001');
      await loadedAt(new Date('2026-03-28T13:30:00Z'));
      await planner().planOnce();
      const loads = (await team()).filter((j) => j.kind === 'event');
      expect(loads.map((j) => j.followUp)).toEqual([null]);
    });
  });

  describe('an upcoming event', () => {
    const id = 'EVTTEAM0001';
    const startDate = new Date('2026-04-27T20:00:00Z');
    const eventJobs = async () => (await jobs()).filter((job) => job.eventId === id);
    const reschedule = () =>
      db
        .update(events)
        .set({ startDate, endDate: new Date('2026-04-29T21:00:00Z'), ended: false })
        .where(eq(events.id, id));

    it('discovers the roster within the catalogue lookahead at the upcoming priority', async () => {
      await reschedule();
      await planner().planOnce();
      expect(await eventJobs()).toMatchObject([
        { kind: 'event', followUp: null, priority: -20, origin: 'auto' },
      ]);
    });

    it('queues exposed lists at lower priority and raises them when the event starts', async () => {
      await syncEvent({ db, source }, id);
      await reschedule();
      await db.update(events).set({ lastSyncedAt: now }).where(eq(events.id, id));
      const auto = planner();
      await auto.planOnce();
      const early = await eventJobs();
      expect(early).toHaveLength(7);
      expect(early.every((job) => job.kind === 'list' && job.priority === -20)).toBe(true);

      const [attempt] = early;
      assert(attempt);
      await db
        .update(fetchQueue)
        .set({ status: 'failed', errorCode: 'NO_LIST', finishedAt: now })
        .where(eq(fetchQueue.id, attempt.id));
      await auto.planOnce();
      expect(await eventJobs()).toHaveLength(7);

      now = startDate;
      await auto.planOnce();
      const current = (await eventJobs()).filter((job) => job.status === 'queued');
      expect(current.filter((job) => job.kind === 'list')).toHaveLength(7);
      expect(current.every((job) => job.priority === -10 && job.kind !== 'pairings-round')).toBe(
        true,
      );
    });

    it('leaves hidden lists alone before the event starts', async () => {
      await syncEvent({ db, source }, id);
      await reschedule();
      await db.update(events).set({ lastSyncedAt: now, hideLists: true }).where(eq(events.id, id));
      await planner().planOnce();
      expect(await eventJobs()).toEqual([]);
    });
  });

  it('loads a finished event again, once, when its last load was before it ended', async () => {
    await syncEvent({ db, source }, 'EVTTEAM0001');
    const team = async () => (await jobs()).filter((j) => j.eventId === 'EVTTEAM0001');
    // Loaded during its last round; it ended at 18:00.
    await db
      .update(events)
      .set({
        endDate: new Date('2026-03-28T18:00:00Z'),
        lastSyncedAt: new Date('2026-03-28T16:00:00Z'),
      })
      .where(eq(events.id, 'EVTTEAM0001'));
    await planner().planOnce();
    expect((await team()).filter((j) => j.kind === 'event')).toHaveLength(1);
    // Loaded after it ended: final, so no load.
    await db.delete(fetchQueue);
    await db
      .update(events)
      .set({ lastSyncedAt: new Date('2026-03-28T19:00:00Z') })
      .where(eq(events.id, 'EVTTEAM0001'));
    await planner().planOnce();
    expect((await team()).filter((j) => j.kind === 'event')).toHaveLength(0);
  });

  it('plans newest events first', async () => {
    await syncEvent({ db, source }, 'EVTTEAM0001');
    await planner().planOnce();
    const order = [...new Set((await jobs()).map((j) => j.eventId))];
    expect(order.indexOf('EVTSINGLE01')).toBeLessThan(order.indexOf('EVTTEAM0001'));
  });
});
