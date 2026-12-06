import {
  knownDisposition,
  opponentStrengths,
  outcomeOf,
  type EventCounts,
  type EventPlayer,
  type EventRecord,
  type EventShadowGame,
  type Player,
  type Team,
} from '@bcp/shared';
import { and, count, eq, isNotNull, notInArray, sql } from 'drizzle-orm';
import type { Fetched } from '../bcp/source';
import type { Db } from '../db/client';
import { armyRules } from './detachment-links';
import { armyLists, events, games, players, teams, wh40kElo } from '../db/schema';
import { isRetryableFailure, latestQueueRowsByPlayer, type LatestQueueRow } from './fetch-queue';
import { findPlayersMissingLists, storedCurrentList } from './lists';
import { excludedColumns } from './upsert';

/** Grouped events (WCW): whether any of the event's players has a group. */
export async function eventHasGroups(db: Db, eventId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: players.id })
    .from(players)
    .where(and(eq(players.eventId, eventId), isNotNull(players.groupId)))
    .limit(1);
  return row !== undefined;
}

export async function upsertTeams(db: Db, list: Fetched<Team>[]): Promise<void> {
  if (list.length === 0) return;
  await db
    .insert(teams)
    .values(
      list.map((team) => ({
        id: team.bcpId,
        eventId: team.eventBcpId,
        name: team.name,
        placing: team.placing,
        wins: team.wins,
        losses: team.losses,
        draws: team.draws,
        roundPoints: team.roundPoints,
        raw: team.raw,
      })),
    )
    .onConflictDoUpdate({ target: teams.id, set: excludedColumns(teams, ['id', 'createdAt']) });
}

export async function upsertPlayers(db: Db, list: Fetched<Player>[]): Promise<void> {
  if (list.length === 0) return;
  await db
    .insert(players)
    .values(
      list.map((player) => ({
        id: player.bcpId,
        eventId: player.eventBcpId,
        teamId: player.teamBcpId,
        name: player.name,
        bcpUserId: player.bcpUserId,
        faction: player.faction,
        parentFaction: player.parentFaction,
        placing: player.placing,
        wins: player.wins,
        losses: player.losses,
        draws: player.draws,
        dropped: player.dropped,
        listId: player.listBcpId,
        disposition: player.disposition,
        groupId: player.group,
        region: player.region,
        pod: player.pod,
        countryCode: player.countryCode,
        raw: player.raw,
      })),
    )
    .onConflictDoUpdate({ target: players.id, set: excludedColumns(players, ['id', 'createdAt']) });
}

/**
 * Makes an event's stored teams match BCP's active list: upserts it, then deletes the event's
 * teams it no longer contains. An empty list deletes nothing (BCP may have hiccuped).
 */
export async function replaceEventTeams(
  db: Db,
  eventId: string,
  list: Fetched<Team>[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await upsertTeams(tx, list);
    if (list.length === 0) return;
    const keep = list.map((team) => team.bcpId);
    await tx.delete(teams).where(and(eq(teams.eventId, eventId), notInArray(teams.id, keep)));
  });
}

/**
 * Like replaceEventTeams, for players. Deleting a player also deletes its stored army list.
 */
export async function replaceEventPlayers(
  db: Db,
  eventId: string,
  list: Fetched<Player>[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await upsertPlayers(tx, list);
    if (list.length === 0) return;
    const keep = list.map((player) => player.bcpId);
    await tx.delete(players).where(and(eq(players.eventId, eventId), notInArray(players.id, keep)));
  });
}

/** A stored current list wins; otherwise the player's newest queue request; otherwise BCP's list id. */
export function listStateOf(
  bcpListId: string | null,
  storedListId: string | null,
  queued: LatestQueueRow | undefined,
): Pick<EventPlayer, 'listStatus' | 'listError' | 'listErrorCode'> {
  const none = { listError: null, listErrorCode: null };
  if (storedListId !== null) return { listStatus: 'fetched', ...none };
  if (queued?.status === 'queued' || queued?.status === 'fetching') {
    return { listStatus: queued.status, ...none };
  }
  if (queued?.status === 'failed') {
    return { listStatus: 'failed', listError: queued.error, listErrorCode: queued.errorCode };
  }
  return { listStatus: bcpListId === null ? 'none' : 'available', ...none };
}

