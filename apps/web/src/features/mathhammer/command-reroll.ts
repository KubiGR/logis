import {
  calculate,
  commandRerollOptions,
  defenderRerollOptions,
  type Calculation,
  type CommandReroll,
  type DefenderReroll,
} from '@bcp/shared';
import { better } from './best';
import type { Outcome } from './ResultPanel';

/** One place the CP re-roll could go, and what it changes in the averages and the chance to wipe. */
export interface CommandRerollGain {
  use: CommandReroll | DefenderReroll;
  label: string;
  modelsSlain: number;
  woundsDealt: number;
  wipe: number;
}

export interface CommandRerollGains {
  /** Every use, the best first. */
  gains: CommandRerollGain[];
  /** The use the result counts; null when none helps. */
  used: CommandRerollGain | null;
}

const ROLLS: Record<(CommandReroll | DefenderReroll)['roll'], string> = {
  attacks: 'number of attacks',
  hit: 'hit roll',
  wound: 'wound roll',
  damage: 'damage roll',
  save: 'save against it',
};

/** "Bolt rifle: hit roll". */
export const commandRerollLabel = ({ weapons }: Calculation, use: CommandReroll | DefenderReroll) =>
  `${weapons[use.weapon]?.name ?? 'Weapon'}: ${ROLLS[use.roll]}`;

/** Gains smaller than this are rounding noise. */
const NONE = 1e-9;

type Side = 'attacker' | 'defender';

/**
 * The outcome with one CP re-roll by `side` where it helps that side most (models slain, then
 * wounds dealt), and what every use changes, compared with the outcome given.
 */
export function withCommandReroll(outcome: Outcome, side: Side): Outcome {
  if ('error' in outcome) return outcome;
  const { calculation, result: without } = outcome;
  const setups: [CommandReroll | DefenderReroll, Calculation][] =
    side === 'attacker'
      ? commandRerollOptions(calculation).map((use) => [
          use,
          { ...calculation, commandReroll: use },
        ])
      : defenderRerollOptions(calculation).map((use) => [
          use,
          { ...calculation, defenderCommandReroll: use },
        ]);
  const tried = setups.map(([use, setup]) => {
    const result = calculate(setup);
    const gain: CommandRerollGain = {
      use,
      label: commandRerollLabel(calculation, use),
      modelsSlain: result.averages.modelsSlain - without.averages.modelsSlain,
      woundsDealt: result.averages.woundsDealt - without.averages.woundsDealt,
      wipe: result.wipe - without.wipe,
    };
    // The defender wants fewer models slain and wounds dealt.
    const good = side === 'attacker' ? 1 : -1;
    const score: [number, number] = [good * gain.modelsSlain, good * gain.woundsDealt];
    return { setup, result, gain, score };
  });
  tried.sort((a, b) => (better(a.score, b.score) ? -1 : better(b.score, a.score) ? 1 : 0));
  const gains = tried.map((t) => t.gain);
  const best = tried[0];
  const helps = best !== undefined && (best.score[0] > NONE || best.score[1] > NONE);
  const rerolls: CommandRerollGains = { gains, used: helps ? best.gain : null };
  return {
    ...outcome,
    ...(helps ? { calculation: best.setup, result: best.result } : {}),
    ...(side === 'attacker' ? { commandReroll: rerolls } : { defenderCommandReroll: rerolls }),
  };
}

/** "+0.31"; what rounds to nothing is "0.00". */
export function signedGain(gain: number, digits = 2, unit = ''): string {
  const text = Math.abs(gain).toFixed(digits);
  const sign = Number(text) === 0 ? '' : gain > 0 ? '+' : '−';
  return `${sign}${text}${unit}`;
}
