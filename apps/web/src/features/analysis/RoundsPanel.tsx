import type { EventDetail, MatchupView, RoundView } from '@bcp/shared';
import { Accordion, Group, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AnchorLink } from '../../components/AnchorLink';
import { ErrorState } from '../../components/ErrorState';
import { playersQuery } from '../event/event-queries';
import { ListDrawer } from '../event/ListDrawer';
import { roundsQuery } from './analysis-queries';
import { GamesTable } from './GamesTable';
import { formatPoints, outcomeLabel, roundName } from './format';
import { groupLabel, groupsOf } from '../event/players-filter';
import { filterRound, filterRoundByGroup } from './round-filter';
import { CardsSkeleton } from '../../components/Skeletons';

function MatchupTeamLinks({ eventId, matchup }: { eventId: string; matchup: MatchupView }) {
  return (
    <Group gap="sm" mb="sm">
      <AnchorLink
        to="/events/$eventId/teams/$teamId"
        params={{ eventId, teamId: matchup.teamA.id }}
      >
        <Text size="sm">{matchup.teamA.name} · team page</Text>
      </AnchorLink>
      {matchup.teamB && (
        <AnchorLink
          to="/events/$eventId/teams/$teamId"
          params={{ eventId, teamId: matchup.teamB.id }}
        >
          <Text size="sm">{matchup.teamB.name} · team page</Text>
        </AnchorLink>
      )}
    </Group>
  );
}

function MatchupControl({ matchup }: { matchup: MatchupView }) {
  return (
    <Group gap="sm" wrap="nowrap">
      <Text size="xs" c="dimmed" className="numeric" w={32}>
        T{matchup.tableNo ?? '–'}
      </Text>
      <Text size="sm">{matchup.teamA.name}</Text>
      {matchup.teamB ? (
        <>
          <Text size="sm" className="numeric">
            {formatPoints(matchup.pointsA)} – {formatPoints(matchup.pointsB)}
          </Text>
          <Text size="sm">{matchup.teamB.name}</Text>
        </>
      ) : (
        <Text size="sm" c="dimmed">
          {outcomeLabel('bye')} <span className="numeric">{formatPoints(matchup.pointsA)}</span>
        </Text>
      )}
    </Group>
  );
}

function RoundGames({
  round,
  eventId,
  knownPlayerIds,
  onShowList,
  openAll = false,
  opened,
  onChange,
}: {
  round: RoundView;
  eventId: string;
  knownPlayerIds: Set<string>;
  onShowList: (playerId: string) => void;
  openAll?: boolean;
  opened?: string[];
  onChange?: (opened: string[]) => void;
}) {
  return (
    <>
      {round.matchups.length > 0 && (
        <Accordion
          multiple
          variant="separated"
          chevronPosition="left"
          // Filtering opens every matchup that still has a matching game.
          value={openAll ? round.matchups.map((m) => m.id) : opened}
          onChange={onChange}
        >
          {round.matchups.map((matchup) => (
            <Accordion.Item key={matchup.id} value={matchup.id}>
              <Accordion.Control>
                <MatchupControl matchup={matchup} />
              </Accordion.Control>
              <Accordion.Panel>
                <MatchupTeamLinks eventId={eventId} matchup={matchup} />
                <GamesTable
                  games={matchup.games}
                  onShowList={onShowList}
                  eventId={eventId}
                  knownPlayerIds={knownPlayerIds}
                />
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      )}
      {round.games.length > 0 && (
        <GamesTable
          games={round.games}
          onShowList={onShowList}
          eventId={eventId}
          knownPlayerIds={knownPlayerIds}
        />
      )}
    </>
  );
}

export function RoundsPanel({ event }: { event: EventDetail }) {
  const rounds = useQuery(roundsQuery(event.bcpId, event.pairings.queued > 0));
  const players = useQuery(playersQuery(event.bcpId));
  const [selected, setSelected] = useState<string | null>(null);
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null);
  // Narrows every round to the games of a player, army or team (kept across rounds).
  const [query, setQuery] = useState('');
  // Grouped events (WCW): narrows every round to one group's games.
  const [group, setGroup] = useState<number | null>(null);
  const [opened, setOpened] = useState<string[]>([]);

  if (rounds.isPending) return <CardsSkeleton label="Loading rounds" cards={4} />;
  if (rounds.error)
    return <ErrorState error={rounds.error} onRetry={() => void rounds.refetch()} />;
  const all = rounds.data.rounds;
  if (all.length === 0) return <Text c="dimmed">No rounds stored yet.</Text>;
  const round = all.find((r) => String(r.round) === selected) ?? all[0];
  if (!round) return null;
  const groups = groupsOf(
    all.flatMap((r) =>
      [...r.games, ...r.matchups.flatMap((matchup) => matchup.games)].flatMap((game) =>
        game.playerB ? [game.playerA, game.playerB] : [game.playerA],
      ),
    ),
  );
  const { primary: current, related } = filterRound(filterRoundByGroup(round, group), query);
  const filtering = query.trim() !== '' || group !== null;
  const relatedCount = related
    ? related.games.length +
      related.matchups.reduce((count, matchup) => count + matchup.games.length, 0)
    : 0;
  const nothing = filtering && current.matchups.length === 0 && current.games.length === 0;

  const knownPlayerIds = new Set((players.data?.items ?? []).map((p) => p.bcpId));
  const openPlayer = players.data?.items.find((p) => p.bcpId === openPlayerId) ?? null;

  return (
    <Stack gap="md">
      <SegmentedControl
        aria-label="Round"
        value={String(current.round)}
        onChange={setSelected}
        data={all.map((round) => ({
          value: String(round.round),
          label: `${roundName(round.round, event.pairings.roundLabels)}${round.bracket ? ' · Bracket' : ''}`,
        }))}
      />
      <TextInput
        aria-label="Filter games"
        placeholder="Filter players, teams, armies, detachments…"
        value={query}
        onChange={(e) => {
          setQuery(e.currentTarget.value);
        }}
      />
      {groups.length > 0 && (
        <Select
          aria-label="Group"
          placeholder="All groups"
          data={groups.map((n) => ({ value: String(n), label: groupLabel(n) }))}
          value={group === null ? null : String(group)}
          onChange={(value) => {
            setGroup(value === null ? null : Number(value));
          }}
          clearable
        />
      )}
      {nothing && (
        <Text c="dimmed" size="sm">
          {relatedCount > 0
            ? 'No close matches.'
            : query.trim() === ''
              ? 'No games of this group in this round.'
              : 'No games match “' + query.trim() + '” in this round.'}
        </Text>
      )}
      <RoundGames
        round={current}
        eventId={event.bcpId}
        knownPlayerIds={knownPlayerIds}
        onShowList={setOpenPlayerId}
        openAll={filtering}
        opened={opened}
        onChange={setOpened}
      />
      {related && relatedCount > 0 && (
        <Stack gap="sm">
          <Text c="dimmed" size="sm" ta="center">
            ··· less relevant matches ···
          </Text>
          <RoundGames
            round={related}
            eventId={event.bcpId}
            knownPlayerIds={knownPlayerIds}
            onShowList={setOpenPlayerId}
            openAll
          />
        </Stack>
      )}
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
