import {
  buildWeapon,
  DEFAULT_MODS,
  parseAnti,
  parseDice,
  readKeywords,
  type Calculation,
  type InvulnAgainst,
  type Situation,
  type UnitProfile,
  type WeaponKeywords,
  type WeaponMods,
  isConditional,
  keywordFields,
} from '@bcp/shared';

/** The attacks an invulnerable save can work against, as the picker names them. */
export const INVULN_AGAINST: { value: InvulnAgainst; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'ranged', label: 'Ranged' },
  { value: 'melee', label: 'Melee' },
];

/** One weapon as typed: its profile and its keywords. */
export interface WeaponRow {
  key: string;
  name: string;
  models: number;
  melee: boolean;
  attacks: string;
  /** BS/WS (3 for 3+); null for weapons without one (Torrent). */
  skill: number | null;
  strength: number;
  ap: number;
  damage: string;
  torrent: boolean;
  lethalHits: boolean;
  /** Sustained Hits X ("" = none). */
  sustainedHits: string;
  devastatingWounds: boolean;
  twinLinked: boolean;
  heavy: boolean;
  lance: boolean;
  ignoresCover: boolean;
  precision: boolean;
  indirectFire: boolean;
  psychic: boolean;
  /** Rapid Fire X ("" = none). */
  rapidFire: string;
  blast: number | null;
  cleave: number | null;
  melta: number | null;
  /** "INFANTRY 4+, VEHICLE 3+" ("" = none). */
  anti: string;
  /** A datasheet weapon's profiles (empty when typed by hand). */
  profiles: UnitProfile[];
  /** The profile used: its index, or 'best' (the one that slays most against the target). */
  profile: number | 'best';
  /** The chosen profile's ability names from the datasheet, read against the target. */
  keywordNames: string[];
  /** The weapon's own switches instead of the unit's; null to use the unit's. */
  own: WeaponMods | null;
  /** The unit (or attached character) carrying it; "" when typed by hand. */
  owner: string;
  /** What the datasheet (or the starting setup) filled in; null for a row added by hand. */
  original: WeaponOriginal | null;
  /** A wargear option the datasheet offers instead of its default: 0 models until chosen. */
  option: boolean;
  /** Turned off: it keeps its values but doesn't attack. */
  off: boolean;
}

/** One kind of model in the target. */
export interface GroupRow {
  key: string;
  name: string;
  models: number;
  toughness: number;
  save: number;
  invuln: number | null;
  invulnAgainst: InvulnAgainst;
  wounds: number;
  fnp: number | null;
  /** Feel No Pain against psychic attacks only. */
  fnpPsychic: number | null;
  /** Feel No Pain against mortal wounds. */
  fnpMortal: number | null;
  character: boolean;
  /** What the datasheet (or the starting setup) filled in; null for a row added by hand. */
  original: GroupOriginal | null;
}

export interface DefenderForm {
  /** The datasheet it was filled from, for the "from datasheet" line; null when typed. */
  source: string | null;
  groups: GroupRow[];
  /** Comma-separated, for Anti-X. */
  keywords: string;
  attached: boolean;
  stealth: boolean;
  hitModifier: number;
  woundModifier: number;
  /** -1 to be wounded by attacks stronger than its Toughness. */
  woundPenaltyIfStronger: boolean;
  damageReduction: number;
  halveDamage: boolean;
  /** Where a picked datasheet's damage reduction came from (shown, never calculated). */
  damageNote: string | null;
  savePenaltiesIgnored: boolean;
  /** The switches the datasheet (or the starting setup) filled in. */
  original: DefenderOriginal | null;
}

/** What protects every common target, on top of its own rules; kept apart from the defender's. */
export interface CommonSwitches extends Pick<
  DefenderForm,
  | 'stealth'
  | 'hitModifier'
  | 'woundModifier'
  | 'woundPenaltyIfStronger'
  | 'halveDamage'
  | 'savePenaltiesIgnored'
  | 'damageReduction'
