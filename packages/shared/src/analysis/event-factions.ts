import { gameOutcome } from '../domain';
import { isAllegiance } from '../factions';
import type { EventFactionRow } from './matchup-schemas';
import type { MatchupGame } from './matchups';

/** A faction needs this many games (mirrors left out) for its event win rate. */
export const MIN_EVENT_FACTION_GAMES = 10;

/** One player of an event: the faction they count under (see `armyRules`) and their record. */
export interface EventFactionPlayer {
  faction: string | null;
  parentFaction: string | null;
  wins: number;
  losses: number;
  draws: number;
  dropped: boolean;
}

const known = (faction: string | null | undefined): faction is string =>
  faction !== null && faction !== undefined && !isAllegiance(faction);

/**
 * Each faction at one event, most players first: players, games against other factions and the
 * win rate over them (draws half; null under MIN_EVENT_FACTION_GAMES), and how many of its
 * players still in the event are unbeaten (X-0) or have one loss (X-1), draws counting as neither.
 * Players without a faction (or with only an allegiance) are left out.
 */
export function computeEventFactions(
  players: EventFactionPlayer[],
  games: MatchupGame[],
): EventFactionRow[] {
  const rows = new Map<string, EventFactionRow & { score: number }>();
  const rowOf = (faction: string) => {
    let row = rows.get(faction);
    if (!row) {
      row = {
        faction,
        parentFaction: null,
        players: 0,
        games: 0,
        winRate: null,
        xZero: 0,
        xOne: 0,
        score: 0,
      };
      rows.set(faction, row);
    }
    return row;
  };

  for (const player of players) {
    if (!known(player.faction)) continue;
    const row = rowOf(player.faction);
    row.players += 1;
    row.parentFaction ??= player.parentFaction;
    const played = player.wins + player.losses + player.draws;
    if (player.dropped || player.draws > 0 || played === 0) continue;
    if (player.losses === 0) row.xZero += 1;
    else if (player.losses === 1) row.xOne += 1;
  }

  for (const game of games) {
    const a = game.a.faction;
    const b = game.b?.faction;
    if (!known(a) || !known(b) || a === b || game.result === null) continue;
    for (const [faction, side] of [
      [a, 'a'],
      [b, 'b'],
    ] as const) {
      const outcome = gameOutcome(game.result, side);
      const row = rowOf(faction);
      row.games += 1;
      row.score += outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
    }
  }

  return [...rows.values()]
    .map(({ score, ...row }) => ({
      ...row,
      winRate: row.games >= MIN_EVENT_FACTION_GAMES ? score / row.games : null,
    }))
    .sort((x, y) => y.players - x.players || x.faction.localeCompare(y.faction));
}
