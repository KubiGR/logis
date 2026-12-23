import {
  calculate,
  commandRerollOptions,
  type Calculation,
  type CalculationResult,
  type CommandReroll,
} from '@bcp/shared';
import { better } from './best';
import type { Outcome } from './ResultPanel';

/** One place the CP re-roll could go, and what it adds to the averages and the chance to wipe. */
export interface CommandRerollGain {
  use: CommandReroll;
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

const ROLLS: Record<CommandReroll['roll'], string> = {
  attacks: 'number of attacks',
  hit: 'hit roll',
  wound: 'wound roll',
  damage: 'damage roll',
};

/** "Bolt rifle: hit roll". */
export const commandRerollLabel = ({ weapons }: Calculation, use: CommandReroll) =>
  `${weapons[use.weapon]?.name ?? 'Weapon'}: ${ROLLS[use.roll]}`;

/** Gains smaller than this are rounding noise. */
const NONE = 1e-9;

/** The outcome with one CP re-roll where it slays most (then wounds most), and every use's gain. */
export function withCommandReroll(outcome: Outcome): Outcome {
  if ('error' in outcome) return outcome;
  const { calculation, result: without } = outcome;
  const tried = commandRerollOptions(calculation).map((use) => {
    const setup: Calculation = { ...calculation, commandReroll: use };
    const result: CalculationResult = calculate(setup);
    const gain: CommandRerollGain = {
      use,
      label: commandRerollLabel(calculation, use),
      modelsSlain: result.averages.modelsSlain - without.averages.modelsSlain,
      woundsDealt: result.averages.woundsDealt - without.averages.woundsDealt,
      wipe: result.wipe - without.wipe,
    };
    return { setup, result, gain };
  });
  const score = ({ gain }: (typeof tried)[number]): [number, number] => [
    gain.modelsSlain,
    gain.woundsDealt,
  ];
  tried.sort((a, b) => (better(score(a), score(b)) ? -1 : better(score(b), score(a)) ? 1 : 0));
  const gains = tried.map((t) => t.gain);
  const best = tried[0];
  if (best === undefined || (best.gain.modelsSlain <= NONE && best.gain.woundsDealt <= NONE)) {
    return { ...outcome, commandReroll: { gains, used: null } };
  }
  return {
    ...outcome,
    calculation: best.setup,
    result: best.result,
    commandReroll: { gains, used: best.gain },
  };
}

/** "+0.31"; what rounds to nothing is "0.00". */
export function signedGain(gain: number, digits = 2, unit = ''): string {
  const text = Math.abs(gain).toFixed(digits);
  const sign = Number(text) === 0 ? '' : gain > 0 ? '+' : '−';
  return `${sign}${text}${unit}`;
}
