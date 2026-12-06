import { createHash } from 'node:crypto';
import type { ApiErrorBody } from '@bcp/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { Db } from '../db/client';
import { armyLists, events } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { syncEvent } from '../sync/jobs';
import { SyncRunner } from '../sync/runner';
import { ALL_EVENTS, sampleSource, silentLogger, testFetchQueue } from '../test/helpers';

const YAFKA_TOKEN = 'yafka-secret-token-0123456789';
const OTHER_TOKEN = 'other-secret-token-0123456789';
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

let db: Db;
let close: () => Promise<void>;
let runner: SyncRunner;
let now: Date;

function makeApp(options: { authRequired?: boolean } = {}) {
  return createApp({
    db,
    runner,
    fetchQueue: testFetchQueue(db),
    bcpStatus: () =>
      Promise.resolve({
        source: 'fixtures',
        state: 'fixtures',
        accessTokenExpiresAt: null,
        lastRefreshAt: null,
      }),
    logger: silentLogger,
    eventRule: ALL_EVENTS,
    now: () => now,
    allowedHosts: new Set(['logis.example.com']),
    auth: { required: options.authRequired ?? true, secret: 'k'.repeat(40) },
    serviceTokens: new Map([
      [sha256(YAFKA_TOKEN), 'yafka'],
      [sha256(OTHER_TOKEN), 'other'],
    ]),
  });
}
type App = ReturnType<typeof makeApp>;

/** A request as Yafka sends it over the Docker network: its own Host, no Origin, no cookie. */
function call(
  app: App,
  method: string,
  path: string,
  options: { token?: string | null; body?: unknown; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { host: 'logis-api:3000', ...options.headers };
  const token = options.token === undefined ? YAFKA_TOKEN : options.token;
  if (token !== null) headers.authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  return app.request(path, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  runner = new SyncRunner({
    db,
    source: sampleSource(),
    logger: silentLogger,
    eventRule: ALL_EVENTS,
  });
});
afterAll(() => close());
beforeEach(async () => {
  // A load a test started but didn't wait for must not finish into the next test's rows.
  await runner.idle();
  await resetDb(db);
  now = new Date('2026-12-04T10:00:00Z');
});

describe('service API authentication', () => {
  it('refuses a request without a bearer token', async () => {
    const response = await call(makeApp(), 'GET', '/api/v1/tracked', { token: null });
    expect(response.status).toBe(401);
    expect(((await response.json()) as ApiErrorBody).error.code).toBe('UNAUTHORIZED');
  });

  it('refuses an unknown token, even with logins off', async () => {
    const app = makeApp({ authRequired: false });
    expect((await call(app, 'GET', '/api/v1/tracked', { token: 'guess' })).status).toBe(401);
    expect((await call(app, 'GET', '/api/v1/tracked', { token: null })).status).toBe(401);
  });

  it('admits a known token from a host the browser app would refuse', async () => {
    const response = await call(makeApp(), 'GET', '/api/v1/tracked');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [] });
  });

  it('accepts a state change without an Origin header', async () => {
    const response = await call(makeApp(), 'PUT', '/api/v1/tracked/EVTSINGLE01', { body: {} });
    expect(response.status).toBe(201);
  });

  it('still guards the browser app’s own routes', async () => {
    const response = await call(makeApp(), 'GET', '/api/events');
    expect(response.status).toBe(403);
  });
});

