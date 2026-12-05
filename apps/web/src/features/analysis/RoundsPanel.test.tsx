import type { GameView, RoundsResponse, TournamentPhase } from '@bcp/shared';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithRouter, stubFetchRoutes } from '../../test/render';
import { anEventDetail, aPlayer } from '../../test/sample-data';
import { RoundsPanel } from './RoundsPanel';

const player = (id: string, name: string, faction: string) => ({
  id,
  name,
  faction,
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
              playerA: player('R1', 'Rhea Stone', 'Adepta Sororitas'),
              playerB: player('B1', 'Bea Moss', 'Necrons'),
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
          id: 'M2',
          tableNo: 2,
          teamA: { id: 'JADE', name: 'Jade Court' },
          teamB: null,
          pointsA: 40,
          pointsB: null,
          outcomeA: 'bye',
          games: [],
        },
      ],
      games: [],
    },
    { round: 2, bracket: true, matchups: [], games: [] },
  ],
};

describe('RoundsPanel', () => {
  it('lists a round’s matchups; expanding one shows its games without a missing VP line', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/rounds': rounds });
    renderWithRouter(
      <RoundsPanel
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
    const matchup = await screen.findByRole('button', {
      name: /Red Legion\s*30\s*–\s*10\s*Blue Wardens/,
    });
    expect(screen.getByText(/Jade Court/)).toBeInTheDocument();
    expect(screen.getByText('Bye')).toBeInTheDocument();
    fireEvent.click(matchup);
    expect(await screen.findByText('Rhea Stone')).toBeInTheDocument();
    expect(screen.getByText('Game points')).toBeInTheDocument();
    expect(screen.queryByText(/^(VP|Victory points)/)).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Round 2 · Bracket' })).toBeInTheDocument();
    // Mantine's Accordion.Panel stays `display: none` until its collapse transition ends, which
    // jsdom never fires, so the link is present but not yet part of the accessibility tree —
    // find it by text (unaffected by visibility) and read the anchor itself.
    expect(screen.getByText('Red Legion · team page').closest('a')?.getAttribute('href')).toBe(
      '/events/EVT1/teams/RED',
    );
    expect(screen.getByText('Blue Wardens · team page').closest('a')?.getAttribute('href')).toBe(
      '/events/EVT1/teams/BLUE',
    );
  });

  it('names a round by its BCP label, such as the WCW Shadow Round 4.5', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/rounds': {
        gamesAvailable: true,
        rounds: [4, 4.5, 5].map((round) => ({ round, bracket: false, matchups: [], games: [] })),
      },
    });
    const event = anEventDetail();
    renderWithRouter(
      <RoundsPanel
        event={{
          ...event,
          pairings: { ...event.pairings, roundLabels: { '4.5': 'Shadow Round' } },
        }}
      />,
    );
    expect(await screen.findByRole('radio', { name: 'Shadow Round' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Round 4' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Round 4.5' })).not.toBeInTheDocument();
  });

  it('shows a List button for a known player and opens the drawer; hides it for an unknown one', async () => {
    stubFetchRoutes({
      'GET /api/events/EVT1/rounds': rounds,
      'GET /api/events/EVT1/players': {
        items: [aPlayer({ bcpId: 'R1', name: 'Rhea Stone', listStatus: 'fetched' })],
      },
      'GET /api/players/R1/list': {
        playerId: 'R1',
        playerName: 'Rhea Stone',
        teamName: 'Red Legion',
        faction: 'Adepta Sororitas',
        listId: 'LS-R1',
        text: 'Adepta Sororitas – list text',
        fetchedAt: '2026-09-23T10:00:00.000Z',
      },
    });
    renderWithRouter(
      <RoundsPanel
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
    const matchup = await screen.findByRole('button', {
      name: /Red Legion\s*30\s*–\s*10\s*Blue Wardens/,
    });
    fireEvent.click(matchup);
    const listButton = await screen.findByRole('link', { name: "Show Rhea Stone's list" });
    expect(listButton).toHaveAttribute('href', '/events/EVT1?tab=players&list=R1');
    expect(screen.queryByRole('link', { name: "Show Bea Moss's list" })).not.toBeInTheDocument();
    fireEvent.click(listButton);
    expect(await screen.findByRole('dialog', { name: 'Rhea Stone' })).toBeInTheDocument();
    expect(await screen.findByText(/list text/)).toBeInTheDocument();
  });

  it('filters a round to the games of a player, army or team, opening their matchups', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/rounds': rounds });
    renderWithRouter(<RoundsPanel event={anEventDetail()} />);
    const filter = await screen.findByRole('textbox', { name: 'Filter games' });
    fireEvent.change(filter, { target: { value: 'necrons' } });
    // Only the matching matchup, opened to its game.
    expect(screen.queryByText(/Jade Court/)).toBeNull();
    expect(screen.getByRole('button', { name: /Red Legion/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByText('Bea Moss')).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: 'tyranids' } });
    expect(screen.getByText('No games match “tyranids” in this round.')).toBeInTheDocument();
  });

  it('shows substring matches inline under a dotted divider', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/rounds': rounds });
    renderWithRouter(<RoundsPanel event={anEventDetail()} />);
    const filter = await screen.findByRole('textbox', { name: 'Filter games' });
    fireEvent.change(filter, { target: { value: 'ron' } });

    expect(screen.getByText('··· less relevant matches ···')).toBeVisible();
    expect(screen.getByRole('button', { name: /Red Legion/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByText('Bea Moss')).toBeVisible();
    expect(screen.getByText('No close matches.')).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: 'necrons' } });
    expect(screen.queryByText('··· less relevant matches ···')).not.toBeInTheDocument();
    expect(screen.getByText('Bea Moss')).toBeVisible();
  });
  it('narrows each round to one group’s games, offered only when players have groups', async () => {
    const inGroup = (id: string, name: string, group: number) => ({
      ...player(id, name, 'Orks'),
      group,
    });
    const game = (id: string, a: ReturnType<typeof inGroup>, b: ReturnType<typeof inGroup>) => ({
      id,
      tableNo: null,
      playerA: a,
      playerB: b,
      gamePointsA: null,
      gamePointsB: null,
      vpA: null,
      vpB: null,
      firstTurn: null,
      result: null,
    });
    stubFetchRoutes({
      'GET /api/events/EVT1/rounds': {
        gamesAvailable: true,
        rounds: [
          {
            round: 1,
            bracket: false,
            matchups: [],
            games: [
              game('G1', inGroup('A', 'Ron Eliyahoo', 13), inGroup('B', 'Bea Moss', 13)),
              game('G2', inGroup('C', 'Cal Crow', 2), inGroup('D', 'Dee Dune', 2)),
            ],
          },
        ],
      } satisfies RoundsResponse,
    });
    renderWithRouter(<RoundsPanel event={anEventDetail()} />);
    expect(await screen.findByText('Cal Crow')).toBeInTheDocument();
    const [groupInput] = screen.getAllByLabelText('Group');
    if (groupInput === undefined) throw new Error('no Group input');
    fireEvent.click(groupInput);
    fireEvent.click(await screen.findByRole('option', { name: 'Group 13' }));
    expect(screen.getByText('Ron Eliyahoo')).toBeInTheDocument();
    expect(screen.queryByText('Cal Crow')).not.toBeInTheDocument();
  });

  it('offers no group filter when no player has a group', async () => {
    stubFetchRoutes({ 'GET /api/events/EVT1/rounds': rounds });
    renderWithRouter(<RoundsPanel event={anEventDetail()} />);
    await screen.findByRole('textbox', { name: 'Filter games' });
    expect(screen.queryByLabelText('Group')).not.toBeInTheDocument();
  });
  describe('round status strip', () => {
    const played = (id: string, result: GameView['result']): GameView => ({
      id,
      tableNo: null,
      playerA: player(`${id}A`, `Player ${id}A`, 'Orks'),
      playerB: player(`${id}B`, `Player ${id}B`, 'Necrons'),
      gamePointsA: null,
      gamePointsB: null,
      vpA: null,
      vpB: null,
      firstTurn: null,
      result,
    });
    const stored = (round: number, games: GameView[]) => ({
      round,
      bracket: false,
      matchups: [],
      games,
    });
    // WCW-like: rounds 1–4 and Shadow Round 4.5 done, round 5 live (2 of 3 reported), 6 upcoming.
    const wcwRounds: RoundsResponse = {
      gamesAvailable: true,
      rounds: [
        stored(4, [played('G4', 'a_win')]),
        stored(4.5, [played('G45', 'b_win')]),
        stored(5, [played('G51', 'a_win'), played('G52', 'draw'), played('G53', null)]),
      ],
    };
    const phases: TournamentPhase[] = [
      {
        phase: 1,
        label: 'Group Phase',
        type: 'group_phase',
        rounds: [
          { round: 4, label: 'Round 4', status: 'done', shadow: false },
          { round: 4.5, label: 'Shadow Round', status: 'done', shadow: true },
        ],
        qualifiersPerGroup: 4,
        shadowAfterRound: 4,
      },
      {
        phase: 2,
        label: 'Pod Phase',
        type: 'pod_phase',
        rounds: [
          { round: 5, label: 'Round 5', status: 'live', shadow: false },
          { round: 6, label: 'Round 6', status: 'upcoming', shadow: false },
        ],
        qualifiersPerGroup: null,
        shadowAfterRound: null,
      },
    ];
    const wcwEvent = () => {
      const event = anEventDetail();
      return {
        ...event,
        phases,
        pairings: { ...event.pairings, roundLabels: { '4.5': 'Shadow Round' } },
      };
    };

    it('groups rounds under their phase with Done, Live reported/total and disabled Upcoming', async () => {
      stubFetchRoutes({ 'GET /api/events/EVT1/rounds': wcwRounds });
      renderWithRouter(<RoundsPanel event={wcwEvent()} />);
      expect(await screen.findByRole('radio', { name: 'Round 4 · Done' })).toBeEnabled();
      expect(screen.getByRole('radio', { name: 'Shadow Round · Done' })).toBeEnabled();
      expect(screen.getByRole('radio', { name: 'Round 5 · Live · 2/3' })).toBeEnabled();
      expect(screen.getByRole('radio', { name: 'Round 6 · Upcoming' })).toBeDisabled();
      const group = screen.getByRole('radiogroup', { name: 'Group Phase' });
      const pod = screen.getByRole('radiogroup', { name: 'Pod Phase' });
      expect(group).toContainElement(screen.getByRole('radio', { name: 'Shadow Round · Done' }));
      expect(pod).toContainElement(screen.getByRole('radio', { name: 'Round 6 · Upcoming' }));
      expect(screen.getByText('Group Phase')).toBeVisible();
      expect(screen.getByText('Pod Phase')).toBeVisible();

      fireEvent.click(screen.getByRole('radio', { name: 'Round 5 · Live · 2/3' }));
      expect(await screen.findByText('Player G53A')).toBeInTheDocument();
      expect(screen.queryByText('Player G4A')).not.toBeInTheDocument();
    });

    it('keeps today’s options for an event without phases', async () => {
      stubFetchRoutes({ 'GET /api/events/EVT1/rounds': wcwRounds });
      const event = anEventDetail();
      renderWithRouter(
        <RoundsPanel
          event={{
            ...event,
            phases: [],
            pairings: { ...event.pairings, roundLabels: { '4.5': 'Shadow Round' } },
          }}
        />,
      );
      expect(await screen.findByRole('radio', { name: 'Round 4' })).toBeInTheDocument();
      expect(screen.getAllByRole('radio')).toHaveLength(3);
      expect(screen.getByRole('radio', { name: 'Shadow Round' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Round 5' })).toBeInTheDocument();
      expect(screen.queryByRole('radiogroup', { name: 'Group Phase' })).not.toBeInTheDocument();
    });

    it('on a phone picks the round from a Select that groups rounds by phase', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('max-width'),
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }));
      stubFetchRoutes({ 'GET /api/events/EVT1/rounds': wcwRounds });
      renderWithRouter(<RoundsPanel event={wcwEvent()} />);
      const picker = await screen.findByRole('combobox', { name: 'Round' });
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      expect(picker).toHaveValue('Round 4 · Done');
      fireEvent.click(picker);
      expect(await screen.findByRole('option', { name: 'Round 6 · Upcoming' })).toHaveAttribute(
        'data-combobox-disabled',
        'true',
      );
      expect(screen.getByText('Pod Phase')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('option', { name: 'Round 5 · Live · 2/3' }));
      expect(await screen.findByText('Player G53A')).toBeInTheDocument();
    });
  });
});
