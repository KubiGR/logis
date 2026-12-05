import { z } from 'zod';
import { GameResultSchema, SideSchema } from '../domain';

const nullableNumber = z.number().nullable();
/** A BCP round number; in-between rounds such as WCW's Shadow Round 4.5 aren't whole. */
const round = z.number().positive();

/** A result from one side's point of view. A bye counts as a win in totals. */
export const OutcomeSchema = z.enum(['win', 'loss', 'draw', 'bye']);
export type Outcome = z.infer<typeof OutcomeSchema>;

export const TeamRefSchema = z.object({ id: z.string(), name: z.string() });
export type TeamRef = z.infer<typeof TeamRefSchema>;

export const PlayerRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  faction: z.string().nullable(),
  /** True when `faction` was read from the player's list because BCP has none. */
  factionGuessed: z.boolean(),
  teamId: z.string().nullable(),
  /** The army's disposition (BCP's subFaction), e.g. "Take and Hold". */
  disposition: z.string().nullable(),
  /** From the player's fetched list; empty when not fetched or not readable. */
  detachments: z.array(z.string()),
  /** Their BCP account, for their rank and Elo badges; null or absent when BCP hides it. */
  userId: z.string().nullable().optional(),
  /** Grouped events (WCW): the player's group, for narrowing a round; null or absent without. */
  group: z.number().int().nullable().optional(),
});
export type PlayerRef = z.infer<typeof PlayerRefSchema>;

export const GameViewSchema = z.object({
  id: z.string(),
  tableNo: z.number().int().nullable(),
  playerA: PlayerRefSchema,
  /** Null for a bye. */
  playerB: PlayerRefSchema.nullable(),
  gamePointsA: nullableNumber,
  gamePointsB: nullableNumber,
  vpA: nullableNumber,
  vpB: nullableNumber,
  firstTurn: SideSchema.nullable(),
  result: GameResultSchema.nullable(),
});
export type GameView = z.infer<typeof GameViewSchema>;

/** An unbeaten player and their game in the current round (null when they have none). */
export const TitleRaceEntrySchema = z.object({
  player: PlayerRefSchema,
  wins: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  game: z
    .object({
      /** Null for a bye. */
      opponent: PlayerRefSchema.nullable(),
      /** The player's score first: VP when BCP serves it, else game points. */
      points: z.tuple([nullableNumber, nullableNumber]),
      tableNo: z.number().int().nullable(),
      /** False while the game is still being played. */
      done: z.boolean(),
    })
    .nullable(),
});
export type TitleRaceEntry = z.infer<typeof TitleRaceEntrySchema>;

export const RecentResultSchema = z.object({
  game: GameViewSchema,
  round,
  reportedAt: z.iso.datetime(),
});
export type RecentResult = z.infer<typeof RecentResultSchema>;

/** A running event's title race and latest results. */
export const LiveResponseSchema = z.object({
  /** The highest round with stored games. */
  round: round.nullable(),
  titleRace: z.array(TitleRaceEntrySchema),
  /** Newest first, at most 10. */
  recent: z.array(RecentResultSchema),
});
export type LiveResponse = z.infer<typeof LiveResponseSchema>;

export const MatchupViewSchema = z.object({
  id: z.string(),
  tableNo: z.number().int().nullable(),
  teamA: TeamRefSchema,
  /** Null for a bye. */
  teamB: TeamRefSchema.nullable(),
  pointsA: nullableNumber,
  pointsB: nullableNumber,
  /** Team A's outcome; null until both scores are in. */
  outcomeA: OutcomeSchema.nullable(),
  games: z.array(GameViewSchema),
});
export type MatchupView = z.infer<typeof MatchupViewSchema>;

export const RoundViewSchema = z.object({
  round,
  bracket: z.boolean(),
  matchups: z.array(MatchupViewSchema),
  /** Games not under a stored team matchup (singles events). */
  games: z.array(GameViewSchema),
});
export type RoundView = z.infer<typeof RoundViewSchema>;

export const RoundsResponseSchema = z.object({
  /** False when team matchups are stored but BCP served no individual games. */
  gamesAvailable: z.boolean(),
  rounds: z.array(RoundViewSchema),
});
export type RoundsResponse = z.infer<typeof RoundsResponseSchema>;

