import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../db/client';
import { createTestDb, resetDb } from '../db/test-db';
import {
  findTracker,
  listTrackers,
  trackedEventRefresh,
  trackEvent,
  untrackEvent,
} from './service-trackers';

let db: Db;
let close: () => Promise<void>;
const monday = new Date('2026-12-07T09:00:00Z');
const tuesday = new Date('2026-12-08T09:00:00Z');

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());
beforeEach(() => resetDb(db));

describe('service trackers', () => {
  it('creates a tracker once and updates its refresh on a repeat', async () => {
    const first = await trackEvent(db, 'yafka', 'EVT1', 'standard', monday);
    expect(first).toEqual({
      created: true,
      tracker: { bcpId: 'EVT1', refresh: 'standard', trackedSince: monday },
    });
    const again = await trackEvent(db, 'yafka', 'EVT1', 'live', tuesday);
    expect(again).toEqual({
      created: false,
      tracker: { bcpId: 'EVT1', refresh: 'live', trackedSince: monday },
    });
  });

  it('keeps each client to its own trackers', async () => {
    await trackEvent(db, 'yafka', 'EVT1', 'standard', monday);
    await trackEvent(db, 'other', 'EVT2', 'standard', monday);
    expect((await listTrackers(db, 'yafka')).map((t) => t.bcpId)).toEqual(['EVT1']);
    expect(await findTracker(db, 'yafka', 'EVT2')).toBeNull();
    expect(await untrackEvent(db, 'yafka', 'EVT2')).toBe(false);
    expect(await findTracker(db, 'other', 'EVT2')).not.toBeNull();
  });

  it('lists a client’s trackers oldest first', async () => {
    await trackEvent(db, 'yafka', 'LATER', 'standard', tuesday);
    await trackEvent(db, 'yafka', 'EARLIER', 'standard', monday);
    expect((await listTrackers(db, 'yafka')).map((t) => t.bcpId)).toEqual(['EARLIER', 'LATER']);
  });

  it('removes a tracker', async () => {
    await trackEvent(db, 'yafka', 'EVT1', 'standard', monday);
    expect(await untrackEvent(db, 'yafka', 'EVT1')).toBe(true);
    expect(await listTrackers(db, 'yafka')).toEqual([]);
  });

  it('refreshes each tracked event as often as its most eager client asks', async () => {
    // Both orders: whichever row comes back first, live wins.
    await trackEvent(db, 'a-app', 'EVT1', 'live', monday);
    await trackEvent(db, 'b-app', 'EVT1', 'standard', monday);
    await trackEvent(db, 'c-app', 'EVT1', 'live', monday);
    await trackEvent(db, 'a-app', 'EVT3', 'standard', monday);
    await trackEvent(db, 'b-app', 'EVT3', 'live', monday);
    await trackEvent(db, 'a-app', 'EVT4', 'live', monday);
    await trackEvent(db, 'b-app', 'EVT4', 'standard', monday);
    await trackEvent(db, 'yafka', 'EVT2', 'standard', monday);
    expect(await trackedEventRefresh(db)).toEqual(
      new Map([
        ['EVT1', 'live'],
        ['EVT2', 'standard'],
        ['EVT3', 'live'],
        ['EVT4', 'live'],
      ]),
    );
  });
});
