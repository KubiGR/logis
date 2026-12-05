import type { TournamentPhase } from '../domain';
import type { EventAnalysisInput, GameRow, PlayerRow } from './inputs';
import { byId, outcomeOf, playerRefOf, roundsOf, tally } from './rounds';
import type { GroupRow, GroupsResponse, Outcome, ShadowResult } from './schemas';

type Side = 'a' | 'b';

/** One side's outcome: BCP's result when it has one, else from the points (a bye is a win). */
function outcomeFor(game: GameRow, side: Side): Outcome | null {
  if (game.playerBId === null) return 'bye';
  if (game.result === 'draw') return 'draw';
  if (game.result !== null) return (game.result === 'a_win') === (side === 'a') ? 'win' : 'loss';
  const [own, other] =
    side === 'a' ? [game.gamePointsA, game.gamePointsB] : [game.gamePointsB, game.gamePointsA];
  return outcomeOf(own, other, true);
}

/** One side's score: VP when the game has both, else game points; the player's first. */
function scoreFor(game: GameRow, side: Side): [number | null, number | null] {
  const [a, b] =
    game.vpA !== null && game.vpB !== null
      ? [game.vpA, game.vpB]
      : [game.gamePointsA, game.gamePointsB];
  return side === 'a' ? [a, b] : [b, a];
}

/** One side's game points; VP when BCP served no game points for the game. */
const pointsFor = (game: GameRow, side: Side): number | null =>
  side === 'a' ? (game.gamePointsA ?? game.vpA) : (game.gamePointsB ?? game.vpB);

const sideOf = (game: GameRow, playerId: string): Side | null =>
  game.playerAId === playerId ? 'a' : game.playerBId === playerId ? 'b' : null;

/**
 * Each group's standings over the group phase (its rounds without the shadow round): wins, then
 * draws, then game points, then name. The top `qualifiersPerGroup` qualify; once the shadow round
 * has pairings for a group, its players are the qualifiers (BCP settles ties at the cut) and come
 * first. Without a group phase, every whole round counts and nobody is marked. Null without groups.
 */
export function buildGroups(
  { players, games }: EventAnalysisInput,
  phases: TournamentPhase[],
): GroupsResponse | null {
  const byGroup = new Map<number, PlayerRow[]>();
  for (const player of players) {
    if (typeof player.group !== 'number') continue;
    byGroup.set(player.group, [...(byGroup.get(player.group) ?? []), player]);
  }
  if (byGroup.size === 0) return null;

  const phase = phases.find((candidate) => candidate.type === 'group_phase') ?? null;
  const groupRounds = phase
    ? phase.rounds.filter((r) => !r.shadow).map((r) => r.round)
    : roundsOf(games).filter(Number.isInteger);
  const shadowRound = phase?.rounds.find((r) => r.shadow)?.round ?? null;
  const qualifiersPerGroup = phase?.qualifiersPerGroup ?? null;

  const playerMap = byId(players);
  const inGroupRounds = new Set(groupRounds);
  const groupGames = games.filter((game) => inGroupRounds.has(game.round));
  const shadowGames = games.filter((game) => game.round === shadowRound);

  const groups = [...byGroup.entries()]
    .sort(([a], [b]) => a - b)
    .map(([group, members]) => {
      const rows = members.map((player) => {
        const totals = tally(
          groupGames.flatMap((game) => {
            const side = sideOf(game, player.id);
            if (!side) return [];
            return [
              {
                outcome: outcomeFor(game, side),
                points: pointsFor(game, side),
              },
            ];
          }),
        );
        let shadow: ShadowResult | null = null;
        for (const shadowGame of shadowGames) {
          const side = sideOf(shadowGame, player.id);
          if (!side) continue;
          const opponentId = side === 'a' ? shadowGame.playerBId : shadowGame.playerAId;
          shadow = {
            opponent: opponentId === null ? null : playerRefOf(playerMap, opponentId),
            outcome: outcomeFor(shadowGame, side),
            points: scoreFor(shadowGame, side),
          };
          break;
        }
        return { player: playerRefOf(playerMap, player.id), ...totals, shadow };
      });

      const paired = rows.some((row) => row.shadow !== null);
      rows.sort(
        (a, b) =>
          (paired ? Number(b.shadow !== null) - Number(a.shadow !== null) : 0) ||
          b.wins - a.wins ||
          b.draws - a.draws ||
          b.points - a.points ||
          a.player.name.localeCompare(b.player.name),
      );
      return {
        group,
        provisional: qualifiersPerGroup !== null && !paired,
        rows: rows.map((row, index): GroupRow => ({
          ...row,
          rank: index + 1,
          qualified:
            qualifiersPerGroup !== null &&
            (paired ? row.shadow !== null : index < qualifiersPerGroup),
        })),
      };
    });

  return { qualifiersPerGroup, groupRounds, shadowRound, groups };
}
