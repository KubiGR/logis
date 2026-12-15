import type { EventDetail, GameView, RecentResult, TitleRaceEntry } from '@bcp/shared';
import { Button, Collapse, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Panel } from '../../components/Panel';
import { PlayerLine } from '../../components/PlayerLine';
import { formatPoints, roundName } from '../analysis/format';
import { liveQuery } from './event-queries';
import classes from './LiveSection.module.css';

/** Live only while the event runs and has pairings; ended events get no section. */
export const isRunning = (event: EventDetail) => !event.ended && event.pairings.roundsDone > 0;

const score = (a: number | null, b: number | null) => `${formatPoints(a)}–${formatPoints(b)}`;

/** VP when BCP serves both, else game points. */
const gameScore = (game: GameView) =>
  game.vpA !== null && game.vpB !== null
    ? score(game.vpA, game.vpB)
    : score(game.gamePointsA, game.gamePointsB);

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

function RaceCard({ entry }: { entry: TitleRaceEntry }) {
  const { player, game } = entry;
  return (
    <li className={classes.card}>
      <div className={classes.line}>
        <Text size="sm" fw={600} className={classes.name}>
          {player.name}
        </Text>
        <Text size="xs" c="dimmed" className="numeric">
          {entry.wins}-0-{entry.draws}
        </Text>
      </div>
      <Text size="xs" c="dimmed" className={`${classes.name} ${classes.army}`}>
        <PlayerLine
          faction={player.faction}
          factionGuessed={player.factionGuessed}
          detachments={player.detachments}
          disposition={player.disposition}
        />
      </Text>
      <div className={classes.line}>
        <Text size="xs" c="dimmed" className={classes.name}>
          {game === null
            ? 'No game this round'
            : game.opponent === null
              ? 'Bye'
              : `vs ${game.opponent.name}${game.tableNo === null ? '' : ` · T${String(game.tableNo)}`}`}
        </Text>
        {game?.opponent && (
          <Text size="xs" fw={game.done ? 600 : undefined} c={game.done ? undefined : 'dimmed'}>
            {game.done ? <span className="numeric">{score(...game.points)}</span> : 'playing'}
          </Text>
        )}
      </div>
    </li>
  );
}

function RecentLine({ result, labels }: { result: RecentResult; labels?: Record<string, string> }) {
  const { game } = result;
  return (
    <li className={classes.result}>
      <span className={classes.meta}>
        {timeOf(result.reportedAt)} · {roundName(result.round, labels)}
        {game.tableNo === null ? '' : ` · T${String(game.tableNo)}`}
      </span>
      <Text size="sm" span>
        {game.playerA.name}{' '}
        <Text span fw={600} className="numeric">
          {gameScore(game)}
        </Text>{' '}
        {game.playerB?.name ?? 'Bye'}
        {game.result === 'double_loss' && (
          <Text span size="xs" c="dimmed">
            {' · Double loss'}
          </Text>
        )}
      </Text>
    </li>
  );
}

/** A running event's title race and latest results, above the tabs. */
export function LiveSection({ event }: { event: EventDetail }) {
  const running = isRunning(event);
  const live = useQuery({ ...liveQuery(event.bcpId), enabled: running });
  // Collapsed on phones, where it would push the tabs off screen.
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const [toggled, setToggled] = useState<boolean | null>(null);
  const expanded = toggled ?? !phone;

  // A 404 means BCP has ended it since the header loaded: show nothing rather than an error.
  if (!running || !live.data) return null;
  const { round, titleRace, recent } = live.data;
  const labels = event.pairings.roundLabels;

  return (
    <Panel aria-label="Live">
      <div className={classes.header}>
        <Text fw={600}>
          Live{round === null ? '' : ` · ${roundName(round, labels)}`}
          <Text span size="sm" c="dimmed">
            {' '}
            · {titleRace.length} unbeaten
          </Text>
        </Text>
        <Button
          size="compact-xs"
          variant="subtle"
          aria-expanded={expanded}
          onClick={() => {
            setToggled(!expanded);
          }}
        >
          {expanded ? 'Hide' : 'Show'}
        </Button>
      </div>
      <Collapse expanded={expanded}>
        <Stack gap="md" mt="sm">
          <div>
            <Text size="xs" c="dimmed" mb={4} id={`${event.bcpId}-race`}>
              Title race
            </Text>
            {titleRace.length === 0 ? (
              <Text size="sm" c="dimmed">
                No unbeaten players.
              </Text>
            ) : (
              <ul className={classes.race} aria-labelledby={`${event.bcpId}-race`}>
                {titleRace.map((entry) => (
                  <RaceCard key={entry.player.id} entry={entry} />
                ))}
              </ul>
            )}
          </div>
          <div>
            <Text size="xs" c="dimmed" mb={4} id={`${event.bcpId}-recent`}>
              Recent results
            </Text>
            {recent.length === 0 ? (
              <Text size="sm" c="dimmed">
                No results reported yet.
              </Text>
            ) : (
              <ul className={classes.recent} aria-labelledby={`${event.bcpId}-recent`}>
                {recent.map((result) => (
                  <RecentLine key={result.game.id} result={result} labels={labels} />
                ))}
              </ul>
            )}
          </div>
        </Stack>
      </Collapse>
    </Panel>
  );
}