> {
  /** Added to each target's Toughness. */
  toughness: number;
  invuln: number | null;
  fnp: number | null;
  fnpPsychic: number | null;
  fnpMortal: number | null;
}

export const NO_COMMON_SWITCHES: CommonSwitches = {
  stealth: false,
  hitModifier: 0,
  woundModifier: 0,
  woundPenaltyIfStronger: false,
  halveDamage: false,
  savePenaltiesIgnored: false,
  damageReduction: 0,
  toughness: 0,
  invuln: null,
  fnp: null,
  fnpPsychic: null,
  fnpMortal: null,
};

/** One attacking unit: its weapons and its switches. */
export interface AttackingUnit {
  key: string;
  /** The datasheet it was filled from; null when typed. */
  source: string | null;
  weapons: WeaponRow[];
  unit: WeaponMods;
}

export interface MathhammerForm {
  /** The attacking unit being edited, whose source, weapons and switches are below. */
  unitKey: string;
  /** The other attacking units, in the order they attack, around the one being edited. */
  others: AttackingUnit[];
  /** Where the unit being edited attacks among all of them (0 = first). */
  active: number;
  /** The datasheet the attacker was filled from; null when typed. */
  source: string | null;
  /** Shooting counts ranged weapons, Fighting melee ones. */
  phase: 'shooting' | 'fighting';
  weapons: WeaponRow[];
  /** The attacking unit's switches, for all its weapons. */
  unit: WeaponMods;
  /** What it attacks: the common targets until a defender is chosen or typed, then that one. */
  against: 'common' | 'defender';
  commonSwitches: CommonSwitches;
  /** The one defender; kept while facing the common targets, to go back to. */
  defender: DefenderForm;
  situation: Situation;
  /** Mortal wounds after all weapons ("" = none). */
  flatMortals: string;
  /** Count one CP re-roll by the attacker, the defender or both, where it helps them most. */
  cpReroll: boolean;
  defenderCpReroll: boolean;
}

export const NO_SITUATION: Situation = {
  movedOver3: false,
  halfRange: false,
  charged: false,
  plungingFire: false,
  snapShooting: false,
  indirectShooting: false,
  indirectStationaryVisible: false,
  attackerDamaged: false,
  cover: false,
  armourOfContempt: false,
};

export const DEFAULT_SITUATION: Situation = {
  ...NO_SITUATION,
  charged: true,
  halfRange: true,
  cover: true,
};

let counter = 0;
const nextKey = () => {
  counter += 1;
  return `row-${String(counter)}`;
};

/** Starts new keys after the ones in a form that came back from an earlier visit. */
export function claimKeys(form: MathhammerForm): void {
  const rows = [
    form.unitKey,
    ...form.defender.groups.map((g) => g.key),
    ...attackingUnits(form).flatMap((u) => [u.key, ...u.weapons.map((w) => w.key)]),
  ];
  for (const key of rows) {
    const used = Number(/^row-(\d+)$/.exec(key)?.[1] ?? 0);
    counter = Math.max(counter, used);
  }
}

export const newWeapon = (): WeaponRow => ({
  key: nextKey(),
  name: 'Weapon',
  models: 1,
  melee: false,
  attacks: '1',
  skill: 3,
  strength: 4,
  ap: 0,
  damage: '1',
  torrent: false,
  lethalHits: false,
  sustainedHits: '',
  devastatingWounds: false,
  twinLinked: false,
  heavy: false,
  lance: false,
  ignoresCover: false,
  precision: false,
  indirectFire: false,
  psychic: false,
  rapidFire: '',
  blast: null,
  cleave: null,
  melta: null,
  anti: '',
  profiles: [],
  profile: 0,
  keywordNames: [],
  own: null,
  owner: '',
  original: null,
  option: false,
  off: false,
});

export const newGroup = (): GroupRow => ({
  key: nextKey(),
  name: 'Models',
  models: 5,
  toughness: 4,
  save: 3,
  invuln: null,
  invulnAgainst: 'all',
  wounds: 1,
  fnp: null,
  fnpPsychic: null,
  fnpMortal: null,
  character: false,
  original: null,
});

