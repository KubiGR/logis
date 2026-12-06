import { FeedbackCreateSchema, FeedbackPatchSchema, type Feedback } from '@bcp/shared';
import { Hono, type Context } from 'hono';
import { LoginLimiter } from '../auth/rate-limit';
import { clientIp, type AuthEnv } from '../auth/middleware';
import type { Db } from '../db/client';
import { ForbiddenError, NotFoundError, RateLimitedError } from '../errors';
import { addFeedback, listFeedback, setFeedbackDone } from '../repo/feedback';
import { parseInput } from '../validation';
import { requireJson } from './require-json';

const REPORTS_PER_HOUR = 10;

/**
 * Bugs and ideas: anyone who can use the app reports one (the admins are told through
 * `onFeedback`); with logins on, only admins read them and mark them done.
 */
export function feedbackRoutes(deps: {
  db: Db;
  authRequired: boolean;
  now: () => Date;
  onFeedback?: (report: Feedback) => void;
}) {
  const { db } = deps;
  const limiter = new LoginLimiter({
    limit: REPORTS_PER_HOUR,
    windowMs: 60 * 60_000,
    now: deps.now,
  });
  const requireAdmin = (c: Context<AuthEnv>) => {
    if (deps.authRequired && c.get('user')?.role !== 'admin') {
      throw new ForbiddenError('Only admins read reports');
    }
  };
  const list = async () => ({ feedback: await listFeedback(db) });
  return new Hono<AuthEnv>()
    .post('/feedback', requireJson, async (c) => {
      const user = c.get('user');
      const key = user === undefined ? `ip:${clientIp(c)}` : `user:${String(user.id)}`;
      const allowance = limiter.check(key);
      if (!allowance.allowed) {
        throw new RateLimitedError(
          allowance.retryAfterSeconds,
          'That’s a lot of reports at once; try again later',
        );
      }
      const body = parseInput(FeedbackCreateSchema, await c.req.json<unknown>().catch(() => null));
      limiter.fail(key);
      const report = await addFeedback(db, {
        ...body,
        user: user === undefined ? null : { id: user.id, username: user.username },
      });
      deps.onFeedback?.(report);
      return c.json(report, 201);
    })
    .get('/feedback', async (c) => {
      requireAdmin(c);
      return c.json(await list());
    })
    .patch('/feedback/:id', requireJson, async (c) => {
      requireAdmin(c);
      const body = parseInput(FeedbackPatchSchema, await c.req.json<unknown>().catch(() => null));
      const id = Number(c.req.param('id'));
      if (!Number.isInteger(id) || !(await setFeedbackDone(db, id, body.done, deps.now()))) {
        throw new NotFoundError('No such report');
      }
      return c.json(await list());
    });
}
