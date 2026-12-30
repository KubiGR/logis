import {
  isBigEvent,
  knownDisposition,
  TOP_LISTS_LIMIT,
  type EventSizeRule,
  UNKNOWN_FILTER,
  type EventShadowGame,
  type PlayerSearchQuery,
  type PlayerSearchResponse,
  type TopListPlayer,
} from '@bcp/shared';
import { and, desc, eq, gte, inArray, lt, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { armyLists, events, games, players, teams, wh40kElo } from '../db/schema';
import { shadowGamesByPlayer, shadowRoundsOf } from '../lib/shadow-rounds';
import { latestQueueRowsByPlayer } from './fetch-queue';
import { armyRules, foreignDetachmentCheck } from './detachment-links';
import { fieldElos } from './field-elo';
import { storedCurrentList } from './lists';
import { listStateOf, teamRecordColumns, teamRecordOf } from './participants';

const DAY_MS = 86_400_000;
const roundedElo = (elo: number | undefined) => (elo === undefined ? null : Math.round(elo));
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Whether a player's detachments pass the filter: any listed one, or (`exact`) exactly the listed
 * set, as an archetype row counts them; `(unknown)` matches a player without detachments or with
 * one that isn't English, as Meta counts them.
 */
function detachmentsMatch(
  query: PlayerSearchQuery,
  detachments: string[],
  foreign: (name: string) => boolean,
): boolean {
  const wanted = query.detachments;
  if (wanted.length === 0) return true;
  if (detachments.length === 0 || detachments.some(foreign)) {
    if (wanted.includes(UNKNOWN_FILTER)) return true;
  }
  if (detachments.length === 0) return false;
  if (query.detachmentsMatch === 'exact') {
    const key = (list: string[]) => [...list].sort().join('\u0000');
    return key(detachments) === key(wanted);
  }
  return detachments.some((name) => wanted.includes(name));
}

/** Any chosen value matches; `(unknown)` matches a missing one. */
const anyOf = (chosen: string[], value: string | null) =>
  chosen.length === 0 ||
  (value === null ? chosen.includes(UNKNOWN_FILTER) : chosen.includes(value));

const sorted = (values: Iterable<string>) =>
  [...new Set(values)].sort((a, b) => a.localeCompare(b));

/** The Shadow Round games of these events, by player; `phases` and `roundLabels` name the rounds. */
async function findShadowGames(
  db: Db,
  searched: ({ id: string } & Parameters<typeof shadowRoundsOf>[0])[],
): Promise<Map<string, EventShadowGame[]>> {
  const withShadowRounds = searched.flatMap((event) => {
    const rounds = [...shadowRoundsOf(event)];
    return rounds.length === 0 ? [] : [{ id: event.id, rounds }];
  });
  if (withShadowRounds.length === 0) return new Map();
  const [shadowGames, named] = await Promise.all([
    db
      .select({
        a: games.playerAId,
        b: games.playerBId,
        result: games.result,
        round: games.round,
        vpA: games.vpA,
        vpB: games.vpB,
        gamePointsA: games.gamePointsA,
        gamePointsB: games.gamePointsB,
      })
      .from(games)
      .where(
        or(
          ...withShadowRounds.map(({ id, rounds }) =>
            and(eq(games.eventId, id), inArray(games.round, rounds)),
          ),
        ),
      )
      .orderBy(games.round),
    db
      .select({ id: players.id, name: players.name })
      .from(players)
      .where(
        inArray(
          players.eventId,
          withShadowRounds.map(({ id }) => id),
        ),
      ),
  ]);
  return shadowGamesByPlayer(shadowGames, new Map(named.map(({ id, name }) => [id, name])));
}

/**
 * Players of big events starting in the range (default: the last 90 days) who played at least
 * `minRounds` games when set (a player who dropped, or an event still running, falls short), who
 * went X-n or better in regular rounds, or won a Shadow Round (unless only X-0 is asked for): at
 * WCW that leads to the championship bracket, whose 32 players place above everyone else whatever
 * they lose in it. Filtered by faction (the guessed army counts), disposition and detachment (only
 * read lists). Shadow Round winners first, then the best record: fewest losses (X-0, then X-1, like
 * the record filter), then most wins, then most draws; then newest event; at most TOP_LISTS_LIMIT.
 * One query for the qualifying players; list states only for the rows returned.
 */
export async function searchTopLists(
  db: Db,
  query: PlayerSearchQuery,
  rule: EventSizeRule,
  today: Date,
): Promise<PlayerSearchResponse> {
  const rules = await armyRules(db);
  const to = query.to ?? isoDay(today);
  const from = query.from ?? isoDay(new Date(today.getTime() - 90 * DAY_MS));
  const end = new Date(`${to}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  const inRange = (
    await db
      .select({
        id: events.id,
        roundCount: events.roundCount,
        playerCount: events.playerCount,
        isTeamEvent: events.isTeamEvent,
        phases: events.phases,
        roundLabels: events.roundLabels,
      })
      .from(events)
      .where(
        and(gte(events.startDate, new Date(`${from}T00:00:00.000Z`)), lt(events.startDate, end)),
      )
  ).filter(
    (event) =>
      isBigEvent(event, rule) &&
      (query.minRounds === undefined || event.roundCount >= query.minRounds) &&
      (query.type === undefined ||
        query.type === 'all' ||
        event.isTeamEvent === (query.type === 'teams')),
  );
  const ids = inRange.map((event) => event.id);
  if (ids.length === 0) {
    return {
      players: [],
      truncated: false,
      factionOptions: [],
      detachmentOptions: [],
      eventsInRange: 0,
      eventsLoaded: 0,
    };
  }

  const shadowGamesOf = await findShadowGames(db, inRange);
  const shadowWinners = [...shadowGamesOf].flatMap(([playerId, played]) =>
    played.some(({ outcome }) => outcome === 'win' || outcome === 'bye') ? [playerId] : [],
  );
  const withinLosses = lte(players.losses, query.maxLosses);

  const [loaded, rows, foreign] = await Promise.all([
    db
      .selectDistinct({ eventId: players.eventId })
      .from(players)
      .where(inArray(players.eventId, ids)),
    db
      .select({
        id: players.id,
        eventId: players.eventId,
        name: players.name,
        bcpUserId: players.bcpUserId,
        teamId: players.teamId,
        teamName: teams.name,
        teamPlacing: teams.placing,
        ...teamRecordColumns,
        faction: players.faction,
        parentFaction: players.parentFaction,
        placing: players.placing,
        wins: players.wins,
        losses: players.losses,
        draws: players.draws,
        dropped: players.dropped,
        disposition: players.disposition,
        group: players.groupId,
        region: players.region,
        pod: players.pod,
        countryCode: players.countryCode,
        listId: players.listId,
        storedListId: armyLists.listId,
        parsedArmy: armyLists.parsedArmy,
        detachments: armyLists.detachments,
        parsedDisposition: armyLists.parsedDisposition,
        eventName: events.name,
        eventStartDate: events.startDate,
        eventPlayerCount: events.playerCount,
        eventTeamCount: events.teamCount,
      })
      .from(players)
      .innerJoin(events, sql`${events.id} = ${players.eventId}`)
      .leftJoin(teams, sql`${teams.id} = ${players.teamId}`)
      .leftJoin(armyLists, storedCurrentList)
      .leftJoin(wh40kElo, eq(wh40kElo.userId, players.bcpUserId))
      .where(
        and(
          inArray(players.eventId, ids),
          query.maxLosses === 0 || shadowWinners.length === 0
            ? withinLosses
            : or(withinLosses, inArray(players.id, shadowWinners)),
          // qualifiesForMaxLosses: at least one game played; with a minimum, that many.
          gte(sql`${players.wins} + ${players.losses} + ${players.draws}`, query.minRounds ?? 1),
        ),
      )
      // Shadow Round winners first; then the best record: fewest losses, then most wins, then most
      // draws; on the same record the higher wh40k-elo first (unrated last), then newest.
      .orderBy(
        ...(shadowWinners.length === 0 ? [] : [desc(inArray(players.id, shadowWinners))]),
        players.losses,
        desc(players.wins),
        desc(players.draws),
        sql`${wh40kElo.elo} desc nulls last`,
        desc(events.startDate),
        players.name,
      ),
    query.detachments.includes(UNKNOWN_FILTER)
      ? foreignDetachmentCheck(db)
      : (_name: string) => false,
  ]);

  const qualifying = rows.map((row) => ({
    row,
    ...rules.army(row.faction, row.parsedArmy, row.detachments ?? []),
    disposition: row.disposition ?? knownDisposition(row.parsedDisposition),
    detachments: row.detachments ?? [],
  }));
  const matching = qualifying.filter(
    (player) =>
      anyOf(query.factions, player.faction) &&
      anyOf(query.dispositions, player.disposition) &&
      detachmentsMatch(query, player.detachments, foreign),
  );
  const page = matching.slice(0, TOP_LISTS_LIMIT);

  const pageEventIds = [...new Set(page.map((player) => player.row.eventId))];
  const strengths = await fieldElos(db, pageEventIds);
  // Queue states only for the events on this page.
  const queues = new Map(
    await Promise.all(
      pageEventIds.map(
        async (eventId) => [eventId, await latestQueueRowsByPlayer(db, eventId)] as const,
      ),
    ),
  );
  const result: TopListPlayer[] = page.map(
    ({ row, faction, factionGuessed, disposition, detachments }) => {
      const shadowGames = shadowGamesOf.get(row.id);
      return {
        bcpId: row.id,
        name: row.name,
        bcpUserId: row.bcpUserId,
        teamName: row.teamName,
        teamId: row.teamId,
        teamPlacing: row.teamPlacing,
        teamRecord: teamRecordOf(row),
        faction,
        factionGuessed,
        parentFaction: row.parentFaction,
        placing: row.placing,
        wins: row.wins,
        losses: row.losses,
        draws: row.draws,
        dropped: row.dropped,
        disposition,
        detachments,
        group: row.group,
        region: row.region,
        pod: row.pod,
        countryCode: row.countryCode,
        ...listStateOf(row.listId, row.storedListId, queues.get(row.eventId)?.get(row.id)),
        eventId: row.eventId,
        eventName: row.eventName,
        eventStartDate: row.eventStartDate.toISOString(),
        eventPlayerCount: row.eventPlayerCount,
        eventTeamCount: row.eventTeamCount,
        eventFieldElo: roundedElo(strengths.get(row.eventId)),
        ...(shadowGames && { shadowGames }),
      };
    },
  );

  return {
    players: result,
    truncated: matching.length > TOP_LISTS_LIMIT,
    factionOptions: sorted(qualifying.flatMap((p) => (p.faction === null ? [] : [p.faction]))),
    // The chosen factions' detachments only (all factions' when none is chosen), and only real
    // ones: no translations, misspellings or another army's.
    detachmentOptions: sorted(
      qualifying
        .filter((player) => anyOf(query.factions, player.faction))
        .flatMap((player) =>
          player.detachments.filter((name) => rules.offered(player.faction, name)),
        ),
    ),
    eventsInRange: inRange.length,
    eventsLoaded: loaded.length,
  };
}