describe('tracked events', () => {
  it('tracks an event Logis has never loaded, loads it, and reports it ready', async () => {
    const app = makeApp();
    const created = await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001', {
      body: { refresh: 'live' },
    });
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({
      bcpId: 'EVTTEAM0001',
      refresh: 'live',
      trackedSince: '2026-12-04T10:00:00.000Z',
      state: 'pending',
    });
    await runner.idle();
    const list = await call(app, 'GET', '/api/v1/tracked');
    expect(await list.json()).toEqual({
      items: [
        {
          bcpId: 'EVTTEAM0001',
          refresh: 'live',
          trackedSince: '2026-12-04T10:00:00.000Z',
          state: 'ready',
        },
      ],
    });
  });

  it('answers 200 to a repeat, keeping the start date and taking the new refresh', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    await runner.idle();
    now = new Date('2026-12-05T10:00:00Z');
    const again = await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001', {
      body: { refresh: 'live' },
    });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({
      refresh: 'live',
      trackedSince: '2026-12-04T10:00:00.000Z',
      state: 'ready',
    });
  });

  it('defaults to the standard refresh with no body', async () => {
    const response = await call(makeApp(), 'PUT', '/api/v1/tracked/EVTTEAM0001');
    expect(await response.json()).toMatchObject({ refresh: 'standard' });
  });

  it('reports failed when BCP has no such event', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/NOSUCHEVENT');
    await runner.idle();
    const list = (await (await call(app, 'GET', '/api/v1/tracked')).json()) as {
      items: { state: string }[];
    };
    expect(list.items.map((item) => item.state)).toEqual(['failed']);
  });

  it('reports a blocked event without loading it', async () => {
    await syncEvent({ db, source: sampleSource() }, 'EVTTEAM0001');
    await db.update(events).set({ blockedAt: now }).where(eq(events.id, 'EVTTEAM0001'));
    const response = await call(makeApp(), 'PUT', '/api/v1/tracked/EVTTEAM0001');
    expect(await response.json()).toMatchObject({ state: 'blocked' });
  });

  it('refuses a malformed id or refresh', async () => {
    const app = makeApp();
    expect((await call(app, 'PUT', '/api/v1/tracked/not%20an%20id')).status).toBe(400);
    const badRefresh = await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001', {
      body: { refresh: 'hourly' },
    });
    expect(badRefresh.status).toBe(400);
    expect(((await badRefresh.json()) as ApiErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('stops tracking, quietly when there was nothing to stop', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    expect((await call(app, 'DELETE', '/api/v1/tracked/EVTTEAM0001')).status).toBe(204);
    expect((await call(app, 'DELETE', '/api/v1/tracked/EVTTEAM0001')).status).toBe(204);
    expect(await (await call(app, 'GET', '/api/v1/tracked')).json()).toEqual({ items: [] });
  });

  it('shows each client only its own trackers', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    const other = await call(app, 'GET', '/api/v1/tracked', { token: OTHER_TOKEN });
    expect(await other.json()).toEqual({ items: [] });
    await call(app, 'DELETE', '/api/v1/tracked/EVTTEAM0001', { token: OTHER_TOKEN });
    const mine = (await (await call(app, 'GET', '/api/v1/tracked')).json()) as { items: unknown[] };
    expect(mine.items).toHaveLength(1);
  });
});

