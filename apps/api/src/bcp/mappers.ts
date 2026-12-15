import type {
  ArmyList,
  EventSummary,
  Game,
  GameResult,
  PhaseRoundStatus,
  Player,
  Side,
  Team,
  TeamMatchup,
  TournamentPhase,
} from '@bcp/shared';
import {
  toNumberOrNull,
  type RawArmyList,
  type RawEventDetail,
  type RawEventGame,
  type RawEventSearchItem,
  type RawGameSummary,
  type RawPairing,
  type RawPlayer,
  type RawTeam,
  type RawTeamPairing,
} from './raw';

/** BCP's numeric game results. */
const BCP_WIN = 2;
const BCP_DRAW = 1;
const BCP_LOSS = 0;

const toIso = (value: string): string => new Date(value).toISOString();

export function mapEventSearchItem(raw: RawEventSearchItem): EventSummary {
  const isTeamEvent = raw.teamEvent ?? false;
  const city = raw.city?.trim();
  return {
    bcpId: raw.id,
    name: raw.name.trim(),
    startDate: toIso(raw.eventDate),
    endDate: raw.eventEndDate ? toIso(raw.eventEndDate) : null,
    country: raw.country ?? null,
    city: city === undefined || city === '' ? null : city, // event detail may still know better
    playerCount: raw.totalPlayers ?? 0,
    teamCount: isTeamEvent && raw.totalTeamPlayers ? raw.totalTeamPlayers : null,
    isTeamEvent,
    isOnline: raw.isOnlineEvent ?? false,
    roundCount: raw.numberOfRounds ?? 0,
    ended: raw.ended ?? false,
    hideLists: raw.hideLists ?? false,
  };
}

export function mapEventDetail(raw: RawEventDetail): EventSummary {
  const isTeamEvent = raw.format?.teamEvent ?? false;
  const roundCount = raw.status?.numberOfRounds ?? 0;
  const phaseRounds = raw.phases.flatMap((phase) => phase.rounds);
  const extraRounds = [
    ...new Set(
      phaseRounds
        .map(({ round }) => round)
        .filter((round): round is number => round !== null && round > 0)
        .filter((round) => !(Number.isInteger(round) && round <= roundCount)),
    ),
  ].sort((a, b) => a - b);
  // BCP's own names for rounds, such as "Shadow Round"; a plain "Round N" adds nothing.
  const roundLabels: Record<string, string> = {};
  for (const { round, label } of phaseRounds) {
    if (round === null || round <= 0 || label === null || label === `Round ${String(round)}`) {
      continue;
    }
    roundLabels[String(round)] = label.slice(0, 60);
  }
  return {
    bcpId: raw.id,
    name: raw.name.trim(),
    startDate: toIso(raw.dates.start),
    endDate: raw.dates.end ? toIso(raw.dates.end) : null,
    country: raw.location?.country ?? null,
    city: raw.location?.city ?? null,
    playerCount: raw.playerCounts?.total ?? 0,
    teamCount: isTeamEvent ? (raw.teamPlayerCounts?.total ?? null) : null,
    isTeamEvent,
    isOnline: raw.isOnlineEvent ?? false,
    roundCount,
    extraRounds,
    roundLabels,
    phases: mapPhases(raw.phases),
    ended: raw.status?.ended ?? false,
    hideLists: raw.flags?.hideLists ?? false,
  };
}

/** A round with an end time is done: BCP keeps some finished rounds "active" (WCW 3, 4 and 5). */
function phaseRoundStatus(status: string | null, ended: string | null): PhaseRoundStatus {
  if (status === 'finalized' || ended !== null) return 'done';
  return status === 'active' ? 'live' : 'upcoming';
}

/** BCP's phases in our own shape. A phase without a number, or a round without one, is skipped. */
function mapPhases(phases: RawEventDetail['phases']): TournamentPhase[] {
  return phases.flatMap(({ phase, label, type, config, rounds }) => {
    if (phase === null) return [];
    // A group phase with a shadow round sends its top N there; otherwise N qualify outright.
    const shadowPlayers = config?.shadowRound?.playersPerPool ?? null;
    return [
      {
        phase,
        label: (label ?? `Phase ${String(phase)}`).slice(0, 60),
        type: type?.slice(0, 60) ?? null,
        rounds: rounds.flatMap((round) =>
          round.round === null
            ? []
            : [
                {
                  round: round.round,
                  label: round.label?.slice(0, 60) ?? null,
                  status: phaseRoundStatus(round.status, round.ended),
                  shadow: round.shadow,
                },
              ],
        ),
        qualifiersPerGroup: shadowPlayers ?? config?.qualifiersPerPool ?? null,
        shadowAfterRound:
          config?.shadowRound?.afterRound ?? config?.championship?.shadowRound?.afterRound ?? null,
      },
    ];
  });
}

function tallyRecord(games: RawGameSummary[] | null | undefined) {
  const record = { wins: 0, losses: 0, draws: 0 };
  for (const game of games ?? []) {
    if (game.gameResult === BCP_WIN) record.wins += 1;
    else if (game.gameResult === BCP_DRAW) record.draws += 1;
    else if (game.gameResult === BCP_LOSS) record.losses += 1;
  }
  return record;
}

