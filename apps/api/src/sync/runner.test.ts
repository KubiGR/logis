import { BIG_EVENTS, EventListQuerySchema, latestWindow } from '@bcp/shared';
import { count } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BcpSource, type TournamentSource } from '../bcp/source';
import type { Db } from '../db/client';
import { events, fetchQueue, games, players, teams } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { NotFoundError } from '../errors';
import { getEventDetail } from '../event-detail';
import { FetchQueueWorker } from '../fetch-queue/worker';
import { findEvent, searchEvents, setEventBlocked, upsertEventSummaries } from '../repo/events';
import { listEventPlayers } from '../repo/participants';
import { getSyncRun } from '../repo/sync-runs';
import { ALL_EVENTS, sampleSource, silentLogger, sourceWith } from '../test/helpers';
import { SyncRunner } from './runner';

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());
beforeEach(() => resetDb(db));

const EVENT = 'EVTTEAM0001';

async function runToCompletion(runner: SyncRunner, request: Parameters<SyncRunner['start']>[0]) {
  const run = await runner.start(request);
  await runner.idle();
  return getSyncRun(db, run.id);
}

const rowCount = async (table: PgTable) => (await db.select({ n: count() }).from(table))[0]?.n;

/**
 * A source that behaves exactly like `source` except for `overrides`. `BcpSource` keeps its
 * transport in a `#private` field, so an `Object.create(source)` clone throws "Cannot read
 * private member" as soon as any inherited method other than the overridden one runs. Delegating
 * every method explicitly avoids relying on prototype inheritance from a class with private state.
 */
function withOverrides(source: BcpSource, overrides: Partial<TournamentSource>): TournamentSource {
  return sourceWith(source, overrides);
}

