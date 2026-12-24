import { calculate, type MathhammerList } from '@bcp/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, stubFetchRoutes } from '../../test/render';
import { BENEFICTUS, CAPTAIN, INTERCESSORS, KNIGHT } from './unit-fixtures';
import { defaultForm, newWeapon, toCalculation } from './form-state';
import { MathhammerPage } from './MathhammerPage';
import { UnitPicker } from './UnitPicker';
import { percent } from './ResultPanel';
import { expected } from './expected';

/** The engine's average models slain for a form, as the page shows it. */
function expectedSlain(change: (form: ReturnType<typeof defaultForm>) => void): string {
  const form = defaultForm();
  change(form);
  const read = toCalculation(form);
  if (!('calculation' in read)) throw new Error(read.error);
  return calculate(read.calculation).averages.modelsSlain.toFixed(2);
}

const weapon = () => within(screen.getByRole('group', { name: 'Weapon 1' }));
/** Opens a step: the page shows one at a time. */
const goTo = (step: 'Attacker' | 'Defender' | 'Result') => {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(step) }));
};
/** The result's headline, pinned under the attacker and defender steps. */
const summary = () => screen.getByRole('region', { name: 'Result summary' });

afterEach(() => {
  // The setup and lists are remembered in the browser; each test starts without them.
  localStorage.clear();
});

