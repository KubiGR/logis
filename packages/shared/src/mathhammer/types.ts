import type { Reroll } from './rolls';

/** Some invulnerable saves only work against ranged attacks (or melee ones). */
export type InvulnAgainst = 'all' | 'ranged' | 'melee';

/** One kind of model in the target: a CHARACTER is always its own group of one. */
export interface DefenderGroup {
  name: string;
  models: number;
  toughness: number;
  /** 3 for 3+. */
  save: number;
  invuln: number | null;
  /** The attacks the invulnerable save works against. */
  invulnAgainst: InvulnAgainst;
  wounds: number;
  fnp: number | null;
  /** Feel No Pain against psychic attacks only (Psychic Hood); the better of the two counts. */
  fnpPsychic: number | null;
  /** Feel No Pain against mortal wounds, including Devastating Wounds. */
  fnpMortal?: number | null;
  character: boolean;
}

export interface Defender {
  groups: DefenderGroup[];
  /** Upper-case keywords of the unit, for Anti-X. */
  keywords: string[];
  /** An attached unit: Toughness is the bodyguard's (non-CHARACTER groups'). */
  attached: boolean;
  /** Stealth: benefit of cover against ranged attacks. */
  stealth: boolean;
  hitModifier: number;
  woundModifier: number;
  /** -1 to wound for attacks whose Strength is greater than the Toughness; missing: no. */
  woundPenaltyIfStronger?: boolean;
  /** Subtract this from each attack's Damage (min 1). */
  damageReduction: number;
  halveDamage: boolean;
  /** The save roll ignores modifiers that worsen it (other than AP). */
  savePenaltiesIgnored: boolean;
}

/** A weapon's switches after the unit's, the keywords' and the weapon's own are combined. */
export interface WeaponMods {
  hitReroll: Reroll;
  hitRerollOneDie: boolean;
  hitModifier: number;
  hitIgnorePenalties: boolean;
  /** Unmodified hit rolls of this or more are critical (6 normally). */
  critHitOn: number;
  sustainedHits: string | null;
  lethalHits: boolean;
  torrent: boolean;
  ignoresCover: boolean;
  woundReroll: Reroll;
  woundRerollOneDie: boolean;
  woundModifier: number;
  woundIgnorePenalties: boolean;
  critWoundOn: number;
  /** A critical wound improves AP by this. */
  critAp: number;
  /** A critical wound adds this to Damage. */
  critDamage: number;
  devastatingWounds: boolean;
  /** Improve AP by this (e.g. 1: AP -1 becomes -2). */
  /** Added to each model's Attacks (never below 1). */
  attacksModifier: number;
  /** BS/WS made better by this (3+ → 2+ for 1; negative makes it worse), between 2+ and 6+. */
  skillModifier: number;
  /** Added to Strength (never below 1). */
  strengthModifier: number;
  apImprove: number;
  /** Worsen the target's save rolls by this. */
  saveModifier: number;
  /** Re-roll damage rolls below the dice's average. */
  damageReroll: boolean;
  damageRerollOneDie: boolean;
  damageModifier: number;
  ignoreDamageReduction: boolean;
}

export interface Weapon {
  name: string;
  /** Models making attacks with it; each rolls its own A. */
  models: number;
  melee: boolean;
  attacks: string;
  /** BS/WS (3 for 3+); null when it has none (Torrent). */
  skill: number | null;
  strength: number;
  /** As written: 0, -1, -2… */
  ap: number;
  damage: string;
  heavy: boolean;
  lance: boolean;
  precision: boolean;
  indirectFire: boolean;
  /** Psychic: its attacks are psychic attacks and ignore modifiers that worsen BS/WS or the hit roll. */
  psychic: boolean;
  anti: { keyword: string; value: number }[];
  rapidFire: string | null;
  blast: number | null;
  cleave: number | null;
  melta: number | null;
  mods: WeaponMods;
}

export interface Situation {
  movedOver3: boolean;
  halfRange: boolean;
  charged: boolean;
  plungingFire: boolean;
  snapShooting: boolean;
  indirectShooting: boolean;
  /** Indirect: the unit stayed still and a friendly unit sees the target (fails on 1-3, not 1-5). */
  indirectStationaryVisible: boolean;
  attackerDamaged: boolean;
  cover: boolean;
  armourOfContempt: boolean;
}

/**
 * One die re-rolled with the Command Re-roll stratagem (1 CP), on one weapon (its index): a failed
 * hit or wound, the lowest attacks die when below average, or the first damage roll that should
 * take more wounds off its model when re-rolled.
 */
export interface CommandReroll {
  weapon: number;
  roll: 'attacks' | 'hit' | 'wound' | 'damage';
}

/**
 * The defender's Command Re-roll: against one weapon (its index), the lowest save roll that fails is
 * rolled again.
 */
export interface DefenderReroll {
  weapon: number;
  roll: 'save';
}

export interface Calculation {
  weapons: Weapon[];
  defender: Defender;
  situation: Situation;
  /** Mortal wounds after all weapons (e.g. "D3"); null for none. */
  flatMortals: string | null;
  /** The attacker's CP re-roll, on top of any re-rolls the weapons have. */
  commandReroll?: CommandReroll | null;
  defenderCommandReroll?: DefenderReroll | null;
}

/** One weapon's average step by step (after the weapons before it), or the flat mortal wounds. */
export interface WeaponStep {
  name: string;
  attacks: number;
  /** Hits, Sustained Hits' extra hits and Lethal Hits included. */
  hits: number;
  critHits: number;
  sustainedHits: number;
  lethalHits: number;
  /** Wounds, Lethal Hits' automatic ones included. */
  wounds: number;
  critWounds: number;
  /** Critical wounds that became mortal wounds (Devastating Wounds). */
  devastating: number;
  /** Wounds that failed their save (mortal wounds aside). */
  unsaved: number;
  /** False when the target's models save differently: counted with the first allocated. */
  unsavedExact: boolean;
  /** Wounds the target lost (after damage reduction, Feel No Pain and overkill). */
  damage: number;
  wasted: number;
  slain: number;
  /**
   * How much this weapon moves the median models slain: whole numbers that add up to the result's
   * median. (Can be 0 while the average rises a little.)
   */
  slainMedian: number;
}

export interface CalculationResult {
  /** P(models slain = n). */
  modelsSlain: number[];
  /** P(wounds lost = n). */
  woundsDealt: number[];
  wipe: number;
  /** Chance at least one CHARACTER dies; null when the target has none. */
  leaderSlain: number | null;
  averages: { modelsSlain: number; woundsDealt: number; wasted: number };
  /** For each weapon, the defender's group order used (group indices, first allocated first). */
  orders: number[][];
  /** Each weapon's averages step by step, in firing order. */
  breakdown: WeaponStep[];
}

export const DEFAULT_MODS: WeaponMods = {
  hitReroll: 'none',
  hitRerollOneDie: false,
  hitModifier: 0,
  hitIgnorePenalties: false,
  critHitOn: 6,
  sustainedHits: null,
  lethalHits: false,
  torrent: false,
  ignoresCover: false,
  woundReroll: 'none',
  woundRerollOneDie: false,
  woundModifier: 0,
  woundIgnorePenalties: false,
  critWoundOn: 6,
  critAp: 0,
  critDamage: 0,
  devastatingWounds: false,
  attacksModifier: 0,
  skillModifier: 0,
  strengthModifier: 0,
  apImprove: 0,
  saveModifier: 0,
  damageReroll: false,
  damageRerollOneDie: false,
  damageModifier: 0,
  ignoreDamageReduction: false,
};
