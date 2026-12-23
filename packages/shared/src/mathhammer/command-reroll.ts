import { diceShape } from './dice';
import type { Calculation, CommandReroll, DefenderReroll } from './types';

/**
 * Where one CP re-roll could go: each weapon's rolls that are made with dice, may be re-rolled and
 * aren't all re-rolled already (a die is never re-rolled twice).
 */
export function commandRerollOptions({ weapons, situation }: Calculation): CommandReroll[] {
  return weapons.flatMap((w, weapon) => {
    if (w.models <= 0) return [];
    const m = w.mods;
    const noHitRerolls =
      !w.melee && (situation.snapShooting || (w.indirectFire && situation.indirectShooting));
    const free = (reroll: typeof m.hitReroll) => reroll === 'none' || reroll === 'ones';
    const rolls: [CommandReroll['roll'], boolean][] = [
      ['attacks', diceShape(w.attacks) !== null],
      ['hit', !m.torrent && !noHitRerolls && free(m.hitReroll)],
      ['wound', free(m.woundReroll)],
      ['damage', diceShape(w.damage) !== null],
    ];
    return rolls.filter(([, open]) => open).map(([roll]) => ({ weapon, roll }));
  });
}

/** Where the defender's CP re-roll could go: a failed save against any weapon that attacks. */
export const defenderRerollOptions = ({ weapons }: Calculation): DefenderReroll[] =>
  weapons.flatMap((w, weapon) => (w.models > 0 ? [{ weapon, roll: 'save' as const }] : []));
