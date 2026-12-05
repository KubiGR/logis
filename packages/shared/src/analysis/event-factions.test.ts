import { describe, expect, it } from 'vitest';
import { computeEventFactions, type EventFactionPlayer } from './event-factions';
import type { MatchupGame, MatchupSide } from './matchups';

const side = (id: string, faction: string | null): MatchupSide => ({
  playerId: id,
  name: `Player ${id}`,
  faction,
  factionGuessed: false,
  disposition: null,
  detachments: [],
  teamName: null,
});
let n = 0;
const game = (
  a: MatchupSide,
  b: MatchupSide | null,
  result: MatchupGame['result'],
): MatchupGame => ({
  id: `G${(n += 1)}`,
  eventId: 'E1',
  eventName: 'Event',
  eventStartDate: '2026-01-01T00:00:00.000Z',
  round: 1,
  tableNo: n,
  a,
  b,
  pointsA: null,
  pointsB: null,
  result,
});
const player = (
  faction: string | null,
  record: [wins: number, losses: number, draws: number],
  extra: Partial<EventFactionPlayer> = {},
): EventFactionPlayer => ({
  faction,
  parentFaction: null,
  wins: record[0],
  losses: record[1],
  draws: record[2],
  dropped: false,
  ...extra,
});
const repeat = <T>(times: number, make: () => T): T[] => Array.from({ length: times }, make);

const orks = side('o', 'Orks');
const necrons = side('n', 'Necrons');

describe('computeEventFactions', () => {
  it('counts wins over games against other factions, draws as half, mirrors left out', () => {
    const games = [
      ...repeat(6, () => game(orks, necrons, 'a_win')),
      ...repeat(2, () => game(necrons, orks, 'a_win')),
      ...repeat(2, () => game(orks, necrons, 'draw')),
      // Mirrors, byes and unknown results count for nothing.
      ...repeat(5, () => game(orks, side('o2', 'Orks'), 'a_win')),
      game(orks, null, 'a_win'),
      game(orks, necrons, null),
    ];
    const rows = computeEventFactions(
      [player('Orks', [1, 0, 0]), player('Necrons', [0, 1, 0])],
      games,
    );
    const ork = rows.find((row) => row.faction === 'Orks');
    const necron = rows.find((row) => row.faction === 'Necrons');
    expect(ork).toMatchObject({ players: 1, games: 10, winRate: 0.7 });
    expect(necron).toMatchObject({ games: 10, winRate: 0.3 });
  });

  it('shows no win rate under 10 games', () => {
    const games = repeat(9, () => game(orks, necrons, 'a_win'));
    const rows = computeEventFactions([player('Orks', [9, 0, 0])], games);
    expect(rows.find((row) => row.faction === 'Orks')).toMatchObject({ games: 9, winRate: null });
  });

  it('counts unbeaten (X-0) and one-loss (X-1) players, drawers and dropped players in neither', () => {
    const rows = computeEventFactions(
      [
        player('Orks', [3, 0, 0]),
        player('Orks', [2, 0, 0]),
        player('Orks', [2, 1, 0]),
        player('Orks', [2, 0, 1]), // a draw: neither
        player('Orks', [1, 1, 1]), // a draw: neither
        player('Orks', [3, 0, 0], { dropped: true }),
        player('Orks', [2, 1, 0], { dropped: true }),
        player('Orks', [0, 0, 0]), // no game yet: not X-0
        player('Orks', [1, 2, 0]),
      ],
      [],
    );
    expect(rows).toEqual([
      {
        faction: 'Orks',
        parentFaction: null,
        players: 9,
        games: 0,
        winRate: null,
        xZero: 2,
        xOne: 1,
      },
    ]);
  });

  it('leaves out players without a faction, takes the parent faction, and lists the largest first', () => {
    const rows = computeEventFactions(
      [
        player(null, [1, 0, 0]),
        player('Xenos', [1, 0, 0]),
        player('Orks', [1, 0, 0]),
        player('Blood Angels', [1, 0, 0], { parentFaction: 'Space Marines' }),
        player('Blood Angels', [0, 1, 0], { parentFaction: 'Space Marines' }),
      ],
      [],
    );
    expect(rows.map((row) => [row.faction, row.parentFaction, row.players])).toEqual([
      ['Blood Angels', 'Space Marines', 2],
      ['Orks', null, 1],
    ]);
  });
});
