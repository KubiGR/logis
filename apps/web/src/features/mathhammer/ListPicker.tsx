import type { MathhammerList } from '@bcp/shared';
import {
  Alert,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { SearchSelect } from '../../components/SearchSelect';
import { pickableUnits } from './datasheet-form';
import { useRemembered } from './remembered';
import { readList, storedListQuery, storedListsQuery } from './mathhammer-queries';

/** Where a side's unit is picked from. */
export const PickSource = z.enum(['unit', 'list']);

/** Where the list comes from and the unit picked in it. */
const ListPick = z.object({
  from: z.enum(['paste', 'bcp']),
  search: z.string(),
  playerId: z.string().nullable(),
  unitIndex: z.string().nullable(),
});

/** Names a list unit and its attached characters couldn't read, each once. */
const unreadOf = (list: MathhammerList, index: number) => [
  ...new Set(
    [index, ...list.units.flatMap((u, i) => (u.attachedTo === index ? [i] : []))].flatMap(
      (i) => list.units[i]?.unread ?? [],
    ),
  ),
];

/** Whether a list was read in full: it has units, each found with all its wargear. */
const readInFull = (list: MathhammerList) =>
  list.units.length > 0 && list.units.every((u) => u.datasheetId !== null && u.unread.length === 0);

/** The list last read for a side, kept in this browser. */
const storageKey = (label: string) => `mathhammer:list:${label}`;
function savedList(label: string): string {
  try {
    return localStorage.getItem(storageKey(label)) ?? '';
  } catch {
    return '';
  }
}
/** Whether a side has a list remembered: it then opens on it. */
export const hasSavedList = (label: string) => savedList(label).trim() !== '';
function saveList(label: string, text: string) {
  try {
    localStorage.setItem(storageKey(label), text);
  } catch {
    // Private mode or storage off: the list just isn't remembered.
  }
}

/**
 * Picks a unit from an army list: pasted (GW app or NewRecruit export) or a stored BCP list found
 * by player or event. "Use" fills the side. The list and the unit picked are remembered in this
 * browser.
 */
export function ListPicker({
  label,
  onPick,
}: {
  label: string;
  onPick: (list: MathhammerList, index: number) => void;
}) {
  const [pick, setPick] = useRemembered(`list-unit:${label}`, ListPick, () => ({
    from: 'paste' as const,
    search: '',
    playerId: null,
    unitIndex: null,
  }));
  const { from, search, playerId, unitIndex } = pick;
  const [text, setText] = useState(() => savedList(label));
  // The text read (the saved one comes back read).
  const [readText, setReadText] = useState(text);
  const [debounced] = useDebouncedValue(search, 300);
  const pasted = useQuery({
    queryKey: ['mathhammer', 'read-list', readText],
    queryFn: () => readList(readText),
    enabled: readText.trim() !== '',
    staleTime: Infinity,
    retry: false,
  });
  const found = useQuery(storedListsQuery(debounced));
  const stored = useQuery({ ...storedListQuery(playerId ?? ''), enabled: playerId !== null });
  const lists = found.data?.lists ?? [];
  const wanted = search.trim();
  // Searching from the first key press, through the pause in typing, until the answer comes back.
  const searching = wanted.length >= 2 && (search !== debounced || found.isFetching);
  const picked = lists.find((l) => l.playerId === playerId);
  const bcpStatus =
    wanted.length === 1
      ? 'Type at least 2 letters of a player or event'
      : searching
        ? 'Searching BCP lists…'
        : wanted.length >= 2 && found.data !== undefined && lists.length === 0
          ? `No stored lists match “${wanted}”`
          : stored.isFetching
            ? picked
              ? `Reading ${picked.player}’s list…`
              : 'Reading the list…'
            : null;
  const list = from === 'paste' ? pasted.data : stored.data;
  const error = from === 'paste' ? pasted.error : (stored.error ?? found.error);
  const units = list ? pickableUnits(list) : [];
  const index = unitIndex === null ? null : Number(unitIndex);
  const unread = list && index !== null ? unreadOf(list, index) : [];
  const partlyRead = list !== undefined && !readInFull(list);

  return (
    <Stack gap="xs">
      <SegmentedControl
        size="xs"
        aria-label={`${label} list source`}
        data={[
          { value: 'paste', label: 'Paste' },
          { value: 'bcp', label: 'Pick from BCP' },
        ]}
        value={from}
        onChange={(value) => {
          setPick({ ...pick, from: value === 'bcp' ? 'bcp' : 'paste', unitIndex: null });
        }}
      />
      {from === 'paste' ? (
        <Group gap="xs" align="flex-end">
          <Textarea
            size="xs"
            label={`${label} list`}
            placeholder="Paste a list from the GW app or NewRecruit"
            rows={4}
            w={360}
            value={text}
            onChange={(event) => {
              setText(event.currentTarget.value);
            }}
          />
          <Button
            size="xs"
            loading={pasted.isFetching}
            disabled={text.trim() === ''}
            onClick={() => {
              setPick({ ...pick, unitIndex: null });
              setReadText(text);
              saveList(label, text);
              // The same text again: read it again.
              if (text === readText) void pasted.refetch();
            }}
          >
            Read list
          </Button>
        </Group>
      ) : (
        <Group gap="xs" align="flex-end">
          <TextInput
            size="xs"
            label={`${label} BCP list`}
            placeholder="Player or event"
            w={200}
            value={search}
            rightSection={searching ? <Loader size={14} /> : null}
            onChange={(event) => {
              setPick({ ...pick, search: event.currentTarget.value });
            }}
          />
          {!searching && lists.length > 0 && (
            <SearchSelect
              size="xs"
              label={`${label} stored list`}
              w={360}
              placeholder={`${lists.length} ${lists.length === 1 ? 'list' : 'lists'} found: pick one`}
              data={lists.map((l) => ({
                value: l.playerId,
                label: `${l.player} · ${l.event}${l.faction === null ? '' : ` · ${l.faction}`}`,
              }))}
              value={playerId}
              onChange={(value) => {
                setPick({ ...pick, playerId: value, unitIndex: null });
              }}
            />
          )}
        </Group>
      )}
      {from === 'bcp' && (
        <Text size="xs" c="dimmed" role="status">
          {bcpStatus}
        </Text>
      )}
      {error && (
        <Alert color="red" role="alert">
          {error.message}
        </Alert>
      )}
      {partlyRead && (
        <Alert color="yellow" role="status" title="This list couldn’t be fully read">
          Some of it wasn’t recognised, so the results may have mistakes. Check the units and
          weapons before relying on them.
        </Alert>
      )}
      {units.length > 0 && (
        <Group gap="xs" align="flex-end">
          <SearchSelect
            size="xs"
            label={`${label} list unit`}
            w={360}
            data={units.map((u) => ({ value: String(u.index), label: u.label }))}
            value={unitIndex}
            onChange={(value) => {
              setPick({ ...pick, unitIndex: value });
            }}
          />
          <Button
            size="xs"
            disabled={index === null || list === undefined}
            onClick={() => {
              if (list !== undefined && index !== null) onPick(list, index);
            }}
          >
            Use
          </Button>
        </Group>
      )}
      {unread.length > 0 && (
        <Text size="xs" c="dimmed">{`Couldn’t read: ${unread.join(', ')}`}</Text>
      )}
    </Stack>
  );
}