export function mapPlayer(raw: RawPlayer, eventId: string): Player {
  const name = [raw.user?.firstName, raw.user?.lastName].filter(Boolean).join(' ').trim();
  const disposition = raw.subFaction?.name?.trim() ?? '';
  return {
    bcpId: raw.id,
    eventBcpId: eventId,
    teamBcpId: raw.teamPlayerId ?? null,
    name: name || 'Unknown player',
    bcpUserId: raw.user?.id ?? null,
    faction: raw.faction?.name ?? null,
    parentFaction: raw.faction?.parentFaction?.name ?? null,
    placing: raw.placing ?? null,
    ...tallyRecord(raw.total_games),
    dropped: raw.dropped ?? false,
    listBcpId: raw.listId ?? null,
    disposition: disposition === '' ? null : disposition,
    group: raw.groupID,
    region: raw.groupName,
    pod: raw.podNum,
    countryCode: raw.countryCode,
  };
}

/** Swiss games are stage 0 and bracket (pod) games stage 1, so pods sort after the swiss rounds. */
const stageOf = (game: RawGameSummary) => (game.pod ? 1 : 0);

export function mapTeam(raw: RawTeam, eventId: string): Team {
  const name = raw.name?.trim() ?? '';
  const games = [...(raw.total_games ?? [])].sort(
    (a, b) => stageOf(a) - stageOf(b) || a.gameNum - b.gameNum,
  );
  return {
    bcpId: raw.id,
    eventBcpId: eventId,
    name: name === '' ? 'Unknown team' : name,
    placing: raw.placing ?? null,
    ...tallyRecord(raw.total_games),
    roundPoints: games.map((game) => game.gamePoints ?? 0),
  };
}

export function mapTeamPairing(raw: RawTeamPairing, eventId: string): TeamMatchup | null {
  if (!raw.teamPlayer1) return null;
  return {
    bcpId: raw.id,
    eventBcpId: eventId,
    round: raw.round,
    tableNo: raw.table ?? null,
    teamABcpId: raw.teamPlayer1.id,
    teamBBcpId: raw.teamPlayer2?.id ?? null,
    pointsA: raw.player1Game?.points ?? null,
    pointsB: raw.player2Game?.points ?? null,
  };
}

function toGameResult(a: number | null, b: number | null, hasOpponent: boolean): GameResult | null {
  if (a === BCP_WIN) return 'a_win';
  if (b === BCP_WIN) return 'b_win';
  if (a === BCP_DRAW && b === BCP_DRAW) return 'draw';
  if (hasOpponent && a === BCP_LOSS && b === BCP_LOSS) return 'double_loss';
  return null;
}

function firstTurn(meta: Record<string, unknown>): Side | null {
  if (meta['p1-firstTurn'] === true) return 'a';
  if (meta['p2-firstTurn'] === true) return 'b';
  return null;
}

export function mapPairing(raw: RawPairing, eventId: string): Game | null {
  const playerA = raw.player1Id ?? raw.player1?.id;
  if (!playerA) return null;
  const playerB = raw.player2Id ?? raw.player2?.id ?? null;
  const meta = raw.metaData ?? {};
  const stat = (player: 1 | 2, name: string) => toNumberOrNull(meta[`p${player}-${name}`]);
  return {
    bcpId: raw.id,
    eventBcpId: eventId,
    round: raw.round,
    tableNo: raw.table ?? null,
    teamMatchupBcpId: raw.teamPairingId ?? null,
    playerABcpId: playerA,
    playerBBcpId: playerB,
    vpA: stat(1, 'victoryPoints'),
    vpB: stat(2, 'victoryPoints'),
    primaryA: stat(1, 'primary'),
    primaryB: stat(2, 'primary'),
    secondaryA: stat(1, 'secondary'),
    secondaryB: stat(2, 'secondary'),
    gamePointsA: stat(1, 'gamePoints'),
    gamePointsB: stat(2, 'gamePoints'),
    firstTurn: firstTurn(meta),
    result: toGameResult(stat(1, 'gameResult'), stat(2, 'gameResult'), playerB !== null),
  };
}

/**
 * An event-level pairing carries each side's result and game points. Detailed scorecard stats
 * come from the paginated feed. Use the requested round when the pairing omits its round number.
 */
export function mapEventGame(raw: RawEventGame, eventId: string, round: number): Game | null {
  const playerA = raw.player1Id ?? raw.player1?.id;
  if (!playerA) return null;
  const playerB = raw.player2Id ?? raw.player2?.id ?? null;
  const pointsA = raw.player1Game?.points ?? null;
  const pointsB = raw.player2Game?.points ?? null;
  const result = toGameResult(
    raw.player1Game?.result ?? null,
    raw.player2Game?.result ?? null,
    playerB !== null,
  );
  return {
    bcpId: raw.id,
    eventBcpId: eventId,
    round: raw.round ?? round,
    tableNo: raw.table ?? null,
    teamMatchupBcpId: raw.teamPairingId ?? null,
    playerABcpId: playerA,
    playerBBcpId: playerB,
    vpA: null,
    vpB: null,
    primaryA: null,
    primaryB: null,
    secondaryA: null,
    secondaryB: null,
    gamePointsA: pointsA,
    gamePointsB: pointsB,
    firstTurn: null,
    result,
  };
}

export function mapArmyList(raw: RawArmyList): ArmyList {
  const text = raw.armyListText?.trim();
  return { bcpId: raw.id, text: text === undefined || text === '' ? null : text };
}
