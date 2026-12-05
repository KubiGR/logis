import type { GameView, PlayerRef, RoundView } from '@bcp/shared';

const normalise = (value: string) => value.toLowerCase().trim().replace(/\s+/g, ' ');
const listDetails = (player: PlayerRef | null) =>
  player ? [player.faction, player.disposition, ...player.detachments].join(' ') : '';
const escapePattern = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordCharacters = '\\p{L}\\p{M}\\p{N}';

interface Rank {
  substringWords: number;
  exactName: number;
  exactNameWords: number;
  namePrefixes: number;
  exactListWords: number;
}

const byRelevance = (a: Rank, b: Rank) =>
  a.substringWords - b.substringWords ||
  b.exactName - a.exactName ||
  b.exactNameWords - a.exactNameWords ||
  b.namePrefixes - a.namePrefixes ||
  b.exactListWords - a.exactListWords;

/** Separate word-start matches from games that need a substring match for any term. */
export function filterRound(round: RoundView, query: string) {
  const name = normalise(query);
  if (!name) return { primary: round, related: null };

  const terms = name.split(' ').map((word) => {
    const start = '(?:^|[^' + wordCharacters + '])' + escapePattern(word);
    return {
      word,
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
          substringWords: 0,
          exactName: Number(names.includes(name)),
          exactNameWords: 0,
          namePrefixes: 0,
          exactListWords: 0,
        };

        for (const { word, prefix, exact } of terms) {
          if (prefix.test(nameText)) {
            rank.namePrefixes++;
            if (exact.test(nameText)) rank.exactNameWords++;
          } else if (prefix.test(lists)) {
            if (exact.test(lists)) rank.exactListWords++;
          } else if (nameText.includes(word) || lists.includes(word)) {
            rank.substringWords++;
          } else {
            return [];
          }
        }
        return [{ game, rank }];
      })
      .sort((a, b) => byRelevance(a.rank, b.rank));
  }

  const matchups = round.matchups.map((matchup) => ({
    matchup,
    ranked: rankGames(matchup.games, [matchup.teamA.name, matchup.teamB?.name ?? '']),
  }));
  const games = rankGames(round.games);

  function results(related: boolean): RoundView {
    const belongs = ({ rank }: { rank: Rank }) => rank.substringWords > 0 === related;
    return {
      ...round,
      matchups: matchups
        .flatMap(({ matchup, ranked }) => {
          const matching = ranked.filter(belongs);
          const best = matching[0];
          return best
            ? [
                {
                  matchup: { ...matchup, games: matching.map(({ game }) => game) },
                  rank: best.rank,
                },
              ]
            : [];
        })
        .sort((a, b) => byRelevance(a.rank, b.rank))
        .map(({ matchup }) => matchup),
      games: games.filter(belongs).map(({ game }) => game),
    };
  }

  return { primary: results(false), related: results(true) };
}

/** A round's games where either player is in `group` (null: every game); emptied matchups go. */
export function filterRoundByGroup(round: RoundView, group: number | null): RoundView {
  if (group === null) return round;
  const inGroup = (game: GameView) => game.playerA.group === group || game.playerB?.group === group;
  return {
    ...round,
    matchups: round.matchups
      .map((matchup) => ({ ...matchup, games: matchup.games.filter(inGroup) }))
      .filter((matchup) => matchup.games.length > 0),
    games: round.games.filter(inGroup),
  };
}