/** The joined team's W-L-D, read back with `teamRecordOf`. */
export const teamRecordColumns = {
  teamWins: teams.wins,
  teamLosses: teams.losses,
  teamDraws: teams.draws,
};

/** The player's team record; null when the player has no stored team. */
export function teamRecordOf(row: {
  teamWins: number | null;
  teamLosses: number | null;
  teamDraws: number | null;
}): EventPlayer['teamRecord'] {
  const { teamWins: wins, teamLosses: losses, teamDraws: draws } = row;
  return wins === null || losses === null || draws === null ? null : { wins, losses, draws };
}

const gamesPlayed = ({ wins, losses, draws }: EventRecord) => wins + losses + draws;

/** An event's players, best placing first (unplaced last, by name), with team and list state. */
export async function listEventPlayers(db: Db, eventId: string): Promise<EventPlayer[]> {
  const rules = await armyRules(db);
  const [rows, queue, paired, [event]] = await Promise.all([
    db
      .select({
        player: players,
        teamName: teams.name,
        teamPlacing: teams.placing,
        ...teamRecordColumns,
        storedListId: armyLists.listId,
        parsedArmy: armyLists.parsedArmy,
        detachments: armyLists.detachments,
        parsedDisposition: armyLists.parsedDisposition,
        elo: wh40kElo.elo,
      })
      .from(players)
      .leftJoin(teams, eq(teams.id, players.teamId))
      // Only the player's current BCP list counts: one BCP replaced since is "available" again.
      .leftJoin(armyLists, storedCurrentList)
      .leftJoin(wh40kElo, eq(wh40kElo.userId, players.bcpUserId))
      .where(eq(players.eventId, eventId))
      .orderBy(sql`${players.placing} asc nulls last`, players.name),
    latestQueueRowsByPlayer(db, eventId),
    db
      .select({
        a: games.playerAId,
        b: games.playerBId,
        result: games.result,
        round: games.round,
        vpA: games.vpA,
        vpB: games.vpB,
        gamePointsA: games.gamePointsA,
        gamePointsB: games.gamePointsB,
      })
      .from(games)
      .where(eq(games.eventId, eventId))
      .orderBy(games.round),
    db
      .select({ phases: events.phases, roundLabels: events.roundLabels })
      .from(events)
      .where(eq(events.id, eventId)),
  ]);
  const shadowRounds = new Set(
    event?.phases.flatMap((phase) =>
      phase.rounds.filter((round) => round.shadow).map((round) => round.round),
    ),
  );
  // Events cached before phases were stored can still have BCP's round label.
  for (const [round, label] of Object.entries(event?.roundLabels ?? {})) {
    if (label.trim().toLowerCase() === 'shadow round') shadowRounds.add(Number(round));
  }
  const names = new Map(rows.map(({ player }) => [player.id, player.name]));
  const shadowGamesByPlayer = new Map<string, EventShadowGame[]>();
  const addShadowGame = (game: (typeof paired)[number], playerId: string, side: 'a' | 'b') => {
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
    const shadowGame: EventShadowGame = {
      round,
      outcome,
      opponentName: opponentId === null ? null : (names.get(opponentId) ?? 'Unknown player'),
      points,
    };
    shadowGamesByPlayer.set(playerId, [...(shadowGamesByPlayer.get(playerId) ?? []), shadowGame]);
  };
  const regularGames: typeof paired = [];
  const pairingRecords = new Map<string, EventRecord>();
  const countResult = (playerId: string, outcome: keyof EventRecord) => {
    const record = pairingRecords.get(playerId) ?? { wins: 0, losses: 0, draws: 0 };
    record[outcome] += 1;
    pairingRecords.set(playerId, record);
  };
  for (const game of paired) {
    const { a, b, result, round } = game;
    if (a === b) continue;
    if (shadowRounds.has(round)) {
      addShadowGame(game, a, 'a');
      if (b !== null) addShadowGame(game, b, 'b');
      continue;
    }
    regularGames.push(game);
    if (result === null) continue;
    countResult(a, result === 'draw' ? 'draws' : result === 'a_win' ? 'wins' : 'losses');
    if (b !== null) {
      countResult(b, result === 'draw' ? 'draws' : result === 'b_win' ? 'wins' : 'losses');
    }
  }
  // Keep the roster on ties. The pairings cache can cover fewer rounds than the roster.
  const records = new Map(
    rows.map(({ player }) => {
      const pairedRecord = pairingRecords.get(player.id);
      return [
        player.id,
        pairedRecord && gamesPlayed(pairedRecord) > gamesPlayed(player) ? pairedRecord : player,
      ] as const;
    }),
  );
  // Opponent strength uses the same rounds that count toward the event record.
  const strengths = opponentStrengths(
    regularGames,
    records,
    new Map(rows.flatMap((row) => (row.elo === null ? [] : [[row.player.id, row.elo] as const]))),
  );
  return rows.map((row) => {
    const strength = strengths.get(row.player.id);
    const { player, teamName, teamPlacing, storedListId } = row;
    const { wins, losses, draws } = records.get(player.id) ?? player;
    const shadowGames = shadowGamesByPlayer.get(player.id);
    return {
      bcpId: player.id,
      name: player.name,
      bcpUserId: player.bcpUserId,
      teamName,
      teamId: player.teamId,
      teamPlacing,
      teamRecord: teamRecordOf(row),
      ...rules.army(player.faction, row.parsedArmy, row.detachments ?? []),
      parentFaction: player.parentFaction,
      placing: player.placing,
      wins,
      losses,
      draws,
      dropped: player.dropped,
      disposition: player.disposition ?? knownDisposition(row.parsedDisposition),
      detachments: row.detachments ?? [],
      group: player.groupId,
      region: player.region,
      pod: player.pod,
      countryCode: player.countryCode,
      ...listStateOf(player.listId, storedListId, queue.get(player.id)),
      ...(shadowGames && { shadowGames }),
      ...(strength && {
        opponents: {
          ...strength,
          elo: strength.elo === null ? null : Math.round(strength.elo),
        },
      }),
    };
  });
}

