import { Button, CloseButton, Group, Input, SegmentedControl, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { Panel } from '../../components/Panel';
import { bestPhase } from './best';
import { attackBuffs } from './attached-buffs';
import { AttachmentAbilities } from './AttachmentAbilities';
import { attackerFrom, attackerFromList } from './datasheet-form';
import {
  addUnit,
  attackingUnits,
  focusUnit,
  newWeapon,
  removeUnit,
  sitsOut,
  unitLabel,
  targetKeywordsOf,
  type MathhammerForm,
  type WeaponRow,
} from './form-state';
import { DiceInput } from './inputs';
import { hasSavedList, ListPicker, PickSource } from './ListPicker';
import { useRemembered } from './remembered';
import { SwitchesEditor } from './SwitchesEditor';
import { UnitPicker } from './UnitPicker';
import { WeaponEditor } from './WeaponEditor';

/**
 * The attacking units, one edited at a time: each one's picked or typed weapons in the order they
 * resolve, and its switches. Several units attack the same target one after another.
 */
export function AttackerPanel({
  form,
  best,
  onChange,
}: {
  form: MathhammerForm;
  /** Profile names Best chose, by weapon row key. */
  best: Record<string, string>;
  onChange: (next: MathhammerForm) => void;
}) {
  const [from, setFrom] = useRemembered('source:Attacker', PickSource, () =>
    hasSavedList('Attacker') ? 'list' : 'unit',
  );
  // Weapons that sit out stay hidden behind one line per reason, unless asked for.
  const [showIdle, setShowIdle] = useState(false);
  const units = attackingUnits(form);
  const buffs = attackBuffs(form.attachmentAbilities);
  const idle = new Map<string, string[]>();
  for (const weapon of form.weapons) {
    const why = sitsOut(form, weapon);
    if (why !== null) idle.set(why, [...(idle.get(why) ?? []), weapon.name || 'Unnamed weapon']);
  }
  // Why the phase changed when a unit was filled in, until the phase is chosen by hand.
  const [picked, setPicked] = useState<string | null>(null);
  /** Fills in the unit, in the phase where the attacking units do most. */
  const use = (next: MathhammerForm) => {
    const phase = bestPhase(next);
    setPicked(
      phase === form.phase || next.source === null
        ? null
        : `${next.source} does more when ${phase}`,
    );
    onChange({ ...next, phase });
  };
  const setWeapons = (weapons: WeaponRow[]) => {
    onChange({ ...form, weapons });
  };
  const move = (index: number, by: -1 | 1) => {
    const next = [...form.weapons];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(index + by, 0, moved);
    setWeapons(next);
  };
  return (
    <Panel title="Attacker">
      <Stack gap="md">
        <Input.Wrapper
          label="Phase"
          description="Shooting uses ranged weapons, fighting melee ones"
        >
          <Group gap="sm" mt={4}>
            <SegmentedControl
              size="xs"
              aria-label="Phase"
              data={[
                { value: 'shooting', label: 'Shooting' },
                { value: 'fighting', label: 'Fighting' },
              ]}
              value={form.phase}
              onChange={(phase) => {
                setPicked(null);
                onChange({ ...form, phase: phase === 'fighting' ? 'fighting' : 'shooting' });
              }}
            />
            {picked !== null && (
              <Text size="xs" c="dimmed">
                {picked}
              </Text>
            )}
          </Group>
        </Input.Wrapper>
        <Input.Wrapper
          label="Attacking units"
          description={
            units.length > 1
              ? 'They attack the target in this order, in the same phase and situation.'
              : undefined
          }
        >
          <Group gap="xs" mt={4} role="group" aria-label="Attacking units">
            {units.map((u, i) => {
              const label = unitLabel(u, i);
              const editing = i === form.active;
              return (
                <Group key={u.key} gap={0} wrap="nowrap">
                  <Button
                    size="compact-sm"
                    variant={editing ? 'filled' : 'default'}
                    aria-pressed={editing}
                    onClick={() => {
                      onChange(focusUnit(form, i));
                    }}
                  >
                    {label}
                  </Button>
                  {units.length > 1 && (
                    <CloseButton
                      size="sm"
                      aria-label={`Remove ${label}`}
                      onClick={() => {
                        onChange(removeUnit(form, i));
                      }}
                    />
                  )}
                </Group>
              );
            })}
            <Button
              size="compact-sm"
              variant="subtle"
              aria-label="Add attacking unit"
              onClick={() => {
                onChange(addUnit(form));
              }}
            >
              + Add unit
            </Button>
          </Group>
        </Input.Wrapper>
        <Stack gap="xs">
          <Input.Wrapper label={`Fill ${units.map(unitLabel)[form.active] ?? 'the unit'} from`}>
            <div>
              <SegmentedControl
                mt={4}
                size="xs"
                aria-label="Attacker source"
                data={[
                  { value: 'unit', label: 'Datasheet' },
                  { value: 'list', label: 'Army list' },
                ]}
                value={from}
                onChange={(value) => {
                  setFrom(value === 'list' ? 'list' : 'unit');
                }}
              />
            </div>
          </Input.Wrapper>
          {from === 'unit' ? (
            <UnitPicker
              key={form.unitKey}
              label="Attacker"
              fills={form.unitKey}
              onPick={(sheet, size, attached) => {
                use({ ...form, ...attackerFrom(sheet, size, attached) });
              }}
            />
          ) : (
            <ListPicker
              key={form.unitKey}
              label="Attacker"
              onPick={(list, index) => {
                const picked = attackerFromList(list, index);
                if (picked !== null) use({ ...form, ...picked });
              }}
            />
          )}
          {form.source !== null && (
            <Text size="xs" c="dimmed">{`From datasheet: ${form.source}`}</Text>
          )}
          <AttachmentAbilities abilities={form.attachmentAbilities} side="attack" />
        </Stack>
        {idle.size > 0 && (
          <Group gap="xs" align="center">
            <Stack gap={0}>
              {[...idle].map(([why, names]) => (
                <Text key={why} size="xs" c="dimmed">{`${why}: ${names.join(', ')}`}</Text>
              ))}
            </Stack>
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={() => {
                setShowIdle(!showIdle);
              }}
            >
              {showIdle ? 'Hide' : 'Show'}
            </Button>
          </Group>
        )}
        {form.weapons.map((weapon, index) =>
          !showIdle && sitsOut(form, weapon) !== null ? null : (
            <WeaponEditor
              key={weapon.key}
              index={index}
              weapon={weapon}
              buffs={buffs}
              count={form.weapons.length}
              unit={form.unit}
              bestName={best[weapon.key] ?? null}
              sitsOut={sitsOut(form, weapon)}
              targetKeywords={targetKeywordsOf(form.defender)}
              onChange={(patch) => {
                setWeapons(
                  form.weapons.map((w) => (w.key === weapon.key ? { ...w, ...patch } : w)),
                );
              }}
              onMove={(by) => {
                move(index, by);
              }}
              onRemove={() => {
                setWeapons(form.weapons.filter((w) => w.key !== weapon.key));
              }}
            />
          ),
        )}
        <Group>
          <Button
            size="xs"
            variant="light"
            onClick={() => {
              setWeapons([...form.weapons, newWeapon()]);
            }}
          >
            Add weapon
          </Button>
        </Group>
        <SwitchesEditor
          mods={form.unit}
          onChange={(unit) => {
            onChange({ ...form, unit });
          }}
        />
        <DiceInput
          label="Mortal wounds"
          value={form.flatMortals}
          w={96}
          placeholder="D3"
          onChange={(flatMortals) => {
            onChange({ ...form, flatMortals });
          }}
        />
      </Stack>
    </Panel>
  );
}
