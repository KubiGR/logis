import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../db/client';
import { events, games, players, teamMatchups, teams } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { eventSnapshot } from './service-snapshot';

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());
beforeEach(() => resetDb(db));

const event = (id: string, overrides: Partial<typeof events.$inferInsert> = {}) => ({
  id,
  name: 'Salouga RTT',
  startDate: new Date('2026-11-01T09:00:00Z'),
  endDate: new Date('2026-11-01T18:00:00Z'),
  country: 'Greece',
  city: 'Thessaloniki',
  playerCount: 4,
  isTeamEvent: false,
  isOnline: false,
  roundCount: 2,
  ended: true,
  hideLists: false,
  ...overrides,
});

const player = (id: string, fields: Partial<typeof players.$inferInsert>) => ({
  id,
  eventId: 'RTT1',
  name: id,
  wins: 0,
  losses: 0,
  draws: 0,
  dropped: false,
  raw: {},
  ...fields,
});

const game = (id: string, fields: Partial<typeof games.$inferInsert>) => ({
  id,
  eventId: 'RTT1',
  round: 1,
  playerAId: 'P1',
  raw: {},
  ...fields,
});

describe('eventSnapshot', () => {
  it('is null for an event Logis does not have', async () => {
    expect(await eventSnapshot(db, 'NOPE')).toBeNull();
  });

  it('builds the snapshot of a singles event, keeping players who left the roster', async () => {
    await db.insert(events).values(event('RTT1'));
    await db.insert(players).values([
      player('P1', {
        name: 'Anna Alpha',
        faction: 'Aeldari',
        bcpUserId: 'U1',
        placing: 1,
        wins: 2,
      }),
      player('P2', { name: 'Bob Beta', faction: '', placing: 0, wins: 0, losses: 1, draws: 1 }),
      player('P3', { name: 'Cy Gamma', faction: 'Orks', placing: 2, wins: 0, losses: 0 }),
    ]);
    await db.insert(games).values([
      game('G1', {
        tableNo: 1,
        playerAId: 'P1',
        playerBId: 'P2',
        vpA: 85,
        vpB: 60,
        gamePointsA: 20,
        gamePointsB: 0,
        result: 'a_win',
      }),
      // GONE left the roster; their name, faction and account come from the pairing.
      game('G2', {
        tableNo: 2,
        playerAId: 'P3',
        playerBId: 'GONE',
        result: 'b_win',
        raw: {
          player2: {
            id: 'GONE',
            firstName: ' Gus ',
            lastName: 'Gone',
            faction: { name: 'Necrons' },
            userId: 'U9',
          },
        },
      }),
      game('G3', { round: 2, tableNo: null, playerAId: 'P1', playerBId: null }),
      // NONAME left too, and the pairing has no name for them: no roster entry.
      game('G4', {
        round: 2,
        tableNo: 1,
        playerAId: 'P2',
        playerBId: 'NONAME',
        result: 'draw',
        raw: { player2: { id: 'NONAME' } },
      }),
    ]);

    expect(await eventSnapshot(db, 'RTT1')).toEqual({
      event: {
        bcpId: 'RTT1',
        name: 'Salouga RTT',
        startDate: '2026-11-01T09:00:00.000Z',
        endDate: '2026-11-01T18:00:00.000Z',
        city: 'Thessaloniki',
        country: 'Greece',
        ended: true,
      },
      players: [
        {
          id: 'P1',
          name: 'Anna Alpha',
          faction: 'Aeldari',
          bcpUserId: 'U1',
          placing: 1,
          wins: 2,
          draws: 0,
          losses: 0,
          dropped: false,
        },
        {
          id: 'P3',
          name: 'Cy Gamma',
          faction: 'Orks',
          bcpUserId: null,
          placing: 2,
          wins: 0,
          draws: 0,
          losses: 0,
          dropped: false,
        },
        {
          id: 'GONE',
          name: 'Gus Gone',
          faction: 'Necrons',
          bcpUserId: 'U9',
          placing: null,
          wins: 1,
          draws: 0,
          losses: 0,
          dropped: true,
        },
        {
          id: 'P2',
          name: 'Bob Beta',
          faction: null,
          bcpUserId: null,
          placing: null,
          wins: 0,
          draws: 1,
          losses: 1,
          dropped: false,
        },
      ],
      teams: [],
      games: [
        {
          id: 'G1',
          round: 1,
          table: 1,
          playerAId: 'P1',
          playerBId: 'P2',
          vpA: 85,
          vpB: 60,
          gamePointsA: 20,
          gamePointsB: 0,
          result: 'a_win',
        },
        {
          id: 'G2',
          round: 1,
          table: 2,
          playerAId: 'P3',
          playerBId: 'GONE',
          vpA: null,
          vpB: null,
          gamePointsA: null,
          gamePointsB: null,
          result: 'b_win',
        },
        {
          id: 'G4',
          round: 2,
          table: 1,
          playerAId: 'P2',
          playerBId: 'NONAME',
          vpA: null,
          vpB: null,
          gamePointsA: null,
          gamePointsB: null,
          result: 'draw',
        },
        {
          id: 'G3',
          round: 2,
          table: null,
          playerAId: 'P1',
          playerBId: null,
          vpA: null,
          vpB: null,
          gamePointsA: null,
          gamePointsB: null,
          result: null,
        },
      ],
      teamGames: [],
    });
  });

  it('names a departed player from their latest pairing that is really theirs', async () => {
    await db.insert(events).values(event('RTT1'));
    await db.insert(players).values(player('P1', { name: 'Anna Alpha', placing: 1 }));
    const gone = (firstName: string, id = 'GONE') => ({
      player2: { id, firstName, lastName: 'Gone', faction: { name: 'Necrons' } },
    });
    await db.insert(games).values([
      // Ids sort against rounds here, so the pick can't come from the query order.
      game('G9', {
        round: 1,
        playerAId: 'P1',
        playerBId: 'GONE',
        result: 'a_win',
        raw: gone('Old'),
      }),
      game('G1', {
        round: 2,
        playerAId: 'P1',
        playerBId: 'GONE',
        result: 'a_win',
        raw: gone('New'),
      }),
      // A pairing whose side B is someone else's entry says nothing about GONE.
      game('G0', {
        round: 3,
        playerAId: 'P1',
        playerBId: 'GONE',
        result: 'draw',
        raw: gone('Wrong', 'OTHER'),
      }),
    ]);
    const departed = (await eventSnapshot(db, 'RTT1'))?.players.find((p) => p.id === 'GONE');
    expect(departed).toEqual({
      id: 'GONE',
      name: 'New Gone',
      faction: 'Necrons',
      bcpUserId: null,
      placing: null,
      wins: 0,
      draws: 1,
      losses: 2,
      dropped: true,
    });
  });

  it('includes teams and team pairings for a team event', async () => {
    await db
      .insert(events)
      .values(event('RTT1', { isTeamEvent: true, endDate: null, city: null, ended: false }));
    await db.insert(teams).values([
      {
        id: 'T2',
        eventId: 'RTT1',
        name: 'Bees',
        placing: 2,
        wins: 0,
        losses: 1,
        roundPoints: [],
        raw: {},
      },
      {
        id: 'T1',
        eventId: 'RTT1',
        name: 'Ants',
        placing: 1,
        wins: 1,
        losses: 0,
        roundPoints: [],
        raw: {},
      },
    ]);
    await db.insert(teamMatchups).values({
      id: 'M1',
      eventId: 'RTT1',
      round: 1,
      tableNo: 3,
      teamAId: 'T1',
      teamBId: 'T2',
      pointsA: 60,
      pointsB: 40,
      raw: {},
    });
    const snapshot = await eventSnapshot(db, 'RTT1');
    expect(snapshot?.event).toMatchObject({ endDate: null, city: null, ended: false });
    expect(snapshot?.teams).toEqual([
      { id: 'T1', name: 'Ants', placing: 1, wins: 1, draws: 0, losses: 0 },
      { id: 'T2', name: 'Bees', placing: 2, wins: 0, draws: 0, losses: 1 },
    ]);
    expect(snapshot?.teamGames).toEqual([
      {
        id: 'M1',
        round: 1,
        table: 3,
        playerAId: 'T1',
        playerBId: 'T2',
        gamePointsA: 60,
        gamePointsB: 40,
      },
    ]);
  });
});
