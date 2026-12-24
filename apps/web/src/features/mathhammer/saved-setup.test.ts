import { afterEach, describe, expect, it } from 'vitest';
import { attackerFrom, defenderFrom } from './datasheet-form';
import { addUnit, attackingUnits, defaultForm, newWeapon } from './form-state';
import { forgetSetup, readSetup, saveSetup } from './saved-setup';
import { CAPTAIN, INTERCESSORS } from './unit-fixtures';

const KEY = 'mathhammer:setup';

describe('the remembered setup', () => {
  afterEach(() => {
    localStorage.clear();
  });

  const picked = () => {
    const form = defaultForm();
    return addUnit({
      ...form,
      ...attackerFrom(INTERCESSORS, 0, [CAPTAIN]),
      defender: defenderFrom(INTERCESSORS, 0, [CAPTAIN], form.defender),
      flatMortals: 'D3',
      cpReroll: true,
    });
  };

  it('comes back as it was, with every unit and switch', () => {
    const form = picked();
    saveSetup(form);
    expect(readSetup()).toEqual(form);
  });

  it('comes back without the leader abilities an earlier version kept', () => {
    const form = picked();
    const attachmentAbilities = [
      { character: 'Captain', name: 'Rites', text: 'While…', effect: null },
    ];
    localStorage.setItem(
      KEY,
      JSON.stringify({
        ...form,
        attachmentAbilities,
        defender: { ...form.defender, attachmentAbilities, attachmentHitModifier: -1 },
      }),
    );
    expect(readSetup()).toEqual(form);
  });

  it('is null when nothing was kept, it was forgotten, or it doesn’t fit', () => {
    expect(readSetup()).toBeNull();
    saveSetup(picked());
    forgetSetup();
    expect(readSetup()).toBeNull();
    localStorage.setItem(KEY, '{broken');
    expect(readSetup()).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ ...defaultForm(), weapons: [{ name: 'Old' }] }));
    expect(readSetup()).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ ...defaultForm(), active: 3 }));
    expect(readSetup()).toBeNull();
  });

  it('keeps new rows’ keys apart from the ones that came back', () => {
    const ahead = Number(newWeapon().key.slice('row-'.length)) + 2;
    const form = defaultForm();
    saveSetup({ ...form, weapons: [{ ...newWeapon(), key: `row-${String(ahead + 5)}` }] });
    const back = readSetup();
    if (back === null) throw new Error('Expected a setup');
    const keys = attackingUnits(back).flatMap((u) => u.weapons.map((w) => w.key));
    for (let i = 0; i < 10; i += 1) expect(keys).not.toContain(newWeapon().key);
  });
});
