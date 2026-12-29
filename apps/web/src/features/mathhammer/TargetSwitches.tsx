import type { ReactNode } from 'react';
import type { Situation } from '@bcp/shared';
import type { DefenderField, DefenderForm } from './form-state';
import { Check, CheckGrid } from './inputs';

type Switches = Pick<
  DefenderForm,
  | 'stealth'
  | 'hitModifier'
  | 'woundModifier'
  | 'woundPenaltyIfStronger'
  | 'halveDamage'
  | 'savePenaltiesIgnored'
>;

/** The boxes for what protects a target, for one defender and the common targets alike. */
export function TargetSwitches({
  value,
  situation,
  original,
  children,
  onChange,
  onSituation,
}: {
  value: Switches;
  /** Cover and Armour of Contempt are the situation's, also set beside the attacker. */
  situation: Situation;
  /** The datasheet's value of a changed switch, for its hint. */
  original?: (field: DefenderField) => string | null;
  /** More boxes, first. */
  children?: ReactNode;
  onChange: (patch: Partial<Switches>) => void;
  onSituation: (next: Situation) => void;
}) {
  const situated = (label: string, key: 'cover' | 'armourOfContempt') => (
    <Check
      label={label}
      checked={situation[key]}
      onChange={(v) => {
        onSituation({ ...situation, [key]: v });
      }}
    />
  );
  return (
    <CheckGrid>
      {children}
      {situated('In cover', 'cover')}
      {situated('Armour of Contempt', 'armourOfContempt')}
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
        label="-1 to be wounded if S > T"
        checked={value.woundPenaltyIfStronger}
        onChange={(v) => {
          onChange({ woundPenaltyIfStronger: v });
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
