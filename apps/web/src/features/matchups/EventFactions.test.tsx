import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithRouter, stubFetchRoutes } from '../../test/render';
import { EventFactions } from './EventFactions';

const row = (faction: string, overrides: Record<string, unknown> = {}) => ({
  faction,
  parentFaction: null,
  players: 10,
  games: 30,
  winRate: 0.5,
  xZero: 1,
  xOne: 2,
  ...overrides,
});

const rows = [
  row('Orks', { players: 40, winRate: 0.45, xZero: 3 }),
  row('Space Marines (Astartes)', { players: 130, winRate: 0.52, xZero: 9, xOne: 20 }),
  row('Necrons', { players: 5, games: 6, winRate: null, xZero: 0 }),
  row('Aeldari', { players: 20, winRate: 0.61, xZero: 2 }),
];

const factionsIn = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((tr) => within(tr).getAllByRole('cell')[0]?.textContent);

describe('EventFactions', () => {
  it('lists each faction by win rate, those without one last', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/factions': { rows } });
    renderWithRouter(<EventFactions eventId="EVT1" live={false} />);

    const table = await screen.findByRole('table', { name: 'Factions' });
    expect(factionsIn(table)).toEqual(['Aeldari', 'Space Marines (Astartes)', 'Orks', 'Necrons']);
    const marines = within(table).getByRole('row', { name: /Space Marines/ });
    expect(
      within(marines)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['Space Marines (Astartes)', '130', '30', '52%', '9', '20']);
    const necrons = within(table).getByRole('row', { name: /Necrons/ });
    expect(within(necrons).getAllByRole('cell')[3]).toHaveTextContent('—');
  });

  it('sorts by a picked column', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/factions': { rows } });
    renderWithRouter(<EventFactions eventId="EVT1" live={false} />);

    const table = await screen.findByRole('table', { name: 'Factions' });
    fireEvent.click(within(table).getByRole('button', { name: 'X-0' }));
    expect(factionsIn(table)).toEqual(['Space Marines (Astartes)', 'Orks', 'Aeldari', 'Necrons']);
    expect(within(table).getByRole('columnheader', { name: /X-0/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  it('links each faction to the Players tab filtered to it', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/factions': { rows } });
    renderWithRouter(<EventFactions eventId="EVT1" live={false} />);

    const link = await screen.findByRole('link', { name: 'Space Marines (Astartes)' });
    const url = new URL(link.getAttribute('href') ?? '', 'http://x');
    expect(url.pathname).toBe('/events/EVT1');
    expect(url.searchParams.get('tab')).toBe('players');
    expect(url.searchParams.get('faction')).toBe('Space Marines (Astartes)');
  });

  it('shows nothing when no player has a faction yet', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/factions': { rows: [] } });
    const { container } = renderWithRouter(<EventFactions eventId="EVT1" live={false} />);
    expect(await screen.findByText('No players with a known faction yet.')).toBeInTheDocument();
    expect(container.querySelector('table')).toBeNull();
  });
});
