import type { Db } from './db/client';
import type { EventRow } from './repo/events';
import { findEvent } from './repo/events';
import { eventPairingsJobs } from './repo/fetch-queue';
import type { Tracker } from './repo/service-trackers';
import { latestEventSyncRuns } from './repo/sync-runs';

/** Where a tracked event stands for the client (see the service API design). */
export type TrackerState = 'pending' | 'ready' | 'failed' | 'removed' | 'blocked';

export interface TrackerBody {
  bcpId: string;
  refresh: Tracker['refresh'];
  trackedSince: string;
  state: TrackerState;
}

export async function trackerState(
  db: Db,
  eventId: string,
  row?: EventRow | null,
): Promise<TrackerState> {
  const event = row === undefined ? await findEvent(db, eventId) : row;
  if (event?.blockedAt) return 'blocked';
  if (event?.removedFromBcpAt) return 'removed';
  if (event?.lastSyncedAt) return 'ready';
  // Never loaded: the first load is a sync run (or, for a catalogue event, possibly a queued job).
  const [{ event: run }, jobs] = await Promise.all([
    latestEventSyncRuns(db, eventId),
    event ? eventPairingsJobs(db, eventId) : Promise.resolve({ loadFailed: false }),
  ]);
  return run?.status === 'failed' || jobs.loadFailed ? 'failed' : 'pending';
}

export async function trackerBody(db: Db, tracker: Tracker): Promise<TrackerBody> {
  return {
    bcpId: tracker.bcpId,
    refresh: tracker.refresh,
    trackedSince: tracker.trackedSince.toISOString(),
    state: await trackerState(db, tracker.bcpId),
  };
}