/** The weapon fields a datasheet fills in, compared to show what was changed. */
const WEAPON_FIELDS = [
  'name',
  'models',
  'melee',
  'attacks',
  'skill',
  'strength',
  'ap',
  'damage',
  'profile',
  'torrent',
  'lethalHits',
  'sustainedHits',
  'devastatingWounds',
  'twinLinked',
  'heavy',
  'lance',
  'ignoresCover',
  'precision',
  'indirectFire',
  'psychic',
  'rapidFire',
  'blast',
  'cleave',
  'melta',
  'anti',
] as const;
export type WeaponField = (typeof WEAPON_FIELDS)[number];
export type WeaponOriginal = Pick<WeaponRow, WeaponField>;

const GROUP_FIELDS = [
  'name',
  'models',
  'toughness',
  'save',
  'invuln',
  'invulnAgainst',
  'wounds',
  'fnp',
  'fnpPsychic',
  'fnpMortal',
  'character',
] as const;
export type GroupField = (typeof GROUP_FIELDS)[number];
export type GroupOriginal = Pick<GroupRow, GroupField>;

const DEFENDER_FIELDS = [
  'keywords',
  'attached',
  'stealth',
  'damageReduction',
  'halveDamage',
] as const;
export type DefenderField = (typeof DEFENDER_FIELDS)[number];
export type DefenderOriginal = Pick<DefenderForm, DefenderField>;

const pick = <T, K extends keyof T>(from: T, keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, from[k]])) as Pick<T, K>;

/** The row, remembering its values as the ones to compare against. */
export const withOriginal = (row: WeaponRow): WeaponRow => ({
  ...row,
  original: pick(row, WEAPON_FIELDS),
});
export const withGroupOriginal = (row: GroupRow): GroupRow => ({
  ...row,
  original: pick(row, GROUP_FIELDS),
});
export const withDefenderOriginal = (defender: DefenderForm): DefenderForm => ({
  ...defender,
  original: pick(defender, DEFENDER_FIELDS),
});

const differs = <T, K extends keyof T>(row: T, original: Pick<T, K> | null, keys: readonly K[]) =>
  original === null ? [] : keys.filter((k) => row[k] !== original[k]);

/** The fields a profile gives. A Best row's own values for these aren't used, whatever they are. */
const PROFILE_FIELDS = new Set<WeaponField>([
  'melee',
  'attacks',
  'skill',
  'strength',
  'ap',
  'damage',
]);

/** Whether the field is unused in this row, as Best takes it from the profile it chooses. */
const fromBest = (row: WeaponRow, field: WeaponField) => choosing(row) && PROFILE_FIELDS.has(field);

/** The fields changed since the datasheet filled the row (none for a row added by hand). */
export const weaponChanges = (row: WeaponRow): WeaponField[] =>
  differs(row, row.original, WEAPON_FIELDS).filter((field) => !fromBest(row, field));
export const groupChanges = (row: GroupRow): GroupField[] =>
  differs(row, row.original, GROUP_FIELDS);
export const defenderChanges = (defender: DefenderForm): DefenderField[] =>
  differs(defender, defender.original, DEFENDER_FIELDS);

/** A value as the hint shows it: "on"/"off", "–" for none, a profile by its name. */
function shown(value: string | number | boolean | null, row?: WeaponRow): string {
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (value === null || value === '') return '–';
  if (row !== undefined && typeof value === 'number' && row.profiles[value] !== undefined) {
    return row.profiles[value].name;
  }
  if (value === 'best') return 'Best';
  const against = INVULN_AGAINST.find((a) => a.value === value);
  if (against !== undefined) return against.label;
  return String(value);
}

