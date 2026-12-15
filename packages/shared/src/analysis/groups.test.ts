import { describe, expect, it } from 'vitest';
import type { TournamentPhase } from '../domain';
import { buildGroups } from './groups';
import type { EventAnalysisInput, GameRow, PlayerRow } from './inputs';

let gameNo = 0;
/** A game; `result` follows the points unless the game is unplayed (null points). */
const g = (
  round: number,
  a: string,
  b: string | null,
  pa: number | null,
  pb: number | null,
): GameRow => {
  gameNo += 1;
  return {
    id: `G${String(gameNo)}`,
    round,
    tableNo: gameNo,
    teamMatchupId: null,
    playerAId: a,
    playerBId: b,
    gamePointsA: pa,
    gamePointsB: pb,
    vpA: null,
    vpB: null,
    firstTurn: null,
    result:
      b === null
        ? 'a_win'
        : pa === null || pb === null
          ? null
          : pa > pb
            ? 'a_win'
            : pa === pb
              ? 'draw'
              : 'b_win',
  };
};

const p = (id: string, name: string, group: number | null): PlayerRow => ({
  id,
  name,
  faction: 'Orks',
  factionGuessed: false,
  teamId: null,
  disposition: null,
  detachments: [],
  group,
});

const phases: TournamentPhase[] = [
  {
    phase: 1,
    label: 'Group Phase',
    type: 'group_phase',
    rounds: [
      ...[1, 2, 3, 4].map((round) => ({
        round,
        label: `Round ${String(round)}`,
        status: 'done' as const,
        shadow: false,
      })),
      { round: 4.5, label: 'Shadow Round', status: 'live', shadow: true },
    ],
    qualifiersPerGroup: 4,
    shadowAfterRound: 4,
  },
  {
    phase: 2,
    label: 'Pod Phase',
    type: 'pod_phase',
    rounds: [{ round: 5, label: 'Round 5', status: 'upcoming', shadow: false }],
    qualifiersPerGroup: null,
    shadowAfterRound: null,
  },
];

const players = [
  p('A1', 'Ann One', 1),
  p('A2', 'Ann Two', 1),
  p('A3', 'Ann Three', 1),
  p('A4', 'Ann Four', 1),
  p('A5', 'Ann Five', 1),
  p('A6', 'Ann Six', 1),
  p('B1', 'Bo One', 2),
  p('B2', 'Zed Ward', 2),
  p('B3', 'Bo Three', 2),
  p('B4', 'Amy Bell', 2),
  p('B5', 'Bo Five', 2),
  p('B6', 'Bo Six', 2),
  p('X1', 'No Group', null),
];

const groupPhase = [
  // Group 1
  g(1, 'A1', 'A6', 80, 20),
  g(1, 'A2', 'A5', 80, 30),
  g(1, 'A3', 'A4', 70, 40),
  g(2, 'A1', 'A2', 60, 50),
  g(2, 'A3', 'A6', 60, 30),
  g(2, 'A4', 'A5', 50, 50),
  g(3, 'A1', 'A3', 70, 60),
  g(3, 'A2', 'A4', 90, 10),
  g(3, 'A5', 'A6', 60, 40),
  g(4, 'A1', 'A4', 70, 30),
  g(4, 'A2', 'A6', 70, 20),
  g(4, 'A3', 'A5', 50, 40),
  // Group 2: B1 has a bye in round 1, B6 no game.
  g(1, 'B1', null, 60, null),
  g(1, 'B2', 'B3', 70, 30),
  g(1, 'B4', 'B5', 70, 30),
  g(2, 'B1', 'B6', 40, 50),
  g(2, 'B2', 'B4', 50, 50),
  g(2, 'B3', 'B5', 60, 20),
];
// A pod-phase game never counts towards the group record.
const podPhase = [g(5, 'A6', 'A4', 100, 0)];

const input = (shadow: GameRow[]): EventAnalysisInput => ({
  teams: [],
  players,
  matchups: [],
  games: [...groupPhase, ...shadow, ...podPhase],
});

const shadowGames = [g(4.5, 'A1', 'A3', 37, 100), g(4.5, 'A2', 'A5', null, null)];

