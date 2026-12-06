import { z } from 'zod';

export const FEEDBACK_KINDS = ['bug', 'improvement'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

/** POST /api/feedback: a bug or an idea someone reports from the page they're on. */
export const FeedbackCreateSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  message: z.string().trim().min(1, 'Say what happened or what you’d like').max(4000),
  /** The page's path and query ("/events/abc?tab=rounds"), so an admin can open it. */
  page: z
    .string()
    .trim()
    .max(500)
    // Only a path on this site: the admins open it, and the email puts the site's address before it.
    .refine((page) => page === '' || (page.startsWith('/') && !page.startsWith('//')), {
      message: 'Not a page on this site',
    })
    .default(''),
});
export type FeedbackCreate = z.input<typeof FeedbackCreateSchema>;

export const FeedbackSchema = z.object({
  id: z.number().int(),
  kind: z.enum(FEEDBACK_KINDS),
  message: z.string(),
  page: z.string(),
  /** Who sent it; null with logins off or once their account is removed. */
  username: z.string().nullable(),
  createdAt: z.string(),
  /** When an admin marked it done; null while open. */
  doneAt: z.string().nullable(),
});
export type Feedback = z.infer<typeof FeedbackSchema>;

/** GET /api/feedback (admins): open reports first, then done ones; newest first within each. */
export const FeedbackListSchema = z.object({ feedback: z.array(FeedbackSchema) });
export type FeedbackList = z.infer<typeof FeedbackListSchema>;

/** PATCH /api/feedback/:id (admins): mark done, or open again. */
export const FeedbackPatchSchema = z.object({ done: z.boolean() });
export type FeedbackPatch = z.infer<typeof FeedbackPatchSchema>;
