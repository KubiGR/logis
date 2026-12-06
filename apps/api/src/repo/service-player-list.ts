import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { armyLists, players } from '../db/schema';

export interface TrackedPlayerList {
  playerId: string;
  faction: string | null;
  detachments: string[];
  text: string | null;
  fetchedAt: string;
}

/**
 * A player's stored army list in one event, for the service API: 'no-player' when the event has no
 * such player, null when it has the player but no list.
 */
export async function findTrackedPlayerList(
  db: Db,
  eventId: string,
  playerId: string,
): Promise<TrackedPlayerList | 'no-player' | null> {
  const [row] = await db
    .select({
      playerId: players.id,
      faction: players.faction,
      detachments: armyLists.detachments,
      text: armyLists.text,
      fetchedAt: armyLists.fetchedAt,
    })
    .from(players)
    .leftJoin(armyLists, eq(armyLists.playerId, players.id))
    .where(and(eq(players.id, playerId), eq(players.eventId, eventId)));
  if (!row) return 'no-player';
  if (!row.fetchedAt) return null;
  return {
    playerId: row.playerId,
    // As in the snapshot: text or null, never ''.
    faction: row.faction?.trim() ? row.faction.trim() : null,
    detachments: row.detachments ?? [],
    text: row.text,
    fetchedAt: row.fetchedAt.toISOString(),
  };
}
