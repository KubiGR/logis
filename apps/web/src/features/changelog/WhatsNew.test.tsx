import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithRouter } from '../../test/render';
import type { ChangelogEntry } from './changelog';
import { SEEN_KEY } from './seen';
import { WhatsNew } from './WhatsNew';

const entries: ChangelogEntry[] = [
  { id: 'c', date: '2026-12-05', title: 'Groups tab', body: 'Each group’s standings.' },
  { id: 'b', date: '2026-12-04', title: 'Live section', body: 'The title race.' },
  { id: 'a', date: '2026-12-01', title: 'Round labels', body: 'Rounds named as BCP does.' },
];

afterEach(() => {
  localStorage.clear();
});

describe('WhatsNew', () => {
  it('flags the entries added since the last look, and lists them when opened', async () => {
    localStorage.setItem(SEEN_KEY, 'a');
    renderWithRouter(<WhatsNew entries={entries} />);
    fireEvent.click(await screen.findByRole('button', { name: 'What’s new: 2 updates' }));
    expect(await screen.findByText('Groups tab')).toBeInTheDocument();
    expect(screen.getByText('Live section')).toBeInTheDocument();
    expect(screen.queryByText('Round labels')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Full changelog' })).toHaveAttribute(
      'href',
      '/changelog',
    );
  });

  it('remembers the look: no flag next time, and the latest entries still on hand', async () => {
    localStorage.setItem(SEEN_KEY, 'b');
    const first = renderWithRouter(<WhatsNew entries={entries} />);
    fireEvent.click(await screen.findByRole('button', { name: 'What’s new: 1 update' }));
    first.unmount();

    renderWithRouter(<WhatsNew entries={entries} />);
    fireEvent.click(await screen.findByRole('button', { name: 'What’s new' }));
    expect(await screen.findByText('Groups tab')).toBeInTheDocument();
    expect(screen.getByText('Round labels')).toBeInTheDocument();
  });

  it('on a first visit flags only the latest entry', async () => {
    renderWithRouter(<WhatsNew entries={entries} />);
    expect(await screen.findByRole('button', { name: 'What’s new: 1 update' })).toBeInTheDocument();
  });
});