describe('MathhammerPage', () => {
  it('shows the result of the starting setup', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    expect(screen.getByLabelText('Models slain')).toHaveTextContent(expectedSlain(() => undefined));
    expect(screen.getByRole('table', { name: 'Models slain, at least' })).toBeInTheDocument();
  });

  it('leads with the median, a whole number of models, with the average and the most likely', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    const read = toCalculation(defaultForm());
    if (!('calculation' in read)) throw new Error(read.error);
    const { modelsSlain, averages } = calculate(read.calculation);
    const want = expected(modelsSlain);
    const slain = screen.getByLabelText('Models slain');
    expect(within(slain).getByText(String(want.median))).toBeInTheDocument();
    expect(slain).toHaveTextContent(`average ${averages.modelsSlain.toFixed(2)}`);
    expect(slain).toHaveTextContent(`most likely ${String(want.mode)}`);
  });

  it('hides weapons not used in the phase behind one line, and shows them on request', () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.click(screen.getByRole('radio', { name: 'Fighting' }));
    expect(screen.queryByRole('group', { name: 'Weapon 1' })).toBeNull();
    expect(screen.getByText('Not used when fighting: Bolt rifle')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByRole('group', { name: 'Weapon 1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByRole('group', { name: 'Weapon 1' })).toBeNull();
  });

  it('counts a CP re-roll where it helps most and shows what each use gains', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    expect(screen.queryByRole('table', { name: 'Attacker CP re-roll gains' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Attacker uses a CP re-roll' }));
    // 10 shots hitting on 3+ (Heavy against cover), wounding on 5+, saved on 6+ after AP -1.
    // Hit: P(a miss) × 2/3 × 1/3 × 5/6. Wound: P(a failed wound) × 1/3 × 5/6.
    const hit = (1 - (2 / 3) ** 10) * (2 / 3) * (1 / 3) * (5 / 6);
    const wound = (1 - (1 - (2 / 3) * (2 / 3)) ** 10) * (1 / 3) * (5 / 6);
    const rows = within(
      screen.getByRole('table', { name: 'Attacker CP re-roll gains' }),
    ).getAllByRole('row');
    expect(rows.slice(1).map((row) => row.textContent)).toEqual([
      expect.stringMatching(`^Bolt rifle: wound roll\\+${wound.toFixed(2)}`) as string,
      expect.stringMatching(`^Bolt rifle: hit roll\\+${hit.toFixed(2)}`) as string,
    ]);
    const mean = 10 * (2 / 3) * (1 / 3) * (5 / 6);
    expect(screen.getByLabelText('Models slain')).toHaveTextContent(
      `average ${(mean + wound).toFixed(2)}`,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByTestId('share-card')).toHaveTextContent(
      'Attacker CP re-roll: Bolt rifle: wound roll',
    );
  });

  it('counts the defender’s CP re-roll of a failed save, alone or on top of the attacker’s', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Defender uses a CP re-roll' }));
    // Each shot gets through 2/3 × 1/3 × 5/6 of the time; one that does is saved on a 6.
    const through = (2 / 3) * (1 / 3) * (5 / 6);
    const saved = (1 - (1 - through) ** 10) / 6;
    const rows = () =>
      within(screen.getByRole('table', { name: 'Defender CP re-roll gains' })).getAllByRole('row');
    expect(rows()).toHaveLength(2);
    expect(rows()[1]).toHaveTextContent(`Bolt rifle: save against it−${saved.toFixed(2)}`);
    expect(screen.getByLabelText('Models slain')).toHaveTextContent(
      `average ${(10 * through - saved).toFixed(2)}`,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Attacker uses a CP re-roll' }));
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    const card = screen.getByTestId('share-card');
    expect(card).toHaveTextContent('Attacker CP re-roll: Bolt rifle: wound roll');
    expect(card).toHaveTextContent('Defender CP re-roll: Bolt rifle: save against it');
  });

  it('says when a CP re-roll adds nothing', () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.change(weapon().getByLabelText('Weapons'), { target: { value: '0' } });
    goTo('Result');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Attacker uses a CP re-roll' }));
    expect(screen.getByText('An attacker CP re-roll adds nothing here.')).toBeInTheDocument();
  });

  it('offers to share the result as an image', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByTestId('share-card')).toBeInTheDocument();
  });

  it('charts the chance of each total of damage dealt', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    expect(screen.getByRole('img', { name: /^Damage dealt: / })).toBeInTheDocument();
  });

  it('leaves out totals of models slain with less than a 1% chance', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    const table = within(screen.getByRole('table', { name: 'Models slain, at least' }));
    expect(table.queryByText('<1%')).toBeNull();
    const last = table.getAllByRole('row').at(-1)?.textContent ?? '';
    expect(Number(/(\d+)%/.exec(last)?.[1])).toBeGreaterThanOrEqual(1);
  });

  it('applies the defender’s mortal-wound Feel No Pain setting to flat mortal wounds', () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.change(screen.getByLabelText('Mortal wounds'), { target: { value: '2' } });
    goTo('Defender');
    fireEvent.change(screen.getByLabelText('FNP vs mortal wounds'), { target: { value: '4' } });
    goTo('Result');
    const mortal = screen.getByRole('row', { name: /^Mortal wounds/ });
    expect(within(mortal).getByRole('cell', { name: '1.00' })).toBeVisible();
  });

  it('shows each weapon step by step under the result', () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Result');
    const steps = within(screen.getByRole('table', { name: 'Step by step' }));
    expect(steps.getAllByRole('rowheader').length).toBeGreaterThan(0);
  });

  it('combines a second attacking unit into one result against the same target', async () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Add attacking unit' }));
    expect(screen.getByRole('button', { name: 'Unit 2' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(weapon().getByLabelText('Attacks'), { target: { value: '2' } });
    fireEvent.change(weapon().getByLabelText('Weapons'), { target: { value: '5' } });
    // Two units do what one unit with both units' weapons does.
    const want = expectedSlain((form) => {
      form.weapons = [...form.weapons, { ...newWeapon(), models: 5, attacks: '2' }];
    });
    await waitFor(() => {
      expect(summary()).toHaveTextContent(`Models slain ${want}`);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Unit 1' }));
    expect(weapon().getByLabelText('Attacks')).toHaveValue('2');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Unit 2' }));
    await waitFor(() => {
      expect(summary()).toHaveTextContent(`Models slain ${expectedSlain(() => undefined)}`);
    });
  });

  it('recalculates when a weapon changes', async () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.change(weapon().getByLabelText('Attacks'), { target: { value: '4' } });
    const want = expectedSlain((form) => {
      const first = form.weapons[0];
      if (first !== undefined) form.weapons = [{ ...first, attacks: '4' }];
    });
    await waitFor(() => {
      expect(summary()).toHaveTextContent(`Models slain ${want}`);
    });
  });

  it('waits for a number while a minus sign is typed', async () => {
    renderWithProviders(<MathhammerPage />);
    const ap = weapon().getByLabelText('AP');
    fireEvent.change(ap, { target: { value: '-' } });
    expect(ap).toHaveValue('-');
    await waitFor(() => {
      expect(summary()).toHaveTextContent(`Models slain ${expectedSlain(() => undefined)}`);
    });
    fireEvent.change(ap, { target: { value: '-2' } });
    const want = expectedSlain((form) => {
      const first = form.weapons[0];
      if (first !== undefined) form.weapons = [{ ...first, ap: -2 }];
    });
    await waitFor(() => {
      expect(summary()).toHaveTextContent(`Models slain ${want}`);
    });
  });

  it('keeps typed numbers within the field’s limits', async () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Defender');
    const models = within(screen.getByRole('group', { name: 'Models 1' }));
    fireEvent.change(models.getByLabelText('Sv'), { target: { value: '1' } });
    const want = expectedSlain((form) => {
      const first = form.defender.groups[0];
      if (first !== undefined) form.defender.groups = [{ ...first, save: 2 }];
    });
    await waitFor(() => {
      expect(summary()).toHaveTextContent(`Models slain ${want}`);
    });
  });

  it('applies the situation (the target starts in cover; unticking it removes cover)', async () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.click(screen.getByLabelText('In cover (-1 BS for ranged)'));
    const want = expectedSlain((form) => {
      form.situation = { ...form.situation, cover: false };
    });
    await waitFor(() => {
      expect(summary()).toHaveTextContent(`Models slain ${want}`);
    });
  });

  it('says what it can’t read', async () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.change(weapon().getByLabelText('D'), { target: { value: 'D7' } });
    goTo('Result');
    const result = within(screen.getByRole('region', { name: 'Full result' }));
    expect(await result.findByText('Can’t calculate')).toBeInTheDocument();
    expect(result.getByText(/Bolt rifle damage: can’t read “D7”/)).toBeInTheDocument();
  });

  it('shows the leader’s chance once a Character is added', async () => {
    renderWithProviders(<MathhammerPage />);
    goTo('Defender');
    fireEvent.click(screen.getByRole('button', { name: 'Add models' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Models 2' })).getByLabelText('Character'),
    );
    goTo('Result');
    const result = within(screen.getByRole('region', { name: 'Full result' }));
    expect(await result.findByText('Leader slain')).toBeInTheDocument();
    expect(screen.getByText(/^Allocation: /)).toBeInTheDocument();
  });
});

