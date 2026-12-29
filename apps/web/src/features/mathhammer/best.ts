import { calculate } from '@bcp/shared';
import { COMMON_TARGETS, withCommonSwitches, type CommonTarget } from './common-targets';
import { attackingRows, phaseProfiles, toCalculation, type MathhammerForm } from './form-state';
import type { Outcome } from './ResultPanel';

/** More than this many combinations: each Best weapon is chosen on its own instead. */
const MAX_COMBINATIONS = 16;

interface Tried {
  score: [number, number];
  outcome: Outcome;
}

function attempt(form: MathhammerForm, chosen: Record<string, number>): Tried | { error: string } {
  const read = toCalculation(form, chosen);
  if ('error' in read) return read;
  try {
    const result = calculate(read.calculation);
    return {
      score: [result.averages.modelsSlain, result.averages.woundsDealt],
      outcome: {
        result,
        calculation: read.calculation,
        groupNames: form.defender.groups.map((g) => g.name),
        best: {},
      },
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/** Whether a result (models slain, then wounds dealt) beats another. */
export const better = (a: [number, number], b: [number, number]) =>
  a[0] > b[0] + 1e-12 || (Math.abs(a[0] - b[0]) <= 1e-12 && a[1] > b[1] + 1e-12);

/**
 * The form's result, with each weapon set to Best using the profile that slays most models after
 * overkill against this target (then most wounds). `best` names the profiles chosen.
 */
export function calculateForm(form: MathhammerForm): Outcome {
  const bestRows = attackingRows(form).filter(
    (w) => w.profile === 'best' && phaseProfiles(w, form.phase).length > 0,
  );
  // Those with a choice in this phase; the others use their only profile for it.
  const open = bestRows.filter((w) => phaseProfiles(w, form.phase).length > 1);
  const names = (chosen: Record<string, number>) =>
    Object.fromEntries(
      bestRows.map((w) => [
        w.key,
        w.profiles[chosen[w.key] ?? phaseProfiles(w, form.phase)[0] ?? 0]?.name ?? '',
      ]),
    );
  const combinations = open.reduce((n, w) => n * phaseProfiles(w, form.phase).length, 1);
  let chosen: Record<string, number> = {};
  if (combinations <= MAX_COMBINATIONS) {
    let best: { tried: Tried; chosen: Record<string, number> } | null = null;
    const walk = (index: number, picks: Record<string, number>): { error: string } | null => {
      const row = open[index];
      if (row === undefined) {
        const tried = attempt(form, picks);
        if ('error' in tried) return tried;
        if (best === null || better(tried.score, best.tried.score)) best = { tried, chosen: picks };
        return null;
      }
      for (const i of phaseProfiles(row, form.phase)) {
        const failed = walk(index + 1, { ...picks, [row.key]: i });
        if (failed !== null) return failed;
      }
      return null;
    };
    const failed = walk(0, {});
    if (failed !== null) return failed;
    const found = best as { tried: Tried; chosen: Record<string, number> } | null;
    if (found === null) return { error: 'Nothing to calculate' };
    chosen = found.chosen;
  } else {
    // Too many combinations: settle each Best weapon in turn, the others as chosen so far.
    for (const row of open) {
      let top: { score: [number, number]; index: number } | null = null;
      for (const i of phaseProfiles(row, form.phase)) {
        const tried = attempt(form, { ...chosen, [row.key]: i });
        if ('error' in tried) return tried;
        if (top === null || better(tried.score, top.score)) top = { score: tried.score, index: i };
      }
      chosen = { ...chosen, [row.key]: top?.index ?? 0 };
    }
  }
  const final = attempt(form, chosen);
  if ('error' in final) return final;
  return { ...final.outcome, best: names(chosen) };
}

/** What the attacking units do to one common target. */
export interface CommonResult {
  target: CommonTarget;
  outcome: Extract<Outcome, { result: unknown }>;
  /** The average share of the target's wounds lost, 0 to 1. */
  destroyed: number;
}
export type CommonOutcome = { results: CommonResult[] } | { error: string };

/** The form's attackers against every common target, each weapon's Best chosen for each of them. */
export function calculateCommon(form: MathhammerForm): CommonOutcome {
  const results: CommonResult[] = [];
  for (const target of COMMON_TARGETS) {
    const defender = withCommonSwitches(target, form.commonSwitches, form.phase);
    const outcome = calculateForm({ ...form, defender });
    if ('error' in outcome) return outcome;
    const destroyed = outcome.result.averages.woundsDealt / target.wounds;
    results.push({ target, outcome, destroyed });
  }
  return { results };
}

/** The profiles Best chose by weapon row key, for the weapons where it's the same everywhere. */
export function commonBest(results: CommonResult[]): Record<string, string> {
  const [first, ...rest] = results.map((r) => r.outcome.best);
  return Object.fromEntries(
    Object.entries(first ?? {}).filter(([key, name]) => rest.every((best) => best[key] === name)),
  );
}

type Phase = MathhammerForm['phase'];

/** Averages closer than this are the same. */
const TIE = 1e-4;

/**
 * The phase in which the form's attacking units do most to the target: Fighting when they have
 * only melee weapons or their melee slays more (then wounds more), else Shooting. Against the
 * common targets, the phase that destroys the larger share of them.
 */
export function bestPhase(form: MathhammerForm): Phase {
  const armed = (phase: Phase) => attackingRows({ ...form, phase }).length > 0;
  if (!armed('fighting')) return armed('shooting') ? 'shooting' : form.phase;
  if (!armed('shooting')) return 'fighting';
  const score = (phase: Phase): [number, number] | null => {
    if (form.against === 'common') {
      const common = calculateCommon({ ...form, phase });
      if ('error' in common) return null;
      return [common.results.reduce((sum, r) => sum + r.destroyed, 0), 0];
    }
    const outcome = calculateForm({ ...form, phase });
    if ('error' in outcome) return null;
    return [outcome.result.averages.modelsSlain, outcome.result.averages.woundsDealt];
  };
  const fighting = score('fighting');
  const shooting = score('shooting');
  if (fighting === null || shooting === null) return form.phase;
  // The engine's totals carry rounding noise: a tie stays Shooting.
  const [slain, wounds] = [fighting[0] - shooting[0], fighting[1] - shooting[1]];
  return slain > TIE || (Math.abs(slain) <= TIE && wounds > TIE) ? 'fighting' : 'shooting';
}
