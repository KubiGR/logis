import { gameOutcome, type GameResult } from '@bcp/shared';
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { events, games, players, teamMatchups, teams } from '../db/schema';

/** The event as the service API hands it to other apps; Yafka's `parseBcpImport` reads it. */
export interface EventSnapshot {
  event: {
    bcpId: string;
    name: string;
    startDate: string;
    endDate: string | null;
    city: string | null;
    country: string | null;
    ended: boolean;
  };
  players: SnapshotPlayer[];
  teams: SnapshotTeam[];
  games: SnapshotGame[];
  /** Team pairings; `playerAId`/`playerBId` are team ids (the name keeps the format Yafka reads). */
  teamGames: SnapshotTeamGame[];
}

interface WinLoss {
  wins: number;
  draws: number;
  losses: number;
}

export interface SnapshotPlayer extends WinLoss {
  id: string;
  name: string;
  faction: string | null;
  bcpUserId: string | null;
  placing: number | null;
  dropped: boolean;
}

export interface SnapshotTeam extends WinLoss {
  id: string;
  name: string;
  placing: number | null;
}

export interface SnapshotGame {
  id: string;
  round: number;
  table: number | null;
  playerAId: string;
  playerBId: string | null;
  vpA: number | null;
  vpB: number | null;
  gamePointsA: number | null;
  gamePointsB: number | null;
  result: GameResult | null;
}

export interface SnapshotTeamGame {
  id: string;
  round: number;
  table: number | null;
  playerAId: string;
  playerBId: string | null;
  gamePointsA: number | null;
  gamePointsB: number | null;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
/** BCP's placing 0 means "not placed". */
const placing = (value: number | null) => (value !== null && value > 0 ? value : null);
const byPlacing = (a: { placing: number | null; id: string }, b: typeof a) =>
  (a.placing ?? Infinity) - (b.placing ?? Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const byRoundAndTable = (a: SnapshotTeamGame, b: SnapshotTeamGame) =>
  a.round - b.round ||
  (a.table ?? Infinity) - (b.table ?? Infinity) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

type GameRow = typeof games.$inferSelect;
/** The parts of a pairing's `player1`/`player2` (in `games.raw`) read here. */
interface RawPairingPlayer {
  id: unknown;
  firstName: unknown;
  lastName: unknown;
  userId: unknown;
  faction: { name?: unknown } | null;
}

/**
 * Players who left the roster but still appear in pairings, so their games make sense: name,
 * faction and account from their latest pairing, record from their games. A player the pairings
 * give no name for is left out.
 */
function departedPlayers(rows: GameRow[], rostered: Set<string>): SnapshotPlayer[] {
  const latest = new Map<
    string,
    { round: number; name: string; faction: string | null; bcpUserId: string | null }
  >();
  const records = new Map<string, WinLoss>();
  for (const row of rows) {
    for (const [id, side, rawKey] of [
      [row.playerAId, 'a', 'player1'],
      [row.playerBId, 'b', 'player2'],
    ] as const) {
      if (id === null || rostered.has(id)) continue;
      const record = records.get(id) ?? { wins: 0, draws: 0, losses: 0 };
      if (row.result !== null) {
        const outcome = gameOutcome(row.result, side);
        if (outcome === 'win') record.wins += 1;
        else if (outcome === 'loss') record.losses += 1;
        else record.draws += 1;
      }
      records.set(id, record);
      const entry = (row.raw as Partial<Record<string, Partial<RawPairingPlayer>>> | null)?.[
        rawKey
      ];
      const name = text([text(entry?.firstName), text(entry?.lastName)].filter(Boolean).join(' '));
      if (entry?.id !== id || name === null) continue;
      const seen = latest.get(id);
      if (seen && seen.round >= row.round) continue;
      latest.set(id, {
        round: row.round,
        name: name.slice(0, 150),
        faction: text(entry.faction?.name)?.slice(0, 150) ?? null,
        bcpUserId: text(entry.userId),
      });
    }
  }
  return [...latest].map(([id, { name, faction, bcpUserId }]) => ({
    id,
    name,
    faction,
    bcpUserId,
    placing: null,
    ...(records.get(id) ?? { wins: 0, draws: 0, losses: 0 }),
    dropped: true,
  }));
}

/** The event's standings and pairings for the service API, or null when Logis doesn't have it. */
export async function eventSnapshot(db: Db, eventId: string): Promise<EventSnapshot | null> {
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event) return null;
  const [playerRows, teamRows, gameRows, matchupRows] = await Promise.all([
    db.select().from(players).where(eq(players.eventId, eventId)),
    db.select().from(teams).where(eq(teams.eventId, eventId)),
    db.select().from(games).where(eq(games.eventId, eventId)).orderBy(asc(games.id)),
    db.select().from(teamMatchups).where(eq(teamMatchups.eventId, eventId)),
  ]);
  const rostered: SnapshotPlayer[] = playerRows.map((row) => ({
    id: row.id,
    name: row.name,
    faction: text(row.faction),
    bcpUserId: text(row.bcpUserId),
    placing: placing(row.placing),
    wins: row.wins,
    draws: row.draws,
    losses: row.losses,
    dropped: row.dropped,
  }));
  const departed = departedPlayers(gameRows, new Set(playerRows.map((row) => row.id)));
  return {
    event: {
      bcpId: event.id,
      name: event.name,
      startDate: event.startDate.toISOString(),
      endDate: event.endDate?.toISOString() ?? null,
      city: text(event.city),
      country: text(event.country),
      ended: event.ended,
    },
    players: [...rostered, ...departed].sort(byPlacing),
    teams: teamRows
      .map((row) => ({
        id: row.id,
        name: row.name,
        placing: placing(row.placing),
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
      }))
      .sort(byPlacing),
    games: gameRows
      .map((row): SnapshotGame => ({
        id: row.id,
        round: row.round,
        table: row.tableNo,
        playerAId: row.playerAId,
        playerBId: row.playerBId,
        vpA: row.vpA,
        vpB: row.vpB,
        gamePointsA: row.gamePointsA,
        gamePointsB: row.gamePointsB,
        result: row.result,
      }))
      .sort(byRoundAndTable),
    teamGames: matchupRows
      .map((row) => ({
        id: row.id,
        round: row.round,
        table: row.tableNo,
        playerAId: row.teamAId,
        playerBId: row.teamBId,
        gamePointsA: row.pointsA,
        gamePointsB: row.pointsB,
      }))
      .sort(byRoundAndTable),
  };
}
