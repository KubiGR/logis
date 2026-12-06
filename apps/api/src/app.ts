import type { ApiErrorBody, BcpStatus, EventSizeRule, Feedback } from '@bcp/shared';
import { Hono } from 'hono';
import { authMiddleware, securityHeaders, type AuthOptions } from './auth/middleware';
import { SERVICE_API_PREFIX } from './auth/service-token';
import { LoginLimiter } from './auth/rate-limit';
import type { Db } from './db/client';
import { AppError, BcpRateLimitedError, RateLimitedError, toErrorBody } from './errors';
import type { AutoFetchPlanner } from './fetch-queue/auto-fetch';
import type { FetchQueueWorker } from './fetch-queue/worker';
import type { Logger } from './logger';
import { analysisRoutes } from './routes/analysis';
import { autoFetchRoutes } from './routes/auto-fetch';
import { authRoutes } from './routes/auth';
import { bcpRoutes } from './routes/bcp';
import { catalogRoutes } from './routes/catalog';
import { detachmentLinkRoutes } from './routes/detachment-links';
import { eventBlockRoutes } from './routes/event-block';
import { eventRoutes } from './routes/events';
import { feedbackRoutes } from './routes/feedback';
import { fetchQueueRoutes } from './routes/fetch-queue';
import { matchupsRoutes } from './routes/matchups';
import { metaRoutes } from './routes/meta';
import { mathhammerRoutes } from './routes/mathhammer';
import { rulesRoutes } from './routes/rules';
import { gameUpdateRoutes } from './routes/game-updates';
import { playersSearchRoutes } from './routes/players-search';
import { rankingsRoutes } from './routes/rankings';
import { serviceApiRoutes } from './routes/service-api';
import { syncRoutes } from './routes/sync';
import { userRoutes } from './routes/users';
import type { SyncRunner } from './sync/runner';
import type { RulesClient } from './rules/client';

export interface AppDeps {
  db: Db;
  runner: SyncRunner;
  fetchQueue: FetchQueueWorker;
  bcpStatus: () => Promise<BcpStatus>;
  logger: Logger;
  /** The finder only shows events meeting this rule; a small event still opens by direct link. */
  eventRule: EventSizeRule;
  /** Injectable clock for freshness rules; defaults to the real time. */
  now?: () => Date;
  /** Hostnames the Host guard admits (see allowedHostsOf); loopback names by default. */
  allowedHosts?: Set<string>;
  /** Logins (AUTH_REQUIRED); off by default, as in local development. */
  auth?: AuthOptions;
  /** The automatic fetching planner, when it runs (not in tests or e2e). */
  autoFetch?: AutoFetchPlanner;
  /** 39k.pro, for Mathhammer's unit data; Refresh answers 404 without it. */
  rules?: RulesClient;
  /** The service API's clients (see serviceTokensOf); without any, every /api/v1 call is refused. */
  serviceTokens?: Map<string, string>;
  /** Told of each bug or idea someone reports (to email the admins). */
  onFeedback?: (report: Feedback) => void;
}

const LOGIN_WINDOW_MS = 15 * 60 * 1000;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/** The host part of a Host header (`[::1]:3001` → `[::1]`), or null if it isn't one. */
function hostnameOf(hostHeader: string): string | null {
  try {
    return new URL(`http://${hostHeader}`).hostname;
  } catch {
    return null;
  }
}

export function createApp(deps: AppDeps) {
  const app = new Hono();
  const now = deps.now ?? (() => new Date());

  app.onError((error, c) => {
    if (error instanceof AppError) {
      if (error instanceof BcpRateLimitedError || error instanceof RateLimitedError) {
        c.header('Retry-After', String(error.retryAfterSeconds));
      }
      return c.json(toErrorBody(error), error.status);
    }
    deps.logger.error({ err: error }, 'Unhandled error');
    const body: ApiErrorBody = { error: { code: 'INTERNAL', message: 'Something went wrong' } };
    return c.json(body, 500);
  });

  app.notFound((c) => {
    const body: ApiErrorBody = {
      error: { code: 'NOT_FOUND', message: `No route for ${c.req.method} ${c.req.path}` },
    };
    return c.json(body, 404);
  });

  // DNS rebinding: a web page on another origin can resolve its own name to our address and
  // call us; its requests still carry its Host. Only the names we are reached by get through.
  const allowedHosts = deps.allowedHosts ?? LOOPBACK_HOSTS;
  const auth = deps.auth ?? { required: false, secret: '' };

  app.use(securityHeaders);
  app.use(async (c, next) => {
    // The service API is reached by other apps under their own name for us, and only with a
    // bearer token, which a browser never sends by itself: DNS rebinding can't use it.
    if (c.req.path.startsWith(SERVICE_API_PREFIX)) {
      await next();
      return;
    }
    const host = c.req.header('host') ?? new URL(c.req.url).host;
    const hostname = hostnameOf(host);
    if (hostname === null || !allowedHosts.has(hostname)) {
      const body: ApiErrorBody = {
        error: { code: 'VALIDATION_ERROR', message: 'Unexpected Host header' },
      };
      return c.json(body, 403);
    }
    await next();
  });

  app.use(authMiddleware({ db: deps.db, options: auth, allowedHosts, now }));

  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  app.route(
    '/api/v1',
    serviceApiRoutes({
      db: deps.db,
      runner: deps.runner,
      tokens: deps.serviceTokens ?? new Map<string, string>(),
      now,
    }),
  );
  const limiters = {
    perUser: new LoginLimiter({ limit: 5, windowMs: LOGIN_WINDOW_MS, now }),
    perIp: new LoginLimiter({ limit: 50, windowMs: LOGIN_WINDOW_MS, now }),
  };
  app.route('/api', authRoutes({ db: deps.db, options: auth, limiters, now }));
  if (auth.required) {
    // With Access there are no passwords: only listing, approving (enabling) and removing.
    app.route(
      '/api',
      userRoutes({
        db: deps.db,
        passwords: auth.access === undefined,
        onApproved: auth.access?.onApproved,
      }),
    );
  }
  app.route('/api', eventRoutes({ ...deps, now }));
  app.route('/api', eventBlockRoutes({ db: deps.db, now, authRequired: auth.required }));
  app.route('/api', syncRoutes(deps));
  app.route('/api', bcpRoutes(deps));
  app.route('/api', catalogRoutes({ ...deps, now }));
  app.route('/api', fetchQueueRoutes({ ...deps, authRequired: auth.required }));
  app.route('/api', analysisRoutes(deps));
  app.route('/api', matchupsRoutes({ ...deps, now }));
  app.route('/api', playersSearchRoutes({ ...deps, now }));
  app.route('/api', rankingsRoutes({ ...deps, now }));
  app.route('/api', metaRoutes({ ...deps, now }));
  app.route('/api', detachmentLinkRoutes({ db: deps.db, authRequired: auth.required }));
  app.route(
    '/api',
    rulesRoutes({ db: deps.db, client: deps.rules, authRequired: auth.required, now }),
  );
  app.route('/api', mathhammerRoutes({ db: deps.db }));
  app.route('/api', gameUpdateRoutes({ db: deps.db, authRequired: auth.required, now }));
  app.route(
    '/api',
    feedbackRoutes({
      db: deps.db,
      authRequired: auth.required,
      now,
      onFeedback: deps.onFeedback,
    }),
  );
  app.route(
    '/api',
    autoFetchRoutes({ db: deps.db, planner: deps.autoFetch, authRequired: auth.required }),
  );

  return app;
}