describe('event snapshots', () => {
  const snapshotPath = '/api/v1/events/EVTTEAM0001/snapshot';

  it('refuses an event this client does not track, even one Logis has', async () => {
    await syncEvent({ db, source: sampleSource() }, 'EVTTEAM0001');
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001', { token: OTHER_TOKEN });
    const response = await call(app, 'GET', snapshotPath);
    expect(response.status).toBe(404);
    expect(((await response.json()) as ApiErrorBody).error.code).toBe('NOT_FOUND');
  });

  it('answers 202 with the tracker until the event is loaded', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    const response = await call(app, 'GET', snapshotPath);
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ bcpId: 'EVTTEAM0001', state: 'pending' });
  });

  it('serves the snapshot with an ETag, and 304 while it is unchanged', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    await runner.idle();
    const response = await call(app, 'GET', snapshotPath);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-cache');
    const etag = response.headers.get('etag');
    expect(etag).toMatch(/^"[0-9a-f]{64}"$/);
    const body = (await response.json()) as {
      syncedAt: string | null;
      pairingsSyncedAt: string | null;
      complete: boolean;
      snapshot: { event: { bcpId: string; name: string }; teams: unknown[]; players: unknown[] };
    };
    expect(body.syncedAt).not.toBeNull();
    expect(body.pairingsSyncedAt).toBeNull();
    expect(body.complete).toBe(false);
    expect(body.snapshot.event).toMatchObject({ bcpId: 'EVTTEAM0001', name: 'Sample Team Open' });
    expect(body.snapshot.teams.length).toBeGreaterThan(0);
    expect(body.snapshot.players.length).toBeGreaterThan(0);

    const unchanged = await call(app, 'GET', snapshotPath, {
      headers: { 'if-none-match': etag ?? '' },
    });
    expect(unchanged.status).toBe(304);

    await db.update(events).set({ name: 'Renamed Open' }).where(eq(events.id, 'EVTTEAM0001'));
    const changed = await call(app, 'GET', snapshotPath, {
      headers: { 'if-none-match': etag ?? '' },
    });
    expect(changed.status).toBe(200);
    expect(changed.headers.get('etag')).not.toBe(etag);
  });

  it('marks an event complete once it was loaded after its end and every round is final', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    await runner.idle();
    const before = await call(app, 'GET', snapshotPath);
    expect(((await before.json()) as { complete: boolean }).complete).toBe(false);
    await db
      .update(events)
      .set({ pairingsSyncedAt: new Date('2026-04-01T00:00:00Z') })
      .where(eq(events.id, 'EVTTEAM0001'));
    // The standings didn't change, but becoming complete must not be hidden behind a 304.
    const after = await call(app, 'GET', snapshotPath, {
      headers: { 'if-none-match': before.headers.get('etag') ?? '' },
    });
    expect(after.status).toBe(200);
    expect(((await after.json()) as { complete: boolean }).complete).toBe(true);
  });

  it('answers 410 for an event BCP removed and 409 for one an admin blocked', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    await runner.idle();
    await db.update(events).set({ removedFromBcpAt: now }).where(eq(events.id, 'EVTTEAM0001'));
    const removed = await call(app, 'GET', snapshotPath);
    expect(removed.status).toBe(410);
    expect(((await removed.json()) as ApiErrorBody).error.code).toBe('NOT_FOUND');

    await db
      .update(events)
      .set({ removedFromBcpAt: null, blockedAt: now })
      .where(eq(events.id, 'EVTTEAM0001'));
    const blocked = await call(app, 'GET', snapshotPath);
    expect(blocked.status).toBe(409);
    expect(((await blocked.json()) as ApiErrorBody).error.code).toBe('EVENT_BLOCKED');
  });
});

describe('player lists', () => {
  const listPath = (player: string) => `/api/v1/events/EVTTEAM0001/players/${player}/list`;
  const storeList = () =>
    db.insert(armyLists).values({
      playerId: 'PL-ADA',
      listId: 'LS-ADA',
      text: 'Gladius Task Force\nCaptain in Terminator Armour',
      raw: {},
      fetchedAt: new Date('2026-12-04T09:00:00Z'),
      detachments: ['Gladius Task Force'],
    });

  it('serves a tracked event player’s stored list', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    await runner.idle();
    await storeList();
    const response = await call(app, 'GET', listPath('PL-ADA'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(await response.json()).toEqual({
      playerId: 'PL-ADA',
      faction: expect.any(String),
      detachments: ['Gladius Task Force'],
      text: 'Gladius Task Force\nCaptain in Terminator Armour',
      fetchedAt: '2026-12-04T09:00:00.000Z',
    });
  });

  it('answers 404 NO_LIST when the player has no stored list', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001');
    await runner.idle();
    const response = await call(app, 'GET', listPath('PL-ADA'));
    expect(response.status).toBe(404);
    expect(((await response.json()) as ApiErrorBody).error.code).toBe('NO_LIST');
  });

  it('refuses an untracked event or a player from another event', async () => {
    const app = makeApp();
    await call(app, 'PUT', '/api/v1/tracked/EVTTEAM0001', { token: OTHER_TOKEN });
    await runner.idle();
    await storeList();
    const untracked = await call(app, 'GET', listPath('PL-ADA'));
    expect(untracked.status).toBe(404);
    expect(((await untracked.json()) as ApiErrorBody).error.code).toBe('NOT_FOUND');

    await call(app, 'PUT', '/api/v1/tracked/EVTSINGLE01');
    await runner.idle();
    const elsewhere = await call(app, 'GET', '/api/v1/events/EVTSINGLE01/players/PL-ADA/list');
    expect(elsewhere.status).toBe(404);
    expect(((await elsewhere.json()) as ApiErrorBody).error.code).toBe('NOT_FOUND');
  });
});