/** What the datasheet had in a changed weapon field, for the hint; null when unchanged. */
export function originalText(row: WeaponRow, field: WeaponField): string | null {
  if (row.original === null || row[field] === row.original[field]) return null;
  if (fromBest(row, field)) return null;
  return shown(row.original[field], field === 'profile' ? row : undefined);
}
export function groupOriginalText(row: GroupRow, field: GroupField): string | null {
  if (row.original === null || row[field] === row.original[field]) return null;
  return shown(row.original[field]);
}
export function defenderOriginalText(defender: DefenderForm, field: DefenderField): string | null {
  if (defender.original === null || defender[field] === defender.original[field]) return null;
  return shown(defender.original[field]);
}

/** The row with the datasheet's values back. */
export const resetWeapon = (row: WeaponRow): WeaponRow =>
  row.original === null ? row : { ...row, ...row.original };
export const resetGroup = (row: GroupRow): GroupRow =>
  row.original === null ? row : { ...row, ...row.original };
export const resetDefender = (defender: DefenderForm): DefenderForm =>
  defender.original === null ? defender : { ...defender, ...defender.original };

/** A setup to start from: five bolt rifles into ten Boyz. */
export function defaultForm(): MathhammerForm {
  return {
    unitKey: nextKey(),
    others: [],
    active: 0,
    source: null,
    phase: 'shooting',
    weapons: [
      withOriginal({
        ...newWeapon(),
        name: 'Bolt rifle',
        models: 5,
        attacks: '2',
        ap: -1,
        heavy: true,
      }),
    ],
    unit: DEFAULT_MODS,
    against: 'common',
    commonSwitches: NO_COMMON_SWITCHES,
    defender: {
      source: null,
      groups: [
        withGroupOriginal({ ...newGroup(), name: 'Boyz', models: 10, toughness: 5, save: 5 }),
      ],
      keywords: 'INFANTRY, ORKS',
      attached: false,
      stealth: false,
      hitModifier: 0,
      woundModifier: 0,
      woundPenaltyIfStronger: false,
      damageReduction: 0,
      halveDamage: false,
      damageNote: null,
      savePenaltiesIgnored: false,
      original: {
        keywords: 'INFANTRY, ORKS',
        attached: false,
        stealth: false,
        damageReduction: 0,
        halveDamage: false,
      },
    },
    situation: DEFAULT_SITUATION,
    flatMortals: '',
    cpReroll: false,
    defenderCpReroll: false,
  };
}

/** The defender by its datasheet, or its models when typed: "10 Boyz". */
export const defenderName = (d: DefenderForm): string =>
  d.source ??
  (d.groups.map((g) => `${String(g.models)} ${g.name || 'models'}`).join(' + ') || 'No models');

/** Whether the defender is still the one every setup starts with. */
export const startingDefender = (d: DefenderForm): boolean =>
  d.source === null &&
  d.groups.length === 1 &&
  d.groups.every((g) => g.original?.name === 'Boyz' && groupChanges(g).length === 0) &&
  d.original !== null &&
  defenderChanges(d).length === 0 &&
  d.hitModifier === 0 &&
  d.woundModifier === 0 &&
  !d.woundPenaltyIfStronger &&
  !d.savePenaltiesIgnored;

/** Every attacking unit, in the order they attack (the one being edited from the form). */
export function attackingUnits(form: MathhammerForm): AttackingUnit[] {
  const editing: AttackingUnit = {
    key: form.unitKey,
    source: form.source,
    weapons: form.weapons,
    unit: form.unit,
  };
  return [...form.others.slice(0, form.active), editing, ...form.others.slice(form.active)];
}

/** How a unit is named in the picker and in front of its weapons. */
export const unitLabel = (unit: AttackingUnit, index: number) =>
  unit.source ?? `Unit ${String(index + 1)}`;

/** The form editing the unit at `index` of `units` (all the attacking units, in order). */
function editing(form: MathhammerForm, units: AttackingUnit[], index: number): MathhammerForm {
  const chosen = units[index];
  if (chosen === undefined) return form;
  return {
    ...form,
    unitKey: chosen.key,
    others: units.filter((_, i) => i !== index),
    active: index,
    source: chosen.source,
    weapons: chosen.weapons,
    unit: chosen.unit,
  };
}

