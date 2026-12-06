import type { FeedbackKind } from '@bcp/shared';
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Stack,
  Textarea,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { useState, type SyntheticEvent } from 'react';
import { meQuery } from '../auth/auth-queries';
import { FEEDBACK_QUERY_KEY, sendFeedback } from './feedback-queries';

const LABEL = 'Report a bug or idea';
const EMPTY = 'Say what happened or what you’d like';

const PROMPTS: Record<FeedbackKind, { label: string; description: string }> = {
  bug: {
    label: 'What went wrong?',
    description: 'What you did, what you expected and what happened instead.',
  },
  improvement: {
    label: 'What would make Logis better?',
    description: 'What you’d like, and what it would help you do.',
  },
};

/** A speech bubble with an exclamation mark. */
function ReportIcon() {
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
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      <path d="M12 7v4M12 14h.01" />
    </svg>
  );
}

function ReportForm({ onSent }: { onSent: () => void }) {
  const queryClient = useQueryClient();
  const page = useRouterState({ select: (state) => state.location.href });
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [checked, setChecked] = useState(false);
  const empty = message.trim() === '';

  const mutation = useMutation({
    mutationFn: sendFeedback,
    onSuccess: async () => {
      notifications.show({
        color: 'neon',
        title: 'Thanks',
        message: kind === 'bug' ? 'Bug reported' : 'Idea sent',
      });
      onSent();
      await queryClient.invalidateQueries({ queryKey: FEEDBACK_QUERY_KEY });
    },
  });

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    setChecked(true);
    if (empty) return;
    mutation.mutate({ kind, message: message.trim(), page });
  }

  const prompt = PROMPTS[kind];
  return (
    <form
      onSubmit={submit}
      noValidate
      data-unsaved-work={message !== '' || kind !== 'bug' || undefined}
    >
      <Stack gap="sm">
        <SegmentedControl
          value={kind}
          onChange={(value) => {
            setKind(value === 'improvement' ? 'improvement' : 'bug');
          }}
          data={[
            { value: 'bug', label: 'Bug' },
            { value: 'improvement', label: 'Idea' },
          ]}
          aria-label="Kind of report"
        />
        <Textarea
          label={prompt.label}
          description={prompt.description}
          rows={6}
          maxLength={4000}
          data-autofocus
          value={message}
          onChange={(event) => {
            setMessage(event.currentTarget.value);
          }}
          error={checked && empty ? EMPTY : undefined}
        />
        {mutation.error && (
          <Alert color="red" role="alert">
            {mutation.error.message}
          </Alert>
        )}
        <Group justify="space-between" wrap="nowrap" gap="sm">
          <span
            style={{
              fontSize: 'var(--mantine-font-size-xs)',
              color: 'var(--mantine-color-dimmed)',
            }}
          >
            The page you’re on is sent with it.
          </span>
          <Button type="submit" loading={mutation.isPending}>
            Send
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/** In the header for anyone who can use the app: tells the admins about a bug or an idea. */
export function ReportButton() {
  const me = useQuery(meQuery);
  const [open, setOpen] = useState(false);
  const canReport = me.data !== undefined && (!me.data.authRequired || me.data.user !== null);
  if (!canReport) return null;
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Tooltip label={LABEL} withArrow>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="lg"
          aria-label={LABEL}
          onClick={() => {
            setOpen(true);
          }}
        >
          <ReportIcon />
        </ActionIcon>
      </Tooltip>
      <Modal opened={open} onClose={close} title={LABEL}>
        <ReportForm onSent={close} />
      </Modal>
    </>
  );
}
