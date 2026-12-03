import type { GameView, MatchupView, PlayerRef, RoundView } from '@bcp/shared';
import { describe, expect, it } from 'vitest';
import { filterRound } from './round-filter';

const ref = (id: string, faction: string, detachments: string[] = []): PlayerRef => ({
  id,
  name: id,
  faction,
  factionGuessed: false,
  teamId: null,
  disposition: 'Take and Hold',
  detachments,
});
const game = (a: PlayerRef, b: PlayerRef): GameView => ({
  id: `${a.id}-${b.id}`,
  tableNo: 1,
  playerA: a,
  playerB: b,
  gamePointsA: null,
  gamePointsB: null,
  vpA: null,
  vpB: null,
  firstTurn: null,
  result: null,
});
const matchup = (id: string, teamA: string, teamB: string, games: GameView[]): MatchupView => ({
  id,
  tableNo: 1,
  teamA: { id: teamA, name: teamA },
  teamB: { id: teamB, name: teamB },
  pointsA: null,
  pointsB: null,
  outcomeA: null,
  games,
});
const round: RoundView = {
  round: 1,
  bracket: false,
  matchups: [
    matchup('m1', 'Golden Axe', 'Angry Kittens', [
      game(ref('Jakub Klinsky', 'Orks'), ref('Tadeas', 'Necrons', ['Awakened Dynasty'])),
      game(ref('Vrinki', 'Death Guard'), ref('Maxine', "T'au Empire")),
    ]),
    matchup('m2', 'Moravian Eagles', 'Grail Knights', [
      game(ref('Pavel', 'Blood Angels'), ref('Ondra', 'Orks')),
    ]),
  ],
  games: [game(ref('Solo', 'Aeldari'), ref('Duo', 'Drukhari'))],
};
const ids = (r: RoundView) => ({
  matchups: r.matchups.map((m) => [m.id, m.games.map((g) => g.id)]),
  games: r.games.map((g) => g.id),
});

describe('filterRound', () => {
  it('keeps everything for an empty filter', () => {
    expect(filterRound(round, '  ').primary).toBe(round);
  });

  it('keeps the games whose players, armies or detachments match, in every word', () => {
    expect(ids(filterRound(round, 'orks').primary)).toEqual({
      matchups: [
        ['m1', ['Jakub Klinsky-Tadeas']],
        ['m2', ['Pavel-Ondra']],
      ],
      games: [],
    });
    expect(ids(filterRound(round, 'awakened orks').primary)).toEqual({
      matchups: [['m1', ['Jakub Klinsky-Tadeas']]],
      games: [],
    });
    expect(ids(filterRound(round, 'drukhari').primary)).toEqual({
      matchups: [],
      games: ['Solo-Duo'],
    });
  });

  it('keeps a whole matchup when a team name matches', () => {
    expect(ids(filterRound(round, 'golden').primary)).toEqual({
      matchups: [['m1', ['Jakub Klinsky-Tadeas', 'Vrinki-Maxine']]],
      games: [],
    });
  });

  it('separates name prefixes from fragments inside names, armies, and detachments', () => {
    const ron = game(ref('Ron Harper', 'Orks'), ref('Opponent', 'Drukhari'));
    const unrelated = game(
      ref('Jeremy Cronin', 'Necrons'),
      ref('Other Opponent', 'Black Templars', ['Ironstorm Spearhead']),
    );
    const pairings = { ...round, matchups: [], games: [unrelated, ron] };

    const result = filterRound(pairings, 'RON');
    expect(result.primary.games).toEqual([ron]);
    expect(result.related?.games).toEqual([unrelated]);
    expect(filterRound(pairings, 'ironstorm').primary.games).toEqual([unrelated]);
    expect(filterRound(pairings, 'jer cr').primary.games).toEqual([unrelated]);
  });

  it('ranks exact names, exact name words, and name prefixes above army and list matches', () => {
    const listMatch = game(ref('Other', 'Orks', ['Ron Guard']), ref('One', 'Drukhari'));
    const prefix = game(ref('Ronald', 'Orks'), ref('Two', 'Drukhari'));
    const word = game(ref('Ron Harper', 'Orks'), ref('Three', 'Drukhari'));
    const exact = game(ref('Ron', 'Orks'), ref('Four', 'Drukhari'));
    const pairings = {
      ...round,
      matchups: [
        matchup('list', 'Side A', 'Side B', [listMatch]),
        matchup('names', 'Side C', 'Side D', [prefix, exact]),
      ],
      games: [listMatch, prefix, word, exact],
    };

    expect(ids(filterRound(pairings, 'ron').primary)).toEqual({
      matchups: [
        ['names', [exact.id, prefix.id]],
        ['list', [listMatch.id]],
      ],
      games: [exact.id, word.id, prefix.id, listMatch.id],
    });
    expect(filterRound(pairings, 'ron orks').primary.games).toEqual([
      word,
      exact,
      prefix,
      listMatch,
    ]);
  });
});