/** The form editing another of its attacking units. */
export const focusUnit = (form: MathhammerForm, index: number): MathhammerForm =>
  editing(form, attackingUnits(form), index);

/** Another attacking unit after the others, with one weapon to fill in, ready to edit. */
export function addUnit(form: MathhammerForm): MathhammerForm {
  const units = attackingUnits(form);
  const added: AttackingUnit = {
    key: nextKey(),
    source: null,
    weapons: [newWeapon()],
    unit: DEFAULT_MODS,
  };
  return editing(form, [...units, added], units.length);
}

/** The form without the attacking unit at `index` (the last one stays). */
export function removeUnit(form: MathhammerForm, index: number): MathhammerForm {
  const units = attackingUnits(form);
  if (units.length < 2) return form;
  const left = units.filter((_, i) => i !== index);
  const stays = units[form.active]?.key;
  const at = left.findIndex((u) => u.key === stays);
  return editing(form, left, at === -1 ? Math.min(index, left.length - 1) : at);
}

/** One unit's weapons and switches in the form's place, for the rules that look at one unit. */
const asUnit = (form: MathhammerForm, unit: AttackingUnit): MathhammerForm => ({
  ...form,
  source: unit.source,
  weapons: unit.weapons,
  unit: unit.unit,
});

/** Every weapon that attacks this phase, from all the attacking units. */
export const attackingRows = (form: MathhammerForm): WeaponRow[] =>
  attackingUnits(form).flatMap((u) =>
    u.weapons.filter((row) => sitsOut(asUnit(form, u), row) === null),
  );

/** A weapon that could attack this phase, and whether (or why not) it does. */
export interface PhaseWeapon {
  row: WeaponRow;
  /** Whether it counts in the result. */
  on: boolean;
  /** Why it can't be turned on by itself; null when it can. */
  blocked: string | null;
}

/** Each attacking unit's weapons for this phase, on or off. */
export const phaseWeapons = (
  form: MathhammerForm,
): { unit: AttackingUnit; weapons: PhaseWeapon[] }[] =>
  attackingUnits(form).map((unit) => ({
    unit,
    weapons: unit.weapons
      .filter((row) => fits(row, form.phase))
      .map((row) => {
        const why = sitsOut(asUnit(form, unit), row);
        return {
          row,
          on: why === null && row.models > 0,
          blocked: row.off || row.models === 0 ? null : why,
        };
      }),
  }));

/** The form with a weapon turned on or off; one the unit has none of is taken once. */
export function turnWeapon(form: MathhammerForm, key: string, on: boolean): MathhammerForm {
  const turn = (weapons: WeaponRow[]) =>
    weapons.map((w) =>
      w.key === key ? { ...w, off: !on, models: on ? Math.max(1, w.models) : w.models } : w,
    );
  return {
    ...form,
    weapons: turn(form.weapons),
    others: form.others.map((unit) => ({ ...unit, weapons: turn(unit.weapons) })),
  };
}

const optional = (text: string) => (text.trim() === '' ? null : text.trim());

/** The form as an engine calculation, or what can't be read in it. */
const CLOSE_QUARTERS = /^(close-quarters|pistol)$/i;

/** Indices of a Best row's profiles usable in this phase (melee when fighting, else ranged). */
export function phaseProfiles(row: WeaponRow, phase: MathhammerForm['phase']): number[] {
  return row.profiles.flatMap((p, i) => (p.melee === (phase === 'fighting') ? [i] : []));
}

const choosing = (row: WeaponRow) => row.profile === 'best' && row.profiles.length > 0;

/** Whether the row can attack in this phase: a Best row if any profile fits, else its own. */
const fits = (row: WeaponRow, phase: MathhammerForm['phase']) =>
  choosing(row) ? phaseProfiles(row, phase).length > 0 : row.melee === (phase === 'fighting');

const isCloseQuarters = (names: string[]) => names.some((k) => CLOSE_QUARTERS.test(k.trim()));

