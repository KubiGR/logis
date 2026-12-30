import { qualifiesForMaxLosses, tally, type EventPlayer } from '@bcp/shared';

/** An empty list means no filter; otherwise any listed value matches. */
export interface PlayerFilter {
  query: string;
  factions: string[];
  dispositions: string[];
  /** Only players with a fetched, readable list have detachments. */
  detachments: string[];
  maxLosses: number | null;
  /** Grouped events: one group or region, or null for all. */
  group?: number | null;
  region?: string | null;
}

const anyOf = (chosen: string[], value: string | null) =>
  chosen.length === 0 || (value !== null && chosen.includes(value));

/**
 * Players whose name or team contains the query (case-insensitive), in any chosen faction and any
 * chosen disposition, within the loss limit. Filters combine with AND.
 */
export function filterPlayers(
  players: EventPlayer[],
  {
    query,
    factions,
    dispositions,
    detachments,
    maxLosses,
    group = null,
    region = null,
  }: PlayerFilter,
): EventPlayer[] {
  const needle = query.trim().toLocaleLowerCase();
  const matchesText = (player: EventPlayer) =>
    needle === '' ||
    player.name.toLocaleLowerCase().includes(needle) ||
    (player.teamName?.toLocaleLowerCase().includes(needle) ?? false);
  return players.filter(
    (player) =>
      anyOf(factions, player.faction) &&
      anyOf(dispositions, player.disposition) &&
      (detachments.length === 0 || player.detachments.some((name) => detachments.includes(name))) &&
      (group === null || player.group === group) &&
      (region === null || player.region === region) &&
      matchesText(player) &&
      (maxLosses === null || qualifiesForMaxLosses(player, maxLosses)),
  );
}

/** The factions present, alphabetically, for the faction filter. */
export function factionsOf(players: EventPlayer[]): string[] {
  const factions = new Set(players.flatMap((player) => (player.faction ? [player.faction] : [])));
  return [...factions].sort((a, b) => a.localeCompare(b));
}

/** The dispositions present, alphabetically, for the disposition filter. */
export function dispositionsOf(players: EventPlayer[]): string[] {
  const dispositions = new Set(
    players.flatMap((player) => (player.disposition ? [player.disposition] : [])),
  );
  return [...dispositions].sort((a, b) => a.localeCompare(b));
}

/** The groups present, in number order, for the group filter. */
export function groupsOf(players: { group?: number | null }[]): number[] {
  const groups = new Set(
    players.flatMap((player) => (typeof player.group === 'number' ? [player.group] : [])),
  );
  return [...groups].sort((a, b) => a - b);
}

/** The regions present, alphabetically, for the region filter. */
export function regionsOf(players: EventPlayer[]): string[] {
  const regions = new Set(players.flatMap((player) => (player.region ? [player.region] : [])));
  return [...regions].sort((a, b) => a.localeCompare(b));
}

export const groupLabel = (group: number) => `Group ${String(group)}`;

/**
 * The detachments to offer: those of the chosen factions' players (everyone's when none is
 * chosen), plus any already picked, A to Z.
 */
export function detachmentsOf(
  players: EventPlayer[],
  factions: string[] = [],
  picked: string[] = [],
): string[] {
  const ofChosen = players.filter(
    (player) =>
      factions.length === 0 || (player.faction !== null && factions.includes(player.faction)),
  );
  return [...new Set([...ofChosen.flatMap((player) => player.detachments), ...picked])].sort(
    (a, b) => a.localeCompare(b),
  );
}

export function formatRecord(player: Pick<EventPlayer, 'wins' | 'losses' | 'draws'>): string {
  return `${player.wins}-${player.losses}-${player.draws}`;
}

/** The record with completed Shadow Round games added; null when the player has none. */
export function overallRecord(
  player: Pick<EventPlayer, 'wins' | 'losses' | 'draws' | 'shadowGames'>,
): string | null {
  const shadow = tally(
    (player.shadowGames ?? []).map(({ outcome }) => ({ outcome, points: null })),
  );
  if (shadow.wins + shadow.losses + shadow.draws === 0) return null;
  return formatRecord({
    wins: player.wins + shadow.wins,
    losses: player.losses + shadow.losses,
    draws: player.draws + shadow.draws,
  });
}

/** Offered result filters: X-0 up to X-(rounds-1), never more than X-5. */
export function lossOptions(roundCount: number): number[] {
  const highest = Math.min(roundCount - 1, 5);
  return Array.from({ length: Math.max(highest + 1, 0) }, (_, losses) => losses);
}

/**
 * Lists a queue request would add: not fetched yet (or failed, except "no list on BCP", which the
 * server doesn't queue in bulk), passing the loss limit if any.
 */
export function missingListCount(players: EventPlayer[], maxLosses: number | null): number {
  return players.filter(
    (player) =>
      (player.listStatus === 'available' ||
        (player.listStatus === 'failed' && player.listErrorCode !== 'NO_LIST')) &&
      (maxLosses === null || qualifiesForMaxLosses(player, maxLosses)),
  ).length;
}

/** Missing lists among the players of the chosen teams (same rule as `missingListCount`). */
export function missingListCountFor(players: EventPlayer[], teamIds: Set<string>): number {
  return missingListCount(
    players.filter((player) => player.teamId !== null && teamIds.has(player.teamId)),
    null,
  );
}

export const lossLabel = (losses: number) => (losses === 0 ? 'X-0 only' : `X-${losses} or better`);

export interface PlayerGroup {
  teamId: string | null;
  teamName: string;
  teamPlacing: number | null;
  teamRecord: EventPlayer['teamRecord'];
  players: EventPlayer[];
}

/**
 * Players grouped by team, teams in BCP placing order (unplaced teams after, by name), players
 * without a team last. Player order within a group is kept.
 */
export function groupPlayersByTeam(players: EventPlayer[]): PlayerGroup[] {
  const groups = new Map<string | null, PlayerGroup>();
  for (const player of players) {
    const group = groups.get(player.teamId) ?? {
      teamId: player.teamId,
      teamName: player.teamId === null ? 'No team' : (player.teamName ?? 'Unknown team'),
      teamPlacing: player.teamPlacing,
      teamRecord: player.teamRecord,
      players: [],
    };
    group.players.push(player);
    groups.set(player.teamId, group);
  }
  const rank = (group: PlayerGroup) =>
    group.teamId === null ? 2 : group.teamPlacing === null ? 1 : 0;
  return [...groups.values()].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.teamPlacing ?? 0) - (b.teamPlacing ?? 0) ||
      a.teamName.localeCompare(b.teamName),
  );
}

/** Offered "Top N" choices: players 8/16/32, teams 4/8, each only when smaller than the field. */
export const TOP_PLAYER_CHOICES = [8, 16, 32] as const;
export const TOP_TEAM_CHOICES = [4, 8] as const;

export function topChoices(choices: readonly number[], fieldSize: number): number[] {
  return choices.filter((n) => n < fieldSize);
}

/** Missing lists among players placed N or better (ties included; unplaced players never). */
export function missingListCountTop(players: EventPlayer[], n: number): number {
  return missingListCount(
    players.filter((player) => player.placing !== null && player.placing <= n),
    null,
  );
}

/** Missing lists among the players of teams placed N or better. */
export function missingListCountTopTeams(players: EventPlayer[], n: number): number {
  return missingListCount(
    players.filter((player) => player.teamPlacing !== null && player.teamPlacing <= n),
    null,
  );
}
