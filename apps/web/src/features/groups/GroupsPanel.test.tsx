import type { GroupRow, GroupsResponse, PlayerRef } from '@bcp/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, renderWithRouter, stubFetchRoutes } from '../../test/render';
import { anEventDetail, aPlayer } from '../../test/sample-data';
import { EventPage } from '../event/EventPage';
import { GroupsPanel } from './GroupsPanel';

const ref = (id: string, name: string, group: number): PlayerRef => ({
  id,
  name,
  faction: 'Orks',
  factionGuessed: false,
  teamId: null,
  disposition: null,
  detachments: [],
  userId: null,
  group,
});

const row = (rank: number, player: PlayerRef, extra: Partial<GroupRow> = {}): GroupRow => ({
  player,
  rank,
  wins: Math.max(0, 4 - rank),
  losses: Math.min(4, rank),
  draws: 0,
  points: 300 - rank * 10,
  qualified: rank <= 4,
  shadow: null,
  ...extra,
});

const jansa = ref('P-JJ', 'Jakub Jansa', 13);
const groupThirteen = [
  row(1, ref('P-RE', 'Ron Eliyahoo', 13), {
    shadow: { opponent: jansa, outcome: 'loss', points: [37, 100] },
  }),
  row(2, jansa, {
    shadow: { opponent: ref('P-RE', 'Ron Eliyahoo', 13), outcome: 'win', points: [100, 37] },
  }),
  row(3, ref('P-C', 'Cleo Park', 13), {
    shadow: { opponent: ref('P-D', 'Dov Stern', 13), outcome: null, points: [null, null] },
  }),
  row(4, ref('P-D', 'Dov Stern', 13), {
    shadow: { opponent: ref('P-C', 'Cleo Park', 13), outcome: null, points: [null, null] },
  }),
  ...['Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jon'].map((name, index) =>
    row(index + 5, ref(`P-${name}`, `${name} Rowe`, 13)),
  ),
];

const groups: GroupsResponse = {
  qualifiersPerGroup: 4,
  groupRounds: [1, 2, 3, 4],
  shadowRound: 4.5,
  groups: [
    { group: 13, provisional: false, rows: groupThirteen },
    {
      group: 14,
      provisional: true,
      rows: [row(1, ref('P-K', 'Kai Lund', 14)), row(2, ref('P-L', 'Lia Moor', 14))],
    },
  ],
};

const grouped = anEventDetail({
  isTeamEvent: false,
  hasGroups: true,
  pairings: { ...anEventDetail().pairings, roundLabels: { '4.5': 'Shadow Round' } },
});

