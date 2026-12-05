import {
  Box,
  type ComboboxData,
  Group,
  SegmentedControl,
  Select,
  Stack,
  Text,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useId } from 'react';
import type { RoundOption, RoundSection } from './round-options';

/** "Round 6" with its status after it, dimmed unless live, so the round name leads. */
function OptionLabel({ option }: { option: RoundOption }) {
  if (option.statusText === null) return option.label;
  return (
    <>
      {option.name}
      {' · '}
      <Text
        span
        inherit
        c={option.status === 'live' ? undefined : 'dimmed'}
        fw={option.status === 'live' ? 700 : undefined}
      >
        {option.statusText}
      </Text>
    </>
  );
}

const scroll = { maxWidth: '100%', overflowX: 'auto' } as const;

function PhaseControl({
  section,
  value,
  onChange,
}: {
  section: RoundSection;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const control = (
    <SegmentedControl
      {...(section.label === null ? { 'aria-label': 'Round' } : { 'aria-labelledby': id })}
      // A round in another phase is selected: this control shows none.
      value={section.options.some((o) => o.value === value) ? value : ''}
      onChange={onChange}
      data={section.options.map((option) => ({
        value: option.value,
        label: <OptionLabel option={option} />,
        disabled: option.disabled,
      }))}
    />
  );
  // Between the phone breakpoint and a wide window a long phase scrolls rather than overflows.
  if (section.label === null) return <Box style={scroll}>{control}</Box>;
  return (
    <Stack gap={4} style={scroll}>
      <Text size="xs" c="dimmed" id={id}>
        {section.label}
      </Text>
      {control}
    </Stack>
  );
}

/**
 * The Rounds tab's round picker. Wide screens get one segmented control per phase under its
 * heading; phones, where nine rounds with their status can't fit a row, get a Select grouped by
 * phase.
 */
export function RoundPicker({
  sections,
  value,
  onChange,
}: {
  sections: RoundSection[];
  value: string;
  onChange: (value: string) => void;
}) {
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  if (phone)
    return (
      <Select
        aria-label="Round"
        value={value}
        onChange={(next) => {
          if (next !== null) onChange(next);
        }}
        allowDeselect={false}
        data={sections.flatMap((section): ComboboxData => {
          const items = section.options.map(({ value, label, disabled }) => ({
            value,
            label,
            disabled,
          }));
          return section.label === null ? items : [{ group: section.label, items }];
        })}
      />
    );
  return (
    <Group gap="md" align="flex-end">
      {sections.map((section, index) => (
        <PhaseControl
          key={section.label ?? `rounds-${String(index)}`}
          section={section}
          value={value}
          onChange={onChange}
        />
      ))}
    </Group>
  );
}
