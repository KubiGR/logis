import type { Feedback, FeedbackKind } from '@bcp/shared';
import { asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { feedback } from '../db/schema';

type Row = typeof feedback.$inferSelect;

const toFeedback = (row: Row): Feedback => ({
  id: row.id,
  kind: row.kind,
  message: row.message,
  page: row.page,
  username: row.username,
  createdAt: row.createdAt.toISOString(),
  doneAt: row.doneAt?.toISOString() ?? null,
});

/** Saves a report; `user` is null with logins off. */
export async function addFeedback(
  db: Db,
  report: {
    kind: FeedbackKind;
    message: string;
    page: string;
    user: { id: number; username: string } | null;
  },
): Promise<Feedback> {
  const [row] = await db
    .insert(feedback)
    .values({
      kind: report.kind,
      message: report.message,
      page: report.page,
      userId: report.user?.id ?? null,
      username: report.user?.username ?? null,
    })
    .returning();
  if (row === undefined) throw new Error('Insert returned no row');
  return toFeedback(row);
}

/** Every report: the open ones first, newest first within each. */
export async function listFeedback(db: Db): Promise<Feedback[]> {
  const rows = await db
    .select()
    .from(feedback)
    .orderBy(asc(sql`${feedback.doneAt} is not null`), desc(feedback.createdAt), desc(feedback.id));
  return rows.map(toFeedback);
}

/** How many reports wait for an admin. */
export async function openFeedbackCount(db: Db): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(feedback)
    .where(isNull(feedback.doneAt));
  return row?.n ?? 0;
}

/** Marks a report done (now) or opens it again; false when there's no such report. */
export async function setFeedbackDone(
  db: Db,
  id: number,
  done: boolean,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(feedback)
    .set({ doneAt: done ? now : null })
    .where(eq(feedback.id, id))
    .returning({ id: feedback.id });
  return rows.length > 0;
}
