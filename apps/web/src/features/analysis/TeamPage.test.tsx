import type { PlayerRound, RoundsResponse, TeamDetailResponse } from '@bcp/shared';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithRouter, stubFetchRoutes } from '../../test/render';
import { anEventDetail, aPlayer } from '../../test/sample-data';
import { TeamPage } from './TeamPage';

const round1: PlayerRound = {
  round: 1,
  opponent: {
    id: 'B1',
    name: 'Bea Moss',
    faction: 'Necrons',
    teamId: 'BLUE',
    factionGuessed: false,
    detachments: [],
    disposition: 'Reconnaissance',
  },
  outcome: 'win',
  gamePoints: 20,
  opponentGamePoints: 0,
  vp: null,
  opponentVp: null,
};

const detail: TeamDetailResponse = {
  team: { id: 'RED', name: 'Red Legion', placing: 1 },
  rounds: [{ round: 1, bracket: false }],
  players: [
    {
      player: {
        id: 'R1',
        name: 'Rhea Stone',
        faction: 'Adepta Sororitas',
        teamId: 'RED',
        factionGuessed: false,
        detachments: [],
        disposition: 'Take and Hold',
      },
      perRound: [round1],
      totals: { wins: 1, losses: 0, draws: 0, points: 20 },
    },
  ],
  totals: { wins: 1, losses: 0, draws: 0, points: 20 },
};

