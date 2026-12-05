import type { LiveResponse, PlayerRef } from '@bcp/shared';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, stubFetchRoutes } from '../../test/render';
import { anEventDetail } from '../../test/sample-data';
import { LiveSection } from './LiveSection';

const ref = (id: string, name: string, faction: string): PlayerRef => ({
  id,
  name,
  faction,
  factionGuessed: false,
  teamId: null,
  disposition: null,
  detachments: [],
  userId: null,
});
const ana = { ...ref('P1', 'Ana Unbeaten', 'Orks'), detachments: ['War Horde'] };
const bo = ref('P2', 'Bo Drawn', 'Necrons');
const cy = ref('P3', 'Cy Lost', 'Aeldari');
const ed = ref('P5', 'Ed Lost', 'Tyranids');

const live: LiveResponse = {
  round: 3,
  titleRace: [
    {
      player: ana,
      wins: 2,
      draws: 0,
      game: { opponent: cy, points: [null, null], tableNo: 4, done: false },
    },
    {
      player: bo,
      wins: 1,
      draws: 1,
      game: { opponent: ed, points: [55, 50], tableNo: 7, done: true },
    },
  ],
  recent: [
    {
      round: 3,
      reportedAt: '2026-12-04T16:00:00.000Z',
      game: {
        id: 'G9',
        tableNo: 7,
        playerA: bo,
        playerB: ed,
        gamePointsA: null,
        gamePointsB: null,
        vpA: 55,
        vpB: 50,
        firstTurn: null,
        result: 'a_win',
      },
    },
    {
      round: 2,
      reportedAt: '2026-12-04T13:00:00.000Z',
      game: {
        id: 'G2',
        tableNo: 1,
        playerA: ana,
        playerB: cy,
        gamePointsA: null,
        gamePointsB: null,
        vpA: 70,
        vpB: 60,
        firstTurn: null,
        result: 'a_win',
      },
    },
  ],
};

const running = anEventDetail({
  bcpId: 'EVT1',
  ended: false,
  pairings: { ...anEventDetail().pairings, roundsDone: 3 },
});

describe('LiveSection', () => {
  it('shows the title race and the recent results of a running event', async () => {
    const fetchMock = stubFetchRoutes({ 'GET /api/events/EVT1/live': live });
    renderWithProviders(<LiveSection event={running} />);

    const section = await screen.findByRole('region', { name: 'Live' });
    const race = await within(section).findByRole('list', { name: /title race/i });
    const entries = within(race).getAllByRole('listitem');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toHaveTextContent('Ana Unbeaten');
    expect(entries[0]).toHaveTextContent('2-0-0');
    expect(entries[0]).toHaveTextContent('Orks · War Horde');
    expect(entries[0]).toHaveTextContent('Cy Lost');
    expect(entries[0]).toHaveTextContent(/playing/i);
    expect(entries[1]).toHaveTextContent('1-0-1');
    expect(entries[1]).toHaveTextContent('Necrons');
    expect(entries[1]).toHaveTextContent('55–50');
    expect(entries[1]).not.toHaveTextContent(/playing/i);

    const recent = screen.getByRole('list', { name: /recent results/i });
    const results = within(recent).getAllByRole('listitem');
    expect(results.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Bo Drawn'),
      expect.stringContaining('Ana Unbeaten'),
    ]);
    expect(results[0]).toHaveTextContent('55–50');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('renders nothing for an ended event', () => {
    const fetchMock = stubFetchRoutes({ 'GET /api/events/EVT1/live': live });
    renderWithProviders(<LiveSection event={{ ...running, ended: true }} />);
    expect(screen.queryByRole('region', { name: 'Live' })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('renders nothing before any pairings are stored', () => {
    const fetchMock = stubFetchRoutes({ 'GET /api/events/EVT1/live': live });
    renderWithProviders(
      <LiveSection event={{ ...running, pairings: { ...running.pairings, roundsDone: 0 } }} />,
    );
    expect(screen.queryByRole('region', { name: 'Live' })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
