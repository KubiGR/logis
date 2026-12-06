import type { Feedback, FeedbackList } from '@bcp/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { createSession } from '../auth/sessions';
import type { Db } from '../db/client';
import { users } from '../db/schema';
import { createTestDb, resetDb } from '../db/test-db';
import { SyncRunner } from '../sync/runner';
import { ALL_EVENTS, sampleSource, silentLogger, testFetchQueue } from '../test/helpers';

let db: Db;
let close: () => Promise<void>;
const source = sampleSource();
const secret = 's'.repeat(32);

const appWith = (
  options: { auth?: { required: boolean; secret: string }; sent?: Feedback[] } = {},
) =>
  createApp({
    db,
    runner: new SyncRunner({ db, source, logger: silentLogger, eventRule: ALL_EVENTS }),
    fetchQueue: testFetchQueue(db, source),
    bcpStatus: () =>
      Promise.resolve({
        source: 'fixtures' as const,
        state: 'fixtures' as const,
        accessTokenExpiresAt: null,
        lastRefreshAt: null,
      }),
    logger: silentLogger,
    eventRule: ALL_EVENTS,
    auth: options.auth,
    onFeedback: (report) => options.sent?.push(report),
  });

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());
beforeEach(() => resetDb(db));

const send = (
  app: ReturnType<typeof createApp>,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

async function signIn(username: string, role: 'admin' | 'member') {
  const [user] = await db.insert(users).values({ username, passwordHash: 'x', role }).returning();
  if (user === undefined) throw new Error('seed');
  const { token } = await createSession(db, secret, user.id, new Date());
  return { cookie: `bcp_session=${token}`, host: 'localhost', origin: 'http://localhost' };
}

describe('/api/feedback', () => {
  it('saves a member’s report with who sent it and the page, tells the admins, and lists it for an admin', async () => {
    const sent: Feedback[] = [];
    const app = appWith({ auth: { required: true, secret }, sent });
    const member = await signIn('ana', 'member');

    const created = await send(
      app,
      'POST',
      '/api/feedback',
      { kind: 'bug', message: '  Rounds tab shows round 5 twice ', page: '/events/e1?tab=rounds' },
      member,
    );
    expect(created.status).toBe(201);
    expect(sent).toEqual([
      expect.objectContaining({
        kind: 'bug',
        message: 'Rounds tab shows round 5 twice',
        page: '/events/e1?tab=rounds',
        username: 'ana',
        doneAt: null,
      }),
    ]);

    expect((await send(app, 'GET', '/api/feedback', undefined, member)).status).toBe(403);
    const admin = await signIn('boss', 'admin');
    const listed = (await (
      await send(app, 'GET', '/api/feedback', undefined, admin)
    ).json()) as FeedbackList;
    expect(listed.feedback).toEqual([
      expect.objectContaining({ kind: 'bug', username: 'ana', page: '/events/e1?tab=rounds' }),
    ]);
  });

  it('lets an admin mark a report done and open it again; open ones list first', async () => {
    const app = appWith();
    await send(app, 'POST', '/api/feedback', { kind: 'improvement', message: 'Older idea' });
    await send(app, 'POST', '/api/feedback', { kind: 'bug', message: 'Newer bug' });
    const [newer, older] = (
      (await (await send(app, 'GET', '/api/feedback')).json()) as FeedbackList
    ).feedback;
    expect(newer?.message).toBe('Newer bug');
    expect(older?.username).toBeNull();

    const done = await send(app, 'PATCH', `/api/feedback/${String(newer?.id)}`, { done: true });
    expect(done.status).toBe(200);
    const afterDone = ((await done.json()) as FeedbackList).feedback;
    expect(afterDone.map((f) => [f.message, f.doneAt === null])).toEqual([
      ['Older idea', true],
      ['Newer bug', false],
    ]);

    const reopened = await send(app, 'PATCH', `/api/feedback/${String(newer?.id)}`, {
      done: false,
    });
    expect(((await reopened.json()) as FeedbackList).feedback[0]?.message).toBe('Newer bug');
    expect((await send(app, 'PATCH', '/api/feedback/999', { done: true })).status).toBe(404);
  });

  it('refuses an empty or unknown report', async () => {
    const app = appWith();
    expect((await send(app, 'POST', '/api/feedback', { kind: 'bug', message: '   ' })).status).toBe(
      400,
    );
    expect((await send(app, 'POST', '/api/feedback', { kind: 'rant', message: 'x' })).status).toBe(
      400,
    );
  });

  it('keeps only a page on this site, so a report can’t carry a link elsewhere', async () => {
    const app = appWith();
    for (const page of [
      '@evil.example/login',
      '//evil.example',
      'https://evil.example',
      'javascript:alert(1)',
    ]) {
      expect(
        (await send(app, 'POST', '/api/feedback', { kind: 'bug', message: 'x', page })).status,
      ).toBe(400);
    }
    expect(
      (
        await send(app, 'POST', '/api/feedback', {
          kind: 'bug',
          message: 'x',
          page: '/players?q=a',
        })
      ).status,
    ).toBe(201);
  });

  it('slows down someone sending many reports in a row', async () => {
    const app = appWith();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      statuses.push(
        (await send(app, 'POST', '/api/feedback', { kind: 'bug', message: `#${String(i)}` }))
          .status,
      );
    }
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
