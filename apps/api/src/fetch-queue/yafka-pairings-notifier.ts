import type { Db } from '../db/client';
import { findTracker } from '../repo/service-trackers';

export function yafkaPairingsNotifier(db: Db, origin?: string, token?: string) {
  if (!origin || !token) return undefined;
  return async (eventId: string): Promise<void> => {
    const tracker = await findTracker(db, 'yafka', eventId);
    if (tracker?.refresh !== 'live') return;

    const url = new URL(
      `/api/integrations/logis/events/${encodeURIComponent(eventId)}/pairings`,
      origin,
    );
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status !== 204) throw new Error(`Yafka webhook responded with ${response.status}`);
  };
}
