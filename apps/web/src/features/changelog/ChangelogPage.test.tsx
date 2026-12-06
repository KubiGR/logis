import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatIsoDay } from '../../lib/format';
import { renderWithRouter } from '../../test/render';
import type { ChangelogEntry } from './changelog';
import { ChangelogPage } from './ChangelogPage';

const entries: ChangelogEntry[] = [
  { id: 'c', date: '2026-12-05', title: 'Groups tab', body: 'Each group’s standings.' },
  { id: 'b', date: '2026-12-05', title: 'Live section', body: 'The title race.' },
  { id: 'a', date: '2026-12-01', title: 'Round labels', body: 'Rounds named as BCP does.' },
];

describe('ChangelogPage', () => {
  it('lists every entry under its day, newest day first', async () => {
    renderWithRouter(<ChangelogPage entries={entries} />);
    const days = await screen.findAllByRole('heading', { level: 3 });
    expect(days.map((d) => d.textContent)).toEqual([
      formatIsoDay('2026-12-05'),
      formatIsoDay('2026-12-01'),
    ]);
    const first = screen.getByRole('region', { name: formatIsoDay('2026-12-05') });
    expect(within(first).getByText('Groups tab')).toBeInTheDocument();
    expect(within(first).getByText('Live section')).toBeInTheDocument();
    expect(within(first).queryByText('Round labels')).not.toBeInTheDocument();
  });
});