/** A shooting row's close-quarters (pistol) status, from its usable profiles when Best. */
const closeQuarters = (row: WeaponRow) =>
  choosing(row)
    ? row.profiles.filter((p) => !p.melee).some((p) => isCloseQuarters(p.keywords))
    : isCloseQuarters(row.keywordNames);

/**
 * Why a weapon sits out this phase, or null when it attacks: Shooting uses ranged weapons and
 * Fighting melee ones; one turned off doesn't attack; a datasheet's close-quarters weapons
 * (pistols) sit out while the same unit has other ranged weapons, as each model fires one or the
 * other.
 */
export function sitsOut(form: MathhammerForm, row: WeaponRow): string | null {
  if (!fits(row, form.phase)) {
    return form.phase === 'fighting' ? 'Not used when fighting' : 'Not used when shooting';
  }
  if (row.off) return 'Turned off';
  if (form.phase === 'fighting' || !closeQuarters(row)) return null;
  const others = form.weapons.some(
    (w) =>
      w !== row &&
      w.owner === row.owner &&
      w.models > 0 &&
      !w.off &&
      fits(w, 'shooting') &&
      !closeQuarters(w),
  );
  return others ? 'Not used: the models fire their other guns' : null;
}

/** The row with a profile's values in place of its own. */
export const withProfile = (row: WeaponRow, p: UnitProfile): WeaponRow => ({
  ...row,
  melee: p.melee,
  attacks: p.attacks,
  skill: p.skill,
  strength: p.strength ?? row.strength,
  ap: p.ap,
  damage: p.damage,
  keywordNames: p.keywords,
});

/**
 * A row's profile values: its own fields, or for 'best' the profile being tried (only profiles
 * usable in this phase; the first of them unless `chosen` names another).
 */
function statsOf(
  row: WeaponRow,
  chosen: number | undefined,
  phase: MathhammerForm['phase'],
): WeaponRow {
  if (!choosing(row)) return row;
  const usable = phaseProfiles(row, phase);
  const index = chosen !== undefined && usable.includes(chosen) ? chosen : usable[0];
  const p = index === undefined ? undefined : row.profiles[index];
  return p === undefined ? row : withProfile(row, p);
}

const merge = (typed: WeaponKeywords, read: WeaponKeywords): WeaponKeywords => {
  return {
    torrent: typed.torrent || read.torrent,
    lethalHits: typed.lethalHits || read.lethalHits,
    sustainedHits: typed.sustainedHits ?? read.sustainedHits,
    devastatingWounds: typed.devastatingWounds || read.devastatingWounds,
    twinLinked: typed.twinLinked || read.twinLinked,
    heavy: typed.heavy || read.heavy,
    lance: typed.lance || read.lance,
    ignoresCover: typed.ignoresCover || read.ignoresCover,
    precision: typed.precision || read.precision,
    indirectFire: typed.indirectFire || read.indirectFire,
    psychic: typed.psychic || read.psychic,
    anti: [...typed.anti, ...read.anti],
    rapidFire: typed.rapidFire ?? read.rapidFire,
    blast: typed.blast ?? read.blast,
    cleave: typed.cleave ?? read.cleave,
    melta: typed.melta ?? read.melta,
  };
};

/**
 * A weapon's boxes and switches from its datasheet keywords (those that hold whatever the target;
 * the rest are applied against the target when calculating).
 */
export function keywordBoxes(names: string[]): Partial<WeaponRow> {
  const k = keywordFields(names);
  return {
    torrent: k.torrent,
    lethalHits: k.lethalHits,
    sustainedHits: k.sustainedHits ?? '',
    devastatingWounds: k.devastatingWounds,
    twinLinked: k.twinLinked,
    heavy: k.heavy,
    lance: k.lance,
    ignoresCover: k.ignoresCover,
    precision: k.precision,
    indirectFire: k.indirectFire,
    psychic: k.psychic,
    rapidFire: k.rapidFire ?? '',
    blast: k.blast,
    cleave: k.cleave,
    melta: k.melta,
    anti: k.anti.map((a) => `${a.keyword} ${String(a.value)}+`).join(', '),
  };
}

