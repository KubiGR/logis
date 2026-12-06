import { Anchor, Popover, Stack, Text, UnstyledButton } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { CHANGELOG, type ChangelogEntry } from './changelog';
import { readSeen, unseenEntries, writeSeen } from './seen';
import classes from './WhatsNew.module.css';

/** How many entries the popover shows when nothing is new. */
const RECENT = 3;

function SparkleIcon() {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </svg>
  );
}

export function EntryList({ entries }: { entries: readonly ChangelogEntry[] }) {
  return (
    <Stack gap="sm">
      {entries.map((entry) => (
        <div key={entry.id}>
          <Text size="sm" fw={600}>
            {entry.title}
          </Text>
          <Text size="sm" c="dimmed">
            {entry.body}
          </Text>
        </div>
      ))}
    </Stack>
  );
}

/**
 * The header's "What's new": a dot while there are entries this browser hasn't seen. Opening it
 * lists them (or the latest few) and counts them as seen.
 */
export function WhatsNew({ entries = CHANGELOG }: { entries?: readonly ChangelogEntry[] }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(readSeen);
  // What was new when the popover opened, kept while it's open even though it's now seen.
  const [shown, setShown] = useState<readonly ChangelogEntry[]>([]);
  const unseen = unseenEntries(entries, seen);
  const latest = entries[0];
  if (latest === undefined) return null;

  const label =
    unseen.length === 0
      ? 'What’s new'
      : `What’s new: ${String(unseen.length)} ${unseen.length === 1 ? 'update' : 'updates'}`;

  const toggle = () => {
    if (!open) {
      setShown(unseen.length > 0 ? unseen : entries.slice(0, RECENT));
      writeSeen(latest.id);
      setSeen(latest.id);
    }
    setOpen(!open);
  };

  return (
    <Popover
      position="bottom-end"
      withArrow
      shadow="md"
      width={320}
      opened={open}
      onChange={setOpen}
    >
      <Popover.Target>
        <UnstyledButton className={classes.button} aria-label={label} onClick={toggle}>
          <SparkleIcon />
          {unseen.length > 0 && <span className={classes.dot} />}
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm">
          <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
            What’s new
          </Text>
          <EntryList entries={shown} />
          <Anchor
            size="sm"
            onClick={() => {
              setOpen(false);
            }}
            renderRoot={(props) => <Link to="/changelog" {...props} />}
          >
            Full changelog
          </Anchor>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
