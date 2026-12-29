import { keywordEffect, type WeaponMods } from '@bcp/shared';
import { Badge, Button, Group, Paper, Select, Stack, Text, TextInput } from '@mantine/core';
import {
  keywordBoxes,
  originalText,
  resetWeapon,
  weaponChanges,
  withProfile,
  type WeaponRow,
} from './form-state';
import { Check, CheckGrid, changedProps, DiceInput, Num } from './inputs';
import inputClasses from './inputs.module.css';
import { useState } from 'react';
import { SwitchesEditor } from './SwitchesEditor';
import classes from './WeaponEditor.module.css';

/** One weapon: its profile on the first line, its keywords on the second. */
/** The Anti box's hint: the datasheet's Anti (always applied), the box being for more. */
const antiHint = (keywordNames: string[]) => {
  const anti = keywordNames.filter((name) => /^anti/i.test(name.trim()));
  return anti.length === 0
    ? 'Extra, e.g. INFANTRY 4+'
    : `Datasheet: ${anti.join(', ')}; add more here`;
};

const KEYWORD_FIELDS = new Set<string>([
  'torrent',
  'lethalHits',
  'devastatingWounds',
  'twinLinked',
  'heavy',
  'lance',
  'ignoresCover',
  'precision',
  'indirectFire',
  'psychic',
  'sustainedHits',
  'rapidFire',
  'blast',
  'cleave',
  'melta',
  'anti',
]);

