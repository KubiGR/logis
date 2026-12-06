import type { MathhammerList } from '@bcp/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, stubFetchRoutes } from '../../test/render';
import { ListPicker } from './ListPicker';
import { CAPTAIN, INTERCESSORS } from './unit-fixtures';

const list: MathhammerList = {
  army: 'Space Marines (Astartes)',
  datasheets: [INTERCESSORS, CAPTAIN],
  units: [
    {
      label: 'Captain',
      name: 'Captain',
      datasheetId: CAPTAIN.id,
      attachedTo: 1,
      unread: ['Relic shield'],
      groups: [],
    },
    {
      label: 'Intercessor Squad ×5',
      name: 'Intercessor Squad',
      datasheetId: INTERCESSORS.id,
      attachedTo: null,
      unread: ['Twin dakkagun', 'Twin dakkagun'],
      groups: [],
    },
    {
      label: 'Made Up',
      name: 'Made Up',
      datasheetId: null,
      attachedTo: null,
      unread: ['Made Up'],
      groups: [],
    },
  ],
};

afterEach(() => {
  localStorage.clear();
});

describe('ListPicker', () => {
  it('reads a pasted list, offers its units, says what it couldn’t read, and uses the pick', async () => {
    const fetchMock = stubFetchRoutes({ 'POST /api/mathhammer/list': list });
    const onPick = vi.fn();
    renderWithProviders(<ListPicker label="Attacker" onPick={onPick} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Attacker list' }), {
      target: { value: 'my list' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read list' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const unit = await screen.findByRole('combobox', { name: 'Attacker list unit' });
    fireEvent.click(unit);
    fireEvent.click(await screen.findByRole('option', { name: 'Intercessor Squad ×5 + Captain' }));
    expect(screen.getByText('Couldn’t read: Twin dakkagun, Relic shield')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(onPick).toHaveBeenCalledWith(list, 1);
  });

  it('warns when some of a list isn’t read', async () => {
    stubFetchRoutes({ 'POST /api/mathhammer/list': list });
    renderWithProviders(<ListPicker label="Attacker" onPick={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Attacker list' }), {
      target: { value: 'my list' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read list' }));
    const warning = await screen.findByRole('status');
    expect(warning).toHaveTextContent('This list couldn’t be fully read');
    expect(warning).toHaveTextContent(
      'Some of it wasn’t recognised, so the results may have mistakes. Check the units and weapons before relying on them.',
    );
    expect(warning).not.toHaveTextContent('Made Up');
  });

  it('shows no warning when the whole list is read', async () => {
    const clean = { ...list, units: list.units.slice(0, 2).map((u) => ({ ...u, unread: [] })) };
    stubFetchRoutes({ 'POST /api/mathhammer/list': clean });
    renderWithProviders(<ListPicker label="Attacker" onPick={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Attacker list' }), {
      target: { value: 'my list' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read list' }));
    await screen.findByRole('combobox', { name: 'Attacker list unit' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('warns when a list has no units it can read', async () => {
    stubFetchRoutes({ 'POST /api/mathhammer/list': { army: null, units: [], datasheets: [] } });
    renderWithProviders(<ListPicker label="Defender" onPick={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Defender list' }), {
      target: { value: '* [L1] Farsight [70]' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read list' }));
    const warning = await screen.findByRole('status');
    expect(warning).toHaveTextContent('This list couldn’t be fully read');
    expect(warning).toHaveTextContent('the results may have mistakes');
  });

  it('finds a stored BCP list by player or event and opens it', async () => {
    stubFetchRoutes({
      'GET /api/mathhammer/lists/PL-1': list,
      'GET /api/mathhammer/lists': {
        lists: [
          {
            playerId: 'PL-1',
            player: 'Ada',
            event: 'Big GT',
            faction: 'Space Marines (Astartes)',
            date: '2026-09-01T00:00:00.000Z',
          },
        ],
      },
    });
    renderWithProviders(<ListPicker label="Attacker" onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Pick from BCP' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Attacker BCP list' }), {
      target: { value: 'Ada' },
    });
    const pick = await screen.findByRole('combobox', { name: 'Attacker stored list' });
    expect(pick).toHaveAttribute('placeholder', '1 list found: pick one');
    fireEvent.click(pick);
    fireEvent.click(await screen.findByRole('option', { name: /Ada · Big GT/ }));
    expect(await screen.findByRole('combobox', { name: 'Attacker list unit' })).toBeInTheDocument();
  });

  it('asks for two letters, then says it’s searching until the BCP lists come back', async () => {
    let answer: (response: Response) => void = () => undefined;
    stubFetchRoutes({
      'GET /api/mathhammer/lists': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    renderWithProviders(<ListPicker label="Attacker" onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Pick from BCP' }));
    const search = screen.getByRole('textbox', { name: 'Attacker BCP list' });
    fireEvent.change(search, { target: { value: 'A' } });
    expect(screen.getByText('Type at least 2 letters of a player or event')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'Ada' } });
    // Straight away, before the pause in typing that starts the search.
    expect(screen.getByText('Searching BCP lists…')).toBeInTheDocument();
    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
    expect(screen.getByText('Searching BCP lists…')).toBeInTheDocument();
    answer(Response.json({ lists: [] }));
    expect(await screen.findByText('No stored lists match “Ada”')).toBeInTheDocument();
    expect(screen.queryByText('Searching BCP lists…')).not.toBeInTheDocument();
  });

  it('says it’s reading a picked BCP list until its units come back', async () => {
    stubFetchRoutes({
      'GET /api/mathhammer/lists/PL-1': () => new Promise<Response>(() => undefined),
      'GET /api/mathhammer/lists': {
        lists: [
          {
            playerId: 'PL-1',
            player: 'Ada',
            event: 'Big GT',
            faction: null,
            date: '2026-09-01T00:00:00.000Z',
          },
        ],
      },
    });
    renderWithProviders(<ListPicker label="Attacker" onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Pick from BCP' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Attacker BCP list' }), {
      target: { value: 'Ada' },
    });
    fireEvent.click(await screen.findByRole('combobox', { name: 'Attacker stored list' }));
    fireEvent.click(await screen.findByRole('option', { name: /Ada · Big GT/ }));
    expect(await screen.findByText('Reading Ada’s list…')).toBeInTheDocument();
  });

  it('remembers a pasted list in this browser, read again next time', async () => {
    const fetchMock = stubFetchRoutes({ 'POST /api/mathhammer/list': list });
    const first = renderWithProviders(<ListPicker label="Attacker" onPick={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Attacker list' }), {
      target: { value: 'my list' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read list' }));
    await screen.findByRole('combobox', { name: 'Attacker list unit' });
    first.unmount();
    fetchMock.mockClear();
    renderWithProviders(<ListPicker label="Attacker" onPick={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Attacker list' })).toHaveValue('my list');
    expect(await screen.findByRole('combobox', { name: 'Attacker list unit' })).toBeInTheDocument();
    // Each side keeps its own.
    renderWithProviders(<ListPicker label="Defender" onPick={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Defender list' })).toHaveValue('');
  });
});
