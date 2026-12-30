import { outcomeOf, type EventShadowGame, type TournamentPhase } from '@bcp/shared';
import type { games } from '../db/schema';

/** The event's Shadow Rounds, such as WCW's 4.5 and 6.5. */
export function shadowRoundsOf(event: {
  phases: readonly TournamentPhase[];
  roundLabels: Readonly<Record<string, string>>;
}): Set<number> {
  const rounds = new Set(
    event.phases.flatMap((phase) =>
      phase.rounds.filter((round) => round.shadow).map((round) => round.round),
    ),
  );
  // Events cached before phases were stored can still have BCP's round label.
  for (const [round, label] of Object.entries(event.roundLabels)) {
    if (label.trim().toLowerCase() === 'shadow round') rounds.add(Number(round));
  }
  return rounds;
}

type GameRow = typeof games.$inferSelect;

interface PairedGame {
  a: string;
  b: string | null;
  result: GameRow['result'];
  round: number;
  vpA: number | null;
  vpB: number | null;
  gamePointsA: number | null;
  gamePointsB: number | null;
}

function fromSide(
  game: PairedGame,
  side: 'a' | 'b',
  names: ReadonlyMap<string, string>,
): EventShadowGame {
  const { round, result, vpA, vpB, gamePointsA, gamePointsB } = game;
  const opponentId = side === 'a' ? game.b : game.a;
  const [ownGamePoints, otherGamePoints] =
    side === 'a' ? [gamePointsA, gamePointsB] : [gamePointsB, gamePointsA];
  const points: EventShadowGame['points'] =
    vpA !== null && vpB !== null
      ? side === 'a'
        ? [vpA, vpB]
        : [vpB, vpA]
      : [ownGamePoints, otherGamePoints];
  let outcome = outcomeOf(ownGamePoints, otherGamePoints, opponentId !== null);
  if (opponentId !== null && result !== null) {
    outcome = result === 'draw' ? 'draw' : result === `${side}_win` ? 'win' : 'loss';
  }
  return {
    round,
    outcome,
    opponentName: opponentId === null ? null : (names.get(opponentId) ?? 'Unknown player'),
    points,
  };
}

/** Each player's Shadow Round games from their side, in the order given; `names` by player id. */
export function shadowGamesByPlayer(
  shadowGames: readonly PairedGame[],
  names: ReadonlyMap<string, string>,
): Map<string, EventShadowGame[]> {
  const byPlayer = new Map<string, EventShadowGame[]>();
  const add = (playerId: string, game: EventShadowGame) =>
    byPlayer.set(playerId, [...(byPlayer.get(playerId) ?? []), game]);
  for (const game of shadowGames) {
    if (game.a === game.b) continue;
    add(game.a, fromSide(game, 'a', names));
    if (game.b !== null) add(game.b, fromSide(game, 'b', names));
  }
  return byPlayer;
}
