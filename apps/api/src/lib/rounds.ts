/**
 * Every round of an event in play order: 1..roundCount plus the in-between rounds BCP lists in
 * the event's phases, such as WCW's Shadow Round 4.5 between rounds 4 and 5.
 */
export function eventRounds(event: {
  roundCount: number;
  extraRounds?: readonly number[] | null;
}): number[] {
  const rounds = new Set(Array.from({ length: event.roundCount }, (_, index) => index + 1));
  for (const round of event.extraRounds ?? []) rounds.add(round);
  return [...rounds].sort((a, b) => a - b);
}
