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
import { SearchSelect } from '../../components/SearchSelect';
import { pickableUnits } from './datasheet-form';
import { readList, storedListQuery, storedListsQuery } from './mathhammer-queries';

/** Names a list unit and its attached characters couldn't read, each once. */
const unreadOf = (list: MathhammerList, index: number) => [
  ...new Set(
    [index, ...list.units.flatMap((u, i) => (u.attachedTo === index ? [i] : []))].flatMap(
      (i) => list.units[i]?.unread ?? [],
    ),
  ),
];

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

/** What a read list left out, or null when it read in full. */
function listWarning(list: MathhammerList): { title: string; lines: string[] } | null {
  if (list.units.length === 0) {
    return {
      title: 'This list couldn’t be read',
      lines: ['No units found. Paste the full export from the GW app or NewRecruit.'],
    };
  }
  const missing = list.units.filter((u) => u.datasheetId === null).map((u) => u.name);
  const short = list.units.filter((u) => u.datasheetId !== null && u.unread.length > 0);
  if (missing.length === 0 && short.length === 0) return null;
  const lines: string[] = [];
  if (missing.length > 0) {
    lines.push(
      `${String(missing.length)} of ${plural(list.units.length, 'unit')} not found: ${missing.join(', ')}. ${missing.length === 1 ? 'It’s' : 'They’re'} left out.`,
    );
  }
  if (short.length > 0) {
    const wargear = [...new Set(short.flatMap((u) => u.unread))].sort();
    lines.push(`Wargear not found in ${plural(short.length, 'unit')}: ${wargear.join(', ')}.`);
  }
  return { title: 'Part of this list wasn’t read', lines };
}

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
 * by player or event. "Use" fills the side. The pasted list is remembered in this browser.
 */
export function ListPicker({
  label,
  onPick,
}: {
  label: string;
  onPick: (list: MathhammerList, index: number) => void;
}) {
  const [from, setFrom] = useState<'paste' | 'bcp'>('paste');
  const [text, setText] = useState(() => savedList(label));
  // The text read (the saved one comes back read).
  const [readText, setReadText] = useState(text);
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [unitIndex, setUnitIndex] = useState<string | null>(null);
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
  const warning = list ? listWarning(list) : null;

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
          setFrom(value === 'bcp' ? 'bcp' : 'paste');
          setUnitIndex(null);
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
              setUnitIndex(null);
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
              setSearch(event.currentTarget.value);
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
                setPlayerId(value);
                setUnitIndex(null);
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
      {warning && (
        <Alert color="yellow" role="status" title={warning.title}>
          {warning.lines.map((line) => (
            <Text key={line} size="sm">
              {line}
            </Text>
          ))}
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
            onChange={setUnitIndex}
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
