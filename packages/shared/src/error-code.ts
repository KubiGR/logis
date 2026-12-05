import { z } from 'zod';

export const ApiErrorCodeSchema = z.enum([
  'BCP_UNAVAILABLE',
  'BCP_RATE_LIMITED',
  'BCP_SCHEMA_MISMATCH',
  'BCP_AUTH',
  'NOT_FOUND',
  'VALIDATION_ERROR',
  'INTERNAL',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'RATE_LIMITED',
  /** An admin blocked the event: nothing is fetched for it until it's unblocked. */
  'EVENT_BLOCKED',
  /** The service API's player list: Logis holds no army list for that player. */
  'NO_LIST',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;
