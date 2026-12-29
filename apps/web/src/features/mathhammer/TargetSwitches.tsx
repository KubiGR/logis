import type { ReactNode } from 'react';
import type { DefenderField, DefenderForm } from './form-state';
import { Check, CheckGrid } from './inputs';

type Switches = Pick<
  DefenderForm,
  'stealth' | 'hitModifier' | 'woundModifier' | 'halveDamage' | 'savePenaltiesIgnored'
>;

/** The boxes for what protects a target, for one defender and the common targets alike. */
export function TargetSwitches({
  value,
  original,
  children,
  onChange,
}: {
  value: Switches;
  /** The datasheet's value of a changed switch, for its hint. */
  original?: (field: DefenderField) => string | null;
  /** More boxes, first. */
  children?: ReactNode;
  onChange: (patch: Partial<Switches>) => void;
}) {
  return (
    <CheckGrid>
      {children}
      <Check
        original={original?.('stealth')}
        label="Stealth"
        checked={value.stealth}
        onChange={(v) => {
          onChange({ stealth: v });
        }}
      />
      <Check
        label="-1 to be hit"
        checked={value.hitModifier < 0}
        onChange={(v) => {
          onChange({ hitModifier: v ? -1 : 0 });
        }}
      />
      <Check
        label="-1 to be wounded"
        checked={value.woundModifier < 0}
        onChange={(v) => {
          onChange({ woundModifier: v ? -1 : 0 });
        }}
      />
      <Check
        original={original?.('halveDamage')}
        label="Halve damage"
        checked={value.halveDamage}
        onChange={(v) => {
          onChange({ halveDamage: v });
        }}
      />
      <Check
        label="Save penalties ignored"
        checked={value.savePenaltiesIgnored}
        onChange={(v) => {
          onChange({ savePenaltiesIgnored: v });
        }}
      />
    </CheckGrid>
  );
}
