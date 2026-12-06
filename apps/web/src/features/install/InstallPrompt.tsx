import { Button, Group, Paper, Text } from '@mantine/core';
import { useEffect, useSyncExternalStore } from 'react';

interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

const SEEN_KEY = 'logis:install-prompt-seen';
let pendingInstall: InstallEvent | null = null;
let shownOnPage = false;
const subscribers = new Set<() => void>();

function setPendingInstall(event: InstallEvent | null) {
  pendingInstall = event;
  for (const notify of subscribers) notify();
}

function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}

function getPendingInstall() {
  return pendingInstall;
}

function hasSeenPrompt() {
  try {
    return window.localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

// Listen even while the router or the auth gate is loading. The browser may offer installation
// before the app layout mounts.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  if (pendingInstall || shownOnPage || hasSeenPrompt()) return;
  setPendingInstall(event as InstallEvent);
});
function dismiss() {
  setPendingInstall(null);
}

window.addEventListener('appinstalled', dismiss);

export function InstallPrompt() {
  const installEvent = useSyncExternalStore(subscribe, getPendingInstall);

  useEffect(() => {
    if (!installEvent) return;
    shownOnPage = true;
    try {
      window.localStorage.setItem(SEEN_KEY, '1');
    } catch {
      // If storage is unavailable, the in-memory flag still covers the current page.
    }
  }, [installEvent]);

  if (!installEvent) return null;

  const install = () => {
    // The browser requires prompt() to run directly within the button's activation.
    void installEvent.prompt().catch(() => undefined);
    dismiss();
  };

  return (
    <Paper component="section" aria-label="Install Logis" withBorder p="sm" mb="md">
      <Group justify="space-between" gap="sm">
        <div>
          <Text size="sm" fw={600}>
            Install Logis
          </Text>
          <Text size="sm" c="dimmed">
            Open Logis directly from your home screen or app launcher.
          </Text>
        </div>
        <Group gap="xs">
          <Button size="xs" onClick={install}>
            Install as app
          </Button>
          <Button size="xs" variant="subtle" color="gray" onClick={dismiss}>
            Dismiss
          </Button>
        </Group>
      </Group>
    </Paper>
  );
}