describe('percent', () => {
  it('never rounds a real chance to 0% or 100%', () => {
    expect(percent(0.623)).toBe('62%');
    expect(percent(0.001)).toBe('<1%');
    expect(percent(0.999)).toBe('>99%');
    expect(percent(1)).toBe('100%');
    expect(percent(0)).toBe('0%');
  });
});

describe('picking units', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const choose = async (label: string, option: string) => {
    fireEvent.click(await screen.findByRole('combobox', { name: label }));
    fireEvent.click(await screen.findByRole('option', { name: option }));
  };

  it('remembers the datasheet picked for a side, but not for another attacking unit', async () => {
    stubFetchRoutes({
      'GET /api/mathhammer/factions': {
        factions: [{ faction: 'Space Marines (Astartes)', units: 1 }],
      },
      'GET /api/mathhammer/units': {
        faction: 'Space Marines (Astartes)',
        datasheets: [INTERCESSORS],
      },
    });
    const visit = renderWithProviders(<UnitPicker label="Attacker" fills="a" onPick={vi.fn()} />);
    await choose('Attacker faction', 'Space Marines (Astartes)');
    await choose('Attacker unit', 'Intercessor Squad');
    visit.unmount();
    const again = renderWithProviders(<UnitPicker label="Attacker" fills="a" onPick={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Attacker unit' })).toHaveValue(
        'Intercessor Squad',
      );
    });
    again.unmount();
    renderWithProviders(<UnitPicker label="Attacker" fills="b" onPick={vi.fn()} />);
    expect(await screen.findByRole('combobox', { name: 'Attacker faction' })).toHaveValue('');
  });

  it('distinguishes chapter variants while selecting the matching datasheet ID', async () => {
    const impulsor = { ...INTERCESSORS, id: 'impulsor', name: 'Impulsor' };
    const templar = {
      ...impulsor,
      id: 'templar-impulsor',
      factions: ['Black Templars', 'Space Marines (Astartes)'],
    };
    const repulsor = { ...impulsor, id: 'repulsor', name: 'Repulsor' };
    stubFetchRoutes({
      'GET /api/mathhammer/factions': {
        factions: [{ faction: 'Space Marines (Astartes)', units: 5 }],
      },
      'GET /api/mathhammer/units': {
        faction: 'Space Marines (Astartes)',
        datasheets: [
          impulsor,
          templar,
          repulsor,
          { ...templar, id: 'templar-repulsor', name: 'Repulsor' },
          { ...templar, id: 'unique', name: 'Templar-only unit' },
        ],
      },
    });
    const onPick = vi.fn();
    renderWithProviders(<UnitPicker label="Defender" onPick={onPick} />);
    await choose('Defender faction', 'Space Marines (Astartes)');
    fireEvent.click(await screen.findByRole('combobox', { name: 'Defender unit' }));
    expect(await screen.findByRole('option', { name: 'Impulsor' })).toBeVisible();
    expect(screen.getByRole('option', { name: 'Repulsor (Black Templars)' })).toBeVisible();
    expect(screen.getByRole('option', { name: 'Templar-only unit' })).toBeVisible();
    fireEvent.click(screen.getByRole('option', { name: 'Impulsor (Black Templars)' }));
    expect(screen.getByRole('combobox', { name: 'Defender unit' })).toHaveValue(
      'Impulsor (Black Templars)',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'templar-impulsor' }), 0, []);
  });

  it('fills the attacker from a datasheet with an attached leader', async () => {
    stubFetchRoutes({
      'GET /api/mathhammer/factions': {
        factions: [{ faction: 'Space Marines (Astartes)', units: 2 }],
      },
      'GET /api/mathhammer/units': {
        faction: 'Space Marines (Astartes)',
        datasheets: [CAPTAIN, INTERCESSORS],
      },
    });
    renderWithProviders(<MathhammerPage />);
    await choose('Attacker faction', 'Space Marines (Astartes)');
    await choose('Attacker unit', 'Intercessor Squad');
    await choose('Attached characters', 'Captain');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(
      await screen.findByText('From datasheet: Intercessor Squad + Captain'),
    ).toBeInTheDocument();
    expect(weapon().getByLabelText('Weapon')).toHaveValue('Bolt rifle');
    expect(weapon().getByLabelText('Weapons')).toHaveValue('5');
    const plasma = within(screen.getByRole('group', { name: 'Weapon 2' }));
    expect(plasma.getByRole('combobox', { name: 'Profile' })).toHaveValue('Best');
    expect(await plasma.findByText(/^Best here: /)).toBeInTheDocument();
    // The Captain's melee weapon sits out while shooting: shown on request.
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    const captain = within(screen.getByRole('group', { name: 'Weapon 3' }));
    expect(captain.getByLabelText('Weapon')).toHaveValue('Captain: Master-crafted power weapon');
  });

  it('shows the values of the profile Best chose, also after trying another by hand', async () => {
    stubFetchRoutes({
      'GET /api/mathhammer/factions': { factions: [{ faction: 'Genestealer Cults', units: 1 }] },
      'GET /api/mathhammer/units': { faction: 'Genestealer Cults', datasheets: [BENEFICTUS] },
    });
    renderWithProviders(<MathhammerPage />);
    await choose('Attacker faction', 'Genestealer Cults');
    await choose('Attacker unit', 'Benefictus');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    // Two attacks beat one, all else being equal.
    expect(await weapon().findByText('Best here: focused witchfire')).toBeInTheDocument();
    expect(weapon().getByLabelText('Attacks')).toHaveValue('2');
    expect(weapon().getByLabelText('Attacks')).not.toHaveAttribute('data-changed');

    await choose('Profile', 'witchfire');
    expect(weapon().getByLabelText('Attacks')).toHaveValue('1');
    await choose('Profile', 'focused witchfire');
    await choose('Profile', 'Best');
    expect(weapon().getByLabelText('Attacks')).toHaveValue('2');
    expect(weapon().getByLabelText('Attacks')).not.toHaveAttribute('data-changed');
    expect(weapon().queryByRole('button', { name: 'Reset' })).toBeNull();
  });

  const sheetRoutes = {
    'GET /api/mathhammer/factions': {
      factions: [{ faction: 'Space Marines (Astartes)', units: 3 }],
    },
    'GET /api/mathhammer/units': {
      faction: 'Space Marines (Astartes)',
      datasheets: [CAPTAIN, INTERCESSORS, KNIGHT],
    },
  };
  const phase = (name: 'Shooting' | 'Fighting') =>
    within(screen.getByRole('radiogroup', { name: 'Phase' })).getByRole('radio', { name });

  it('fights by default with a unit that has only melee weapons, and says so', async () => {
    stubFetchRoutes(sheetRoutes);
    renderWithProviders(<MathhammerPage />);
    await choose('Attacker faction', 'Space Marines (Astartes)');
    await choose('Attacker unit', 'Knight Gallant');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    await waitFor(() => {
      expect(phase('Fighting')).toBeChecked();
    });
    expect(screen.getByText('Knight Gallant does more when fighting')).toBeInTheDocument();
    fireEvent.click(phase('Shooting'));
    expect(screen.queryByText('Knight Gallant does more when fighting')).toBeNull();
  });

  it('goes back to shooting for a unit whose guns do more', async () => {
    stubFetchRoutes(sheetRoutes);
    renderWithProviders(<MathhammerPage />);
    fireEvent.click(phase('Fighting'));
    await choose('Attacker faction', 'Space Marines (Astartes)');
    await choose('Attacker unit', 'Intercessor Squad');
    await choose('Attached characters', 'Captain');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    await waitFor(() => {
      expect(phase('Shooting')).toBeChecked();
    });
  });

  /** Intercessor Squad ×5 (bolt rifles), led by a Captain. */
  const LIST: MathhammerList = {
    army: 'Space Marines (Astartes)',
    datasheets: [INTERCESSORS, CAPTAIN],
    units: [
      {
        label: 'Captain',
        name: 'Captain',
        datasheetId: CAPTAIN.id,
        attachedTo: 1,
        unread: [],
        groups: [{ modelId: 'm-cap', models: 1, weapons: [{ weaponId: 'wi-mc', count: 1 }] }],
      },
      {
        label: 'Intercessor Squad ×5',
        name: 'Intercessor Squad',
        datasheetId: INTERCESSORS.id,
        attachedTo: null,
        unread: [],
        groups: [
          { modelId: 'm-sgt', models: 1, weapons: [{ weaponId: 'wi-br', count: 1 }] },
          { modelId: 'm-int', models: 4, weapons: [{ weaponId: 'wi-br', count: 4 }] },
        ],
      },
    ],
  };
  const listRoutes = {
    'GET /api/mathhammer/factions': {
      factions: [{ faction: 'Space Marines (Astartes)', units: 2 }],
    },
    'POST /api/mathhammer/list': LIST,
  };
  const pasteAndUse = async (side: 'Attacker' | 'Defender') => {
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: `${side} source` })).getByRole('radio', {
        name: 'Army list',
      }),
    );
    fireEvent.change(screen.getByRole('textbox', { name: `${side} list` }), {
      target: { value: 'list' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read list' }));
    await choose(`${side} list unit`, 'Intercessor Squad ×5 + Captain');
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
  };

  it('fills the attacker from a pasted list unit, its attached character’s weapons included', async () => {
    stubFetchRoutes(listRoutes);
    renderWithProviders(<MathhammerPage />);
    await pasteAndUse('Attacker');
    expect(
      await screen.findByText('From datasheet: Intercessor Squad + Captain'),
    ).toBeInTheDocument();
    expect(weapon().getByLabelText('Weapon')).toHaveValue('Bolt rifle');
    expect(weapon().getByLabelText('Weapons')).toHaveValue('5');
    // The Captain's melee weapon sits out while shooting: shown on request.
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    const captain = within(screen.getByRole('group', { name: 'Weapon 2' }));
    expect(captain.getByLabelText('Weapon')).toHaveValue('Captain: Master-crafted power weapon');
  });

  it('fills the defender from a pasted list unit, the character as its own row', async () => {
    stubFetchRoutes(listRoutes);
    renderWithProviders(<MathhammerPage />);
    goTo('Defender');
    await pasteAndUse('Defender');
    expect(
      await screen.findByText('From datasheet: Intercessor Squad + Captain'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Models 1' })).getByLabelText('How many'),
    ).toHaveValue('5');
    expect(
      within(screen.getByRole('group', { name: 'Models 2' })).getByLabelText('Character'),
    ).toBeChecked();
  });

  it('remembers the unit, its list, edits and settings on the next visit', async () => {
    stubFetchRoutes(listRoutes);
    const visit = renderWithProviders(<MathhammerPage />);
    await pasteAndUse('Attacker');
    await screen.findByText('From datasheet: Intercessor Squad + Captain');
    fireEvent.change(weapon().getByLabelText('Weapons'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /^Plunging fire/ }));
    goTo('Defender');
    fireEvent.change(screen.getByLabelText('T'), { target: { value: '9' } });
    visit.unmount();

    renderWithProviders(<MathhammerPage />);
    expect(screen.getByText('From datasheet: Intercessor Squad + Captain')).toBeInTheDocument();
    expect(weapon().getByLabelText('Weapons')).toHaveValue('9');
    expect(screen.getByRole('checkbox', { name: /^Plunging fire/ })).toBeChecked();
    expect(await screen.findByRole('combobox', { name: 'Attacker list unit' })).toHaveValue(
      'Intercessor Squad ×5 + Captain',
    );
    goTo('Defender');
    expect(screen.getByLabelText('T')).toHaveValue('9');
  });

  it('starts over on request, which can be undone, and keeps the pasted list', async () => {
    stubFetchRoutes(listRoutes);
    const visit = renderWithProviders(<MathhammerPage />);
    expect(screen.getByRole('button', { name: 'Start over' })).toBeDisabled();
    await pasteAndUse('Attacker');
    await screen.findByText('From datasheet: Intercessor Squad + Captain');
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.queryByText(/^From datasheet/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo start over' }));
    expect(screen.getByText('From datasheet: Intercessor Squad + Captain')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    visit.unmount();

    renderWithProviders(<MathhammerPage />);
    expect(screen.queryByText(/^From datasheet/)).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Attacker list' })).toHaveValue('list');
    expect(await screen.findByRole('combobox', { name: 'Attacker list unit' })).toHaveValue('');
  });

  it('says when the unit data hasn’t been read', async () => {
    stubFetchRoutes({
      'GET /api/mathhammer/factions': () =>
        Response.json(
          {
            error: {
              code: 'NOT_FOUND',
              message: 'The unit data from 39k.pro hasn’t been read yet: refresh it in Settings',
            },
          },
          { status: 404 },
        ),
    });
    renderWithProviders(<MathhammerPage />);
    expect((await screen.findAllByText(/refresh it in Settings/)).length).toBeGreaterThan(0);
  });
});

describe('MathhammerPage steps', () => {
  it('starts on the attacker, one step at a time', () => {
    renderWithProviders(<MathhammerPage />);
    expect(screen.getByRole('tab', { name: /Attacker/, selected: true })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Weapon 1' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Models 1' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Full result' })).toBeNull();
  });

  it('walks attacker, defender, result with Next and back again', () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.click(screen.getByRole('button', { name: /Next: Defender/ }));
    expect(screen.getByRole('group', { name: 'Models 1' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Weapon 1' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Next: Result/ }));
    expect(screen.getByRole('region', { name: 'Full result' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back: Defender/ }));
    expect(screen.getByRole('group', { name: 'Models 1' })).toBeInTheDocument();
  });

  it('jumps to a step from its tab', () => {
    renderWithProviders(<MathhammerPage />);
    fireEvent.click(screen.getByRole('tab', { name: /Result/ }));
    expect(screen.getByRole('region', { name: 'Full result' })).toBeInTheDocument();
  });

  it('keeps the result summary on the other steps, opening the result from it', () => {
    renderWithProviders(<MathhammerPage />);
    expect(screen.getByRole('region', { name: 'Result summary' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Full result' }));
    expect(screen.getByRole('region', { name: 'Full result' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Result summary' })).toBeNull();
  });

  it('heads the page with its title alone', () => {
    renderWithProviders(<MathhammerPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Mathhammer' })).toBeInTheDocument();
    expect(screen.queryByText(/Exact chances/)).toBeNull();
  });

  it('shows no stray code comments as text', () => {
    renderWithProviders(<MathhammerPage />);
    expect(screen.queryByText(/^\s*\/\//)).toBeNull();
  });

  it('labels the attacker’s top choices in the order they’re made', () => {
    renderWithProviders(<MathhammerPage />);
    const labels = ['Phase', 'Attacking units', 'Fill Unit 1 from'].map((text) =>
      screen.getByText(text),
    );
    for (const [before, after] of labels.slice(0, -1).map((l, i) => [l, labels[i + 1]] as const)) {
      expect(after && before.compareDocumentPosition(after)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
    expect(screen.getByRole('radio', { name: 'Datasheet' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Army list' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add attacking unit' })).toHaveTextContent(
      'Add unit',
    );
  });

  it('has no other layout to switch to', () => {
    renderWithProviders(<MathhammerPage />);
    expect(screen.queryByRole('radio', { name: 'Side by side' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Steps' })).toBeNull();
  });
});
