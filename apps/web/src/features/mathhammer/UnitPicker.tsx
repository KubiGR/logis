import { SPACE_MARINES, type UnitDatasheet } from '@bcp/shared';
import { Alert, Button, Group, MultiSelect, Select, Stack } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { SearchSelect } from '../../components/SearchSelect';
import { factionsQuery, unitsQuery } from './mathhammer-queries';
import { Check } from './inputs';
import { useRemembered } from './remembered';
import { FactionIcon, renderFactionOption } from '../../components/FactionIcon';

const sizeLabel = (sheet: UnitDatasheet, index: number) => {
  const size = sheet.sizes[index];
  const models = size?.models.reduce((s, m) => s + m.count, 0) ?? 0;
  const points =
    size?.points === null || size?.points === undefined ? '' : ` (${String(size.points)} pts)`;
  return `${String(models)} model${models === 1 ? '' : 's'}${points}`;
};

const datasheetName = (sheet: UnitDatasheet) =>
  sheet.legends ? `${sheet.name} (Legends)` : sheet.name;

function datasheetLabels(sheets: UnitDatasheet[]) {
  const byName = new Map<string, UnitDatasheet[]>();
  for (const sheet of sheets) {
    const name = datasheetName(sheet);
    const group = byName.get(name);
    if (group === undefined) byName.set(name, [sheet]);
    else group.push(sheet);
  }

  return (sheet: UnitDatasheet) => {
    const name = datasheetName(sheet);
    const variants = byName.get(name) ?? [];
    const distinguishingFactions = sheet.factions.filter(
      (faction) =>
        faction !== SPACE_MARINES &&
        variants.some((variant) => !variant.factions.includes(faction)),
    );
    return distinguishingFactions.length > 0
      ? `${name} (${distinguishingFactions.join(', ')})`
      : name;
  };
}

const UnitPick = z.object({
  /** The attacking unit it was picked for. */
  fills: z.string(),
  faction: z.string().nullable(),
  unitId: z.string().nullable(),
  size: z.string(),
  attachIds: z.array(z.string()),
  showAll: z.boolean(),
});

/**
 * Picks a unit from 39k.pro's datasheets: faction, unit, size and attached characters (only
 * those that can lead or support it, unless "show all"). "Use" fills the side.
 * The last pick is remembered in this browser.
 */
export function UnitPicker({
  label,
  fills = '',
  onPick,
}: {
  label: string;
  /** The attacking unit it fills: another unit's pick isn't shown. */
  fills?: string;
  onPick: (sheet: UnitDatasheet, sizeIndex: number, attached: UnitDatasheet[]) => void;
}) {
  const nothing = {
    fills,
    faction: null,
    unitId: null,
    size: '0',
    attachIds: [],
    showAll: false,
  };
  const [last, setPick] = useRemembered(`unit:${label}`, UnitPick, () => nothing);
  const pick = last.fills === fills ? last : nothing;
  const { faction, unitId, size, attachIds, showAll } = pick;
  const factions = useQuery(factionsQuery);
  const units = useQuery({ ...unitsQuery(faction ?? ''), enabled: faction !== null });

  if (factions.error) {
    return (
      <Alert color="yellow" title="No unit data yet">
        {factions.error.message}
      </Alert>
    );
  }
  const sheets = units.data?.datasheets ?? [];
  const labelOf = datasheetLabels(sheets);
  const sheet = sheets.find((s) => s.id === unitId);
  const characters = sheets.filter(
    (s) =>
      s.keywords.includes('CHARACTER') &&
      s.id !== unitId &&
      (showAll ||
        (sheet !== undefined && (s.leads.includes(sheet.id) || s.supports.includes(sheet.id)))),
  );
  return (
    <Stack gap="xs">
      <Group gap="xs" align="flex-end">
        <SearchSelect
          size="xs"
          label={`${label} faction`}
          renderOption={renderFactionOption}
          leftSection={<FactionIcon faction={faction} size={18} />}
          w={200}
          data={(factions.data?.factions ?? []).map((f) => f.faction)}
          value={faction}
          onChange={(next) => {
            setPick({ ...pick, faction: next, unitId: null, attachIds: [] });
          }}
        />
        <SearchSelect
          size="xs"
          label={`${label} unit`}
          w={240}
          disabled={faction === null}
          data={sheets.map((s) => ({
            value: s.id,
            label: labelOf(s),
          }))}
          value={unitId}
          onChange={(next) => {
            setPick({ ...pick, unitId: next, size: '0', attachIds: [] });
          }}
        />
        {sheet !== undefined && sheet.sizes.length > 1 && (
          <Select
            size="xs"
            label="Size"
            w={150}
            allowDeselect={false}
            data={sheet.sizes.map((_, i) => ({ value: String(i), label: sizeLabel(sheet, i) }))}
            value={size}
            onChange={(next) => {
              setPick({ ...pick, size: next ?? '0' });
            }}
          />
        )}
      </Group>
      {sheet !== undefined && (
        <Group gap="xs" align="flex-end">
          <MultiSelect
            size="xs"
            label="Attached characters"
            w={300}
            data={characters.map((c) => ({ value: c.id, label: labelOf(c) }))}
            value={attachIds}
            onChange={(next) => {
              setPick({ ...pick, attachIds: next });
            }}
          />
          <Check
            label="Show all characters"
            checked={showAll}
            onChange={(next) => {
              setPick({ ...pick, showAll: next });
            }}
          />
          <Button
            size="xs"
            onClick={() => {
              onPick(
                sheet,
                Number(size),
                attachIds.flatMap((id) => sheets.filter((s) => s.id === id)),
              );
            }}
          >
            Use
          </Button>
        </Group>
      )}
    </Stack>
  );
}
