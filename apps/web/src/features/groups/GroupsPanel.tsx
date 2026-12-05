import type { EventDetail, GroupRow, GroupsResponse, ShadowResult } from '@bcp/shared';
import { Button, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState } from '../../components/ErrorState';
import { FactionText } from '../../components/FactionText';
import { CardsSkeleton } from '../../components/Skeletons';
import { groupsQuery } from '../analysis/analysis-queries';
import { formatPoints, formatTotals, outcomeLabel, roundName } from '../analysis/format';
import { playersQuery } from '../event/event-queries';
import { ListDrawer } from '../event/ListDrawer';
import { groupLabel } from '../event/players-filter';
import classes from './GroupsPanel.module.css';

/** Rows a card shows until "Show all". */
const TOP = 8;

/** "L 37–100 vs Jakub Jansa"; "playing vs …" until it has a result. */
function shadowText(shadow: ShadowResult): string {
  const opponent = shadow.opponent ? ` vs ${shadow.opponent.name}` : '';
  if (shadow.outcome === 'bye') return 'Bye';
  if (shadow.outcome === null) return `playing${opponent}`;
  const [own, other] = shadow.points;
  return `${outcomeLabel(shadow.outcome)} ${formatPoints(own)}–${formatPoints(other)}${opponent}`;
}

function GroupRowItem({
  row,
  qualifierLabel,
  onOpen,
}: {
  row: GroupRow;
  /** The shadow round's name ("Shadow Round"), or "Qualified" without one. */
  qualifierLabel: string;
  /** Opens the player's list; absent when the player isn't known to the event. */
  onOpen?: () => void;
}) {
  const { player } = row;
  return (
    <li className={classes.row}>
      <span className={classes.rank}>{row.rank}</span>
      <div className={classes.who}>
        {onOpen ? (
          <UnstyledButton className={classes.name} onClick={onOpen}>
            {player.name}
          </UnstyledButton>
        ) : (
          <Text span className={classes.name}>
            {player.name}
          </Text>
        )}
        <Text size="xs" c="dimmed">
          <FactionText faction={player.faction} guessed={player.factionGuessed} />
        </Text>
        {row.qualified && (
          <Text size="xs" className={classes.shadow}>
            {row.shadow ? `${qualifierLabel}: ${shadowText(row.shadow)}` : qualifierLabel}
          </Text>
        )}
      </div>
      <span className={classes.record} title="Wins-losses-draws">
        {formatTotals(row)}
      </span>
      <span className={classes.points} title="Game points">
        {row.points}
      </span>
    </li>
  );
}

function GroupCard({
  group,
  rows,
  total,
  provisional,
  filtering,
  qualifierLabel,
  onOpen,
}: {
  group: number;
  /** The rows to show: all of the group's, or those matching the filter. */
  rows: GroupRow[];
  total: number;
  provisional: boolean;
  filtering: boolean;
  qualifierLabel: string;
  onOpen: (playerId: string) => (() => void) | undefined;
}) {
  const [expanded, setExpanded] = useState(false);
  const title = `${groupLabel(group)} · ${String(total)} players`;
  const shown = filtering || expanded ? rows : rows.slice(0, TOP);
  // The qualifying line goes under the last qualifier, while the rows are in rank order.
  const lastQualifier = filtering ? -1 : shown.findLastIndex((row) => row.qualified);
  return (
    <section className={classes.card} aria-label={title}>
      <Text fw={600}>{title}</Text>
      {provisional && (
        <Text size="xs" c="dimmed">
          Qualifiers provisional until the {qualifierLabel} is paired
        </Text>
      )}
      <ol className={classes.rows}>
        {shown.flatMap((row, index) => {
          const item = (
            <GroupRowItem
              key={row.player.id}
              row={row}
              qualifierLabel={qualifierLabel}
              onOpen={onOpen(row.player.id)}
            />
          );
          return index === lastQualifier && index < shown.length - 1
            ? [
                item,
                <li
                  key="cut"
                  role="separator"
                  aria-label="Qualifying line"
                  className={classes.cut}
                />,
              ]
            : [item];
        })}
      </ol>
      {!filtering && rows.length > TOP && (
        <Button
          size="compact-xs"
          variant="subtle"
          mt={4}
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          {expanded ? `Show top ${String(TOP)}` : `Show all ${String(rows.length)}`}
        </Button>
      )}
    </section>
  );
}

const matches = (row: GroupRow, query: string) => row.player.name.toLowerCase().includes(query);

function qualifierLabelOf(data: GroupsResponse, labels?: Record<string, string>) {
  return data.shadowRound === null ? 'Qualified' : roundName(data.shadowRound, labels);
}

/** Grouped events (WCW): each group's standings over the group phase and its Shadow Round. */
export function GroupsPanel({ event }: { event: EventDetail }) {
  const groups = useQuery(groupsQuery(event.bcpId, event.pairings.queued > 0));
  const players = useQuery(playersQuery(event.bcpId));
  const [query, setQuery] = useState('');
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null);

  if (groups.isPending) return <CardsSkeleton label="Loading groups" cards={4} />;
  if (groups.error)
    return <ErrorState error={groups.error} onRetry={() => void groups.refetch()} />;

  const known = new Map((players.data?.items ?? []).map((player) => [player.bcpId, player]));
  const openPlayer = openPlayerId === null ? null : (known.get(openPlayerId) ?? null);
  const onOpen = (playerId: string) =>
    known.has(playerId)
      ? () => {
          setOpenPlayerId(playerId);
        }
      : undefined;
  const qualifierLabel = qualifierLabelOf(groups.data, event.pairings.roundLabels);
  const needle = query.trim().toLowerCase();
  const filtering = needle !== '';
  const cards = groups.data.groups
    .map((group) => ({
      ...group,
      shown: filtering ? group.rows.filter((row) => matches(row, needle)) : group.rows,
    }))
    .filter((group) => group.shown.length > 0 || !filtering);

  return (
    <Stack gap="md">
      <TextInput
        aria-label="Filter players"
        placeholder="Filter players…"
        value={query}
        onChange={(e) => {
          setQuery(e.currentTarget.value);
        }}
      />
      {cards.length === 0 && (
        <Text c="dimmed" size="sm">
          {filtering ? `No players match “${query.trim()}”.` : 'No groups yet.'}
        </Text>
      )}
      <div className={classes.grid}>
        {cards.map((group) => (
          <GroupCard
            key={group.group}
            group={group.group}
            rows={group.shown}
            total={group.rows.length}
            provisional={group.provisional}
            filtering={filtering}
            qualifierLabel={qualifierLabel}
            onOpen={onOpen}
          />
        ))}
      </div>
      <ListDrawer
        eventId={event.bcpId}
        player={openPlayer}
        onClose={() => {
          setOpenPlayerId(null);
        }}
      />
    </Stack>
  );
}
