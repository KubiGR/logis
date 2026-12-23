import { describe, expect, it } from 'vitest';
import { commandRerollOptions } from './command-reroll';
import { calculate } from './engine';
import { SITUATION, calc, crowd, defender, group, weapon } from './test-helpers';
import type { Calculation, CommandReroll } from './types';

const torrent = { skill: null, mods: { torrent: true } };
const slain = (setup: Partial<Calculation>, commandReroll: CommandReroll) =>
  calculate(calc({ defender: crowd, ...setup, commandReroll })).averages.modelsSlain;

describe('CP re-roll', () => {
  it('re-rolls one failed hit or wound', () => {
    const weapons = [weapon()];
    // Hits on 3+, wounds on 4+.
    expect(slain({ weapons }, { weapon: 0, roll: 'hit' })).toBeCloseTo((8 / 9) * (1 / 2));
    expect(slain({ weapons }, { weapon: 0, roll: 'wound' })).toBeCloseTo((2 / 3) * (3 / 4));
  });

  it('adds to the unit’s own one-die re-roll, never re-rolling the same die twice', () => {
    const own = (attacks: string) =>
      weapon({ ...torrent, attacks, mods: { torrent: true, woundRerollOneDie: true } });
    expect(slain({ weapons: [own('1')] }, { weapon: 0, roll: 'wound' })).toBeCloseTo(3 / 4);
    // Two dice: 1 wound, + half of P(a fail) = 3/4, + half of P(both fail) = 1/4.
    expect(slain({ weapons: [own('2')] }, { weapon: 0, roll: 'wound' })).toBeCloseTo(1.5);
  });

  it('is used by the chosen weapon only', () => {
    const r = calculate(
      calc({
        defender: crowd,
        weapons: [weapon(torrent), weapon(torrent)],
        commandReroll: { weapon: 1, roll: 'wound' },
      }),
    );
    expect(r.breakdown.map((s) => s.slain)).toEqual([
      expect.closeTo(1 / 2) as number,
      expect.closeTo(3 / 4) as number,
    ]);
  });

  it('re-rolls the lowest attacks die when it is below average', () => {
    const one = weapon({ ...torrent, attacks: 'D6' });
    // 1-3 become 3.5 on average; 4, 5 and 6 stay.
    expect(slain({ weapons: [one] }, { weapon: 0, roll: 'attacks' })).toBeCloseTo(4.25 / 2);
    let total = 0;
    for (let a = 1; a <= 6; a += 1)
      for (let b = 1; b <= 6; b += 1)
        total += Math.max(a, b) + (Math.min(a, b) < 3.5 ? 3.5 : Math.min(a, b));
    for (const two of [
      { ...one, models: 2 },
      { ...one, attacks: '2D6' },
    ])
      expect(slain({ weapons: [two] }, { weapon: 0, roll: 'attacks' })).toBeCloseTo(total / 36 / 2);
  });

  it('re-rolls damage only when that should take more wounds off the model', () => {
    const wounds = (w: number) =>
      calculate(
        calc({
          weapons: [weapon({ ...torrent, damage: 'D6' })],
          defender: defender({ groups: [group({ models: 1, save: 7, wounds: w })] }),
          commandReroll: { weapon: 0, roll: 'damage' },
        }),
      ).averages.woundsDealt;
    expect(wounds(12)).toBeCloseTo(4.25 / 2);
    // Three wounds left: 3 already kills, so only 1 and 2 are re-rolled (into 2.5 on average).
    expect(wounds(3)).toBeCloseTo((2.5 / 3 + 2) / 2);
  });

  it('offers only the rolls a weapon makes and may still re-roll', () => {
    const rolls = (setup: Partial<Calculation>) =>
      commandRerollOptions(calc(setup)).map((o) => `${String(o.weapon)} ${o.roll}`);
    expect(
      rolls({
        weapons: [
          weapon({ attacks: 'D6', damage: 'D3' }),
          weapon({ models: 0 }),
          weapon(torrent),
          weapon({ mods: { hitReroll: 'failures', woundReroll: 'fish' } }),
        ],
      }),
    ).toEqual(['0 attacks', '0 hit', '0 wound', '0 damage', '2 wound']);
    expect(rolls({ situation: { ...SITUATION, snapShooting: true } })).toEqual(['0 wound']);
  });
});
