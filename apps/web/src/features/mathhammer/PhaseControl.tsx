import { SegmentedControl } from '@mantine/core';
import type { MathhammerForm } from './form-state';

/** Shooting or fighting, for all the attacking units. */
export function PhaseControl({
  phase,
  onChange,
}: {
  phase: MathhammerForm['phase'];
  onChange: (next: MathhammerForm['phase']) => void;
}) {
  return (
    <SegmentedControl
      size="xs"
      aria-label="Phase"
      data={[
        { value: 'shooting', label: 'Shooting' },
        { value: 'fighting', label: 'Fighting' },
      ]}
      value={phase}
      onChange={(next) => {
        onChange(next === 'fighting' ? 'fighting' : 'shooting');
      }}
    />
  );
}
