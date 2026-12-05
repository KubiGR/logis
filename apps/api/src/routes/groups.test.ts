import type { EventDetail, GroupsResponse, TournamentPhase } from '@bcp/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { Db } from '../db/client';
import { events, games, players } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { sampleSource, silentLogger, testFetchQueue, ALL_EVENTS } from '../test/helpers';
import { SyncRunner } from '../sync/runner';

const EVENT = 'EVTGROUPS01';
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

const phases: TournamentPhase[] = [
  {
    phase: 1,
    label: 'Group Phase',
    type: 'group_phase',
    rounds: [
      { round: 1, label: 'Round 1', status: 'done', shadow: false },
      { round: 4.5, label: 'Shadow Round', status: 'live', shadow: true },
    ],
    qualifiersPerGroup: 1,
    shadowAfterRound: 1,
  },
];

async function addEvent() {
  await db.insert(events).values({
    id: EVENT,
    name: 'Group Worlds',
    startDate: new Date('2026-12-04T09:00:00Z'),
    playerCount: 4,
    isTeamEvent: false,
    isOnline: false,
    roundCount: 1,
    extraRounds: [4.5],
    phases,
    ended: false,
    hideLists: false,
  });
}

async function addPlayers(rows: [id: string, name: string, group: number | null][]) {
  await db.insert(players).values(
    rows.map(([id, name, groupId]) => ({
      id,
      eventId: EVENT,
      name,
      faction: 'Orks',
      groupId,
      wins: 0,
      losses: 0,
      draws: 0,
      dropped: false,
      raw: {},
    })),
  );
}

let gameNo = 0;
async function addGame(round: number, a: string, b: string, score: [number, number]) {
  gameNo += 1;
  await db.insert(games).values({
    id: `GG${String(gameNo)}`,
    eventId: EVENT,
    round,
    playerAId: a,
    playerBId: b,
    gamePointsA: score[0],
    gamePointsB: score[1],
    result: score[0] > score[1] ? 'a_win' : score[0] < score[1] ? 'b_win' : 'draw',
    raw: {},
  });
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- callers pin T explicitly to type the JSON body.
const get = async <T>(path: string) => {
  const response = await app.request(path);
  return { status: response.status, body: (await response.json()) as T };
};

describe('GET /api/events/:id/groups', () => {
  beforeEach(addEvent);

  it('is a 404 when the event has no groups', async () => {
    await addPlayers([['P1', 'Ann Free', null]]);
    const { status } = await get(`/api/events/${EVENT}/groups`);
    expect(status).toBe(404);
    const detail = await get<EventDetail>(`/api/events/${EVENT}`);
    expect(detail.body.hasGroups).toBe(false);
  });

  it('is a 404 for an unknown event', async () => {
    const { status } = await get('/api/events/NOPE/groups');
    expect(status).toBe(404);
  });

  it('lists each group’s standings, qualifiers and Shadow Round results', async () => {
    await addPlayers([
      ['P1', 'Ann One', 1],
      ['P2', 'Ann Two', 1],
      ['P3', 'Bo One', 2],
      ['P4', 'Bo Two', 2],
    ]);
    await addGame(1, 'P1', 'P2', [80, 20]);
    await addGame(1, 'P3', 'P4', [30, 60]);
    await addGame(4.5, 'P1', 'P4', [37, 100]);

    const { status, body } = await get<GroupsResponse>(`/api/events/${EVENT}/groups`);
    expect(status).toBe(200);
    expect(body).toMatchObject({ qualifiersPerGroup: 1, groupRounds: [1], shadowRound: 4.5 });
    expect(
      body.groups.map((group) => ({
        group: group.group,
        provisional: group.provisional,
        rows: group.rows.map((row) => [
          row.rank,
          row.player.name,
          row.wins,
          row.points,
          row.qualified,
        ]),
      })),
    ).toEqual([
      {
        group: 1,
        provisional: false,
        rows: [
          [1, 'Ann One', 1, 80, true],
          [2, 'Ann Two', 0, 20, false],
        ],
      },
      {
        group: 2,
        provisional: false,
        rows: [
          [1, 'Bo Two', 1, 60, true],
          [2, 'Bo One', 0, 30, false],
        ],
      },
    ]);
    expect(body.groups[0]?.rows[0]?.shadow).toMatchObject({
      opponent: { name: 'Bo Two', group: 2 },
      outcome: 'loss',
      points: [37, 100],
    });
    const detail = await get<EventDetail>(`/api/events/${EVENT}`);
    expect(detail.body.hasGroups).toBe(true);
  });
});
