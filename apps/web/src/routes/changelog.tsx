import { createFileRoute } from '@tanstack/react-router';
import { ChangelogPage } from '../features/changelog/ChangelogPage';
import { usePageTitle } from '../lib/page-title';

export const Route = createFileRoute('/changelog')({
  component: ChangelogRoute,
});

function ChangelogRoute() {
  usePageTitle('Changelog');
  return <ChangelogPage />;
}
