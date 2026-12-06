import { Button, Group, Modal, Text } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

declare const __LOGIS_BUILD_ID__: string;

function isInstalled() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true)
  );
}

function isNewBuild(value: unknown) {
  return (
    typeof value === 'object' &&
    value !== null &&
    'version' in value &&
    typeof value.version === 'string' &&
    value.version !== '' &&
    value.version !== __LOGIS_BUILD_ID__
  );
}

function reload() {
  window.location.reload();
}

export function AppUpdate() {
  const queryClient = useQueryClient();
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!isInstalled()) return;
    let check: AbortController | undefined;

    async function checkForUpdate(signal: AbortSignal) {
      try {
        const response = await fetch('/app-version.json', {
          cache: 'no-store',
          redirect: 'error',
          signal,
        });
        if (!response.ok) return;
        const version: unknown = await response.json();
        if (signal.aborted || !isNewBuild(version)) return;

        // Editors mark browser-only work at its source, including forms in portals.
        const hasDraft = document.querySelector('[data-unsaved-work]') !== null;
        if (hasDraft || queryClient.isMutating() > 0) setAvailable(true);
        else reload();
      } catch {
        // Offline, interrupted, or signed out. The next foreground event can retry.
      }
    }

    function onVisibilityChange() {
      check?.abort();
      if (document.visibilityState !== 'visible') return;
      check = new AbortController();
      void checkForUpdate(check.signal);
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      check?.abort();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [queryClient]);

  const keepWorking = () => {
    setAvailable(false);
  };
  return (
    <Modal opened={available} onClose={keepWorking} title="Update available" centered zIndex={450}>
      <Text size="sm">
        Finish or save your work before reloading. Reloading now may discard unsaved changes.
      </Text>
      <Group justify="flex-end" mt="md">
        <Button variant="default" data-autofocus onClick={keepWorking}>
          Keep working
        </Button>
        <Button onClick={reload}>Reload</Button>
      </Group>
    </Modal>
  );
}
