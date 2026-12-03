import type { Game } from '@bcp/shared';
import type { Fetched, TournamentSource } from '../bcp/source';
import type { Db } from '../db/client';
import { NotFoundError } from '../errors';
import type { Logger } from '../logger';
import { replaceRoundPairings } from '../repo/pairings';

export interface RoundPairingsOutcome {
  matchups: number;
  games: number;
  /** Where the games came from; 'none' when neither endpoint had any. */
  gamesFrom: 'pairings' | 'event' | 'none';
}

function reconcileGame(
  scorecard: Fetched<Game> | undefined,
  eventGame: Fetched<Game>,
): Fetched<Game> {
  if (
    scorecard?.playerABcpId !== eventGame.playerABcpId ||
    scorecard.playerBBcpId !== eventGame.playerBBcpId
  ) {
    return eventGame;
  }
  return {
    ...scorecard,
    tableNo: eventGame.tableNo ?? scorecard.tableNo,
    teamMatchupBcpId: eventGame.teamMatchupBcpId ?? scorecard.teamMatchupBcpId,
    gamePointsA: eventGame.gamePointsA ?? scorecard.gamePointsA,
    gamePointsB: eventGame.gamePointsB ?? scorecard.gamePointsB,
    result: eventGame.result ?? scorecard.result,
  };
}

/** The event feed can have scored games missing even from a populated paginated feed. */
export async function syncRoundPairings(
  deps: { db: Db; source: TournamentSource; logger: Logger },
  event: { id: string; isTeamEvent: boolean },
  round: number,
): Promise<RoundPairingsOutcome> {
  const { db, source, logger } = deps;
  const teamMatchups = event.isTeamEvent ? await source.getTeamMatchups(event.id, round) : [];
  const detailedGames = await source.getGames(event.id, round);
  const eventGames = await source.getEventGames(event.id, round).catch((error: unknown) => {
    if (error instanceof NotFoundError) return [];
    throw error;
  });
  const byId = new Map(detailedGames.map((game) => [game.bcpId, game]));
  for (const game of eventGames) {
    byId.set(game.bcpId, reconcileGame(byId.get(game.bcpId), game));
  }
  const games = [...byId.values()];
  const gamesFrom = detailedGames.length > 0 ? 'pairings' : games.length > 0 ? 'event' : 'none';
  if (teamMatchups.length > 0 && games.length === 0) {
    logger.warn(
      { eventId: event.id, round },
      `BCP returned no individual games for round ${round}; team matchups stored only`,
    );
  }
  await replaceRoundPairings(db, event.id, round, { teamMatchups, games });
  return { matchups: teamMatchups.length, games: games.length, gamesFrom };
}
