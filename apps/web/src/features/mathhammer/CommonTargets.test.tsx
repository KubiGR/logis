import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, stubFetchRoutes } from '../../test/render';
import { MathhammerPage } from './MathhammerPage';
import { INTERCESSORS, KNIGHT } from './unit-fixtures';

const goTo = (step: 'Attacker' | 'Defender' | 'Result') => {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(step) }));
};
const targets = () => within(screen.getByRole('table', { name: 'Against common targets' }));
/** A target's cells: destroyed, damage, models slain, wipe. */
const cells = (target: string) =>
  within(targets().getByRole('row', { name: new RegExp(`^${target}`) }))
    .getAllByRole('cell')
    .map((cell) => cell.textContent);
const toggle = (name: RegExp) => screen.getByRole('checkbox', { name });
const choose = async (label: string, option: string) => {
  fireEvent.click(await screen.findByRole('combobox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
};
/** The Intercessors without their plasma gun, which they may still take. */
const TACTICALS = {
  ...INTERCESSORS,
  id: 'ds-option',
  name: 'Tactical Squad',
  loadout: INTERCESSORS.loadout.filter((entry) => entry.weaponId !== 'wi-pi'),
};
const routes = {
  'GET /api/mathhammer/factions': {
    factions: [{ faction: 'Space Marines (Astartes)', units: 2 }],
  },
  'GET /api/mathhammer/units': {
    faction: 'Space Marines (Astartes)',
    datasheets: [INTERCESSORS, KNIGHT, TACTICALS],
  },
};

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Mathhammer with no defender chosen', () => {
  it('shows the unit against each common target', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    expect(
      targets()
        .getAllByRole('rowheader')
        .map((header) => header.textContent),
    ).toEqual([
      expect.stringMatching(/^Guardsmen/),
      expect.stringMatching(/^MEQ/),
      expect.stringMatching(/^Gravis/),
      expect.stringMatching(/^TEQ/),
      expect.stringMatching(/^Rhino/),
      expect.stringMatching(/^Dreadnought/),
      expect.stringMatching(/^Land Raider/),
      expect.stringMatching(/^Greater daemon/),
      expect.stringMatching(/^C’tan/),
      expect.stringMatching(/^Knight/),
    ]);
    // 10 shots, S4 AP-1 D1, hitting 2/3 of the time (Heavy against cover).
    // Guardsmen: wounded on 3+, saved on 6+.
    const guardsmen = 10 * (2 / 3) * (2 / 3) * (5 / 6);
    expect(cells('Guardsmen')).toEqual([
      '37%',
      `${guardsmen.toFixed(2)} of 10`,
      `${guardsmen.toFixed(2)} of 10`,
      expect.stringMatching(/%$/),
    ]);
    // Rhino: wounded on 6+, saved on 4+.
    const rhino = 10 * (2 / 3) * (1 / 6) * (1 / 2);
    expect(cells('Rhino').slice(0, 2)).toEqual(['6%', `${rhino.toFixed(2)} of 10`]);
    // C'tan: wounded on 6+, saved on 4+, Feel No Pain 5+; Damage 1 can't go lower.
    const ctan = 10 * (2 / 3) * (1 / 6) * (1 / 2) * (2 / 3);
    expect(cells('C’tan')[1]).toBe(`${ctan.toFixed(2)} of 16`);
  });

  it('sums the targets up under the other steps', () => {
    renderWithProviders(<MathhammerPage />);
    const summary = screen.getByRole('region', { name: 'Result summary' });
    expect(summary).toHaveTextContent(/Guardsmen 37%/);
    expect(summary).toHaveTextContent(/Rhino 6%/);
  });

  it('gives way to one defender, picked or typed, and comes back on request', async () => {
    stubFetchRoutes(routes);
    renderWithProviders(<MathhammerPage />);
    goTo('Defender');
    expect(screen.queryByRole('group', { name: 'Models 1' })).toBeNull();
    await choose('Defender faction', 'Space Marines (Astartes)');
    await choose('Defender unit', 'Intercessor Squad');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(await screen.findByText('From datasheet: Intercessor Squad')).toBeInTheDocument();
    goTo('Result');
    expect(screen.getByLabelText('Models slain')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Against common targets' })).toBeNull();

    goTo('Defender');
    fireEvent.click(screen.getByRole('button', { name: 'Show common targets instead' }));
    goTo('Result');
    expect(targets().getAllByRole('rowheader')).toHaveLength(10);

    goTo('Defender');
    fireEvent.click(screen.getByRole('button', { name: 'Back to Intercessor Squad' }));
    expect(screen.getByRole('group', { name: 'Models 1' })).toBeInTheDocument();
  });

  it('says which profile Best chose where it differs from target to target', async () => {
    stubFetchRoutes(routes);
    renderWithProviders(<MathhammerPage />);
    await choose('Attacker faction', 'Space Marines (Astartes)');
    await choose('Attacker unit', 'Knight Gallant');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    const weapon = within(await screen.findByRole('group', { name: 'Weapon 1' }));
    expect(await weapon.findByText('Best differs by target: see the result')).toBeInTheDocument();
    // No one profile's values are shown as if they were used everywhere.
    expect(weapon.getByLabelText('Attacks')).toHaveValue('');
    goTo('Result');
    const row = (name: string) => targets().getByRole('row', { name: new RegExp(`^${name}`) });
    expect(row('Guardsmen')).toHaveTextContent('Reaper chainsword: Sweep');
    expect(row('Land Raider')).not.toHaveTextContent('Sweep');
  });

  it('says once what it can’t read', async () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.change(screen.getByLabelText('D'), { target: { value: 'D7' } });
    goTo('Result');
    expect(await screen.findAllByText(/Bolt rifle damage: can’t read “D7”/)).toHaveLength(1);
  });
});

