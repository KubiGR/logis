import type { LiveResponse } from '@bcp/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { Db } from '../db/client';
import { events, games, players } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { sampleSource, silentLogger, testFetchQueue, ALL_EVENTS } from '../test/helpers';
import { SyncRunner } from '../sync/runner';

const EVENT = 'EVTLIVE01';
let db: Db;
let close: () => Promise<void>;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());
beforeEach(async () => {
  await resetDb(db);
  const source = sampleSource();
  app = createApp({
    db,
    runner: new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS }),
    fetchQueue: testFetchQueue(db, source),
    bcpStatus: () =>
      Promise.resolve({
        source: 'fixtures',
        state: 'fixtures',
        accessTokenExpiresAt: null,
        lastRefreshAt: null,
      }),
    logger: silentLogger,
    eventRule: ALL_EVENTS,
  });
});

async function addEvent() {
  await db.insert(events).values({
    id: EVENT,
    name: 'Live Open',
    startDate: new Date('2026-12-04T09:00:00Z'),
    playerCount: 6,
    isTeamEvent: false,
    isOnline: false,
    roundCount: 3,
    ended: false,
    hideLists: false,
  });
}

type PlayerSeed = [
  id: string,
  name: string,
  wins: number,
  losses: number,
  draws: number,
  dropped?: boolean,
];
async function addPlayers(rows: PlayerSeed[]) {
  await db.insert(players).values(
    rows.map(([id, name, wins, losses, draws, dropped = false]) => ({
      id,
      eventId: EVENT,
      name,
      faction: 'Orks',
      wins,
      losses,
      draws,
      dropped,
      raw: {},
    })),
  );
}

let gameNo = 0;
async function addGame(
  round: number,
  a: string,
  b: string | null,
  score: [number, number] | null,
  reportedAt: string | null = null,
  tableNo: number | null = null,
) {
  gameNo += 1;
  const result =
    score === null ? null : score[0] > score[1] ? 'a_win' : score[0] < score[1] ? 'b_win' : 'draw';
  await db.insert(games).values({
    id: `G${String(gameNo)}`,
    eventId: EVENT,
    round,
    tableNo,
    playerAId: a,
    playerBId: b,
    vpA: score?.[0] ?? null,
    vpB: score?.[1] ?? null,
    result,
    reportedAt: reportedAt === null ? null : new Date(reportedAt),
    raw: {},
  });
}

const getLive = async () => {
  const response = await app.request(`/api/events/${EVENT}/live`);
  return { status: response.status, body: (await response.json()) as LiveResponse };
};

describe('GET /api/events/:id/live', () => {
  beforeEach(async () => {
    await addEvent();
    await addPlayers([
      ['P1', 'Ana Unbeaten', 2, 0, 0],
      ['P2', 'Bo Drawn', 1, 0, 1],
      ['P3', 'Cy Lost', 1, 1, 0],
      ['P4', 'Di Dropped', 2, 0, 0, true],
      ['P5', 'Ed Lost', 0, 2, 0],
      ['P6', 'Flo Lost', 1, 1, 0],
    ]);
  });

  it('lists unbeaten, not dropped players with their current-round game', async () => {
    await addGame(1, 'P1', 'P5', [80, 40], '2026-12-04T10:00:00Z');
    await addGame(2, 'P1', 'P3', [70, 60], '2026-12-04T13:00:00Z');
    await addGame(3, 'P3', 'P1', null, null, 4);
    await addGame(3, 'P2', 'P6', [55, 50], '2026-12-04T16:00:00Z', 7);

    const { status, body } = await getLive();
    expect(status).toBe(200);
    expect(body.round).toBe(3);
    expect(
      body.titleRace.map((entry) => [entry.player.name, entry.wins, entry.draws, entry.game]),
    ).toEqual([
      [
        'Ana Unbeaten',
        2,
        0,
        {
          opponent: expect.objectContaining({ id: 'P3', name: 'Cy Lost' }) as unknown,
          points: [null, null],
          tableNo: 4,
          done: false,
        },
      ],
      [
        'Bo Drawn',
        1,
        1,
        {
          opponent: expect.objectContaining({ id: 'P6' }) as unknown,
          points: [55, 50],
          tableNo: 7,
          done: true,
        },
      ],
    ]);
  });

  it('gives no game to an unbeaten player without one this round', async () => {
    await addGame(1, 'P1', 'P5', [80, 40], '2026-12-04T10:00:00Z');
    await addGame(2, 'P3', 'P6', null);
    const { body } = await getLive();
    expect(body.round).toBe(2);
    expect(body.titleRace.find((entry) => entry.player.id === 'P1')?.game).toBeNull();
  });

  it('excludes players who miss or lose the Shadow Round despite an unbeaten record', async () => {
    await db.update(events).set({
      phases: [
        {
          phase: 1,
          label: 'Group Phase',
          type: 'group_phase',
          rounds: [{ round: 2.5, label: 'Shadow Round', status: 'done', shadow: true }],
          qualifiersPerGroup: 4,
          shadowAfterRound: 2,
        },
        {
          phase: 2,
          label: 'Pod Phase',
          type: 'pod_phase',
          rounds: [{ round: 3.5, label: 'Shadow Round', status: 'upcoming', shadow: true }],
          qualifiersPerGroup: null,
          shadowAfterRound: 3,
        },
      ],
    });
    await addPlayers([['P7', 'Gia Missed Cut', 1, 0, 0]]);
    await addGame(2, 'P1', 'P3', [80, 40]);
    await addGame(2, 'P2', 'P6', [70, 70]);

    const beforeCut = await getLive();
    expect(beforeCut.body.titleRace.map((entry) => entry.player.id)).toEqual(['P1', 'P2', 'P7']);

    await addGame(2.5, 'P3', 'P1', null);
    await addGame(2.5, 'P2', 'P6', [40, 80]);
    const duringCut = await getLive();
    expect(duringCut.body.titleRace.map((entry) => entry.player.id)).toEqual(['P1']);

    // Players who missed the cut can still have later pod games.
    await addGame(3, 'P1', 'P5', null);
    await addGame(3, 'P2', 'P6', null);
    await addGame(3, 'P7', 'P3', [80, 40]);
    const afterCut = await getLive();
    expect(afterCut.body.titleRace.map((entry) => entry.player.id)).toEqual(['P1']);
  });

  it('lists the last 10 reported games, newest first', async () => {
    for (let hour = 0; hour < 12; hour += 1) {
      await addGame(1, 'P5', 'P6', [10, hour], `2026-12-04T${String(10 + hour)}:00:00Z`);
    }
    await addGame(2, 'P1', 'P2', null);
    const { body } = await getLive();
    expect(body.recent).toHaveLength(10);
    expect(body.recent.map((entry) => entry.reportedAt)).toEqual(
      Array.from({ length: 10 }, (_, i) => `2026-12-04T${String(21 - i)}:00:00.000Z`),
    );
    expect(body.recent[0]).toMatchObject({
      round: 1,
      game: { playerA: { name: 'Ed Lost' }, playerB: { name: 'Flo Lost' }, vpA: 10, vpB: 11 },
    });
  });

  it('404s an event that has ended', async () => {
    await db.update(events).set({ ended: true });
    await addGame(1, 'P1', 'P5', [80, 40], '2026-12-04T10:00:00Z');
    expect((await getLive()).status).toBe(404);
  });

  it('404s an event with no games yet', async () => {
    expect((await getLive()).status).toBe(404);
  });
});