/** The defender's keywords, upper-case, from the comma-separated field. */
export const targetKeywordsOf = (defender: DefenderForm) =>
  defender.keywords
    .split(',')
    .map((k) => k.trim().toUpperCase())
    .filter((k) => k !== '');

/**
 * The form as an engine calculation, or what can't be read in it. `chosen` gives the profile
 * tried for each 'best' row (by row key; the first profile otherwise).
 */
export function toCalculation(
  form: MathhammerForm,
  chosen: Record<string, number> = {},
): { calculation: Calculation } | { error: string } {
  const targetKeywords = targetKeywordsOf(form.defender);
  const problems: string[] = [];
  const dice = (label: string, text: string) => {
    if (parseDice(text) === null)
      problems.push(`${label}: can’t read “${text}” (use 3, D6, 2D6, D6+3…)`);
  };
  const units = attackingUnits(form);
  const weapons = units.flatMap((attacker, unitIndex) => {
    return attacker.weapons
      .filter((typed) => sitsOut(asUnit(form, attacker), typed) === null)
      .map((typed) => {
        const row = statsOf(typed, chosen[typed.key], form.phase);
        dice(`${row.name} attacks`, row.attacks);
        dice(`${row.name} damage`, row.damage);
        if (optional(row.sustainedHits) !== null)
          dice(`${row.name} Sustained Hits`, row.sustainedHits);
        if (optional(row.rapidFire) !== null) dice(`${row.name} Rapid Fire`, row.rapidFire);
        const anti = parseAnti(row.anti);
        if (anti === null)
          problems.push(`${row.name}: can’t read Anti “${row.anti}” (write e.g. INFANTRY 4+)`);
        const keywords = merge(
          {
            torrent: row.torrent,
            lethalHits: row.lethalHits,
            sustainedHits: optional(row.sustainedHits),
            devastatingWounds: row.devastatingWounds,
            twinLinked: row.twinLinked,
            heavy: row.heavy,
            lance: row.lance,
            ignoresCover: row.ignoresCover,
            precision: row.precision,
            indirectFire: row.indirectFire,
            psychic: row.psychic,
            anti: anti ?? [],
            rapidFire: optional(row.rapidFire),
            blast: row.blast,
            cleave: row.cleave,
            melta: row.melta,
          },
          // A Best row uses its chosen profile's keywords; any other row's keywords are in its
          // boxes, except those that depend on the target.
          readKeywords(
            choosing(typed) ? row.keywordNames : row.keywordNames.filter(isConditional),
            targetKeywords,
          ),
        );
        return buildWeapon(
          {
            // With several units, each weapon is named after its unit too.
            name: units.length > 1 ? `${unitLabel(attacker, unitIndex)}: ${row.name}` : row.name,
            models: row.models,
            melee: row.melee,
            attacks: row.attacks,
            skill: row.skill,
            strength: row.strength,
            ap: row.ap,
            damage: row.damage,
          },
          keywords,
          row.own ?? attacker.unit,
        );
      });
  });
  for (const attacker of units) {
    if (attacker.unit.sustainedHits !== null) dice('Sustained Hits', attacker.unit.sustainedHits);
  }
  const flatMortals = optional(form.flatMortals);
  if (flatMortals !== null) dice('Mortal wounds', flatMortals);
  if (form.defender.groups.length === 0)
    problems.push('Add at least one kind of model to the target');
  if (problems.length > 0) return { error: problems.join(' · ') };
  const d = form.defender;
  return {
    calculation: {
      weapons,
      defender: {
        groups: d.groups.map(({ key: _key, original: _original, ...group }) => group),
        keywords: targetKeywords,
        attached: d.attached,
        stealth: d.stealth,
        hitModifier: d.hitModifier,
        woundModifier: d.woundModifier,
        woundPenaltyIfStronger: d.woundPenaltyIfStronger,
        damageReduction: d.damageReduction,
        halveDamage: d.halveDamage,
        savePenaltiesIgnored: d.savePenaltiesIgnored,
      },
      situation: form.situation,
      flatMortals,
    },
  };
}
