import { UnitProfileSchema, type Situation, type WeaponMods } from '@bcp/shared';
import { z } from 'zod';
import { claimKeys, NO_COMMON_SWITCHES, startingDefender, type MathhammerForm } from './form-state';
import { forget, readRemembered, remember } from './remembered';

const KEY = 'setup';

const reroll = z.enum(['none', 'ones', 'failures', 'fish']);
const nullable = z.number().nullable();

const Mods: z.ZodType<WeaponMods> = z.object({
  hitReroll: reroll,
  hitRerollOneDie: z.boolean(),
  hitModifier: z.number(),
  hitIgnorePenalties: z.boolean(),
  critHitOn: z.number(),
  sustainedHits: z.string().nullable(),
  lethalHits: z.boolean(),
  torrent: z.boolean(),
  ignoresCover: z.boolean(),
  woundReroll: reroll,
  woundRerollOneDie: z.boolean(),
  woundModifier: z.number(),
  woundIgnorePenalties: z.boolean(),
  critWoundOn: z.number(),
  critAp: z.number(),
  critDamage: z.number(),
  devastatingWounds: z.boolean(),
  attacksModifier: z.number(),
  skillModifier: z.number(),
  strengthModifier: z.number(),
  apImprove: z.number(),
  saveModifier: z.number(),
  damageReroll: z.boolean(),
  damageRerollOneDie: z.boolean(),
  damageModifier: z.number(),
  ignoreDamageReduction: z.boolean(),
});

/** What a datasheet fills in on a weapon. */
const WeaponStats = z.object({
  name: z.string(),
  models: z.number(),
  melee: z.boolean(),
  attacks: z.string(),
  skill: nullable,
  strength: z.number(),
  ap: z.number(),
  damage: z.string(),
  profile: z.union([z.number(), z.literal('best')]),
  torrent: z.boolean(),
  lethalHits: z.boolean(),
  sustainedHits: z.string(),
  devastatingWounds: z.boolean(),
  twinLinked: z.boolean(),
  heavy: z.boolean(),
  lance: z.boolean(),
  ignoresCover: z.boolean(),
  precision: z.boolean(),
  indirectFire: z.boolean(),
  psychic: z.boolean(),
  rapidFire: z.string(),
  blast: nullable,
  cleave: nullable,
  melta: nullable,
  anti: z.string(),
});

const Weapon = WeaponStats.extend({
  key: z.string(),
  profiles: z.array(UnitProfileSchema),
  keywordNames: z.array(z.string()),
  own: Mods.nullable(),
  owner: z.string(),
  original: WeaponStats.nullable(),
  option: z.boolean(),
  off: z.boolean().default(false),
});

/** What a datasheet fills in on a kind of model. */
const GroupStats = z.object({
  name: z.string(),
  models: z.number(),
  toughness: z.number(),
  save: z.number(),
  invuln: nullable,
  invulnAgainst: z.enum(['all', 'ranged', 'melee']),
  wounds: z.number(),
  fnp: nullable,
  fnpPsychic: nullable,
  fnpMortal: nullable,
  character: z.boolean(),
});

const DefenderStats = z.object({
  keywords: z.string(),
  attached: z.boolean(),
  stealth: z.boolean(),
  damageReduction: z.number(),
  halveDamage: z.boolean(),
});

const Unit = z.object({
  key: z.string(),
  source: z.string().nullable(),
  weapons: z.array(Weapon),
  unit: Mods,
});

const SituationSchema: z.ZodType<Situation> = z.object({
  movedOver3: z.boolean(),
  halfRange: z.boolean(),
  charged: z.boolean(),
  plungingFire: z.boolean(),
  snapShooting: z.boolean(),
  indirectShooting: z.boolean(),
  indirectStationaryVisible: z.boolean(),
  attackerDamaged: z.boolean(),
  cover: z.boolean(),
  armourOfContempt: z.boolean(),
});

/** The whole setup. A field added to the form later needs a default here, or old setups are lost. */
const Setup: z.ZodType<MathhammerForm> = Unit.omit({ key: true })
  .extend({
    unitKey: z.string(),
    others: z.array(Unit),
    active: z.number().int().min(0),
    phase: z.enum(['shooting', 'fighting']),
    against: z.enum(['common', 'defender']).optional(),
    commonSwitches: z
      .object({
        stealth: z.boolean(),
        hitModifier: z.number(),
        woundModifier: z.number(),
        woundPenaltyIfStronger: z.boolean().default(false),
        halveDamage: z.boolean(),
        savePenaltiesIgnored: z.boolean(),
        damageReduction: z.number(),
        toughness: z.number().default(0),
        invuln: nullable,
        fnp: nullable,
        fnpPsychic: nullable.default(null),
        fnpMortal: nullable.default(null),
      })
      .default(NO_COMMON_SWITCHES),
    defender: DefenderStats.extend({
      source: z.string().nullable(),
      groups: z.array(
        GroupStats.extend({
          key: z.string(),
          original: GroupStats.nullable(),
        }),
      ),
      hitModifier: z.number(),
      woundModifier: z.number(),
      woundPenaltyIfStronger: z.boolean().default(false),
      damageNote: z.string().nullable(),
      savePenaltiesIgnored: z.boolean(),
      original: DefenderStats.nullable(),
    }),
    situation: SituationSchema,
    flatMortals: z.string(),
    cpReroll: z.boolean(),
    defenderCpReroll: z.boolean(),
  })
  .refine((form) => form.active <= form.others.length)
  // Kept before there were common targets: a defender that was set stays the target.
  .transform((form) => ({
    ...form,
    against: form.against ?? (startingDefender(form.defender) ? 'common' : 'defender'),
  }));

/** The setup last worked on in this browser; null when there is none to go back to. */
export function readSetup(): MathhammerForm | null {
  const form = readRemembered(KEY, Setup);
  if (form !== null) claimKeys(form);
  return form;
}

export const saveSetup = (form: MathhammerForm) => {
  remember(KEY, form);
};

export const forgetSetup = () => {
  forget(KEY);
};
