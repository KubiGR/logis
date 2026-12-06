import { AppShell, Burger, Container, Group, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Notifications } from '@mantine/notifications';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { FinderSearchSchema } from '../features/finder/finder-search';
import { useQuery } from '@tanstack/react-query';
import { AccountMenu } from '../features/auth/AccountMenu';
import { AdminTodo } from '../features/auth/AdminTodo';
import { WhatsNew } from '../features/changelog/WhatsNew';
import { canUsePairings, isAdminView, meQuery } from '../features/auth/auth-queries';
import { ReportButton } from '../features/feedback/ReportButton';
import { QueueIndicator } from '../features/fetch-queue/QueueIndicator';
import { InstallPrompt } from '../features/install/InstallPrompt';
import classes from './AppLayout.module.css';
import { Logo } from './Logo';

const FINDER_DEFAULTS = FinderSearchSchema.parse({});

/** Pages that use the whole width (the matchups table, the pairings chain), not the centred column. */
const WIDE_PAGES = new Set(['/analysis/matchups', '/pairings']);

const NAV_ITEMS = [
  { to: '/', label: 'Tournaments' },
  { to: '/analysis/matchups', label: 'Matchups' },
  { to: '/analysis/factions', label: 'Factions' },
  { to: '/players', label: 'Players' },
  { to: '/analysis/meta', label: 'Meta' },
  { to: '/analysis/top-lists', label: 'Top lists' },
  { to: '/mathhammer', label: 'Mathhammer' },
  { to: '/pairings', label: 'Pairings' },
  { to: '/queue', label: 'Queue' },
  { to: '/settings', label: 'Settings' },
] as const;

/** Pages in the header on wide screens; on narrower ones, behind a menu button. */
const NAV_BREAKPOINT = 'lg';

export function AppLayout() {
  const [menuOpen, menu] = useDisclosure(false);
  const me = useQuery(meQuery);
  // Pairings only for those it was opened to.
  const pairings = canUsePairings(me.data);
  // Settings and the fetch queue are for admins.
  const admin = isAdminView(me.data);
  const items = NAV_ITEMS.filter(
    (item) =>
      (item.to !== '/pairings' || pairings) &&
      (admin || (item.to !== '/settings' && item.to !== '/queue')),
  );
  const wide = useRouterState({ select: (state) => WIDE_PAGES.has(state.location.pathname) });
  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{
        width: 240,
        breakpoint: NAV_BREAKPOINT,
        collapsed: { mobile: !menuOpen, desktop: true },
      }}
      padding={{ base: 'sm', sm: 'lg' }}
    >
      {/* Inside the router, so a notification can link to a page. */}
      <Notifications position="bottom-right" />
      <AppShell.Header className={classes.header}>
        <Container size="xl" h="100%" px={{ base: 'sm', sm: 'md' }}>
          <Group h="100%" justify="space-between" wrap="nowrap" gap="sm">
            <Group gap="xs" wrap="nowrap">
              <Burger
                opened={menuOpen}
                onClick={menu.toggle}
                hiddenFrom={NAV_BREAKPOINT}
                size="sm"
                className={classes.burger}
                aria-label="Open menu"
                aria-expanded={menuOpen}
              />
              <div className={classes.signed}>
                <Link
                  to="/"
                  search={FINDER_DEFAULTS}
                  className={classes.brand}
                  onClick={menu.close}
                >
                  <Logo size={26} />
                  Logis
                </Link>
                <span className={classes.byline}>by Andreas Dranidis</span>
              </div>
            </Group>
            <Group gap="lg" wrap="nowrap" className={classes.actions}>
              {admin && <QueueIndicator />}
              <Group
                component="nav"
                aria-label="Main"
                gap="md"
                wrap="nowrap"
                visibleFrom={NAV_BREAKPOINT}
              >
                {items.map((item) => (
                  <Link key={item.to} to={item.to} className={classes.navLink}>
                    {item.label}
                  </Link>
                ))}
              </Group>
              <WhatsNew />
              <ReportButton />
              <AdminTodo />
              <AccountMenu />
            </Group>
          </Group>
        </Container>
      </AppShell.Header>
      <AppShell.Navbar component="nav" aria-label="Pages" className={classes.menu} p="xs">
        {items.map((item) => (
          <Link key={item.to} to={item.to} className={classes.menuLink} onClick={menu.close}>
            {item.label}
          </Link>
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <Container size="xl" fluid={wide} px={{ base: 0, sm: 'md' }}>
          <InstallPrompt />
          <Outlet />
          <Text component="footer" size="xs" c="dimmed" ta="center" py="lg">
            Unofficial fan-made tool. Not affiliated with, endorsed or sponsored by Games Workshop.
            Faction names and imagery © Games Workshop.
          </Text>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
