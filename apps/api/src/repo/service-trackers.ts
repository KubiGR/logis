import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { serviceTrackers } from '../db/schema';

export type TrackerRefresh = (typeof serviceTrackers.$inferSelect)['refresh'];

export interface Tracker {
  bcpId: string;
  refresh: TrackerRefresh;
  trackedSince: Date;
}

const trackerColumns = {
  bcpId: serviceTrackers.eventId,
  refresh: serviceTrackers.refresh,
  trackedSince: serviceTrackers.trackedSince,
};

/** Starts tracking, or changes the refresh of an existing tracker (its start date stays). */
export async function trackEvent(
  db: Db,
  client: string,
  eventId: string,
  refresh: TrackerRefresh,
  now: Date,
): Promise<{ tracker: Tracker; created: boolean }> {
  const existing = await findTracker(db, client, eventId);
  if (existing) {
    if (existing.refresh !== refresh) {
      await db
        .update(serviceTrackers)
        .set({ refresh })
        .where(and(eq(serviceTrackers.client, client), eq(serviceTrackers.eventId, eventId)));
    }
    return { tracker: { ...existing, refresh }, created: false };
  }
  // A concurrent PUT of the same tracker loses quietly and reads the winner's row.
  await db
    .insert(serviceTrackers)
    .values({ client, eventId, refresh, trackedSince: now })
    .onConflictDoNothing();
  const tracker = await findTracker(db, client, eventId);
  if (!tracker) throw new Error(`Tracker ${client}/${eventId} vanished right after being stored`);
  return { tracker, created: tracker.trackedSince.getTime() === now.getTime() };
}

/** Whether there was a tracker to remove. */
export async function untrackEvent(db: Db, client: string, eventId: string): Promise<boolean> {
  const rows = await db
    .delete(serviceTrackers)
    .where(and(eq(serviceTrackers.client, client), eq(serviceTrackers.eventId, eventId)))
    .returning({ eventId: serviceTrackers.eventId });
  return rows.length > 0;
}

export async function findTracker(
  db: Db,
  client: string,
  eventId: string,
): Promise<Tracker | null> {
  const [row] = await db
    .select(trackerColumns)
    .from(serviceTrackers)
    .where(and(eq(serviceTrackers.client, client), eq(serviceTrackers.eventId, eventId)));
  return row ?? null;
}

export function listTrackers(db: Db, client: string): Promise<Tracker[]> {
  return db
    .select(trackerColumns)
    .from(serviceTrackers)
    .where(eq(serviceTrackers.client, client))
    .orderBy(asc(serviceTrackers.trackedSince), asc(serviceTrackers.eventId));
}

/** Every tracked event, with the most frequent refresh any client asked for. */
export async function trackedEventRefresh(db: Db): Promise<Map<string, TrackerRefresh>> {
  const rows = await db
    .select({ eventId: serviceTrackers.eventId, refresh: serviceTrackers.refresh })
    .from(serviceTrackers)
    .orderBy(asc(serviceTrackers.eventId));
  const result = new Map<string, TrackerRefresh>();
  for (const { eventId, refresh } of rows) {
    if (result.get(eventId) !== 'live') result.set(eventId, refresh);
  }
  return result;
}