export function WeaponEditor({
  index,
  weapon,
  count,
  unit,
  bestName,
  sitsOut,
  targetKeywords,
  onChange,
  onMove,
  onRemove,
}: {
  index: number;
  weapon: WeaponRow;
  count: number;
  /** The unit's switches, the starting point for the weapon's own. */
  unit: WeaponMods;
  /** The profile Best chose, when the weapon is set to Best. */
  bestName: string | null;
  /** Why the weapon doesn't attack in this phase; null when it does. */
  sitsOut: string | null;
  /** The defender's keywords, to say which datasheet keywords apply; null for many targets. */
  targetKeywords: string[] | null;
  onChange: (patch: Partial<WeaponRow>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const w = weapon;
  // With Best, the profile is chosen for the target: its values aren't typed.
  const picked = w.profile === 'best';
  const bestProfile = picked ? w.profiles.find((profile) => profile.name === bestName) : undefined;
  // The values the calculation uses: the chosen profile's with Best, else the row's own.
  const stats = bestProfile === undefined ? w : withProfile(w, bestProfile);
  // Many targets can each have their own best profile: no one's values are shown as the ones used.
  const varies = picked && targetKeywords === null && sitsOut === null && bestProfile === undefined;
  const keywordNames = picked && bestProfile === undefined ? [] : stats.keywordNames;
  // A datasheet weapon whose keywords are as the datasheet has them folds its keyword boxes away.
  const keywordsChanged = weaponChanges(w).some((field) => KEYWORD_FIELDS.has(field));
  const [openKeywords, setOpenKeywords] = useState(false);
  const foldable = w.original !== null && !keywordsChanged;
  const showKeywords = !foldable || openKeywords;
  return (
    <Paper
      withBorder
      p="sm"
      pt={26}
      mt={18}
      component="fieldset"
      aria-label={`Weapon ${String(index + 1)}`}
      opacity={sitsOut === null ? 1 : 0.6}
      className={classes.box}
    >
      <Stack gap="xs">
        {/* Sits on the box's top border, like a section title. */}
        <Group
          justify="space-between"
          align="center"
          wrap="nowrap"
          data-row="header"
          className={classes.header}
        >
          <TextInput
            classNames={{ input: inputClasses.field }}
            {...changedProps(originalText(w, 'name'))}
            size="xs"
            aria-label="Weapon"
            placeholder="Weapon name"
            value={w.name}
            w={{ base: 180, xs: 280 }}
            onChange={(event) => {
              onChange({ name: event.currentTarget.value });
            }}
          />
          <Button
            size="xs"
            h={30}
            color="red"
            variant="light"
            aria-label="Remove weapon"
            leftSection={<span aria-hidden>✕</span>}
            onClick={onRemove}
          >
            Remove
          </Button>
        </Group>
        {sitsOut !== null && (
          <Group gap="xs">
            <Text size="xs" c="dimmed">
              {sitsOut}
            </Text>
            {w.off && (
              <Button
                size="compact-xs"
                variant="subtle"
                onClick={() => {
                  onChange({ off: false });
                }}
              >
                Turn on
              </Button>
            )}
          </Group>
        )}
        {w.option && w.models === 0 && (
          <Text size="xs" c="dimmed">
            Not taken: set Weapons to use it
          </Text>
        )}
        <Group gap="xs" align="flex-end" data-row="stats">
          <Num
            original={originalText(w, 'models')}
            label="Weapons"
            value={w.models}
            min={0}
            onChange={(v) => {
              onChange({ models: v ?? 0 });
            }}
          />
          <DiceInput
            original={originalText(w, 'attacks')}
            label="Attacks"
            disabled={picked}
            value={varies ? '' : stats.attacks}
            onChange={(v) => {
              onChange({ attacks: v });
            }}
          />
          <Num
            original={originalText(w, 'skill')}
            label={stats.melee ? 'WS' : 'BS'}
            disabled={picked}
            value={varies ? null : stats.skill}
            min={2}
            max={6}
            nullable
            onChange={(v) => {
              onChange({ skill: v });
            }}
          />
          <Num
            original={originalText(w, 'strength')}
            label="S"
            disabled={picked}
            value={varies ? null : stats.strength}
            min={1}
            onChange={(v) => {
              onChange({ strength: v ?? 1 });
            }}
          />
          <Num
            original={originalText(w, 'ap')}
            label="AP"
            disabled={picked}
            value={varies ? null : stats.ap}
            min={-6}
            max={0}
            onChange={(v) => {
              onChange({ ap: v ?? 0 });
            }}
          />
          <DiceInput
            original={originalText(w, 'damage')}
            label="D"
            disabled={picked}
            value={varies ? '' : stats.damage}
            onChange={(v) => {
              onChange({ damage: v });
            }}
          />
          <Check
            original={originalText(w, 'melee')}
            label="Melee"
            boxed
            disabled={picked}
            checked={stats.melee}
            onChange={(v) => {
              onChange({ melee: v });
            }}
          />
          <Group gap={4}>
            <Button
              size="compact-xs"
              variant="subtle"
              aria-label="Move up"
              disabled={index === 0}
              onClick={() => {
                onMove(-1);
              }}
            >
              ↑
            </Button>
            <Button
              size="compact-xs"
              variant="subtle"
              aria-label="Move down"
              disabled={index === count - 1}
              onClick={() => {
                onMove(1);
              }}
            >
              ↓
            </Button>
            {w.option && (
              <Badge size="xs" variant="light" color="blue">
                Option
              </Badge>
            )}
            {w.original === null ? (
              <Badge size="xs" variant="light" color="gray">
                Added
              </Badge>
            ) : (
              weaponChanges(w).length > 0 && (
                <Button
                  size="compact-xs"
                  variant="subtle"
                  color="yellow"
                  title="Put this weapon back to the datasheet’s values"
                  onClick={() => {
                    onChange(resetWeapon(w));
                  }}
                >
                  Reset
                </Button>
              )
            )}
          </Group>
        </Group>
        {w.profiles.length > 1 && (
          <Group gap="xs" align="flex-end">
            <Select
              classNames={{ input: inputClasses.field }}
              {...changedProps(originalText(w, 'profile'))}
              size="xs"
              label="Profile"
              w={200}
              allowDeselect={false}
              data={[
                { value: 'best', label: 'Best' },
                ...w.profiles.map((p, i) => ({ value: String(i), label: p.name })),
              ]}
              value={String(w.profile)}
              onChange={(next) => {
                if (next === 'best' || next === null) {
                  // Best uses each profile's own keywords: the boxes start empty.
                  onChange({ profile: 'best', ...keywordBoxes([]) });
                  return;
                }
                const i = Number(next);
                const p = w.profiles[i];
                if (p === undefined) return;
                onChange({
                  profile: i,
                  melee: p.melee,
                  attacks: p.attacks,
                  skill: p.skill,
                  strength: p.strength ?? w.strength,
                  ap: p.ap,
                  damage: p.damage,
                  keywordNames: p.keywords,
                  ...keywordBoxes(p.keywords),
                });
              }}
            />
            {varies && (
              <Text size="xs" c="dimmed">
                Best differs by target: see the result
              </Text>
            )}
            {picked && bestName !== null && (
              <Text size="xs" c="dimmed">{`Best here: ${bestName}`}</Text>
            )}
          </Group>
        )}
        {keywordNames.length > 0 && (
          <Text
            size="xs"
            c="dimmed"
          >{`${w.profiles.length === 0 || picked ? 'Profile keywords' : 'From datasheet'}: ${keywordNames
            .map((name) => {
              const effect = targetKeywords === null ? null : keywordEffect(name, targetKeywords);
              return effect === 'applies'
                ? `${name} ✓`
                : effect === 'not here'
                  ? `${name} (not this target)`
                  : name;
            })
            .join(', ')}`}</Text>
        )}
        {foldable && (
          <Group>
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={() => {
                setOpenKeywords(!openKeywords);
              }}
            >
              {openKeywords ? 'Hide keywords' : 'Edit keywords'}
            </Button>
          </Group>
        )}
        {showKeywords && (
          <>
            <CheckGrid>
              <Check
                original={originalText(w, 'torrent')}
                label="Torrent"
                checked={w.torrent}
                onChange={(v) => {
                  onChange({ torrent: v });
                }}
              />
              <Check
                original={originalText(w, 'lethalHits')}
                label="Lethal Hits"
                checked={w.lethalHits}
                onChange={(v) => {
                  onChange({ lethalHits: v });
                }}
              />
              <Check
                original={originalText(w, 'devastatingWounds')}
                label="Devastating Wounds"
                checked={w.devastatingWounds}
                onChange={(v) => {
                  onChange({ devastatingWounds: v });
                }}
              />
              <Check
                original={originalText(w, 'twinLinked')}
                label="Twin-linked"
                checked={w.twinLinked}
                onChange={(v) => {
                  onChange({ twinLinked: v });
                }}
              />
              <Check
                original={originalText(w, 'heavy')}
                label="Heavy"
                checked={w.heavy}
                onChange={(v) => {
                  onChange({ heavy: v });
                }}
              />
              <Check
                original={originalText(w, 'lance')}
                label="Lance"
                checked={w.lance}
                onChange={(v) => {
                  onChange({ lance: v });
                }}
              />
              <Check
                original={originalText(w, 'ignoresCover')}
                label="Ignores Cover"
                checked={w.ignoresCover}
                onChange={(v) => {
                  onChange({ ignoresCover: v });
                }}
              />
              <Check
                original={originalText(w, 'precision')}
                label="Precision"
                checked={w.precision}
                onChange={(v) => {
                  onChange({ precision: v });
                }}
              />
              <Check
                original={originalText(w, 'indirectFire')}
                label="Indirect Fire"
                checked={w.indirectFire}
                onChange={(v) => {
                  onChange({ indirectFire: v });
                }}
              />
              <Check
                original={originalText(w, 'psychic')}
                label="Psychic"
                checked={w.psychic}
                onChange={(v) => {
                  onChange({ psychic: v });
                }}
              />
            </CheckGrid>
            <Group gap="xs" align="flex-end">
              <DiceInput
                original={originalText(w, 'sustainedHits')}
                label="Sustained Hits"
                value={w.sustainedHits}
                w={96}
                onChange={(v) => {
                  onChange({ sustainedHits: v });
                }}
              />
              <DiceInput
                original={originalText(w, 'rapidFire')}
                label="Rapid Fire"
                value={w.rapidFire}
                w={80}
                onChange={(v) => {
                  onChange({ rapidFire: v });
                }}
              />
              <Num
                original={originalText(w, 'blast')}
                label="Blast"
                value={w.blast}
                min={1}
                nullable
                onChange={(v) => {
                  onChange({ blast: v });
                }}
              />
              <Num
                original={originalText(w, 'cleave')}
                label="Cleave"
                value={w.cleave}
                min={1}
                nullable
                onChange={(v) => {
                  onChange({ cleave: v });
                }}
              />
              <Num
                original={originalText(w, 'melta')}
                label="Melta"
                value={w.melta}
                min={1}
                nullable
                onChange={(v) => {
                  onChange({ melta: v });
                }}
              />
              <TextInput
                classNames={{ input: inputClasses.field }}
                {...changedProps(originalText(w, 'anti'))}
                size="xs"
                label="Anti"
                placeholder={antiHint(w.keywordNames)}
                value={w.anti}
                w={w.keywordNames.some((name) => /^anti/i.test(name.trim())) ? 340 : 190}
                onChange={(event) => {
                  onChange({ anti: event.currentTarget.value });
                }}
              />
            </Group>
          </>
        )}
        <Check
          label="Own switches"
          checked={w.own !== null}
          onChange={(on) => {
            onChange({ own: on ? { ...unit } : null });
          }}
        />
        {w.own !== null && (
          <SwitchesEditor
            mods={w.own}
            onChange={(own) => {
              onChange({ own });
            }}
          />
        )}
      </Stack>
    </Paper>
  );
}