export const RoundInfoSchema = z.object({ round, bracket: z.boolean() });
export type RoundInfo = z.infer<typeof RoundInfoSchema>;

/** W/L/D (byes count as wins) and summed points: team points for teams, game points for players. */
export const TotalsSchema = z.object({
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  points: z.number(),
});
export type Totals = z.infer<typeof TotalsSchema>;

export const StandingCellSchema = z.object({
  round,
  points: nullableNumber,
  outcome: OutcomeSchema.nullable(),
  opponent: TeamRefSchema.nullable(),
});
export type StandingCell = z.infer<typeof StandingCellSchema>;

export const StandingRowSchema = z.object({
  team: TeamRefSchema,
  placing: z.number().int().nullable(),
  /** One cell per entry of `rounds`; null when the team had no matchup that round. */
  perRound: z.array(StandingCellSchema.nullable()),
  totals: TotalsSchema,
});
export type StandingRow = z.infer<typeof StandingRowSchema>;

export const StandingsResponseSchema = z.object({
  rounds: z.array(RoundInfoSchema),
  teams: z.array(StandingRowSchema),
});
export type StandingsResponse = z.infer<typeof StandingsResponseSchema>;

export const PlayerRoundSchema = z.object({
  round,
  /** Null for a bye. */
  opponent: PlayerRefSchema.nullable(),
  outcome: OutcomeSchema.nullable(),
  gamePoints: nullableNumber,
  opponentGamePoints: nullableNumber,
  vp: nullableNumber,
  opponentVp: nullableNumber,
});
export type PlayerRound = z.infer<typeof PlayerRoundSchema>;

export const TeamPlayerRowSchema = z.object({
  player: PlayerRefSchema,
  /** One cell per entry of `rounds`; null when the player had no game that round. */
  perRound: z.array(PlayerRoundSchema.nullable()),
  totals: TotalsSchema,
});
export type TeamPlayerRow = z.infer<typeof TeamPlayerRowSchema>;

export const TeamDetailResponseSchema = z.object({
  team: TeamRefSchema.extend({ placing: z.number().int().nullable() }),
  rounds: z.array(RoundInfoSchema),
  players: z.array(TeamPlayerRowSchema),
  totals: TotalsSchema,
});
export type TeamDetailResponse = z.infer<typeof TeamDetailResponseSchema>;

/** A qualifier's Shadow Round game, from their side. */
export const ShadowResultSchema = z.object({
  /** Null for a bye. */
  opponent: PlayerRefSchema.nullable(),
  /** Null while the game is being played. */
  outcome: OutcomeSchema.nullable(),
  /** The player's score first: VP when BCP serves it, else game points. */
  points: z.tuple([nullableNumber, nullableNumber]),
});
export type ShadowResult = z.infer<typeof ShadowResultSchema>;

export const GroupRowSchema = z.object({
  player: PlayerRefSchema,
  rank: z.number().int().positive(),
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  /** Game points over the group rounds. */
  points: z.number(),
  /** In the group's top N, or (once it has pairings) playing the shadow round. */
  qualified: z.boolean(),
  /** The Shadow Round game; null without one. */
  shadow: ShadowResultSchema.nullable(),
});
export type GroupRow = z.infer<typeof GroupRowSchema>;

/** Grouped events (WCW): each group's standings over the group phase. */
export const GroupsResponseSchema = z.object({
  qualifiersPerGroup: z.number().int().nullable(),
  /** The group phase's rounds, without the shadow round ([1, 2, 3, 4] at WCW). */
  groupRounds: z.array(round),
  /** The group phase's shadow round (4.5 at WCW); null without one. */
  shadowRound: round.nullable(),
  groups: z.array(
    z.object({
      group: z.number().int(),
      /** True while the qualifiers are our guess: the shadow round has no pairings for the group yet. */
      provisional: z.boolean(),
      rows: z.array(GroupRowSchema),
    }),
  ),
});
export type GroupsResponse = z.infer<typeof GroupsResponseSchema>;