export async function countEventParticipants(db: Db, eventId: string): Promise<EventCounts> {
  const ofEvent = eq(players.eventId, eventId);
  const [playerCount, teamCount, listsAvailable, lists, queue, missing] = await Promise.all([
    db.$count(players, ofEvent),
    db.$count(teams, eq(teams.eventId, eventId)),
    db.$count(players, and(ofEvent, isNotNull(players.listId))),
    db
      .select({ fetched: count(armyLists.playerId) })
      .from(players)
      .leftJoin(armyLists, storedCurrentList)
      .where(ofEvent),
    latestQueueRowsByPlayer(db, eventId),
    findPlayersMissingLists(db, eventId),
  ]);
  const missingPlayers = new Set(missing.map((m) => m.playerId));
  return {
    players: playerCount,
    teams: teamCount,
    listsAvailable,
    listsFetched: lists[0]?.fetched ?? 0,
    listsMissing: missingPlayers.size,
    listsQueued: [...queue.values()].filter(
      (row) => row.status === 'queued' || row.status === 'fetching',
    ).length,
    // "No list on BCP" is final, so it isn't counted: nothing can be retried about it.
    listsFailed: [...queue.entries()].filter(
      ([playerId, row]) => isRetryableFailure(row) && missingPlayers.has(playerId),
    ).length,
  };
}
