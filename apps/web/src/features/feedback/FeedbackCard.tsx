import type { Feedback } from '@bcp/shared';
import { Anchor, Badge, Button, Group, Stack, Switch, Text } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState } from '../../components/ErrorState';
import { Panel } from '../../components/Panel';
import { PanelSkeleton } from '../../components/Skeletons';
import { formatDateTime } from '../../lib/format';
import { feedbackQuery, setFeedbackDone } from './feedback-queries';
import classes from './FeedbackCard.module.css';

function FeedbackItem({ report }: { report: Feedback }) {
  const queryClient = useQueryClient();
  const done = report.doneAt !== null;
  const toggle = useMutation({
    mutationFn: () => setFeedbackDone(report.id, !done),
    onSuccess: (data) => {
      queryClient.setQueryData(feedbackQuery.queryKey, data);
    },
  });
  return (
    <li className={classes.item} data-done={done || undefined}>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <Stack gap={6} style={{ minWidth: 0 }}>
          <Group gap="xs" wrap="wrap">
            <Badge size="sm" variant="light" color={report.kind === 'bug' ? 'red' : 'neon'}>
              {report.kind === 'bug' ? 'Bug' : 'Idea'}
            </Badge>
            <Text size="xs" c="dimmed">
              {`${report.username ?? 'Someone'} · ${formatDateTime(report.createdAt)}`}
            </Text>
          </Group>
          <Text size="sm" className={classes.message}>
            {report.message}
          </Text>
          {report.page !== '' && (
            <Anchor href={report.page} size="xs" className={classes.page}>
              {report.page}
            </Anchor>
          )}
        </Stack>
        <Button
          variant={done ? 'subtle' : 'light'}
          color={done ? 'gray' : 'neon'}
          size="compact-sm"
          loading={toggle.isPending}
          onClick={() => {
            toggle.mutate();
          }}
        >
          {done ? 'Open again' : 'Mark done'}
        </Button>
      </Group>
      {toggle.error && (
        <Text size="xs" c="red" role="alert" mt={4}>
          {toggle.error.message}
        </Text>
      )}
    </li>
  );
}

/** Settings → Feedback: the bugs and ideas people reported, open ones first. */
export function FeedbackCard() {
  const reports = useQuery(feedbackQuery);
  const [showDone, setShowDone] = useState(false);
  const all = reports.data?.feedback ?? [];
  const open = all.filter((r) => r.doneAt === null);
  const doneCount = all.length - open.length;
  const shown = showDone ? all : open;

  return (
    <Panel title="Feedback">
      {reports.isPending && <PanelSkeleton label="Loading reports" lines={3} />}
      {reports.error && <ErrorState error={reports.error} onRetry={() => void reports.refetch()} />}
      {reports.data && (
        <Stack gap="md">
          <Group justify="space-between" gap="sm">
            <Text size="sm" c="dimmed">
              Bugs and ideas people sent with the button in the header.
            </Text>
            {doneCount > 0 && (
              <Switch
                size="sm"
                label={`Show done (${String(doneCount)})`}
                checked={showDone}
                onChange={(event) => {
                  setShowDone(event.currentTarget.checked);
                }}
              />
            )}
          </Group>
          {open.length === 0 && (
            <Text size="sm">
              {all.length === 0 ? 'No reports yet.' : 'Nothing open. Thanks for keeping up.'}
            </Text>
          )}
          {shown.length > 0 && (
            <ul className={classes.list}>
              {shown.map((report) => (
                <FeedbackItem key={report.id} report={report} />
              ))}
            </ul>
          )}
        </Stack>
      )}
    </Panel>
  );
}
