import type { WeaponStep } from '@bcp/shared';
import { Button, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import type { CommonOutcome } from './best';
import { signedGain } from './command-reroll';
import { WastedDamageHint } from './WastedDamageHint';
import classes from './ResultSummary.module.css';
import { percent, type Outcome } from './ResultPanel';

type Total = 'attacks' | 'hits' | 'wounds' | 'unsaved';

/** The averages down the attack sequence, then what they come to: [label, value]. */
function stats(outcome: Exclude<Outcome, { error: string }>): [string, string][] {
  const { breakdown, averages, wipe, leaderSlain } = outcome.result;
  const rerolls = [
    ['Attacker CP re-roll', outcome.commandReroll?.used],
    ['Defender CP re-roll', outcome.defenderCommandReroll?.used],
  ] as const;
  const total = (key: Total) =>
    breakdown.reduce((sum: number, step: WeaponStep) => sum + step[key], 0).toFixed(2);
  return [
    ['Attacks', total('attacks')],
    ['Hits', total('hits')],
    ['Wounds', total('wounds')],
    ['Unsaved', total('unsaved')],
    ['Damage', averages.woundsDealt.toFixed(2)],
    ['Wasted', averages.wasted.toFixed(2)],
    ['Models slain', averages.modelsSlain.toFixed(2)],
    ['Wipe', percent(wipe)],
    ...(leaderSlain === null ? [] : [['Leader slain', percent(leaderSlain)] as [string, string]]),
    ...rerolls.flatMap(([label, used]): [string, string][] =>
      used ? [[label, `${signedGain(used.modelsSlain)} slain`]] : [],
    ),
  ];
}

/** The bar pinned to the bottom of the screen: what stops the calculation, or its numbers. */
function SummaryBar({
  error,
  onShow,
  children,
}: {
  error: string | null;
  onShow: () => void;
  children: ReactNode;
}) {
  return (
    <section aria-label="Result summary" className={classes.bar}>
      <div className={classes.row}>
        {error === null ? (
          <div className={`numeric ${classes.stats}`}>{children}</div>
        ) : (
          <Text size="sm" c="red.4">{`Can’t calculate: ${error}`}</Text>
        )}
        <Button size="xs" variant="light" onClick={onShow} className={classes.show}>
          Full result
        </Button>
      </div>
    </section>
  );
}

/** The same bar against the common targets: the average share of each one destroyed. */
export function CommonSummary({ outcome, onShow }: { outcome: CommonOutcome; onShow: () => void }) {
  const error = 'error' in outcome ? outcome.error : null;
  return (
    <SummaryBar error={error} onShow={onShow}>
      <Text size="sm" className={`${classes.target} ${classes.wide}`}>
        Common targets destroyed
      </Text>
      {'results' in outcome &&
        outcome.results.map(({ target, destroyed }) => (
          <Text size="sm" key={target.id}>
            <span className={classes.label}>{target.name}</span> {percent(destroyed)}
          </Text>
        ))}
    </SummaryBar>
  );
}

/**
 * The result in one line, pinned to the bottom of the screen while the full result is out of
 * view: the averages from attacks to models slain, the chance to wipe the unit (and its leader).
 */
export function ResultSummary({
  outcome,
  target,
  onShow,
}: {
  outcome: Outcome;
  /** The defender's name. */
  target: string;
  onShow: () => void;
}) {
  const error = 'error' in outcome ? outcome.error : null;
  return (
    <SummaryBar error={error} onShow={onShow}>
      <Text size="sm" className={`${classes.target} ${classes.wide}`}>
        {`Against ${target}`}
      </Text>
      {'result' in outcome &&
        stats(outcome).map(([label, value]) => (
          <Text
            size="sm"
            key={label}
            className={label.endsWith('CP re-roll') ? classes.wide : undefined}
          >
            <span className={classes.label}>
              {label === 'Wasted' ? <WastedDamageHint>{label}</WastedDamageHint> : label}
            </span>{' '}
            {value}
          </Text>
        ))}
    </SummaryBar>
  );
}
