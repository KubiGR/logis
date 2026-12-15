import {
  byId,
  gameOutcome,
  gameViewOf,
  playerRefOf,
  type GameRow,
  type LiveResponse,
} from '@bcp/shared';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import type { Db } from './db/client';
import { games, players } from './db/schema';
import { loadEventAnalysis } from './repo/analysis';
import type { EventRow } from './repo/events';

const RECENT_LIMIT = 10;

/** One side's score: VP when the game has both, else game points. */
function scoreOf(game: GameRow, side: 'a' | 'b'): [number | null, number | null] {
  const [a, b] =
    game.vpA !== null && game.vpB !== null
      ? [game.vpA, game.vpB]
      : [game.gamePointsA, game.gamePointsB];
  return side === 'a' ? [a, b] : [b, a];
}

/**
 * A running event's title race (unbeaten players and their current-round game) and its latest
 * results, or null before any game is stored. The caller rejects ended events.
 */
export async function getEventLive(
  db: Db,
  { id: eventId, phases }: Pick<EventRow, 'id' | 'phases'>,
): Promise<LiveResponse | null> {
  const [analysis, records, reported] = await Promise.all([
    loadEventAnalysis(db, eventId),
    db
      .select({
        id: players.id,
        wins: players.wins,
        losses: players.losses,
        draws: players.draws,
        dropped: players.dropped,
      })
      .from(players)
      .where(eq(players.eventId, eventId)),
    db
      .select({ id: games.id, reportedAt: games.reportedAt })
      .from(games)
      .where(and(eq(games.eventId, eventId), isNotNull(games.reportedAt)))
      .orderBy(desc(games.reportedAt), desc(games.round), games.tableNo, games.id)
      .limit(RECENT_LIMIT),
  ]);
  if (analysis.games.length === 0) return null;

  const playerMap = byId(analysis.players);
  const gameMap = byId(analysis.games);
  const round = Math.max(...analysis.games.map((game) => game.round));
  const currentGames = analysis.games.filter((game) => game.round === round);

  const shadowRounds = new Set(
    phases.flatMap((phase) =>
      phase.rounds.filter((round) => round.shadow).map((round) => round.round),
    ),
  );
  const shadowGames = analysis.games.filter((game) => shadowRounds.has(game.round));
  const latestShadowRound = Math.max(...shadowGames.map((game) => game.round));
  const shadowPlayers = new Set(
    shadowGames
      .filter((game) => game.round === latestShadowRound)
      .flatMap((game) => [game.playerAId, game.playerBId]),
  );

  // BCP's overall record can omit Shadow Round results.
  const shadowLosers = new Set<string>();
  for (const game of shadowGames) {
    if (game.result === null) continue;
    if (gameOutcome(game.result, 'a') === 'loss') shadowLosers.add(game.playerAId);
    if (game.playerBId !== null && gameOutcome(game.result, 'b') === 'loss') {
      shadowLosers.add(game.playerBId);
    }
  }

  const titleRace = records
    .filter(
      (record) =>
        record.losses === 0 &&
        !record.dropped &&
        !shadowLosers.has(record.id) &&
        (shadowGames.length === 0 || shadowPlayers.has(record.id)),
    )
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        b.draws - a.draws ||
        playerRefOf(playerMap, a.id).name.localeCompare(playerRefOf(playerMap, b.id).name),
    )
    .map((record) => {
      const game = currentGames.find(
        (row) => row.playerAId === record.id || row.playerBId === record.id,
      );
      const side = game?.playerAId === record.id ? 'a' : 'b';
      const opponentId = side === 'a' ? game?.playerBId : game?.playerAId;
      return {
        player: playerRefOf(playerMap, record.id),
        wins: record.wins,
        draws: record.draws,
        game: game
          ? {
              opponent: opponentId ? playerRefOf(playerMap, opponentId) : null,
              points: scoreOf(game, side),
              tableNo: game.tableNo,
              // A bye has nothing left to play.
              done: game.result !== null || game.playerBId === null,
            }
          : null,
      };
    });

  const recent = reported.flatMap(({ id, reportedAt }) => {
    const game = gameMap.get(id);
    return game && reportedAt
      ? [
          {
            game: gameViewOf(playerMap, game),
            round: game.round,
            reportedAt: reportedAt.toISOString(),
          },
        ]
      : [];
  });

  return { round, titleRace, recent };
}