describe('turning weapons on and off', () => {
  const use = async (unit: string) => {
    stubFetchRoutes(routes);
    const visit = renderWithProviders(<MathhammerPage />);
    await choose('Attacker faction', 'Space Marines (Astartes)');
    await choose('Attacker unit', unit);
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    await screen.findByText(`From datasheet: ${unit}`);
    goTo('Result');
    return visit;
  };

  it('leaves a weapon turned off out of the result until it is turned on again', async () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    const before = cells('MEQ');
    expect(toggle(/^Bolt rifle/)).toBeChecked();
    fireEvent.click(toggle(/^Bolt rifle/));
    await waitFor(() => {
      expect(cells('MEQ').slice(0, 2)).toEqual(['0%', '0.00 of 10']);
    });
    goTo('Attacker');
    expect(screen.getByText('Turned off: Bolt rifle')).toBeInTheDocument();
    goTo('Result');
    fireEvent.click(toggle(/^Bolt rifle/));
    await waitFor(() => {
      expect(cells('MEQ')).toEqual(before);
    });
  });

  it('takes one of a wargear option the unit doesn’t have by default', async () => {
    await use('Tactical Squad');
    const before = cells('TEQ');
    expect(toggle(/^Plasma gun/)).not.toBeChecked();
    fireEvent.click(toggle(/^Plasma gun/));
    expect(toggle(/^Plasma gun ×1/)).toBeChecked();
    await waitFor(() => {
      expect(cells('TEQ')).not.toEqual(before);
    });
  });

  it('offers the weapons of the phase, which can be changed there', async () => {
    await use('Knight Gallant');
    expect(toggle(/^Titanic feet/)).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Shooting' }));
    expect(screen.queryByRole('checkbox', { name: /^Titanic feet/ })).toBeNull();
    expect(screen.getByText('No weapons for shooting')).toBeInTheDocument();
  });

  it('works against one defender too, and is remembered', async () => {
    const visit = renderWithProviders(<MathhammerPage />);
    goTo('Defender');
    fireEvent.click(screen.getByRole('button', { name: 'Enter a target by hand' }));
    goTo('Result');
    fireEvent.click(toggle(/^Bolt rifle/));
    await waitFor(() => {
      expect(screen.getByLabelText('Models slain')).toHaveTextContent('average 0.00');
    });
    visit.unmount();
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    expect(toggle(/^Bolt rifle/)).not.toBeChecked();
    expect(screen.getByLabelText('Models slain')).toBeInTheDocument();
  });
});
