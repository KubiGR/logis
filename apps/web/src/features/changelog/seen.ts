import type { ChangelogEntry } from './changelog';

/** Where this browser keeps the id of the newest entry it has seen. */
export const SEEN_KEY = 'logis:changelog:seen';

export function readSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export function writeSeen(id: string): void {
  try {
    localStorage.setItem(SEEN_KEY, id);
  } catch {
    // Private mode or storage full: the flag just comes back next visit.
  }
}

/**
 * The entries newer than the last one seen. A first visit gets only the latest, not the whole
 * history; an id no longer listed counts as up to date.
 */
export function unseenEntries(
  entries: readonly ChangelogEntry[],
  seen: string | null,
): readonly ChangelogEntry[] {
  if (seen === null) return entries.slice(0, 1);
  const index = entries.findIndex((entry) => entry.id === seen);
  return index === -1 ? [] : entries.slice(0, index);
}
