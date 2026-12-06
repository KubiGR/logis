import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { stubFetchRoutes } from '../../test/render';
import { aUser, authOff, loggedIn, loggedOut, renderAtRoutes } from '../auth/auth-test-utils';
import { ReportButton } from './ReportButton';

const report = {
  id: 1,
  kind: 'improvement',
  message: 'Show the table number',
  page: '/events/e1?tab=rounds',
  username: 'ana',
  createdAt: '2026-12-06T10:00:00.000Z',
  doneAt: null,
};

describe('ReportButton', () => {
  it('sends an idea with the page it came from and thanks the sender', async () => {
    const fetchMock = stubFetchRoutes({
      'GET /api/auth/me': loggedIn(aUser({ username: 'ana', role: 'member' })),
      'POST /api/feedback': () => Response.json(report, { status: 201 }),
    });
    renderAtRoutes({ initial: '/events/e1?tab=rounds', page: <ReportButton />, login: <p /> });

    fireEvent.click(await screen.findByRole('button', { name: 'Report a bug or idea' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Idea' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Say what happened or what you’d like')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('What would make Logis better?'), {
      target: { value: 'Show the table number' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(post?.[1]?.body as string)).toEqual({
      kind: 'improvement',
      message: 'Show the table number',
      page: '/events/e1?tab=rounds',
    });
  });

  it('keeps the text and says why when sending fails', async () => {
    stubFetchRoutes({
      'GET /api/auth/me': authOff,
      'POST /api/feedback': () =>
        Response.json(
          { error: { code: 'RATE_LIMITED', message: 'That’s a lot of reports at once' } },
          { status: 429 },
        ),
    });
    renderAtRoutes({ initial: '/', page: <ReportButton />, login: <p /> });
    fireEvent.click(await screen.findByRole('button', { name: 'Report a bug or idea' }));
    fireEvent.change(screen.getByLabelText('What went wrong?'), {
      target: { value: 'Broken' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That’s a lot of reports at once');
    expect(screen.getByLabelText('What went wrong?')).toHaveValue('Broken');
  });

  it('is not there for someone logged out', async () => {
    const fetchMock = stubFetchRoutes({ 'GET /api/auth/me': loggedOut });
    renderAtRoutes({
      initial: '/',
      page: (
        <>
          <ReportButton />
          <p>page</p>
        </>
      ),
      login: <p />,
    });
    await screen.findByText('page');
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: 'Report a bug or idea' })).not.toBeInTheDocument();
  });
});
