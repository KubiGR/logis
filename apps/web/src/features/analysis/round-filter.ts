import type { GameView, PlayerRef, RoundView } from '@bcp/shared';

const normalise = (value: string) => value.toLowerCase().trim().replace(/\s+/g, ' ');
const listDetails = (player: PlayerRef | null) =>
  player ? [player.faction, player.disposition, ...player.detachments].join(' ') : '';
const escapePattern = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordCharacters = '\\p{L}\\p{M}\\p{N}';

interface Rank {
  exactName: number;
  exactNameWords: number;
  namePrefixes: number;
  exactListWords: number;
}

const byRelevance = (a: Rank, b: Rank) =>
  b.exactName - a.exactName ||
  b.exactNameWords - a.exactNameWords ||
  b.namePrefixes - a.namePrefixes ||
  b.exactListWords - a.exactListWords;

/** Match all query terms at word starts and keep the original round order for tied results. */
export function filterRound(round: RoundView, query: string): RoundView {
  const name = normalise(query);
  if (!name) return round;

  const terms = name.split(' ').map((word) => {
    const start = '(?:^|[^' + wordCharacters + '])' + escapePattern(word);
    return {
      prefix: new RegExp(start, 'u'),
      exact: new RegExp(start + '(?![' + wordCharacters + '])', 'u'),
    };
  });

  function rankGames(games: GameView[], teamNames: string[] = []) {
    return games
      .flatMap((game) => {
        const { playerA, playerB } = game;
        const names = [playerA.name, playerB?.name ?? '', ...teamNames].map(normalise);
        const nameText = names.join(' ');
        const lists = normalise(listDetails(playerA) + ' ' + listDetails(playerB));
        const rank = {
          exactName: Number(names.includes(name)),
          exactNameWords: 0,
          namePrefixes: 0,
          exactListWords: 0,
        };

        for (const { prefix, exact } of terms) {
          if (prefix.test(nameText)) {
            rank.namePrefixes++;
            if (exact.test(nameText)) rank.exactNameWords++;
          } else if (prefix.test(lists)) {
            if (exact.test(lists)) rank.exactListWords++;
          } else {
            return [];
          }
        }
        return [{ game, rank }];
      })
      .sort((a, b) => byRelevance(a.rank, b.rank));
  }

  return {
    ...round,
    matchups: round.matchups
      .flatMap((matchup) => {
        const ranked = rankGames(matchup.games, [matchup.teamA.name, matchup.teamB?.name ?? '']);
        const best = ranked[0];
        return best
          ? [{ matchup: { ...matchup, games: ranked.map(({ game }) => game) }, rank: best.rank }]
          : [];
      })
      .sort((a, b) => byRelevance(a.rank, b.rank))
      .map(({ matchup }) => matchup),
    games: rankGames(round.games).map(({ game }) => game),
  };
}
