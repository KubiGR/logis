import { BCP_FACTIONS, type DetachmentsStatus } from '@bcp/shared';
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { factionDetachments } from '../db/schema';
import fallback from '../rules/40kdc-detachments.json' with { type: 'json' };

/** Read the effective catalog without persisting or overwriting anything with fallback data. */
async function detachmentCatalog(db: Db) {
  const rows = await db
    .select()
    .from(factionDetachments)
    .orderBy(asc(factionDetachments.faction), asc(factionDetachments.name));
  const byFaction = new Map<string, string[]>();
  for (const row of rows)
    byFaction.set(row.faction, [...(byFaction.get(row.faction) ?? []), row.name]);
  const fallbackFactions: string[] = [];
  for (const [faction, names] of Object.entries(fallback)) {
    if (byFaction.has(faction)) continue;
    fallbackFactions.push(faction);
    byFaction.set(faction, [...names]);
  }
  return { byFaction, fallbackFactions };
}

/** Faction → known detachments, preferring the stored 39k.pro catalog for that faction. */
export async function detachmentsByFaction(db: Db): Promise<Map<string, string[]>> {
  return (await detachmentCatalog(db)).byFaction;
}

/**
 * Each read faction's detachments replace its old ones; a faction read with none, or not read,
 * keeps what it had (a faction never drops out because one read missed it).
 */
export async function replaceFactionDetachments(
  db: Pick<Db, 'delete' | 'insert'>,
  byFaction: Map<string, string[]>,
): Promise<void> {
  for (const [faction, names] of byFaction) {
    if (names.length === 0) continue;
    await db.delete(factionDetachments).where(eq(factionDetachments.faction, faction));
    await db.insert(factionDetachments).values(names.map((name) => ({ faction, name })));
  }
}

/** Each covered faction's detachment count (A→Z), and BCP's factions with none known. */
export async function detachmentsStatus(db: Db): Promise<DetachmentsStatus> {
  const { byFaction, fallbackFactions } = await detachmentCatalog(db);
  return {
    factions: [...byFaction]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([faction, names]) => ({ faction, detachments: names.length })),
    uncovered: BCP_FACTIONS.filter((faction) => !byFaction.has(faction)),
    fallbackFactions,
  };
}
