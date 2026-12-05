import type { StandingsResponse } from '@bcp/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { pickOption } from '../../test/pick-option';
import { renderWithRouter, stubFetchRoutes } from '../../test/render';
import { anEventDetail } from '../../test/sample-data';
import { StandingsPanel } from './StandingsPanel';

const standings: StandingsResponse = {
  rounds: [
    { round: 1, bracket: false },
    { round: 2, bracket: true },
  ],
  teams: [
    {
      team: { id: 'RED', name: 'Red Legion' },
      placing: 1,
      perRound: [
        { round: 1, points: 30, outcome: 'win', opponent: { id: 'BLUE', name: 'Blue Wardens' } },
        { round: 2, points: 40, outcome: 'bye', opponent: null },
      ],
      totals: { wins: 2, losses: 0, draws: 0, points: 70 },
    },
    {
      team: { id: 'GREY', name: 'Grey Watch' },
      placing: null,
      perRound: [
        { round: 1, points: 10, outcome: 'loss', opponent: { id: 'RED', name: 'Red Legion' } },
        null,
      ],
      totals: { wins: 0, losses: 1, draws: 0, points: 10 },
    },
  ],
};

describe('StandingsPanel', () => {
  it('shows teams with a cell per round, a bye, an empty round and links to each team', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/standings': standings });
    renderWithRouter(
      <StandingsPanel
        event={anEventDetail({
          pairings: {
            syncedAt: null,
            roundCount: 2,
            roundsDone: 2,
            queued: 0,
            queuedRounds: 0,
            failed: 0,
            failedRounds: [],
            loadFailed: false,
            gamesAvailable: true,
          },
        })}
      />,
    );
    const red = await screen.findByRole('link', { name: 'Red Legion' });
    expect(red.getAttribute('href')).toBe('/events/EVT1/teams/RED');
    expect(screen.getAllByText('R2 · Bracket').length).toBeGreaterThan(0);
    expect(screen.getByText('Bye 40')).toBeInTheDocument();
    expect(screen.getByText('W 30')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2); // Grey Watch's placing and its empty round
    expect(screen.getByText('2-0-0')).toBeInTheDocument();
  });

  it("names a labelled round by BCP's name and keeps the short form for the others", async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/standings': standings });
    renderWithRouter(
      <StandingsPanel
        event={anEventDetail({
          pairings: {
            syncedAt: null,
            roundCount: 2,
            roundsDone: 2,
            queued: 0,
            queuedRounds: 0,
            failed: 0,
            failedRounds: [],
            loadFailed: false,
            gamesAvailable: true,
            roundLabels: { '1': 'Opening Round' },
          },
        })}
      />,
    );
    expect((await screen.findAllByText('Opening Round')).length).toBeGreaterThan(0);
    expect(screen.queryByText('R1')).not.toBeInTheDocument();
    expect(screen.getAllByText('R2 · Bracket').length).toBeGreaterThan(0);
  });

  it('sorts by the order picked', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/standings': standings });
    renderWithRouter(<StandingsPanel event={anEventDetail()} />);
    await screen.findByRole('link', { name: 'Red Legion' });
    const teams = () => screen.getAllByRole('link').map((link) => link.textContent);
    expect(teams()).toEqual(['Red Legion', 'Grey Watch']);
    await pickOption('Sort by', 'Team A–Z');
    expect(teams()).toEqual(['Grey Watch', 'Red Legion']);
    await pickOption('Sort by', 'Points');
    expect(teams()).toEqual(['Red Legion', 'Grey Watch']);
  });
});
