import type { Outcome, ShadowResult, Totals } from '@bcp/shared';

/** A score or VP; BCP doesn't serve VP for bracket events, so missing values show as a dash. */
export const formatPoints = (value: number | null): string =>
  value === null ? '–' : String(value);

export function outcomeLabel(outcome: Outcome | null): string {
  switch (outcome) {
    case 'win':
      return 'W';
    case 'loss':
      return 'L';
    case 'draw':
      return 'D';
    case 'bye':
      return 'Bye';
    case null:
      return '–';
  }
}

export function formatShadowResult(
  { outcome, points }: Pick<ShadowResult, 'outcome' | 'points'>,
  opponentName: string | null,
): string {
  const opponent = opponentName ? ` vs ${opponentName}` : '';
  if (outcome === 'bye') return 'Bye';
  if (outcome === null) return `playing${opponent}`;
  const [own, other] = points;
  const score =
    own === null && other === null ? '' : ` ${formatPoints(own)}–${formatPoints(other)}`;
  return `${outcomeLabel(outcome)}${score}${opponent}`;
}

/** "3-0-1": wins (byes included), losses, draws. */
export const formatTotals = (totals: Totals): string =>
  `${totals.wins}-${totals.losses}-${totals.draws}`;

/** A round's name: BCP's label when it has one (WCW's 4.5 is "Shadow Round"), else "Round N". */
export const roundName = (round: number, labels: Record<string, string> = {}): string =>
  labels[String(round)] ?? `Round ${String(round)}`;

/** A round's compact name for team views: BCP's label, else "R2"; " · Bracket" for bracket rounds. */
export const shortRoundName = (
  { round, bracket }: { round: number; bracket: boolean },
  labels: Record<string, string> = {},
): string => `${labels[String(round)] ?? `R${String(round)}`}${bracket ? ' · Bracket' : ''}`;
