import { createHash } from 'node:crypto';
import { eventPhase } from '@bcp/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { serviceTokenAuth, type ServiceEnv } from '../auth/service-token';
import type { Db } from '../db/client';
import { AppError, EventBlockedError, NotFoundError } from '../errors';
import { syncedBeforeEnd } from '../freshness';
import { findEvent } from '../repo/events';
import { findTrackedPlayerList } from '../repo/service-player-list';
import { eventSnapshot } from '../repo/service-snapshot';
import { findTracker, listTrackers, trackEvent, untrackEvent } from '../repo/service-trackers';
import type { SyncRunner } from '../sync/runner';
import { trackerBody } from '../tracked-events';
import { parseInput } from '../validation';

const BcpIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/, 'Not a BCP event id');
const PlayerIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/, 'Not a BCP player id');
/**
 * A strong ETag over the snapshot and `complete`: it changes when the data does, or when the event
 * becomes complete (often with the same data), so a client polling with If-None-Match sees both.
 * Not over the sync times: a refresh that found nothing new stays a 304.
 */
const etagOf = (snapshot: unknown, complete: boolean) =>
  `"${createHash('sha256').update(JSON.stringify({ snapshot, complete })).digest('hex')}"`;

const TrackBodySchema = z.object({ refresh: z.enum(['standard', 'live']).default('standard') });

/**
 * The service API other apps (Yafka) use: track events, read their snapshots. Bearer tokens only;
 * see docs/superpowers/specs/2026-12-04-bcp-service-api-design.md.
 */
export function serviceApiRoutes(deps: {
  db: Db;
  runner: SyncRunner;
  tokens: Map<string, string>;
  now: () => Date;
}) {
  const { db } = deps;
  return (
    new Hono<ServiceEnv>()
      .use(serviceTokenAuth(deps.tokens))
      .get('/tracked', async (c) => {
        const trackers = await listTrackers(db, c.get('client'));
        return c.json({ items: await Promise.all(trackers.map((t) => trackerBody(db, t))) });
      })
      .put('/tracked/:bcpId', async (c) => {
        const bcpId = parseInput(BcpIdSchema, c.req.param('bcpId'));
        const text = await c.req.text();
        let body: unknown = {};
        if (text.trim() !== '') {
          try {
            body = JSON.parse(text);
          } catch {
            body = null;
          }
        }
        const { refresh } = parseInput(TrackBodySchema, body);
        const { tracker, created } = await trackEvent(
          db,
          c.get('client'),
          bcpId,
          refresh,
          deps.now(),
        );
        const event = await findEvent(db, bcpId);
        // Never loaded: load it now, as opening it by link would. Never fetched in this request.
        if (!event?.lastSyncedAt && !event?.blockedAt) {
          await deps.runner.start({ kind: 'event', eventId: bcpId });
        }
        return c.json(await trackerBody(db, tracker), created ? 201 : 200);
      })
      .get('/events/:bcpId/snapshot', async (c) => {
        const bcpId = parseInput(BcpIdSchema, c.req.param('bcpId'));
        const tracker = await findTracker(db, c.get('client'), bcpId);
        if (!tracker) throw new NotFoundError(`Event ${bcpId} is not tracked`);
        const event = await findEvent(db, bcpId);
        if (event?.blockedAt) throw new EventBlockedError(bcpId);
        if (event?.removedFromBcpAt) {
          throw new AppError('NOT_FOUND', 410, `BCP no longer has event ${bcpId}`);
        }
        const snapshot = event?.lastSyncedAt ? await eventSnapshot(db, bcpId) : null;
        if (!event || !snapshot) return c.json(await trackerBody(db, tracker), 202);

        // Loaded after it ended and every round's pairings are final: nothing more will change.
        const complete =
          eventPhase(event, deps.now()) === 'finished' &&
          !syncedBeforeEnd(event) &&
          event.pairingsSyncedAt !== null;
        const etag = etagOf(snapshot, complete);
        c.header('ETag', etag);
        c.header('Cache-Control', 'no-cache');
        const wanted = (c.req.header('if-none-match') ?? '').split(',').map((tag) => tag.trim());
        if (wanted.includes(etag)) return c.body(null, 304);
        return c.json({
          syncedAt: event.lastSyncedAt?.toISOString() ?? null,
          pairingsSyncedAt: event.pairingsSyncedAt?.toISOString() ?? null,
          complete,
          snapshot,
        });
      })
      // One player's stored army list, for a tracked event's player only (Yafka's list quick view).
      .get('/events/:bcpId/players/:playerId/list', async (c) => {
        const bcpId = parseInput(BcpIdSchema, c.req.param('bcpId'));
        const playerId = parseInput(PlayerIdSchema, c.req.param('playerId'));
        const tracker = await findTracker(db, c.get('client'), bcpId);
        if (!tracker) throw new NotFoundError(`Event ${bcpId} is not tracked`);
        const list = await findTrackedPlayerList(db, bcpId, playerId);
        if (list === 'no-player')
          throw new NotFoundError(`Event ${bcpId} has no player ${playerId}`);
        if (!list) throw new AppError('NO_LIST', 404, `No army list stored for player ${playerId}`);
        c.header('Cache-Control', 'no-cache');
        return c.json(list);
      })
      .delete('/tracked/:bcpId', async (c) => {
        const bcpId = parseInput(BcpIdSchema, c.req.param('bcpId'));
        await untrackEvent(db, c.get('client'), bcpId);
        return c.body(null, 204);
      })
  );
}