describe('GroupsPanel', () => {
  it('shows a card per group with its player count and qualifiers', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/groups': groups,
      'GET /api/events/EVT1/players': { items: [] },
    });
    renderWithRouter(<GroupsPanel event={grouped} />);
    const card = await screen.findByRole('region', { name: 'Group 13 · 10 players' });
    expect(screen.getByRole('region', { name: 'Group 14 · 2 players' })).toBeInTheDocument();
    const rows = within(card).getAllByRole('listitem');
    // The top 8 only, until expanded.
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveTextContent('Ron Eliyahoo');
    expect(rows[0]).toHaveTextContent('3-1-0');
    // Each qualifier is marked with the shadow round they play; the rest aren't.
    expect(within(card).getAllByText(/^Shadow Round/)).toHaveLength(4);
    expect(rows[4]).not.toHaveTextContent('Shadow Round');
    expect(within(card).getByText('Shadow Round: L 37–100 vs Jakub Jansa')).toBeInTheDocument();
    expect(within(card).getByText('Shadow Round: W 100–37 vs Ron Eliyahoo')).toBeInTheDocument();
    expect(within(card).getByText('Shadow Round: playing vs Dov Stern')).toBeInTheDocument();
    expect(within(card).getByRole('separator')).toBeInTheDocument();
  });

  it('says the qualifiers are provisional until the shadow round has pairings', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/groups': groups,
      'GET /api/events/EVT1/players': { items: [] },
    });
    renderWithRouter(<GroupsPanel event={grouped} />);
    const thirteen = await screen.findByRole('region', { name: 'Group 13 · 10 players' });
    const fourteen = screen.getByRole('region', { name: 'Group 14 · 2 players' });
    expect(within(fourteen).getByText(/provisional/i)).toBeInTheDocument();
    expect(within(fourteen).getAllByText('Shadow Round')).toHaveLength(2);
    expect(within(thirteen).queryByText(/provisional/i)).toBeNull();
  });

  it('expands a card with Show all', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/groups': groups,
      'GET /api/events/EVT1/players': { items: [] },
    });
    renderWithRouter(<GroupsPanel event={grouped} />);
    const card = await screen.findByRole('region', { name: 'Group 13 · 10 players' });
    expect(within(card).queryByText('Jon Rowe')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Show all 10' }));
    expect(within(card).getAllByRole('listitem')).toHaveLength(10);
    expect(within(card).getByText('Jon Rowe')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Group 14 · 2 players' })).queryByRole('button', {
        name: /Show all/,
      }),
    ).toBeNull();
  });

  it('filters by player name, keeping only groups with a match', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/groups': groups,
      'GET /api/events/EVT1/players': { items: [] },
    });
    renderWithRouter(<GroupsPanel event={grouped} />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Filter players' }), {
      target: { value: 'jon' },
    });
    const card = screen.getByRole('region', { name: 'Group 13 · 10 players' });
    expect(within(card).getAllByRole('listitem')).toHaveLength(1);
    expect(within(card).getByText('Jon Rowe')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Group 14/ })).toBeNull();

    fireEvent.change(screen.getByRole('textbox', { name: 'Filter players' }), {
      target: { value: 'nobody' },
    });
    expect(screen.getByText('No players match “nobody”.')).toBeInTheDocument();
  });

  it('opens a player’s list in the drawer', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/groups': groups,
      'GET /api/events/EVT1/players': {
        items: [aPlayer({ bcpId: 'P-JJ', name: 'Jakub Jansa', listStatus: 'fetched' })],
      },
      'GET /api/players/P-JJ/list': {
        playerId: 'P-JJ',
        playerName: 'Jakub Jansa',
        teamName: null,
        faction: 'Orks',
        listId: 'LS-JJ',
        text: 'Orks – list text',
        fetchedAt: '2026-12-05T10:00:00.000Z',
      },
    });
    renderWithRouter(<GroupsPanel event={grouped} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Jakub Jansa' }));
    expect(await screen.findByRole('dialog', { name: 'Jakub Jansa' })).toBeInTheDocument();
  });
});

describe('Groups tab', () => {
  const tabProps = { tab: 'players' as const, onTabChange: () => undefined };

  it('appears only on events with groups', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/players': { items: [] },
      'GET /api/events/EVT1': anEventDetail({ isTeamEvent: false, hasGroups: false }),
    });
    const { unmount } = renderWithProviders(<EventPage eventId="EVT1" {...tabProps} />);
    expect(await screen.findByRole('tab', { name: 'Rounds' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Groups' })).toBeNull();
    unmount();

    stubFetchRoutes({
      'GET /api/events/EVT1/players': { items: [] },
      'GET /api/events/EVT1': grouped,
    });
    renderWithProviders(<EventPage eventId="EVT1" {...tabProps} />);
    expect(await screen.findByRole('tab', { name: 'Groups' })).toBeInTheDocument();
  });

  it('shows the groups when the tab is open', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/players': { items: [] },
      'GET /api/events/EVT1/groups': groups,
      'GET /api/events/EVT1': grouped,
    });
    renderWithProviders(<EventPage eventId="EVT1" {...tabProps} tab="groups" />);
    expect(
      await screen.findByRole('region', { name: 'Group 13 · 10 players' }),
    ).toBeInTheDocument();
  });
});
