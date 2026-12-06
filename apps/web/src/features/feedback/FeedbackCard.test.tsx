import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Feedback } from '@bcp/shared';
import { describe, expect, it } from 'vitest';
import { renderWithRouter, stubFetchRoutes } from '../../test/render';
import { FeedbackCard } from './FeedbackCard';

const bug: Feedback = {
  id: 2,
  kind: 'bug',
  message: 'Rounds tab shows round 5 twice',
  page: '/events/e1?tab=rounds',
  username: 'ana',
  createdAt: '2026-12-06T10:00:00.000Z',
  doneAt: null,
};
const idea: Feedback = {
  id: 1,
  kind: 'improvement',
  message: 'Dark mode for print',
  page: '',
  username: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  doneAt: '2026-12-06T09:00:00.000Z',
};

describe('FeedbackCard', () => {
  it('lists open reports with who sent them and from where, and marks one done', async () => {
    let list = [bug, idea];
    const fetchMock = stubFetchRoutes({
      'GET /api/feedback': () => Response.json({ feedback: list }),
      'PATCH /api/feedback/2': () => {
        list = [idea, { ...bug, doneAt: '2026-12-06T11:00:00.000Z' }];
        return Response.json({ feedback: list });
      },
    });
    renderWithRouter(<FeedbackCard />);

    const item = (await screen.findByText('Rounds tab shows round 5 twice')).closest('li');
    if (item === null) throw new Error('no item');
    expect(within(item).getByText('Bug')).toBeInTheDocument();
    expect(within(item).getByText(/ana/)).toBeInTheDocument();
    expect(within(item).getByRole('link', { name: '/events/e1?tab=rounds' })).toHaveAttribute(
      'href',
      '/events/e1?tab=rounds',
    );
    // Done ones wait behind a switch.
    expect(screen.queryByText('Dark mode for print')).not.toBeInTheDocument();

    fireEvent.click(within(item).getByRole('button', { name: 'Mark done' }));
    await waitFor(() => {
      expect(screen.queryByText('Rounds tab shows round 5 twice')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Nothing open. Thanks for keeping up.')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => url === '/api/feedback/2' && init?.body === JSON.stringify({ done: true }),
      ),
    ).toBe(true);

    fireEvent.click(screen.getByRole('switch', { name: 'Show done (2)' }));
    expect(await screen.findByText('Dark mode for print')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Open again' })).toHaveLength(2);
  });
});
