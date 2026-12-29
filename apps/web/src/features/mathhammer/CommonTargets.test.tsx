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
/** Faces the common targets or the one defender, on the defender and result steps. */
const face = (choice: 'Common targets' | 'One defender') => {
  fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${choice}`) }));
};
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

  it('gives way to one defender and back, saying which is faced', async () => {
    stubFetchRoutes(routes);
    renderWithProviders(<MathhammerPage />);
    goTo('Defender');
    expect(screen.getByRole('radio', { name: /^Common targets/ })).toBeChecked();
    expect(screen.queryByRole('group', { name: 'Models 1' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Defender faction' })).toBeNull();
    face('One defender');
    await choose('Defender faction', 'Space Marines (Astartes)');
    await choose('Defender unit', 'Intercessor Squad');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(await screen.findByText('From datasheet: Intercessor Squad')).toBeInTheDocument();
    const tab = () => screen.getByRole('tab', { name: /Defender/ });
    expect(tab()).toHaveTextContent('Intercessor Squad');
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Result summary' })).toHaveTextContent(
        /^Against Intercessor Squad/,
      );
    });
    goTo('Result');
    expect(screen.getByText('Against Intercessor Squad')).toBeInTheDocument();
    expect(screen.getByLabelText('Models slain')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Against common targets' })).toBeNull();

    face('Common targets');
    await waitFor(() => {
      expect(targets().getAllByRole('rowheader')).toHaveLength(10);
    });
    expect(tab()).toHaveTextContent('Common targets');
    // The defender is kept, to go back to.
    fireEvent.click(screen.getByRole('radio', { name: /^One defender.*Intercessor Squad/ }));
    await waitFor(() => {
      expect(screen.getByText('Against Intercessor Squad')).toBeInTheDocument();
    });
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

describe('switches for the common targets', () => {
  const start = () => {
    const visit = renderWithProviders(<MathhammerPage />);
    goTo('Defender');
    return visit;
  };
  // 10 shots, S4 AP-1 D1, hitting on 3+ (Heavy against cover), wounding Guardsmen on 3+.
  const guardsmen = (hit: number, unsaved: number) =>
    `${(10 * hit * (2 / 3) * unsaved).toFixed(2)} of 10`;

  it('apply to every target, and are named in the result', async () => {
    start();
    fireEvent.click(screen.getByRole('checkbox', { name: '-1 to be hit' }));
    goTo('Result');
    await waitFor(() => {
      expect(cells('Guardsmen')[1]).toBe(guardsmen(1 / 2, 5 / 6));
    });
    expect(cells('Rhino')[1]).toBe(`${(10 * (1 / 2) * (1 / 6) * (1 / 2)).toFixed(2)} of 10`);
    expect(screen.getByText('Every target: In cover · -1 to be hit')).toBeInTheDocument();
  });

  it('never make a target’s own protection worse, nor count it twice', async () => {
    start();
    fireEvent.change(screen.getByLabelText('FNP'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('InSv'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Damage -'), { target: { value: '1' } });
    goTo('Result');
    // Guardsmen: a 5+ invulnerable save beats 6+ after AP, then Feel No Pain 6+.
    await waitFor(() => {
      expect(cells('Guardsmen')[1]).toBe(guardsmen(2 / 3, (2 / 3) * (5 / 6)));
    });
    // C'tan keep their 4+ invulnerable save and Feel No Pain 5+.
    const ctan = 10 * (2 / 3) * (1 / 6) * (1 / 2) * (2 / 3);
    expect(cells('C’tan')[1]).toBe(`${ctan.toFixed(2)} of 16`);
  });

  it('have Armour of Contempt, the same one as beside the attacker', async () => {
    start();
    const contempt = () => screen.getByRole('checkbox', { name: /^Armour of Contempt/ });
    fireEvent.click(contempt());
    goTo('Attacker');
    expect(contempt()).toBeChecked();
    goTo('Result');
    // AP -1 becomes AP 0: a 5+ save.
    await waitFor(() => {
      expect(cells('Guardsmen')[1]).toBe(guardsmen(2 / 3, 2 / 3));
    });
    expect(screen.getByText('Every target: In cover · Armour of Contempt')).toBeInTheDocument();
    goTo('Defender');
    fireEvent.click(screen.getByRole('button', { name: 'Reset switches' }));
    expect(contempt()).not.toBeChecked();
  });

  it('make only stronger attacks wound less, and raise Toughness', async () => {
    start();
    fireEvent.click(screen.getByRole('checkbox', { name: '-1 to be wounded if S > T' }));
    goTo('Result');
    // S4 against T3: wounds on 4+ instead of 3+. Against a T9 Rhino nothing changes.
    await waitFor(() => {
      expect(cells('Guardsmen')[1]).toBe(`${(10 * (2 / 3) * (1 / 2) * (5 / 6)).toFixed(2)} of 10`);
    });
    expect(cells('Rhino')[1]).toBe(`${(10 * (2 / 3) * (1 / 6) * (1 / 2)).toFixed(2)} of 10`);
    goTo('Defender');
    fireEvent.change(screen.getByLabelText('T +'), { target: { value: '1' } });
    goTo('Result');
    // T4: as strong as S4, so wounded on 4+ with no penalty.
    await waitFor(() => {
      expect(
        screen.getByText('Every target: In cover · Toughness +1 · -1 to be wounded if S > T'),
      ).toBeInTheDocument();
    });
    expect(cells('Guardsmen')[1]).toBe(`${(10 * (2 / 3) * (1 / 2) * (5 / 6)).toFixed(2)} of 10`);
  });

  it('protect from mortal wounds', async () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.click(screen.getByRole('radio', { name: 'Fighting' }));
    fireEvent.change(screen.getByLabelText('Mortal wounds'), { target: { value: '2' } });
    goTo('Defender');
    fireEvent.change(screen.getByLabelText('FNP vs mortal wounds'), { target: { value: '4' } });
    goTo('Result');
    await waitFor(() => {
      expect(cells('Knight')[1]).toBe('1.00 of 26');
    });
    // C'tan's own Feel No Pain 5+ gives way to the better one.
    expect(cells('C’tan')[1]).toBe('1.00 of 16');
  });

  it('are kept apart from the one defender’s, remembered, and reset together', () => {
    const visit = start();
    const stealth = () => screen.getByRole('checkbox', { name: 'Stealth' });
    expect(screen.getByRole('button', { name: 'Reset switches' })).toBeDisabled();
    fireEvent.click(stealth());
    face('One defender');
    expect(stealth()).not.toBeChecked();
    face('Common targets');
    expect(stealth()).toBeChecked();
    visit.unmount();
    start();
    expect(stealth()).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Reset switches' }));
    expect(stealth()).not.toBeChecked();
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
    face('One defender');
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
