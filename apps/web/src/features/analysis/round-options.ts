import type { PhaseRoundStatus, RoundView, TournamentPhase } from '@bcp/shared';
import { roundName } from './format';

/** One round in the Rounds tab's picker. */
export interface RoundOption {
  value: string;
  /** "Round 6 · Live · 382/495"; "Round 6" for an event without phases, as before. */
  label: string;
  /** The label's parts: "Round 6" and "Live · 382/495" (null without phases). */
  name: string;
  statusText: string | null;
  status: PhaseRoundStatus | null;
  /** An upcoming round with no stored games: shown, but there's nothing to open yet. */
  disabled: boolean;
}

/** A phase's run of rounds; `label` is null for an event without phases or rounds outside them. */
export interface RoundSection {
  label: string | null;
  options: RoundOption[];
}

const gamesOf = (round: RoundView) => [
  ...round.games,
  ...round.matchups.flatMap((matchup) => matchup.games),
];

function statusText(status: PhaseRoundStatus, round: RoundView | undefined): string {
  if (status === 'done') return 'Done';
  if (status === 'upcoming') return 'Upcoming';
  const games = round ? gamesOf(round) : [];
  if (games.length === 0) return 'Live';
  const reported = games.filter((game) => game.result !== null).length;
  return `Live · ${String(reported)}/${String(games.length)}`;
}

function plainOption(round: RoundView, labels: Record<string, string>): RoundOption {
  const name = `${roundName(round.round, labels)}${round.bracket ? ' · Bracket' : ''}`;
  return {
    value: String(round.round),
    label: name,
    name,
    statusText: null,
    status: null,
    disabled: false,
  };
}

/**
 * The picker's rounds: stored rounds as before, and on a phased event (WCW) every phase round
 * under its phase with its status; upcoming rounds without games are listed but disabled.
 */
export function roundSections(
  stored: RoundView[],
  phases: TournamentPhase[] = [],
  labels: Record<string, string> = {},
): RoundSection[] {
  if (phases.length === 0)
    return [{ label: null, options: stored.map((r) => plainOption(r, labels)) }];
  const byRound = new Map(stored.map((round) => [round.round, round]));
  const inPhases = new Set<number>();
  const sections: RoundSection[] = [...phases]
    .sort((a, b) => a.phase - b.phase)
    .map((phase) => ({
      label: phase.label,
      options: [...phase.rounds]
        .sort((a, b) => a.round - b.round)
        .map((phaseRound) => {
          inPhases.add(phaseRound.round);
          const round = byRound.get(phaseRound.round);
          const name = `${
            labels[String(phaseRound.round)] ?? phaseRound.label ?? roundName(phaseRound.round)
          }${round?.bracket ? ' · Bracket' : ''}`;
          const text = statusText(phaseRound.status, round);
          return {
            value: String(phaseRound.round),
            label: `${name} · ${text}`,
            name,
            statusText: text,
            status: phaseRound.status,
            disabled: round === undefined,
          };
        }),
    }))
    .filter((section) => section.options.length > 0);
  const others = stored.filter((round) => !inPhases.has(round.round));
  if (others.length > 0)
    sections.push({ label: null, options: others.map((r) => plainOption(r, labels)) });
  return sections;
}
