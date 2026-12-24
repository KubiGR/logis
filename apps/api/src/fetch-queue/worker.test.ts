import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { TournamentSource } from '../bcp/source';
import type { Db } from '../db/client';
import { events, fetchQueue, games } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { BcpAuthError, BcpRateLimitedError, BcpUnavailableError } from '../errors';
import { createLogger } from '../logger';
import { upsertEventDetail, upsertEventSummaries } from '../repo/events';
import * as fetchQueueRepo from '../repo/fetch-queue';
import {
  claimNextJob,
  enqueueEventPairings,
  enqueueLists,
  latestQueueRowsByPlayer,
  NO_LIST_CODE,
  queueTotals,
  SINGLE_LIST_PRIORITY,
  USER_WAITING_PRIORITY,
} from '../repo/fetch-queue';
import { findPlayerList, findPlayersMissingLists } from '../repo/lists';
import { storedPairingsSummary } from '../repo/pairings';
import { upsertPlayers } from '../repo/participants';
import { trackEvent } from '../repo/service-trackers';
import { drainQueue, sampleSource, silentLogger, soon, sourceWith } from '../test/helpers';
import { FetchQueueWorker } from './worker';
import { yafkaPairingsNotifier } from './yafka-pairings-notifier';

const EVENT = 'EVTTEAM0001';
let db: Db;
let close: () => Promise<void>;
const source = sampleSource();

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());
beforeEach(async () => {
  await resetDb(db);
  await upsertEventDetail(db, await source.getEvent(EVENT));
  await upsertPlayers(db, await source.getPlayers(EVENT));
});

/** The sample source, with getList replaced. */
function withGetList(getList: TournamentSource['getList']): TournamentSource {
  return { ...sourceWith(source), getList };
}

function worker(
  src: TournamentSource = source,
  now = soon,
  loginRejected?: () => Promise<boolean>,
) {
  return new FetchQueueWorker({
    db,
    source: src,
    logger: silentLogger,
    intervalMs: 5000,
    now,
    loginRejected,
  });
}

const ada = { playerId: 'PL-ADA', listId: 'LS-ADA' };
const ben = { playerId: 'PL-BEN', listId: 'LS-BEN' };

