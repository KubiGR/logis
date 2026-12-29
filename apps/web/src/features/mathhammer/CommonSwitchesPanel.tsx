import { Button, Group, Stack, Text } from '@mantine/core';
import { Panel } from '../../components/Panel';
import { COMMON_TARGETS } from './common-targets';
import {
  DEFAULT_SITUATION,
  NO_COMMON_SWITCHES,
  type CommonSwitches,
  type MathhammerForm,
} from './form-state';
import { Num } from './inputs';
import { TargetSwitches } from './TargetSwitches';

/** What protects every common target, on top of its own rules. */
export function CommonSwitchesPanel({
  form,
  onChange,
}: {
  form: MathhammerForm;
  onChange: (next: MathhammerForm) => void;
}) {
  const { commonSwitches: switches, situation } = form;
  const set = (patch: Partial<CommonSwitches>) => {
    onChange({ ...form, commonSwitches: { ...switches, ...patch } });
  };
  const { cover, armourOfContempt } = DEFAULT_SITUATION;
  const changed =
    situation.cover !== cover ||
    situation.armourOfContempt !== armourOfContempt ||
    (Object.keys(NO_COMMON_SWITCHES) as (keyof CommonSwitches)[]).some(
      (key) => switches[key] !== NO_COMMON_SWITCHES[key],
    );
  const fnp = (label: string, key: 'fnp' | 'fnpPsychic' | 'fnpMortal', w?: number) => (
    <Num
      label={label}
      value={switches[key]}
      min={2}
      max={6}
      w={w}
      nullable
      onChange={(v) => {
        set({ [key]: v });
      }}
    />
  );
  return (
    <Panel title="Common targets">
      <Stack gap="md">
        <Text size="sm">{COMMON_TARGETS.map((t) => t.name).join(' · ')}</Text>
        <Group justify="space-between">
          <Text size="xs" c="dimmed">
            These switches apply to every target. Where a target has a better save or rule of its
            own, it keeps that one.
          </Text>
          <Button
            disabled={!changed}
            size="compact-xs"
            variant="subtle"
            color="yellow"
            onClick={() => {
              onChange({
                ...form,
                commonSwitches: NO_COMMON_SWITCHES,
                situation: { ...situation, cover, armourOfContempt },
              });
            }}
          >
            Reset switches
          </Button>
        </Group>
        <TargetSwitches
          value={switches}
          situation={situation}
          onChange={set}
          onSituation={(next) => {
            onChange({ ...form, situation: next });
          }}
        />
        <Group gap="xs" align="flex-end">
          <Num
            label="T +"
            value={switches.toughness}
            min={0}
            onChange={(v) => {
              set({ toughness: v ?? 0 });
            }}
          />
          <Num
            label="InSv"
            value={switches.invuln}
            min={2}
            max={6}
            nullable
            onChange={(invuln) => {
              set({ invuln });
            }}
          />
          {fnp('FNP', 'fnp')}
          {fnp('FNP psy', 'fnpPsychic')}
          {fnp('FNP vs mortal wounds', 'fnpMortal', 136)}
          <Num
            label="Damage -"
            value={switches.damageReduction}
            min={0}
            w={80}
            onChange={(v) => {
              set({ damageReduction: v ?? 0 });
            }}
          />
        </Group>
      </Stack>
    </Panel>
  );
}
