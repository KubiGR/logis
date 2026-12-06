import { FeedbackListSchema, FeedbackSchema, type FeedbackCreate } from '@bcp/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiGet, apiPatch, apiPost } from '../../api/client';

export const FEEDBACK_QUERY_KEY = ['feedback'] as const;

/** Every report, open ones first (admins only). */
export const feedbackQuery = queryOptions({
  queryKey: FEEDBACK_QUERY_KEY,
  queryFn: () => apiGet('/api/feedback', FeedbackListSchema),
});

export const sendFeedback = (report: FeedbackCreate) =>
  apiPost('/api/feedback', report, FeedbackSchema);

export const setFeedbackDone = (id: number, done: boolean) =>
  apiPatch(`/api/feedback/${String(id)}`, { done }, FeedbackListSchema);
