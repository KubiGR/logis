import { Stack, Title } from '@mantine/core';
import { useId } from 'react';
import { Panel } from '../../components/Panel';
import { PageTitle } from '../../components/Scoreboard';
import { formatIsoDay } from '../../lib/format';
import { CHANGELOG, type ChangelogEntry } from './changelog';
import { EntryList } from './WhatsNew';

function Day({ date, entries }: { date: string; entries: readonly ChangelogEntry[] }) {
  const id = useId();
  return (
    <Panel aria-labelledby={id}>
      <Title order={3} id={id} size="h5" mb="sm">
        {formatIsoDay(date)}
      </Title>
      <EntryList entries={entries} />
    </Panel>
  );
}

/** Every change to Logis, a panel per day, newest first. */
export function ChangelogPage({ entries = CHANGELOG }: { entries?: readonly ChangelogEntry[] }) {
  const days = Map.groupBy(entries, (entry) => entry.date);
  return (
    <Stack gap="md">
      <PageTitle>Changelog</PageTitle>
      {[...days].map(([date, dayEntries]) => (
        <Day key={date} date={date} entries={dayEntries} />
      ))}
    </Stack>
  );
}
