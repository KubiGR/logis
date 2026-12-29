import { Alert, Stack, Table, Text } from '@mantine/core';
import { Panel } from '../../components/Panel';
import { commonBest, type CommonOutcome, type CommonResult } from './best';
import classes from './CommonTargetsPanel.module.css';
import type { CommonTarget } from './common-targets';
import { attackingRows, type MathhammerForm } from './form-state';
import { percent } from './ResultPanel';
import { commonSwitchLabels } from './share-summary';

/** "10 Cadian Shock Troops · T3 · Sv 5+ · W1"; the example is left out when it's the name. */
function profileOf({ name, example, models, defender }: CommonTarget): string {
  const parts = defender.groups.flatMap((g) => [
    `T${String(g.toughness)}`,
    `Sv ${String(g.save)}+${g.invuln === null ? '' : `/${String(g.invuln)}++`}${
      g.invulnAgainst === 'all' ? '' : ` ${g.invulnAgainst}`
    }`,
    `W${String(g.wounds)}`,
    ...(g.fnp === null ? [] : [`FNP ${String(g.fnp)}+`]),
  ]);
  const reduction = defender.damageReduction;
  return [
    ...(models > 1 ? [`${String(models)} ${example}`] : example === name ? [] : [example]),
    ...parts,
    ...(reduction > 0 ? [`Damage −${String(reduction)}`] : []),
  ].join(' · ');
}

/** "4.63 of 10"; on a phone the total, also in the target's profile, is left out. */
const OutOf = ({ value, total }: { value: number; total: number }) => (
  <>
    {value.toFixed(2)}
    <span className={classes.total}>{` of ${String(total)}`}</span>
  </>
);

/** What the attackers do on average to each common target, and the chance to wipe it. */
export function CommonTargetsPanel({
  outcome,
  form,
}: {
  outcome: CommonOutcome;
  form: MathhammerForm;
}) {
  if ('error' in outcome) {
    return (
      <Panel title="Against common targets">
        <Alert color="red" title="Can’t calculate">
          {outcome.error}
        </Alert>
      </Panel>
    );
  }
  const { results } = outcome;
  const switches = commonSwitchLabels(form.commonSwitches);
  // Weapons whose best profile depends on the target: named on each target's row.
  const same = commonBest(results);
  const varying = attackingRows(form).filter(
    (w) => w.models > 0 && w.profile === 'best' && !(w.key in same),
  );
  const chosen = ({ outcome: { best } }: CommonResult) =>
    varying.flatMap((w) => {
      const name = best[w.key];
      return name === undefined ? [] : [name];
    });
  return (
    <Panel title="Against common targets">
      <Stack gap="sm">
        <Text size="xs" c="dimmed">
          Averages against typical targets, all in the situation set for the attacker.
          {(form.cpReroll || form.defenderCpReroll) && ' CP re-rolls aren’t counted here.'}
        </Text>
        {switches.length > 0 && <Text size="xs">{`Every target: ${switches.join(' · ')}`}</Text>}
        <Table
          className={classes.table}
          aria-label="Against common targets"
          verticalSpacing="xs"
          horizontalSpacing="xs"
        >
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Target</Table.Th>
              <Table.Th>Destroyed</Table.Th>
              <Table.Th ta="right">Damage</Table.Th>
              <Table.Th ta="right">Models slain</Table.Th>
              <Table.Th ta="right">Wipe</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {results.map((r) => {
              const { target, destroyed } = r;
              const { averages, wipe } = r.outcome.result;
              const best = chosen(r);
              return (
                <Table.Tr key={target.id}>
                  <Table.Th scope="row" className={classes.target}>
                    <Text size="sm" fw={600}>
                      {target.name}
                    </Text>{' '}
                    <Text size="xs" c="dimmed" fw={400}>
                      {profileOf(target)}
                    </Text>
                    {best.length > 0 && (
                      <>
                        {' '}
                        <Text size="xs" c="dimmed" fw={400}>{`Best: ${best.join(', ')}`}</Text>
                      </>
                    )}
                  </Table.Th>
                  <Table.Td className={classes.destroyed}>
                    <Text size="sm" fw={600} className="numeric">
                      {percent(destroyed)}
                    </Text>
                    <div className={classes.track} aria-hidden>
                      <div
                        className={classes.bar}
                        style={{ width: `${String(destroyed * 100)}%` }}
                      />
                    </div>
                  </Table.Td>
                  <Table.Td ta="right" className="numeric">
                    <OutOf value={averages.woundsDealt} total={target.wounds} />
                  </Table.Td>
                  <Table.Td ta="right" className="numeric">
                    <OutOf value={averages.modelsSlain} total={target.models} />
                  </Table.Td>
                  <Table.Td ta="right" className="numeric">
                    {percent(wipe)}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Stack>
    </Panel>
  );
}