describe('FetchQueueWorker', () => {
  it('notifies Yafka only after pairings for a live tracked event are stored', async () => {
    await trackEvent(db, 'yafka', EVENT, 'standard', new Date());
    const notify = yafkaPairingsNotifier(db, 'http://yafka:8080', 'webhook-secret');
    const fetch = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetch);
    try {
      await notify?.(EVENT);
      expect(fetch).not.toHaveBeenCalled();
      await trackEvent(db, 'yafka', EVENT, 'live', new Date());
      await enqueueEventPairings(db, EVENT, { rounds: [1], priority: USER_WAITING_PRIORITY });
      const storedRounds: number[] = [];
      const worker = new FetchQueueWorker({
        db,
        source,
        logger: silentLogger,
        intervalMs: 5000,
        now: soon,
        onPairingsSaved: async (id) => {
          const rows = await db.select().from(games).where(eq(games.eventId, id));
          storedRounds.push(...rows.map((row) => row.round));
          await notify?.(id);
        },
      });
      expect(await worker.tick()).toBe('fetched');
      expect(storedRounds).toContain(1);
      expect(fetch).toHaveBeenCalledExactlyOnceWith(
        new URL(`http://yafka:8080/api/integrations/logis/events/${EVENT}/pairings`),
        expect.objectContaining({
          method: 'POST',
          headers: { authorization: 'Bearer webhook-secret' },
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports automatic fetching off when the server runs without it, whatever the switch says', async () => {
    const on = await worker().state();
    expect(on.auto.enabled).toBe(true);
    const off = new FetchQueueWorker({
      db,
      source,
      logger: silentLogger,
      intervalMs: 5000,
      autoFetchAvailable: false,
    });
    expect((await off.state()).auto.enabled).toBe(false);
  });

  it('keeps an automatic event load’s rounds automatic, at its priority', async () => {
    await fetchQueueRepo.enqueueEventPairings(db, EVENT, {
      rounds: null,
      priority: fetchQueueRepo.AUTO_PRIORITY,
      origin: 'auto',
    });
    expect(await worker().tick()).toBe('fetched');
    const rounds = (await db.select().from(fetchQueue)).filter((j) => j.kind === 'pairings-round');
    expect(rounds.length).toBeGreaterThan(0);
    expect(rounds.every((j) => j.origin === 'auto' && j.priority === -10)).toBe(true);
  });

  it('fetches one list per tick, priority first, and stores it', async () => {
    await enqueueLists(db, EVENT, [ada], 0);
    await enqueueLists(db, EVENT, [ben], SINGLE_LIST_PRIORITY);
    const w = worker();

    expect(await w.tick()).toBe('fetched');
    expect(await findPlayerList(db, 'PL-BEN')).not.toBeNull();
    expect(await findPlayerList(db, 'PL-ADA')).toBeNull();
    expect(await w.tick()).toBe('fetched');
    expect(await w.tick()).toBe('idle');
  });

  it('marks a list BCP does not have as failed, without retrying', async () => {
    await enqueueLists(db, EVENT, [{ playerId: 'PL-HAL', listId: 'LS-NONE' }], 0);
    expect(await worker().tick()).toBe('failed');
    // Final, so it isn't counted among the failures waiting for a retry.
    expect(await queueTotals(db)).toMatchObject({ queued: 0, fetching: 0, failed: 0 });
    expect((await latestQueueRowsByPlayer(db, EVENT)).get('PL-HAL')).toMatchObject({
      status: 'failed',
      errorCode: NO_LIST_CODE,
    });
  });

  it('retries transient failures with backoff, then gives up after 3 attempts', async () => {
    let clock = new Date('2030-01-01T00:00:00Z');
    const failing = withGetList(() => Promise.reject(new BcpUnavailableError('BCP down')));
    const w = worker(failing, () => clock);
    await enqueueLists(db, EVENT, [ada], 0);

    // notBefore defaults to the real now, well before the fake 2030 clock.
    expect(await w.tick()).toBe('retry');
    expect(await w.tick()).toBe('idle'); // backoff: 1 minute
    clock = new Date(clock.getTime() + 61_000);
    expect(await w.tick()).toBe('retry');
    clock = new Date(clock.getTime() + 5 * 60_000 + 1000);
    expect(await w.tick()).toBe('failed');
    expect(await queueTotals(db)).toMatchObject({ queued: 0, fetching: 0, failed: 1 });
  });

  it('reports that a failed job is requeued and correlates its eventual success', async () => {
    let clock = new Date('2030-01-01T00:00:00Z');
    let available = false;
    const lines: string[] = [];
    const w = new FetchQueueWorker({
      db,
      source: withGetList(async (id) => {
        if (!available) throw new BcpUnavailableError('BCP down');
        return source.getList(id);
      }),
      logger: createLogger('info', false, { write: (line: string) => lines.push(line) }),
      now: () => clock,
      intervalMs: 5000,
    });
    await enqueueLists(db, EVENT, [ada], 0);
    expect(await w.tick()).toBe('retry');
    clock = new Date(clock.getTime() + 61_000);
    expect(await w.tick()).toBe('retry');
    clock = new Date(clock.getTime() + 301_000);
    expect(await w.tick()).toBe('failed');
    expect(await w.retryFailed(EVENT)).toBe(1);
    expect(await w.retryFailed(EVENT)).toBe(0);
    expect(await queueTotals(db)).toMatchObject({ queued: 1, failed: 0 });
    available = true;
    expect(await w.tick()).toBe('fetched');

    const records = lines.map(
      (line) =>
        JSON.parse(line) as {
          jobId: number;
          status: string;
          attempt: number;
          logEventId: string;
          order: number;
          errorCode?: string;
          errorMessage?: string;
        },
    );
    for (const record of records.slice(0, 3)) {
      expect(record).toMatchObject({
        errorCode: 'BCP_UNAVAILABLE',
        errorMessage: 'BCP could not be reached or returned an error',
      });
    }
    expect(records.map(({ status, attempt }) => [status, attempt])).toEqual([
      ['retry', 1],
      ['retry', 2],
      ['failed', 3],
      ['requeued', 0],
      ['fetched', 1],
    ]);
    expect(new Set(records.map((record) => record.jobId)).size).toBe(1);
    expect(new Set(records.map((record) => record.logEventId)).size).toBe(5);
    const order = records.map((record) => record.order);
    expect(order).toEqual([...new Set(order)].sort((a, b) => a - b));
  });

  it('samples queued jobs and the worker pause state even without a fetch attempt', async () => {
    await enqueueLists(db, EVENT, [ada], 0, 'auto');
    await db
      .update(fetchQueue)
      .set({ queuedAt: new Date('2030-01-01T00:00:00Z') })
      .where(eq(fetchQueue.playerId, ada.playerId));
    const lines: string[] = [];
    const w = new FetchQueueWorker({
      db,
      source,
      logger: createLogger('info', false, { write: (line: string) => lines.push(line) }),
      intervalMs: 5000,
      now: () => new Date('2030-01-01T00:02:00Z'),
    });
    w.pause('user');
    await w.start();
    await w.stop();
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      expect.objectContaining({
        msg: 'Fetch queue health',
        waiting: 1,
        oldestWaitSeconds: 120,
        workerState: 'paused',
        reason: 'user',
      }),
    ]);
  });

  it('pauses on a rejected login, keeps the row queued, and sends nothing more', async () => {
    const getList = vi.fn(() => Promise.reject(new BcpAuthError('Session expired')));
    const w = worker(withGetList(getList));
    await enqueueLists(db, EVENT, [ada, ben], 0);

    expect(await w.tick()).toBe('paused');
    expect(await w.tick()).toBe('paused');
    expect(getList).toHaveBeenCalledTimes(1);
    expect(await queueTotals(db)).toMatchObject({ queued: 2, fetching: 0, failed: 0 });
    expect(await w.state()).toMatchObject({ paused: true, pausedReason: 'login-rejected' });

    w.resume();
    expect((await w.state()).paused).toBe(false);
  });

  it('pauses on an auth error when the login check says the login is rejected', async () => {
    const getList = vi.fn(() => Promise.reject(new BcpAuthError('Session expired')));
    const loginRejected = vi.fn(() => Promise.resolve(true));
    const w = worker(withGetList(getList), undefined, loginRejected);
    await enqueueLists(db, EVENT, [ada, ben], 0);

    expect(await w.tick()).toBe('paused');
    expect(loginRejected).toHaveBeenCalledTimes(1);
    expect(await queueTotals(db)).toMatchObject({ queued: 2, fetching: 0, failed: 0 });
    expect(await w.state()).toMatchObject({ paused: true, pausedReason: 'login-rejected' });
  });

  it('backs off one list BCP refuses while the login works, and goes on with the next', async () => {
    let clock = new Date('2030-01-01T00:00:00Z');
    const getList = vi.fn((listId: string) =>
      listId === 'LS-ADA' ? Promise.reject(new BcpAuthError('Forbidden')) : source.getList(listId),
    );
    const w = worker(
      withGetList(getList),
      () => clock,
      () => Promise.resolve(false),
    );
    await enqueueLists(db, EVENT, [ada, ben], 0);

    expect(await w.tick()).toBe('retry');
    expect((await w.state()).paused).toBe(false);
    expect(await w.tick()).toBe('fetched');
    expect(await findPlayerList(db, 'PL-BEN')).not.toBeNull();

    clock = new Date(clock.getTime() + 61_000);
    expect(await w.tick()).toBe('retry');
    clock = new Date(clock.getTime() + 5 * 60_000 + 1000);
    expect(await w.tick()).toBe('failed');
    expect((await latestQueueRowsByPlayer(db, EVENT)).get('PL-ADA')).toMatchObject({
      status: 'failed',
      errorCode: 'BCP_AUTH',
    });
  });

  it('pauses until a BCP rate limit has passed, then resumes by itself', async () => {
    let clock = new Date('2030-01-01T00:00:00Z');
    let limited = true;
    const src = withGetList((listId) =>
      limited ? Promise.reject(new BcpRateLimitedError(30)) : source.getList(listId),
    );
    const w = worker(src, () => clock);
    await enqueueLists(db, EVENT, [ada], 0);

    expect(await w.tick()).toBe('paused');
    expect(await w.state()).toMatchObject({
      pausedReason: 'rate-limited',
      pausedUntil: '2030-01-01T00:00:30.000Z',
    });
    limited = false;
    clock = new Date(clock.getTime() + 31_000);
    expect(await w.tick()).toBe('fetched');
  });

  it('skips a tick while the previous one is still running', async () => {
    let release: (() => void) | undefined = undefined;
    const slow = withGetList((listId) =>
      new Promise((resolve) => {
        release = () => {
          resolve(source.getList(listId));
        };
      }).then((list) => list as Awaited<ReturnType<TournamentSource['getList']>>),
    );
    const w = worker(slow);
    await enqueueLists(db, EVENT, [ada, ben], 0);

    const first = w.tick();
    await vi.waitFor(() => {
      expect(release).not.toBe(undefined);
    });
    expect(await w.tick()).toBe('busy');
    // Cast through the declared type: TS narrows `release` (reassigned inside the Promise
    // executor) to `never` here otherwise -- a known control-flow-analysis limitation.
    (release as (() => void) | undefined)?.();
    expect(await first).toBe('fetched');
  });

  it('stops only once the tick in flight has finished', async () => {
    let release: (() => void) | undefined = undefined;
    const slow = withGetList((listId) =>
      new Promise((resolve) => {
        release = () => {
          resolve(source.getList(listId));
        };
      }).then((list) => list as Awaited<ReturnType<TournamentSource['getList']>>),
    );
    const w = worker(slow);
    await enqueueLists(db, EVENT, [ada], 0);

    const tick = w.tick();
    await vi.waitFor(() => {
      expect(release).not.toBe(undefined);
    });
    let stopped = false;
    const stopping = w.stop().then(() => {
      stopped = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stopped).toBe(false);

    (release as (() => void) | undefined)?.();
    await stopping;
    expect(await tick).toBe('fetched');
    expect(await findPlayerList(db, 'PL-ADA')).not.toBeNull();
    // Nothing in flight: stopping resolves right away.
    await w.stop();
  });

  it('puts rows interrupted by a restart back in the queue on start', async () => {
    await enqueueLists(db, EVENT, [ada], 0);
    // A previous process claimed the row, then stopped before finishing it.
    await claimNextJob(db, soon());
    expect((await queueTotals(db)).fetching).toBe(1);

    const restarted = worker();
    await restarted.start();
    await restarted.stop();
    expect(await queueTotals(db)).toMatchObject({ queued: 1, fetching: 0 });
  });

  it('estimates the time until a queue or an event’s lists are done', async () => {
    await enqueueLists(db, EVENT, [ada, ben], 0);
    const w = worker();
    expect(await w.estimateSecondsFor()).toBe(10);
    expect(await w.estimateSecondsFor(EVENT)).toBe(10);
    expect(await w.estimateSecondsFor('OTHER')).toBeNull();
  });

  it('stores a list under the id asked for, even when BCP answers with another', async () => {
    const renamed = withGetList(async (listId) => {
      const list = await source.getList(listId);
      return list === null ? null : { ...list, bcpId: `${listId}-NEW` };
    });
    await enqueueLists(db, EVENT, [ada], 0);
    await drainQueue(worker(renamed));
    // Otherwise the player's list would count as missing, and be fetched again every pass.
    expect((await findPlayersMissingLists(db, EVENT)).map((p) => p.playerId)).not.toContain(
      'PL-ADA',
    );
  });

  it('counts the rounds an event load will queue in that event’s estimate', async () => {
    await db.update(events).set({ roundCount: 5 }).where(eq(events.id, EVENT));
    await fetchQueueRepo.enqueueEventPairings(db, EVENT, { rounds: null, priority: 0 });
    // The load (5 s) and, after it, the event's 5 rounds (25 s).
    expect(await worker().estimateSecondsFor(EVENT)).toBe(30);
  });

  it('recovers from a tick that throws inside the interval, instead of an unhandled rejection', async () => {
    await enqueueLists(db, EVENT, [ada], 0);
    const claimSpy = vi
      .spyOn(fetchQueueRepo, 'claimNextJob')
      .mockRejectedValueOnce(new Error('boom'));
    const w = new FetchQueueWorker({ db, source, logger: silentLogger, intervalMs: 20, now: soon });
    try {
      await w.start();
      // The interval fires, the claim rejects, and start()'s setInterval callback must not let
      // that rejection go unhandled (it would otherwise crash the process on Node >= 15).
      await vi.waitFor(() => {
        expect(claimSpy).toHaveBeenCalled();
      });
      // The in-flight tick was cleared despite the failure, so the next tick (using the real claimNextJob)
      // goes on to fetch the row normally.
      await vi.waitFor(async () => {
        expect(await findPlayerList(db, 'PL-ADA')).not.toBeNull();
      });
    } finally {
      await w.stop();
      claimSpy.mockRestore();
    }
  });
});

describe('pairings jobs', () => {
  const BRACKET = 'EVTBRACKET01';

  async function catalogueOnly(eventId: string) {
    // In the catalogue but never synced: the round count comes from the event sync.
    await upsertEventSummaries(db, [await source.getEvent(eventId)]);
  }

  it('an event job syncs the event, then queues its rounds, which fetch the games', async () => {
    await catalogueOnly(BRACKET);
    await enqueueEventPairings(db, BRACKET, { rounds: null, priority: USER_WAITING_PRIORITY });
    const w = worker();

    expect(await w.tick()).toBe('fetched'); // the event job
    const rounds = await db
      .select({ round: fetchQueue.round, priority: fetchQueue.priority })
      .from(fetchQueue)
      .where(eq(fetchQueue.kind, 'pairings-round'))
      .orderBy(fetchQueue.id);
    expect(rounds).toEqual([
      { round: 1, priority: 10 },
      { round: 2, priority: 10 },
      { round: 3, priority: 10 },
    ]);

    await drainQueue(w);
    const [event] = await db.select().from(events).where(eq(events.id, BRACKET));
    expect(event?.pairingsSyncedAt).toBeInstanceOf(Date);
    expect(await db.select().from(games).where(eq(games.eventId, BRACKET))).toHaveLength(14);
  });

  it('stores matchups only when neither endpoint has games', async () => {
    await upsertEventDetail(db, await source.getEvent(BRACKET));
    await enqueueEventPairings(db, BRACKET, { rounds: [1], priority: 0 });
    const noGames: TournamentSource = {
      ...sourceWith(source),
      getEventGames: () => Promise.resolve([]),
    };
    expect(await worker(noGames).tick()).toBe('fetched');
    expect(await storedPairingsSummary(db, BRACKET)).toEqual({ rounds: 1, matchups: 3, games: 0 });
  });

  it('backs off a failing round job like a list', async () => {
    await upsertEventDetail(db, await source.getEvent(BRACKET));
    await enqueueEventPairings(db, BRACKET, { rounds: [1], priority: 0 });
    const failing: TournamentSource = {
      ...sourceWith(source),
      getTeamMatchups: () => Promise.reject(new BcpUnavailableError('BCP down')),
    };
    expect(await worker(failing).tick()).toBe('retry');
    const [row] = await db.select().from(fetchQueue);
    expect(row).toMatchObject({ status: 'queued', attempts: 1, error: 'BCP down' });
  });

  it('keeps a round job done when marking the event synced fails', async () => {
    await upsertEventDetail(db, await source.getEvent(BRACKET));
    await enqueueEventPairings(db, BRACKET, { rounds: [1], priority: 0 });
    const markSpy = vi
      .spyOn(fetchQueueRepo, 'markPairingsSyncedIfComplete')
      .mockRejectedValue(new Error('db hiccup'));
    try {
      expect(await worker().tick()).toBe('fetched');
    } finally {
      markSpy.mockRestore();
    }
    const [row] = await db.select().from(fetchQueue);
    expect(row).toMatchObject({ status: 'done', attempts: 1 });
  });

  it('queues the rounds before an event job counts as done', async () => {
    await catalogueOnly(BRACKET);
    await enqueueEventPairings(db, BRACKET, { rounds: null, priority: 0 });
    const statusWhenQueueing: string[] = [];
    const enqueueSpy = vi
      .spyOn(fetchQueueRepo, 'enqueueEventPairings')
      .mockImplementation(async () => {
        const [job] = await db.select().from(fetchQueue).where(eq(fetchQueue.kind, 'event'));
        statusWhenQueueing.push(job?.status ?? 'missing');
        throw new BcpUnavailableError('db hiccup');
      });
    try {
      expect(await worker().tick()).toBe('retry');
    } finally {
      enqueueSpy.mockRestore();
    }
    expect(statusWhenQueueing).toEqual(['fetching']);
    const [row] = await db.select().from(fetchQueue);
    expect(row).toMatchObject({ kind: 'event', status: 'queued', attempts: 1, finishedAt: null });
  });
});
