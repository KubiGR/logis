import type { GameView } from '@bcp/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, renderWithRouter, stubFetchRoutes } from '../../test/render';
import { GamesTable } from './GamesTable';

const player = (overrides: Partial<GameView['playerA']> = {}): GameView['playerA'] => ({
  id: 'P1',
  name: 'Rhea Stone',
  faction: 'Adepta Sororitas',
  teamId: null,
  factionGuessed: false,
  detachments: [],
  disposition: null,
  ...overrides,
});

const game = (overrides: Partial<GameView> = {}): GameView => ({
  id: 'G1',
  tableNo: 1,
  playerA: player(),
  playerB: player({ id: 'P2', name: 'Bea Moss', faction: 'Necrons' }),
  gamePointsA: 20,
  gamePointsB: 0,
  vpA: null,
  vpB: null,
  firstTurn: null,
  result: 'a_win',
  ...overrides,
});

function renderTable(games: GameView[]) {
  renderWithProviders(<GamesTable games={games} />);
}

describe('GamesTable', () => {
  it('labels game points and hides victory points when both sides are missing', () => {
    renderTable([game()]);
    expect(screen.getByText('Game points')).toBeInTheDocument();
    expect(screen.getByText('20–0')).toBeInTheDocument();
    expect(screen.queryByText(/^(VP|Victory points)/)).not.toBeInTheDocument();
  });

  it.each([
    { vpA: 80, vpB: 60, expected: '80–60' },
    { vpA: null, vpB: 0, expected: '––0' },
  ])('shows the victory points label when BCP supplies a score', ({ vpA, vpB, expected }) => {
    renderTable([game({ vpA, vpB })]);
    expect(screen.getByText('Game points')).toBeInTheDocument();
    expect(screen.getByText('Victory points')).toBeInTheDocument();
    expect(screen.getByText(expected)).toBeInTheDocument();
  });

  it('labels Double loss only for the game with that result', () => {
    renderTable([
      game({ result: 'double_loss', gamePointsA: 0, gamePointsB: 0 }),
      game({ id: 'G2', result: null, gamePointsA: 0, gamePointsB: 0 }),
    ]);
    expect(screen.getAllByText('0–0')).toHaveLength(2);
    expect(screen.getByText('Double loss')).toBeInTheDocument();
  });

  it('shows both players’ rank and Elo badges', async () => {
    stubFetchRoutes({
      'GET /api/rankings/top': {
        ranks: { 'US-RHEA': 4 },
        elo: { 'US-RHEA': 1900, 'US-BEA': 1610 },
      },
    });
    renderWithRouter(
      <GamesTable
        games={[
          game({
            playerA: player({ userId: 'US-RHEA' }),
            playerB: player({ id: 'P2', name: 'Bea Moss', userId: 'US-BEA' }),
          }),
        ]}
      />,
    );
    expect(await screen.findByRole('link', { name: 'Ranked #4, top 10' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'wh40k-elo 1900' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'wh40k-elo 1610' })).toBeInTheDocument();
  });

  it('shows the faction and a disposition badge under a player’s name', () => {
    renderTable([
      game({
        playerA: player({ faction: 'Adepta Sororitas', disposition: 'Take and Hold' }),
      }),
    ]);
    expect(screen.getByText(/Adepta Sororitas/)).toBeInTheDocument();
    expect(screen.getByText('Take and Hold')).toBeInTheDocument();
  });

  it('shows army · detachments · disposition under a player, with ⚠ on a guessed army', () => {
    renderTable([
      game({
        playerA: player({
          faction: 'Orks',
          factionGuessed: true,
          detachments: ['Kult of Speed'],
          disposition: 'Reconnaissance',
        }),
      }),
    ]);
    expect(screen.getByText(/Kult of Speed/)).toBeInTheDocument();
    expect(screen.getByLabelText('Guessed from the list')).toBeInTheDocument();
  });

  it('shows just the faction, with no disposition text, when disposition is null', () => {
    renderTable([game({ playerA: player({ faction: 'Adepta Sororitas', disposition: null }) })]);
    expect(screen.getByText('Adepta Sororitas')).toBeInTheDocument();
    expect(screen.queryByText('·')).not.toBeInTheDocument();
  });

  it('shows "Unknown faction" when faction is null, same as today', () => {
    renderTable([game({ playerA: player({ faction: null, disposition: 'Disruption' }) })]);
    expect(screen.getByText(/Unknown faction/)).toBeInTheDocument();
    expect(screen.getByText('Disruption')).toBeInTheDocument();
  });
});
