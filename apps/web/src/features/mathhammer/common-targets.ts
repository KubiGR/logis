import { newGroup, type DefenderForm, type GroupRow } from './form-state';

/** A typical target of its kind, to compare a unit's damage without choosing a defender. */
export interface CommonTarget {
  id: string;
  name: string;
  /** The datasheet its values are from. */
  example: string;
  models: number;
  /** Of all its models together. */
  wounds: number;
  defender: DefenderForm;
}

type Stats = Pick<GroupRow, 'models' | 'toughness' | 'save' | 'wounds'> &
  Partial<Pick<GroupRow, 'invuln' | 'invulnAgainst' | 'fnp'>>;

function target(
  name: string,
  example: string,
  stats: Stats,
  /** Those that weapons' Anti and other conditions look at, without any one army's. */
  keywords: string,
  switches: Partial<Pick<DefenderForm, 'damageReduction'>> = {},
): CommonTarget {
  const id = `common-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return {
    id,
    name,
    example,
    models: stats.models,
    wounds: stats.models * stats.wounds,
    defender: {
      source: name,
      groups: [{ ...newGroup(), ...stats, key: id, name: example }],
      keywords,
      attached: false,
      stealth: false,
      hitModifier: 0,
      woundModifier: 0,
      damageReduction: 0,
      halveDamage: false,
      damageNote: null,
      savePenaltiesIgnored: false,
      original: null,
      ...switches,
    },
  };
}

/**
 * The usual yardsticks, lightest first: each at its datasheet's smallest size, with the values
 * 39k.pro had on 2026-12-29 (11th edition).
 */
export const COMMON_TARGETS: readonly CommonTarget[] = [
  target(
    'Guardsmen',
    'Cadian Shock Troops',
    { models: 10, toughness: 3, save: 5, wounds: 1 },
    'INFANTRY',
  ),
  target('MEQ', 'Intercessors', { models: 5, toughness: 5, save: 3, wounds: 2 }, 'INFANTRY'),
  target('Gravis', 'Aggressors', { models: 3, toughness: 6, save: 3, wounds: 3 }, 'INFANTRY'),
  target(
    'TEQ',
    'Terminators',
    { models: 5, toughness: 6, save: 2, invuln: 4, wounds: 3 },
    'INFANTRY, TERMINATOR',
  ),
  target(
    'Rhino',
    'Rhino',
    { models: 1, toughness: 9, save: 3, wounds: 10 },
    'VEHICLE, TRANSPORT, DEDICATED TRANSPORT',
  ),
  target(
    'Dreadnought',
    'Redemptor Dreadnought',
    { models: 1, toughness: 10, save: 2, wounds: 12 },
    'VEHICLE, WALKER, DREADNOUGHT',
  ),
  target(
    'Land Raider',
    'Land Raider',
    { models: 1, toughness: 12, save: 2, wounds: 16 },
    'VEHICLE, TRANSPORT',
  ),
  target(
    'Greater daemon',
    'Bloodthirster',
    { models: 1, toughness: 11, save: 3, invuln: 4, wounds: 18 },
    'MONSTER, CHARACTER, DAEMON, CHAOS, FLY',
  ),
  target(
    'C’tan',
    'C’tan Shard',
    { models: 1, toughness: 11, save: 3, invuln: 4, wounds: 16, fnp: 5 },
    'MONSTER, CHARACTER, EPIC HERO, FLY',
    { damageReduction: 1 },
  ),
  target(
    'Knight',
    'Knight Paladin',
    { models: 1, toughness: 11, save: 3, invuln: 5, invulnAgainst: 'ranged', wounds: 26 },
    'VEHICLE, WALKER, TITANIC, TOWERING, CHARACTER',
  ),
];
