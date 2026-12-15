import { z } from 'zod';

/** Which side of a pairing: player/team A (BCP "player1") or B ("player2"). */
export const SideSchema = z.enum(['a', 'b']);
export type Side = z.infer<typeof SideSchema>;

export const GameResultSchema = z.enum(['a_win', 'b_win', 'draw', 'double_loss']);
export type GameResult = z.infer<typeof GameResultSchema>;

/** A recorded result from one player's side. */
export function gameOutcome(result: GameResult, side: Side): 'win' | 'draw' | 'loss' {
  if (result === 'draw') return 'draw';
  return result === (side === 'a' ? 'a_win' : 'b_win') ? 'win' : 'loss';
}

/** Where a round of a phased event stands: finalized or ended is done, otherwise `active` is live. */
export const PhaseRoundStatusSchema = z.enum(['done', 'live', 'upcoming']);
export type PhaseRoundStatus = z.infer<typeof PhaseRoundStatusSchema>;

/** One phase of a phased event, such as WCW's "Group Phase" (rounds 1–4 and Shadow Round 4.5). */
export const TournamentPhaseSchema = z.object({
  phase: z.number(),
  label: z.string(),
  /** BCP's phase type, such as "group_phase" or "pod_phase"; unknown types are kept as text. */
  type: z.string().nullable(),
  rounds: z.array(
    z.object({
      round: z.number(),
      /** BCP's name for the round, such as "Round 1" or "Shadow Round". */
      label: z.string().nullable(),
      status: PhaseRoundStatusSchema,
      /** A shadow round, such as WCW's 4.5 for each group's top 4. */
      shadow: z.boolean(),
    }),
  ),
  /** Players per group who go through (WCW: the top 4 play the Shadow Round). */
  qualifiersPerGroup: z.number().nullable(),
  /** The round after which the phase's shadow round is played (WCW: 4, then 6). */
  shadowAfterRound: z.number().nullable(),
});
export type TournamentPhase = z.infer<typeof TournamentPhaseSchema>;

/** A tournament as we know it, from BCP search results or event detail. */
export const EventSummarySchema = z.object({
  bcpId: z.string().min(1),
  name: z.string(),
  startDate: z.iso.datetime(),
  endDate: z.iso.datetime().nullable(),
  country: z.string().nullable(),
  city: z.string().nullable(),
  playerCount: z.number().int().nonnegative(),
  /** Teams in a team event. Search results carry it too now; null for singles. */
  teamCount: z.number().int().nonnegative().nullable(),
  isTeamEvent: z.boolean(),
  isOnline: z.boolean(),
  roundCount: z.number().int().nonnegative(),
  /**
   * Rounds BCP lists besides 1..roundCount, such as WCW's Shadow Round 4.5. Only event detail
   * knows them; undefined in search results.
   */
  extraRounds: z.array(z.number().positive()).optional(),
  /** BCP's names for rounds besides "Round N", by round ("4.5" → "Shadow Round"). Event detail only. */
  roundLabels: z.record(z.string(), z.string()).optional(),
  /** A phased event's phases, rounds and qualifying rules; [] for most events. Event detail only. */
  phases: z.array(TournamentPhaseSchema).optional(),
  ended: z.boolean(),
  hideLists: z.boolean(),
});
export type EventSummary = z.infer<typeof EventSummarySchema>;

/** A team's entry in one event. `roundPoints[i]` is the team score in round i + 1. */
export const TeamSchema = z.object({
  bcpId: z.string().min(1),
  eventBcpId: z.string().min(1),
  name: z.string(),
  placing: z.number().int().nullable(),
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  roundPoints: z.array(z.number()),
});
export type Team = z.infer<typeof TeamSchema>;

/** A player's entry in one event. */
export const PlayerSchema = z.object({
  bcpId: z.string().min(1),
  eventBcpId: z.string().min(1),
  teamBcpId: z.string().nullable(),
  name: z.string(),
  /** BCP's account id: the same person across events; null when BCP hides the user. */
  bcpUserId: z.string().nullable(),
  faction: z.string().nullable(),
  parentFaction: z.string().nullable(),
  placing: z.number().int().nullable(),
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  dropped: z.boolean(),
  listBcpId: z.string().nullable(),
  /** The army's disposition (BCP's subFaction), e.g. "Take and Hold". */
  disposition: z.string().nullable(),
  /** Grouped events (WCW): the player's group number. */
  group: z.number().int().nullable(),
  /** The region the player entered from (BCP's groupName); a group mixes regions. */
  region: z.string().nullable(),
  /** The player's pod in a pod phase; null before it. */
  pod: z.number().int().nullable(),
  /** ISO country code, when BCP has one. */
  countryCode: z.string().nullable(),
});
export type Player = z.infer<typeof PlayerSchema>;

/** Two teams paired against each other in one round. `teamBBcpId` is null for a bye. */
export const TeamMatchupSchema = z.object({
  bcpId: z.string().min(1),
  eventBcpId: z.string().min(1),
  round: z.number().positive(),
  tableNo: z.number().int().nullable(),
  teamABcpId: z.string().min(1),
  teamBBcpId: z.string().nullable(),
  pointsA: z.number().nullable(),
  pointsB: z.number().nullable(),
});
export type TeamMatchup = z.infer<typeof TeamMatchupSchema>;

/** One game between two players. Scores are null until entered. `playerBBcpId` is null for a bye. */
export const GameSchema = z.object({
  bcpId: z.string().min(1),
  eventBcpId: z.string().min(1),
  round: z.number().positive(),
  tableNo: z.number().int().nullable(),
  teamMatchupBcpId: z.string().nullable(),
  playerABcpId: z.string().min(1),
  playerBBcpId: z.string().nullable(),
  vpA: z.number().nullable(),
  vpB: z.number().nullable(),
  primaryA: z.number().nullable(),
  primaryB: z.number().nullable(),
  secondaryA: z.number().nullable(),
  secondaryB: z.number().nullable(),
  gamePointsA: z.number().nullable(),
  gamePointsB: z.number().nullable(),
  firstTurn: SideSchema.nullable(),
  result: GameResultSchema.nullable(),
});
export type Game = z.infer<typeof GameSchema>;

export const ArmyListSchema = z.object({
  bcpId: z.string().min(1),
  text: z.string().nullable(),
});
export type ArmyList = z.infer<typeof ArmyListSchema>;
