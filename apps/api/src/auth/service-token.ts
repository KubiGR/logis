import { createHash } from 'node:crypto';
import { createMiddleware } from 'hono/factory';
import { UnauthorizedError } from '../errors';

/** The service API's path prefix: other apps, authenticated by bearer token, never by cookie. */
export const SERVICE_API_PREFIX = '/api/v1/';

export interface ServiceEnv {
  Variables: { client: string };
}

/**
 * Admits a request whose `Authorization: Bearer <token>` hashes to a known client, and leaves
 * that client's name in the context. Only hashes are kept, so a leaked config holds no tokens;
 * looking up the hash leaks nothing useful about the token itself.
 */
export function serviceTokenAuth(tokens: Map<string, string>) {
  return createMiddleware<ServiceEnv>(async (c, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(c.req.header('authorization') ?? '')?.[1];
    const client =
      token === undefined
        ? undefined
        : tokens.get(createHash('sha256').update(token).digest('hex'));
    if (client === undefined) throw new UnauthorizedError();
    c.set('client', client);
    await next();
  });
}
