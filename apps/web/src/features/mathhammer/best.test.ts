import type { UnitProfile } from '@bcp/shared';
import { describe, expect, it } from 'vitest';
import { bestPhase, calculateForm } from './best';
import {
  NO_SITUATION,
  defaultForm,
  newGroup,
  newWeapon,
  toCalculation,
  type MathhammerForm,
} from './form-state';

const profile = (p: Partial<UnitProfile> & Pick<UnitProfile, 'name'>): UnitProfile => ({
  melee: false,
  range: '24"',
  attacks: '1',
  skill: 3,
  strength: 4,
  ap: 0,
  damage: '1',
  keywords: [],
  ...p,
});

/** A weapon with a many-shot and a single big-shot profile, set to Best, into `groups`. */
function setup(models: number, wounds: number, save: number): MathhammerForm {
  const form = defaultForm();
  return {
    ...form,
    weapons: [
      {
        ...newWeapon(),
        name: 'Gun',
        profile: 'best',
        profiles: [
          profile({ name: 'Rapid', attacks: '3' }),
          profile({ name: 'Heavy shot', strength: 8, ap: -3, damage: '3' }),
        ],
      },
    ],
    defender: { ...form.defender, keywords: '', groups: [{ ...newGroup(), models, wounds, save }] },
  };
}

describe('calculateForm', () => {
  it('picks the profile that slays most against this target', () => {
    const weak = setup(10, 1, 7);
    const strong = setup(1, 3, 2);
    const weakResult = calculateForm(weak);
    const strongResult = calculateForm(strong);
    const key = weak.weapons[0]?.key ?? '';
    expect('best' in weakResult && weakResult.best[key]).toBe('Rapid');
    expect('best' in strongResult && strongResult.best[strong.weapons[0]?.key ?? '']).toBe(
      'Heavy shot',
    );
  });

  it('names the only profile a Best weapon can use in this phase', () => {
    const form = setup(10, 1, 7);
    const spear = {
      ...newWeapon(),
      profile: 'best' as const,
      profiles: [profile({ name: 'Thrown' }), profile({ name: 'Thrust', melee: true })],
    };
    const result = calculateForm({ ...form, phase: 'fighting', weapons: [spear] });
    expect('best' in result && result.best[spear.key]).toBe('Thrust');
  });
});

describe('bestPhase', () => {
  const gun = { ...newWeapon(), name: 'Pistol', models: 1, attacks: '1', ap: 0 };
  const blade = { ...newWeapon(), name: 'Blade', melee: true, models: 1, attacks: '6', ap: -2 };

  it('fights when the unit’s melee does more than its guns', () => {
    expect(bestPhase({ ...defaultForm(), weapons: [gun, blade] })).toBe('fighting');
  });

  it('shoots when the guns do more', () => {
    const volley = { ...gun, models: 10, attacks: '4' };
    expect(bestPhase({ ...defaultForm(), phase: 'fighting', weapons: [volley, blade] })).toBe(
      'shooting',
    );
  });

  it('keeps shooting when melee does just as much', () => {
    const twin = { ...gun, models: 1, attacks: '6', ap: -2 };
    // Out of cover, which would hold back only the gun.
    const form = { ...defaultForm(), situation: NO_SITUATION };
    expect(bestPhase({ ...form, weapons: [twin, { ...twin, melee: true }] })).toBe('shooting');
  });

  it('fights with a unit that has only melee weapons, even when it can’t hurt the target', () => {
    const feeble = { ...blade, strength: 1, skill: 6, damage: '1' };
    expect(bestPhase({ ...defaultForm(), weapons: [feeble] })).toBe('fighting');
  });
});

describe('toCalculation with datasheet weapons', () => {
  it('reads the weapon’s ability names against the target', () => {
    const form = defaultForm();
    const gun = {
      ...newWeapon(),
      keywordNames: ['LETHAL HITS: non-MONSTER/VEHICLE'],
      profiles: [profile({ name: 'Gun' })],
    };
    const infantry = toCalculation({ ...form, weapons: [gun] });
    const tank = toCalculation({
      ...form,
      weapons: [gun],
      defender: { ...form.defender, keywords: 'VEHICLE' },
    });
    expect('calculation' in infantry && infantry.calculation.weapons[0]?.mods.lethalHits).toBe(
      true,
    );
    expect('calculation' in tank && tank.calculation.weapons[0]?.mods.lethalHits).toBe(false);
  });

  it('uses a weapon’s own switches instead of the unit’s', () => {
    const form = defaultForm();
    const own = { ...newWeapon(), own: { ...form.unit, hitModifier: 1 } };
    const read = toCalculation({ ...form, weapons: [own, newWeapon()] });
    if (!('calculation' in read)) throw new Error(read.error);
    expect(read.calculation.weapons.map((w) => w.mods.hitModifier)).toEqual([1, 0]);
  });
});