describe('SyncRunner', () => {
  it('catalog: pages through every search page', async () => {
    const runner = new SyncRunner({
      db,
      source: sampleSource(),
      logger: silentLogger,
      eventRule: ALL_EVENTS,
    });
    const run = await runToCompletion(runner, {
      kind: 'catalog',
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(run).toMatchObject({ status: 'succeeded', done: 3 });
    expect(await rowCount(events)).toBe(3);
  });

  it('catalog: stores only events big enough for the runner’s size rule', async () => {
    // Of the 3 fixture events, only EVTSINGLE01 (64 players, 5 rounds) meets BIG_EVENTS.
    const runner = new SyncRunner({
      db,
      source: sampleSource(),
      logger: silentLogger,
      eventRule: BIG_EVENTS,
    });
    const run = await runToCompletion(runner, {
      kind: 'catalog',
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(run).toMatchObject({ status: 'succeeded', done: 1 });
    expect(await rowCount(events)).toBe(1);
    expect(await findEvent(db, 'EVTSINGLE01')).toBeDefined();
  });

  it('uses the active roster to qualify events with missing counts and keeps the count after detail sync', async () => {
    const start = '2026-12-03T07:00:00Z';
    const rosterCalls: (string | undefined)[] = [];
    const source = new BcpSource({
      get({ path, query }) {
        if (path === '/v1/events') {
          const summary = { eventDate: start, numberOfRounds: 8 };
          return Promise.resolve({
            data: [
              { ...summary, id: 'large', name: 'Championship' },
              { ...summary, id: 'small', name: 'Small', totalPlayers: null },
              { ...summary, id: 'empty', name: 'Empty', totalPlayers: 0 },
              { ...summary, id: 'short', name: 'Short', numberOfRounds: 3 },
            ],
          });
        }
        if (path === '/v2/events/large') {
          return Promise.resolve({
            id: 'large',
            name: 'Championship',
            dates: { start },
            status: { numberOfRounds: 8 },
          });
        }
        if (path === '/v1/events/large/players' || path === '/v1/events/small/players') {
          rosterCalls.push(query?.placings?.toString());
          const length = path.includes('/small/') ? 19 : 42;
          const active = query?.placings
            ? []
            : Array.from({ length }, (_, id) => ({ id: `p${id}` }));
          return Promise.resolve({ active });
        }
        throw new Error(`Unexpected BCP request: ${path}`);
      },
    });
    const runner = new SyncRunner({ db, source, logger: silentLogger, eventRule: BIG_EVENTS });
    const window = latestWindow(new Date('2026-11-27T12:00:00Z'));
    const run = await runToCompletion(runner, { kind: 'catalog', ...window });
    expect(run).toMatchObject({ status: 'succeeded', done: 1 });
    expect(rosterCalls).toEqual([undefined, undefined]);
    expect(await rowCount(players)).toBe(0);

    const query = EventListQuerySchema.parse({ ...window, minPlayers: 40 });
    expect((await searchEvents(db, query, BIG_EVENTS)).items).toMatchObject([
      { bcpId: 'large', playerCount: 42 },
    ]);

    const detail = await runToCompletion(runner, { kind: 'event', eventId: 'large' });
    expect(detail).toMatchObject({ status: 'succeeded' });
    expect(await findEvent(db, 'large')).toMatchObject({ playerCount: 42 });
    expect(await rowCount(players)).toBe(42);
    expect(rosterCalls.slice(2)).toEqual(['true', undefined]);
  });

  it('event: stores detail, teams and players', async () => {
    const runner = new SyncRunner({
      db,
      source: sampleSource(),
      logger: silentLogger,
      eventRule: ALL_EVENTS,
    });
    const run = await runToCompletion(runner, { kind: 'event', eventId: EVENT });
    expect(run).toMatchObject({ status: 'succeeded', total: 1, done: 1 });
    expect(await rowCount(teams)).toBe(4);
    expect(await rowCount(players)).toBe(8);
    expect((await findEvent(db, EVENT))?.lastSyncedAt).toBeInstanceOf(Date);
  });

  it('event: gets records from scored rounds when the running roster has none', async () => {
    const source = new BcpSource({
      get({ path, query }) {
        if (path === '/v2/events/live') {
          return Promise.resolve({
            id: 'live',
            name: 'Live event',
            dates: { start: '2026-12-03T07:00:00Z' },
            status: { started: true, ended: false, numberOfRounds: 8, currentRound: 2 },
          });
        }
        if (path === '/v1/pairings') {
          return Promise.resolve({
            data: [
              {
                id: `G${String(query?.round)}`,
                round: query?.round,
                player1: { id: 'P1' },
                player2: { id: 'P2' },
                metaData: query?.round === 1 ? { 'p1-gameResult': 2, 'p2-gameResult': 0 } : {},
              },
            ],
          });
        }
        return Promise.resolve({ active: [{ id: 'P1' }, { id: 'P2' }] });
      },
    });
    const runner = new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS });
    for (let i = 0; i < 2; i++) {
      expect(await runToCompletion(runner, { kind: 'event', eventId: 'live' })).toMatchObject({
        status: 'succeeded',
      });
    }
    expect(
      await db.select({ round: fetchQueue.round }).from(fetchQueue).orderBy(fetchQueue.round),
    ).toEqual([{ round: 1 }, { round: 2 }]);
    const worker = new FetchQueueWorker({ db, source, logger: silentLogger, intervalMs: 200 });
    expect(await worker.tick()).toBe('fetched');
    expect(await worker.tick()).toBe('fetched');
    expect(await listEventPlayers(db, 'live')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bcpId: 'P1', wins: 1, losses: 0, draws: 0 }),
        expect.objectContaining({ bcpId: 'P2', wins: 0, losses: 1, draws: 0 }),
      ]),
    );
    await runToCompletion(runner, { kind: 'event', eventId: 'live' });
    expect(
      await db.select({ round: fetchQueue.round, status: fetchQueue.status }).from(fetchQueue),
    ).toEqual(
      expect.arrayContaining([
        { round: 1, status: 'done' },
        { round: 2, status: 'done' },
        { round: 2, status: 'queued' },
      ]),
    );
  });

  it('event: stores a shadow round result and excludes it from player records', async () => {
    // As BCP served WCW 2026: the group phase ends with "Shadow Round" 4.5, which numberOfRounds
    // and currentRound don't count.
    const asked: unknown[] = [];
    const source = new BcpSource({
      get({ path, query }) {
        if (path === '/v2/events/wcw') {
          return Promise.resolve({
            id: 'wcw',
            name: 'World Championships',
            dates: { start: '2026-12-03T07:00:00Z' },
            status: { started: true, ended: false, numberOfRounds: 8, currentRound: 5 },
            phases: [
              {
                phase: 1,
                label: 'Group Phase',
                type: 'group_phase',
                config: { qualifiersPerPool: 2, shadowRound: { playersPerPool: 4, afterRound: 4 } },
                rounds: [
                  ...[1, 2, 3, 4].map((round) => ({
                    round,
                    label: `Round ${round}`,
                    status: 'finalized',
                  })),
                  { round: 4.5, label: 'Shadow Round', shadow: true, status: 'finalized' },
                ],
              },
              {
                phase: 2,
                label: 'Pod Phase',
                type: 'pod_phase',
                config: { championship: { shadowRound: { afterRound: 6 } } },
                rounds: [5, 6, 7, 8].map((round) => ({
                  round,
                  label: `Round ${round}`,
                  ...(round === 5 ? { status: 'active' } : {}),
                })),
              },
            ],
          });
        }
        if (path === '/v1/pairings') {
          asked.push(query?.round);
          if (query?.round === 5) {
            return Promise.resolve({
              data: [
                {
                  id: 'ROUND5',
                  round: 5,
                  player1: { id: 'RON' },
                  player2: { id: 'JAKUB' },
                  metaData: { 'p1-gameResult': 2, 'p2-gameResult': 0 },
                },
              ],
            });
          }
          if (query?.round !== 4.5) return Promise.resolve({ data: [] });
          return Promise.resolve({
            data: [
              {
                id: 'SHADOW26',
                round: 4.5,
                table: 26,
                player1: { id: 'RON' },
                player2: { id: 'JAKUB' },
                metaData: {
                  'p1-gameResult': 0,
                  'p2-gameResult': 2,
                  'p1-gamePoints': 37,
                  'p2-gamePoints': 100,
                },
              },
            ],
          });
        }
        return Promise.resolve({
          active: [
            { id: 'RON', placing: 1, user: { firstName: 'Ron' } },
            { id: 'JAKUB', placing: 2, user: { firstName: 'Jakub' } },
          ],
        });
      },
    });
    const runner = new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS });
    await runToCompletion(runner, { kind: 'event', eventId: 'wcw' });
    expect(
      (await db.select({ round: fetchQueue.round }).from(fetchQueue)).map(({ round }) => round),
    ).toContain(4.5);

    const worker = new FetchQueueWorker({ db, source, logger: silentLogger, intervalMs: 200 });
    while ((await worker.tick()) === 'fetched');
    expect(asked).toContain(4.5);
    expect(
      await db
        .select({ id: games.id, round: games.round, result: games.result })
        .from(games)
        .orderBy(games.round),
    ).toEqual([
      { id: 'SHADOW26', round: 4.5, result: 'b_win' },
      { id: 'ROUND5', round: 5, result: 'a_win' },
    ]);
    expect(await listEventPlayers(db, 'wcw')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          bcpId: 'RON',
          placing: 1,
          wins: 1,
          losses: 0,
          draws: 0,
          shadowGames: [{ round: 4.5, opponentName: 'Jakub', outcome: 'loss', points: [37, 100] }],
          opponents: expect.objectContaining({ games: 1 }),
        }),
        expect.objectContaining({
          bcpId: 'JAKUB',
          placing: 2,
          wins: 0,
          losses: 1,
          draws: 0,
          shadowGames: [{ round: 4.5, opponentName: 'Ron', outcome: 'win', points: [100, 37] }],
          opponents: expect.objectContaining({ games: 1 }),
        }),
      ]),
    );
    // The page names the round as BCP does; plain "Round N" labels add nothing.
    const detail = await getEventDetail({ db, fetchQueue: worker }, 'wcw', new Date());
    expect(detail?.pairings.roundLabels).toEqual({ '4.5': 'Shadow Round' });
    const phases = [
      {
        phase: 1,
        label: 'Group Phase',
        type: 'group_phase',
        rounds: [
          ...[1, 2, 3, 4].map((round) => ({
            round,
            label: `Round ${round}`,
            status: 'done',
            shadow: false,
          })),
          { round: 4.5, label: 'Shadow Round', status: 'done', shadow: true },
        ],
        qualifiersPerGroup: 4,
        shadowAfterRound: 4,
      },
      {
        phase: 2,
        label: 'Pod Phase',
        type: 'pod_phase',
        rounds: [5, 6, 7, 8].map((round) => ({
          round,
          label: `Round ${round}`,
          status: round === 5 ? 'live' : 'upcoming',
          shadow: false,
        })),
        qualifiersPerGroup: null,
        shadowAfterRound: 6,
      },
    ];
    expect(detail?.phases).toEqual(phases);

    // The catalogue knows nothing of phases; seeing the event there again keeps them.
    await upsertEventSummaries(db, [
      {
        bcpId: 'wcw',
        name: 'World Championships',
        startDate: '2026-12-03T07:00:00.000Z',
        endDate: null,
        country: null,
        city: null,
        playerCount: 2,
        teamCount: null,
        isTeamEvent: false,
        isOnline: false,
        roundCount: 8,
        ended: false,
        hideLists: false,
        raw: {},
      },
    ]);
    expect((await getEventDetail({ db, fetchQueue: worker }, 'wcw', new Date()))?.phases).toEqual(
      phases,
    );
  });

  it('event: one BCP no longer has keeps its data and is marked removed, not failed', async () => {
    const source = sampleSource();
    await runToCompletion(
      new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS }),
      { kind: 'event', eventId: EVENT },
    );
    const gone = withOverrides(source, {
      getEvent: (eventId) =>
        Promise.reject(new NotFoundError(`BCP has nothing at /v2/events/${eventId}`)),
    });
    const run = await runToCompletion(
      new SyncRunner({ db, source: gone, logger: silentLogger, eventRule: ALL_EVENTS }),
      { kind: 'event', eventId: EVENT },
    );
    expect(run).toMatchObject({ status: 'succeeded', done: 1 });
    expect(await rowCount(players)).toBe(8);
    expect((await findEvent(db, EVENT))?.removedFromBcpAt).toBeInstanceOf(Date);

    // BCP has it again: a successful sync clears the mark.
    await runToCompletion(
      new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS }),
      { kind: 'event', eventId: EVENT },
    );
    expect((await findEvent(db, EVENT))?.removedFromBcpAt).toBeNull();
  });

  it('event: one an admin blocked is refused without asking BCP; unblocked, it syncs', async () => {
    const source = sampleSource();
    await runToCompletion(
      new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS }),
      { kind: 'event', eventId: EVENT },
    );
    await setEventBlocked(db, EVENT, new Date());
    let asked = 0;
    const counting = withOverrides(source, {
      getEvent: (eventId) => {
        asked += 1;
        return source.getEvent(eventId);
      },
    });
    const runner = new SyncRunner({
      db,
      source: counting,
      logger: silentLogger,
      eventRule: ALL_EVENTS,
    });
    const run = await runToCompletion(runner, { kind: 'event', eventId: EVENT });
    expect(run).toMatchObject({ status: 'failed', errorCode: 'EVENT_BLOCKED' });
    expect(run?.error).toMatch(/blocked/);
    expect(asked).toBe(0);

    await setEventBlocked(db, EVENT, null);
    expect(await runToCompletion(runner, { kind: 'event', eventId: EVENT })).toMatchObject({
      status: 'succeeded',
    });
    expect(asked).toBe(1);
  });

  it('event: a 404 for an event never stored still fails', async () => {
    const gone = withOverrides(sampleSource(), {
      getEvent: (eventId) =>
        Promise.reject(new NotFoundError(`BCP has nothing at /v2/events/${eventId}`)),
    });
    const run = await runToCompletion(
      new SyncRunner({ db, source: gone, logger: silentLogger, eventRule: ALL_EVENTS }),
      { kind: 'event', eventId: EVENT },
    );
    expect(run).toMatchObject({ status: 'failed', errorCode: 'NOT_FOUND' });
    expect(await findEvent(db, EVENT)).toBeUndefined();
  });

  it('re-syncs drop the players BCP no longer lists', async () => {
    const source = sampleSource();
    await runToCompletion(
      new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS }),
      {
        kind: 'event',
        eventId: EVENT,
      },
    );

    const shrunk = withOverrides(source, {
      getPlayers: async (eventId) =>
        (await source.getPlayers(eventId)).filter((player) => player.bcpId !== 'PL-HAL'),
    });
    const runner = new SyncRunner({
      db,
      source: shrunk,
      logger: silentLogger,
      eventRule: ALL_EVENTS,
    });
    await runToCompletion(runner, { kind: 'event', eventId: EVENT });

    expect(await rowCount(players)).toBe(7);
  });

  it('records INTERNAL as the code of an unexpected failure', async () => {
    const source = sampleSource();
    const broken = withOverrides(source, {
      getEvent: () => Promise.reject(new Error('kaboom')),
    });
    const runner = new SyncRunner({
      db,
      source: broken,
      logger: silentLogger,
      eventRule: ALL_EVENTS,
    });

    const run = await runToCompletion(runner, { kind: 'event', eventId: EVENT });

    expect(run).toMatchObject({ status: 'failed', error: 'kaboom', errorCode: 'INTERNAL' });
  });

  it('catalog: fails instead of looping when BCP repeats a page cursor', async () => {
    const source = sampleSource();
    const looping = withOverrides(source, {
      listEvents: async (range) => ({
        ...(await source.listEvents(range, null)),
        nextCursor: 'page-again',
      }),
    });
    const runner = new SyncRunner({
      db,
      source: looping,
      logger: silentLogger,
      eventRule: ALL_EVENTS,
    });

    const run = await runToCompletion(runner, {
      kind: 'catalog',
      from: '2026-01-01',
      to: '2026-12-31',
    });

    expect(run).toMatchObject({
      status: 'failed',
      error: 'BCP returned a repeated page cursor for /v1/events',
      errorCode: 'BCP_UNAVAILABLE',
    });
  });

  it('returns the already-active run instead of starting a duplicate', async () => {
    const runner = new SyncRunner({
      db,
      source: sampleSource(),
      logger: silentLogger,
      eventRule: ALL_EVENTS,
    });
    const [a, b] = await Promise.all([
      runner.start({ kind: 'event', eventId: EVENT }),
      runner.start({ kind: 'event', eventId: EVENT }),
    ]);
    await runner.idle();
    expect(a.id).toBe(b.id);
  });
});