describe('TeamPage', () => {
  it('shows the team, its players and each round’s game', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/teams/RED': detail,
      'GET /api/events/EVT1': anEventDetail(),
    });
    renderWithRouter(<TeamPage eventId="EVT1" teamId="RED" />);
    expect(await screen.findByRole('heading', { name: 'Red Legion' })).toBeInTheDocument();
    expect(screen.getByText('Rhea Stone')).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'W Game points 20–0'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Bea Moss/)).toBeInTheDocument();
    // The player's own and the opponent's disposition badges.
    expect(screen.getByText('Take and Hold')).toBeInTheDocument();
    expect(screen.getByText('Reconnaissance')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Sample Team Open/ }).getAttribute('href')).toBe(
      '/events/EVT1?tab=standings',
    );
    expect(screen.queryByText(/^(VP|Victory points)/)).not.toBeInTheDocument();
  });

  it("names a labelled round by BCP's name and keeps the short form for the others", async () => {
    const [playerRow] = detail.players;
    if (!playerRow) throw new Error('no player');
    const labelled: TeamDetailResponse = {
      ...detail,
      rounds: [
        { round: 1, bracket: false },
        { round: 2, bracket: true },
      ],
      players: [{ ...playerRow, perRound: [round1, { ...round1, round: 2 }] }],
    };
    const matchup = (id: string) => ({
      id,
      tableNo: 1,
      teamA: { id: 'RED', name: 'Red Legion' },
      teamB: { id: 'BLUE', name: 'Blue Wardens' },
      pointsA: 30,
      pointsB: 10,
      outcomeA: 'win' as const,
      games: [],
    });
    const rounds: RoundsResponse = {
      gamesAvailable: true,
      rounds: [
        { round: 1, bracket: false, matchups: [matchup('M1')], games: [] },
        { round: 2, bracket: true, matchups: [matchup('M2')], games: [] },
      ],
    };
    const event = anEventDetail();
    stubFetchRoutes({
      'GET /api/events/EVT1/teams/RED': labelled,
      'GET /api/events/EVT1/rounds': rounds,
      'GET /api/events/EVT1/players': { items: [] },
      'GET /api/events/EVT1': {
        ...event,
        pairings: { ...event.pairings, roundLabels: { '1': 'Opening Round' } },
      },
    });
    renderWithRouter(<TeamPage eventId="EVT1" teamId="RED" />);
    expect(await screen.findByText('Opening Round')).toBeInTheDocument();
    expect(screen.getByText('R2 · Bracket')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', {
        name: (_, el) => el.textContent === 'Opening Round · vs Blue Wardens · W 30–10',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: (_, el) => el.textContent === 'R2 · Bracket · vs Blue Wardens · W 30–10',
      }),
    ).toBeInTheDocument();
  });

  it('shows each player’s detachments and a guessed army’s ⚠', async () => {
    const [first] = detail.players;
    if (first === undefined) throw new Error('fixture');
    stubFetchRoutes({
      'GET /api/events/EVT1/teams/RED': {
        ...detail,
        players: [
          {
            ...first,
            player: { ...first.player, factionGuessed: true, detachments: ['Hallowed Martyrs'] },
          },
        ],
      },
      'GET /api/events/EVT1': anEventDetail(),
    });
    renderWithRouter(<TeamPage eventId="EVT1" teamId="RED" />);
    expect(await screen.findByText(/Hallowed Martyrs/)).toBeInTheDocument();
    expect(screen.getByLabelText('Guessed from the list')).toBeInTheDocument();
  });

  it('labels both score types for a round with VP', async () => {
    const withVp: TeamDetailResponse = {
      ...detail,
      players: [
        {
          player: {
            id: 'R1',
            name: 'Rhea Stone',
            faction: 'Adepta Sororitas',
            teamId: 'RED',
            factionGuessed: false,
            detachments: [],
            disposition: 'Take and Hold',
          },
          perRound: [{ ...round1, vp: 80, opponentVp: 60 }],
          totals: { wins: 1, losses: 0, draws: 0, points: 20 },
        },
      ],
    };
    stubFetchRoutes({
      'GET /api/events/EVT1/teams/RED': withVp,
      'GET /api/events/EVT1': anEventDetail(),
    });
    renderWithRouter(<TeamPage eventId="EVT1" teamId="RED" />);
    expect(await screen.findByRole('heading', { name: 'Red Legion' })).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'Victory points 80–60'),
    ).toBeInTheDocument();
    expect(screen.getByText('Game points')).toBeInTheDocument();
  });

  it('invalidates the event’s queries once queued pairings settle to 0', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/teams/RED': detail,
      'GET /api/events/EVT1': anEventDetail({
        pairings: {
          syncedAt: null,
          roundCount: 2,
          roundsDone: 1,
          queued: 2,
          queuedRounds: 0,
          failed: 0,
          failedRounds: [],
          loadFailed: false,
          gamesAvailable: true,
        },
      }),
    });
    const { queryClient } = renderWithRouter(<TeamPage eventId="EVT1" teamId="RED" />);
    expect(await screen.findByRole('heading', { name: 'Red Legion' })).toBeInTheDocument();
    const spy = vi.spyOn(queryClient, 'invalidateQueries');

    act(() => {
      queryClient.setQueryData(
        ['event', 'EVT1'],
        anEventDetail({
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
        }),
      );
    });

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({ queryKey: ['event', 'EVT1'] });
    });
  });

  it('shows the team’s matches from its point of view, in round order', async () => {
    const player = (id: string, name: string) => ({
      id,
      name,
      faction: null,
      teamId: null,
      factionGuessed: false,
      detachments: [],
      disposition: null,
    });
    const rounds: RoundsResponse = {
      gamesAvailable: true,
      rounds: [
        {
          round: 1,
          bracket: false,
          matchups: [
            {
              id: 'M1',
              tableNo: 1,
              teamA: { id: 'RED', name: 'Red Legion' },
              teamB: { id: 'BLUE', name: 'Blue Wardens' },
              pointsA: 30,
              pointsB: 10,
              outcomeA: 'win',
              games: [
                {
                  id: 'G1',
                  tableNo: 1,
                  playerA: player('R1', 'Rhea Stone'),
                  playerB: player('B1', 'Bea Moss'),
                  gamePointsA: 20,
                  gamePointsB: 0,
                  vpA: null,
                  vpB: null,
                  firstTurn: null,
                  result: 'a_win',
                },
              ],
            },
            {
              id: 'M-OTHER',
              tableNo: 2,
              teamA: { id: 'JADE', name: 'Jade Court' },
              teamB: { id: 'GOLD', name: 'Gold Watch' },
              pointsA: 20,
              pointsB: 20,
              outcomeA: 'draw',
              games: [],
            },
          ],
          games: [],
        },
        {
          round: 2,
          bracket: false,
          matchups: [
            {
              id: 'M2',
              tableNo: 1,
              teamA: { id: 'GREEN', name: 'Green Guard' },
              teamB: { id: 'RED', name: 'Red Legion' },
              pointsA: 15,
              pointsB: 25,
              outcomeA: 'loss',
              games: [],
            },
          ],
          games: [],
        },
        {
          round: 3,
          bracket: false,
          matchups: [
            {
              id: 'M3',
              tableNo: 3,
              teamA: { id: 'RED', name: 'Red Legion' },
              teamB: null,
              pointsA: 40,
              pointsB: null,
              outcomeA: 'bye',
              games: [],
            },
          ],
          games: [],
        },
      ],
    };
    stubFetchRoutes({
      'GET /api/events/EVT1/teams/RED': detail,
      'GET /api/events/EVT1/rounds': rounds,
      'GET /api/events/EVT1': anEventDetail(),
      'GET /api/events/EVT1/players': { items: [aPlayer({ bcpId: 'R1', name: 'Rhea Stone' })] },
    });
    renderWithRouter(<TeamPage eventId="EVT1" teamId="RED" />);
    expect(await screen.findByRole('heading', { name: 'Red Legion' })).toBeInTheDocument();

    const row1 = await screen.findByRole('button', {
      name: (_, el) => el.textContent === 'R1 · vs Blue Wardens · W 30–10',
    });
    const row2 = screen.getByRole('button', {
      name: (_, el) => el.textContent === 'R2 · vs Green Guard · W 25–15',
    });
    const row3 = screen.getByRole('button', {
      name: (_, el) => el.textContent === 'R3 · Bye · 40',
    });
    expect(row1.compareDocumentPosition(row2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row2.compareDocumentPosition(row3) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The matchup the team isn't in has no row.
    expect(screen.queryByText(/Jade Court/)).not.toBeInTheDocument();

    fireEvent.click(row1);
    // Appears once in the per-player table and once in the expanded matchup's games table.
    expect(await screen.findAllByText('Rhea Stone')).toHaveLength(2);
  });
});
