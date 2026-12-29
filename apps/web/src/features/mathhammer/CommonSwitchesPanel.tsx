import { Button, Group, Stack, Text } from '@mantine/core';
import { Panel } from '../../components/Panel';
import { COMMON_TARGETS } from './common-targets';
import { NO_COMMON_SWITCHES, type CommonSwitches } from './form-state';
import { Num } from './inputs';
import { commonSwitchLabels } from './share-summary';
import { TargetSwitches } from './TargetSwitches';

/** What protects every common target, on top of its own rules. */
export function CommonSwitchesPanel({
  switches,
  onChange,
}: {
  switches: CommonSwitches;
  onChange: (next: CommonSwitches) => void;
}) {
  const set = (patch: Partial<CommonSwitches>) => {
    onChange({ ...switches, ...patch });
  };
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
            disabled={commonSwitchLabels(switches).length === 0}
            size="compact-xs"
            variant="subtle"
            color="yellow"
            onClick={() => {
              onChange(NO_COMMON_SWITCHES);
            }}
          >
            Reset switches
          </Button>
        </Group>
        <TargetSwitches value={switches} onChange={set} />
        <Group gap="xs" align="flex-end">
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
          <Num
            label="FNP"
            value={switches.fnp}
            min={2}
            max={6}
            nullable
            onChange={(fnp) => {
              set({ fnp });
            }}
          />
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
