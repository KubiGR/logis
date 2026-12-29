import { Stack, Text } from '@mantine/core';
import { Panel } from '../../components/Panel';
import { phaseWeapons, turnWeapon, unitLabel, type MathhammerForm } from './form-state';
import { Check, CheckGrid } from './inputs';
import { PhaseControl } from './PhaseControl';
import classes from './WeaponToggles.module.css';

/** The attacking units' weapons for the phase, each turned on or off beside the result. */
export function WeaponToggles({
  form,
  onChange,
}: {
  form: MathhammerForm;
  onChange: (next: MathhammerForm) => void;
}) {
  const units = phaseWeapons(form);
  return (
    <Panel title="Weapons">
      <Stack gap="md">
        <div>
          <PhaseControl
            phase={form.phase}
            onChange={(phase) => {
              onChange({ ...form, phase });
            }}
          />
        </div>
        {units.map(({ unit, weapons }, index) => (
          <Stack
            key={unit.key}
            gap="xs"
            role="group"
            aria-label={`${unitLabel(unit, index)} weapons`}
          >
            {units.length > 1 && (
              <Text size="sm" fw={600}>
                {unitLabel(unit, index)}
              </Text>
            )}
            {weapons.length === 0 ? (
              <Text size="sm" c="dimmed">{`No weapons for ${form.phase}`}</Text>
            ) : (
              <div className={classes.weapons}>
                <CheckGrid>
                  {weapons.map(({ row, on, blocked }) => (
                    <Check
                      key={row.key}
                      label={`${row.name || 'Unnamed weapon'}${row.models > 0 ? ` ×${String(row.models)}` : ''}`}
                      checked={on}
                      disabled={blocked !== null}
                      onChange={(next) => {
                        onChange(turnWeapon(form, row.key, next));
                      }}
                    />
                  ))}
                </CheckGrid>
              </div>
            )}
            {[...new Set(weapons.flatMap((w) => (w.blocked === null ? [] : [w.blocked])))].map(
              (why) => (
                <Text key={why} size="xs" c="dimmed">
                  {`${weapons
                    .filter((w) => w.blocked === why)
                    .map((w) => w.row.name)
                    .join(', ')}: ${why.charAt(0).toLowerCase()}${why.slice(1)}`}
                </Text>
              ),
            )}
          </Stack>
        ))}
      </Stack>
    </Panel>
  );
}
