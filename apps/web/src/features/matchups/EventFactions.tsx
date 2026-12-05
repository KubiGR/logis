import { MIN_EVENT_FACTION_GAMES, type EventFactionRow } from '@bcp/shared';
import { Group, Skeleton, Stack, Table, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { AnchorLink } from '../../components/AnchorLink';
import { ErrorState } from '../../components/ErrorState';
import { FactionIcon } from '../../components/FactionIcon';
import { SortableTh, useTableSort, type SortValue } from '../../lib/table-sort';
import { WinRateText } from '../meta/FactionTable';
import { eventFactionsQuery } from './matchups-queries';

type Column = 'faction' | 'players' | 'games' | 'winRate' | 'xZero' | 'xOne';
const VALUES: Record<Column, SortValue<EventFactionRow>> = {
  faction: (row) => row.faction,
  players: (row) => row.players,
  games: (row) => row.games,
  winRate: (row) => row.winRate,
  xZero: (row) => row.xZero,
  xOne: (row) => row.xOne,
};
const HEADERS: { column: Column; label: string; title?: string }[] = [
  { column: 'players', label: 'Players' },
  { column: 'games', label: 'Games', title: 'Games against other factions (mirrors left out)' },
  {
    column: 'winRate',
    label: 'Win rate',
    title: `Against other factions, draws as half; shown from ${String(MIN_EVENT_FACTION_GAMES)} games`,
  },
  { column: 'xZero', label: 'X-0', title: 'Players still in without a loss or draw' },
  { column: 'xOne', label: 'X-1', title: 'Players still in with one loss and no draw' },
];

/** The event's factions as a sortable table (best win rate first); each opens its players. */
export function EventFactions({ eventId, live }: { eventId: string; live: boolean }) {
  const factions = useQuery(eventFactionsQuery(eventId, live));
  const rows = factions.data?.rows ?? [];
  const { sorted, sort, toggle } = useTableSort<EventFactionRow, Column>(rows, VALUES, {
    key: 'winRate',
    dir: 'desc',
  });

  return (
    <Stack gap="xs">
      <Title order={3} size="h4">
        Factions
      </Title>
      {factions.isPending ? (
        <Skeleton height={120} aria-label="Loading factions" />
      ) : factions.error ? (
        <ErrorState error={factions.error} onRetry={() => void factions.refetch()} />
      ) : rows.length === 0 ? (
        <Text size="sm" c="dimmed">
          No players with a known faction yet.
        </Text>
      ) : (
        <Table.ScrollContainer minWidth={420}>
          <Table aria-label="Factions" striped highlightOnHover verticalSpacing={4}>
            <Table.Thead>
              <Table.Tr>
                <SortableTh column="faction" sort={sort} onSort={toggle}>
                  Faction
                </SortableTh>
                {HEADERS.map(({ column, label, title }) => (
                  <SortableTh
                    key={column}
                    column={column}
                    sort={sort}
                    onSort={toggle}
                    ta="right"
                    title={title}
                  >
                    {label}
                  </SortableTh>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {sorted.map((row) => (
                <Table.Tr key={row.faction}>
                  <Table.Td>
                    <Group gap={0} wrap="nowrap">
                      <FactionIcon faction={row.faction} size={20} />
                      <AnchorLink
                        to="/events/$eventId"
                        params={{ eventId }}
                        search={{ tab: 'players', faction: row.faction }}
                      >
                        {row.faction}
                      </AnchorLink>
                    </Group>
                  </Table.Td>
                  <Table.Td ta="right" className="numeric">
                    {row.players}
                  </Table.Td>
                  <Table.Td ta="right" className="numeric">
                    {row.games}
                  </Table.Td>
                  <Table.Td ta="right">
                    {row.winRate === null ? (
                      <Text
                        size="sm"
                        c="dimmed"
                        component="span"
                        title={`Fewer than ${String(MIN_EVENT_FACTION_GAMES)} games`}
                      >
                        —
                      </Text>
                    ) : (
                      <WinRateText rate={row.winRate} />
                    )}
                  </Table.Td>
                  <Table.Td ta="right" className="numeric">
                    {row.xZero}
                  </Table.Td>
                  <Table.Td ta="right" className="numeric">
                    {row.xOne}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Stack>
  );
}