describe('buildGroups', () => {
  it('is null for an event without groups', () => {
    expect(
      buildGroups({ teams: [], players: [p('X1', 'No Group', null)], matchups: [], games: [] }, []),
    ).toBeNull();
  });

  it('names the group rounds, the shadow round and the qualifiers per group', () => {
    const result = buildGroups(input(shadowGames), phases);
    expect(result).toMatchObject({
      qualifiersPerGroup: 4,
      groupRounds: [1, 2, 3, 4],
      shadowRound: 4.5,
    });
    expect(result?.groups.map((group) => group.group)).toEqual([1, 2]);
  });

  it('orders by wins, then draws, then points, then name; a bye is a win', () => {
    const groups = buildGroups(input(shadowGames), phases)?.groups ?? [];
    const one = groups[0]?.rows ?? [];
    expect(
      one.map((row) => [row.rank, row.player.id, row.wins, row.losses, row.draws, row.points]),
    ).toEqual([
      [1, 'A1', 4, 0, 0, 280],
      [2, 'A2', 3, 1, 0, 290],
      [3, 'A3', 3, 1, 0, 240],
      [4, 'A5', 1, 2, 1, 180],
      [5, 'A4', 0, 3, 1, 130],
      [6, 'A6', 0, 4, 0, 110],
    ]);
    const two = groups[1]?.rows ?? [];
    expect(two.map((row) => [row.player.id, row.wins, row.losses, row.draws, row.points])).toEqual([
      ['B4', 1, 0, 1, 120],
      ['B2', 1, 0, 1, 120],
      ['B1', 1, 1, 0, 100],
      ['B3', 1, 1, 0, 90],
      ['B6', 1, 0, 0, 50],
      ['B5', 0, 2, 0, 50],
    ]);
  });

  it('counts both sides of a double loss and leaves a score without an outcome unresolved', () => {
    const standings = buildGroups(
      {
        ...input([]),
        games: [
          { ...g(1, 'A1', 'A2', 0, 0), result: 'double_loss' },
          { ...g(1, 'A3', 'A4', 0, 0), result: null },
        ],
      },
      phases,
    );
    const rows = standings?.groups[0]?.rows ?? [];
    const record = (id: string) => rows.find((row) => row.player.id === id);
    for (const id of ['A1', 'A2']) {
      expect(record(id)).toMatchObject({ wins: 0, draws: 0, losses: 1 });
    }
    for (const id of ['A3', 'A4']) {
      expect(record(id)).toMatchObject({ wins: 0, draws: 0, losses: 0 });
    }
  });

  it('marks the top N as qualified, provisionally until the shadow round has pairings', () => {
    const groups = buildGroups(input(shadowGames), phases)?.groups ?? [];
    expect(groups[0]?.provisional).toBe(false);
    expect(groups[0]?.rows.filter((row) => row.qualified).map((row) => row.player.id)).toEqual([
      'A1',
      'A2',
      'A3',
      'A5',
    ]);
    expect(groups[1]?.provisional).toBe(true);
    expect(groups[1]?.rows.filter((row) => row.qualified).map((row) => row.player.id)).toEqual([
      'B4',
      'B2',
      'B1',
      'B3',
    ]);
  });

  it('shows each qualifier’s Shadow Round game from their side', () => {
    const rows = buildGroups(input(shadowGames), phases)?.groups[0]?.rows ?? [];
    const shadowOf = (id: string) => rows.find((row) => row.player.id === id)?.shadow;
    expect(shadowOf('A1')).toMatchObject({
      opponent: { id: 'A3' },
      outcome: 'loss',
      points: [37, 100],
    });
    expect(shadowOf('A3')).toMatchObject({
      opponent: { id: 'A1' },
      outcome: 'win',
      points: [100, 37],
    });
    expect(shadowOf('A2')).toMatchObject({
      opponent: { id: 'A5' },
      outcome: null,
      points: [null, null],
    });
    expect(shadowOf('A4')).toBeNull();
  });

  it('follows the shadow round’s pairings over our order when they differ at the cut', () => {
    const rows =
      buildGroups(input([g(4.5, 'A1', 'A3', 37, 100), g(4.5, 'A2', 'A4', 60, 40)]), phases)
        ?.groups[0]?.rows ?? [];
    expect(rows.map((row) => [row.rank, row.player.id, row.qualified])).toEqual([
      [1, 'A1', true],
      [2, 'A2', true],
      [3, 'A3', true],
      [4, 'A4', true],
      [5, 'A5', false],
      [6, 'A6', false],
    ]);
  });

  it('without a group phase counts every whole round and marks no qualifiers', () => {
    const result = buildGroups(input([]), []);
    expect(result).toMatchObject({
      qualifiersPerGroup: null,
      groupRounds: [1, 2, 3, 4, 5],
      shadowRound: null,
    });
    expect(result?.groups[0]?.rows.some((row) => row.qualified)).toBe(false);
    expect(result?.groups[0]?.provisional).toBe(false);
  });
});
