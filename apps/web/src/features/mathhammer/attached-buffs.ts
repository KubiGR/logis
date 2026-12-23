import { mean, parseDice, type UnitDatasheet, type WeaponMods } from '@bcp/shared';

type Scope = 'ranged' | 'melee' | undefined;
type NumericModifier =
  | 'hitModifier'
  | 'woundModifier'
  | 'attacksModifier'
  | 'strengthModifier'
  | 'apImprove'
  | 'damageModifier'
  | 'skillModifier';

export type AttackBuff = { scope: Scope; charged?: boolean } & (
  | { kind: 'keywords'; keywords: string[] }
  | { kind: 'modifier'; field: NumericModifier; value: number }
  | { kind: 'reroll'; field: 'hitReroll' | 'woundReroll'; value: 'ones' | 'failures' }
  | { kind: 'critical'; field: 'critHitOn' | 'critWoundOn'; value: number }
);

type DefenceBuff =
  | { kind: 'value'; fields: ('fnp' | 'fnpPsychic' | 'fnpMortal' | 'invuln')[]; value: number }
  | { kind: 'penalty'; field: 'hitModifier' | 'woundModifier'; value: number }
  | { kind: 'stealth' }
  | { kind: 'damage'; minus: number; halve: boolean };

type Effect = { attack: AttackBuff } | { defence: DefenceBuff };

export interface AttachmentAbility {
  character: string;
  name: string;
  text: string;
  effect: Effect | null;
}

const leading = /^(?:while (?:this model|the bearer) is (?:leading|attached to) a unit),\s*/i;
const subject = "(?:that unit|this unit|this model's unit|the bearer's unit)";
const grants = new RegExp(
  `^(?:(ranged|melee) )?weapons equipped by models in ${subject} (?:have|gain) (?:the )?(.+?) abilit(?:y|ies)$`,
  'i',
);
const attack = new RegExp(
  `^each time a model in ${subject} makes (?:an attack|a (ranged|melee) attack), (.+)$`,
  'i',
);
const characteristics = new RegExp(
  `^(?:add ([1-9]) to|improve) (?:the )?(attacks|strength|damage|ap|armour penetration|armor penetration|bs|ws|ballistic skill|weapon skill) characteristic of (?:(ranged|melee) )?weapons equipped by models in ${subject}(?: by ([1-9]))?$`,
  'i',
);
const incomingRoll = new RegExp(
  `^each time an attack (?:targets ${subject}|is made against ${subject}), subtract ([1-9]) from (?:the|that) (hit|wound) roll$`,
  'i',
);
const incomingDamage = new RegExp(
  `^each time an attack is allocated to a model in ${subject}, (?:subtract ([1-9]) from|halve) the damage characteristic of that attack$`,
  'i',
);
const models = new RegExp(`^(?:all )?models in ${subject} (?:have|gain) (?:the |a )?(.+)$`, 'i');
const keywords =
  /^(?:lethal hits|sustained hits (?:[1-9]|d[36])|devastating wounds|twin[- ]linked|ignores cover|precision|psychic|heavy|lance|torrent|indirect fire|blast|rapid fire [1-9]|melta [1-9]|cleave [1-9]|anti[- ][a-z][a-z -]* [2-6]\+)$/i;
const numericFields: Record<string, NumericModifier> = {
  attacks: 'attacksModifier',
  strength: 'strengthModifier',
  damage: 'damageModifier',
  ap: 'apImprove',
  'armour penetration': 'apImprove',
  'armor penetration': 'apImprove',
  bs: 'skillModifier',
  ws: 'skillModifier',
  'ballistic skill': 'skillModifier',
  'weapon skill': 'skillModifier',
};
const scopeOf = (word: string | undefined): Scope =>
  word === 'ranged' || word === 'melee' ? word : undefined;

function attackRoll(scope: Scope, text: string): AttackBuff | null {
  const charge = /^if (?:that|this) unit made a charge move this turn, /.exec(text);
  const rule = charge ? text.slice(charge[0].length) : text;
  const charged = charge !== null;
  const reroll = /^(?:you can )?re[- ]?roll (?:the|a|that) (hit|wound) roll( of 1)?$/.exec(rule);
  if (reroll)
    return {
      scope,
      charged,
      kind: 'reroll',
      field: reroll[1] === 'hit' ? 'hitReroll' : 'woundReroll',
      value: reroll[2] ? 'ones' : 'failures',
    };
  const modifier = /^add ([1-9]) to (?:the|that) (hit|wound) roll$/.exec(rule);
  if (modifier)
    return {
      scope,
      charged,
      kind: 'modifier',
      field: modifier[2] === 'hit' ? 'hitModifier' : 'woundModifier',
      value: Number(modifier[1]),
    };
  const critical = /^an unmodified (hit|wound) roll of ([2-6])\+ scores a critical \1$/.exec(rule);
  return critical
    ? {
        scope,
        charged,
        kind: 'critical',
        field: critical[1] === 'hit' ? 'critHitOn' : 'critWoundOn',
        value: Number(critical[2]),
      }
    : null;
}

function modelBuff(rule: string): DefenceBuff | null {
  const text = rule.replaceAll('[', '').replaceAll(']', '');
  if (text === 'stealth ability') return { kind: 'stealth' };
  const fnp =
    /^feel no pain ([2-6])\+(?: ability)?(?: against (psychic attacks(?: and mortal wounds)?|mortal wounds(?: and psychic attacks)?))?$/.exec(
      text,
    );
  if (fnp) {
    const applies = fnp[2];
    const fields: ('fnp' | 'fnpPsychic' | 'fnpMortal')[] = [];
    if (!applies) fields.push('fnp');
    if (applies?.includes('psychic attacks')) fields.push('fnpPsychic');
    if (applies?.includes('mortal wounds')) fields.push('fnpMortal');
    return { kind: 'value', fields, value: Number(fnp[1]) };
  }
  const invuln = /^([2-6])\+ invulnerable save$/.exec(text);
  return invuln ? { kind: 'value', fields: ['invuln'], value: Number(invuln[1]) } : null;
}

export function effectOf(source: string): Effect | null {
  const text = source
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\*\*|__/g, '')
    .replace(/&(?:rsquo|apos|#39);|[’‘]/gi, "'")
    .replace(/[‐‑–]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .trim()
    .toLowerCase();
  if (!leading.test(text)) return null;
  const effect = text.replace(leading, '').replace(/\.$/, '');
  const grant = grants.exec(effect);
  if (grant?.[2]) {
    const names = grant[2]
      .split(/\s*(?:,\s*(?:and\s+)?|\band\b)\s*/)
      .map((name) => name.replace(/^\[|\]$/g, '').trim());
    if (names.every((name) => keywords.test(name)))
      return {
        attack: {
          scope: scopeOf(grant[1]),
          kind: 'keywords',
          keywords: names.map((name) => name.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())),
        },
      };
  }
  const stat = characteristics.exec(effect);
  const field = stat?.[2] === undefined ? undefined : numericFields[stat[2]];
  if (stat && field && (stat[1] ?? stat[4])) {
    return {
      attack: {
        scope: scopeOf(stat[3]),
        kind: 'modifier',
        field,
        value: Number(stat[1] ?? stat[4]),
      },
    };
  }
  const roll = attack.exec(effect);
  const attackBuff = roll?.[2] ? attackRoll(scopeOf(roll[1]), roll[2]) : null;
  if (attackBuff) return { attack: attackBuff };
  const penalty = incomingRoll.exec(effect);
  if (penalty)
    return {
      defence: {
        kind: 'penalty',
        field: penalty[2] === 'hit' ? 'hitModifier' : 'woundModifier',
        value: -Number(penalty[1]),
      },
    };
  const damage = incomingDamage.exec(effect);
  if (damage)
    return {
      defence: { kind: 'damage', minus: Number(damage[1] ?? 0), halve: damage[1] === undefined },
    };
  const model = models.exec(effect);
  const defence = model?.[1] ? modelBuff(model[1]) : null;
  return defence === null ? null : { defence };
}

/** Keep the datasheet wording for review. Each named buff on an attached unit applies once. */
export function attachmentAbilities(characters: UnitDatasheet[]): AttachmentAbility[] {
  const seen = new Set<string>();
  return characters.flatMap((character) =>
    character.abilities.flatMap(({ name, text }) => {
      const key = name.trim().toLowerCase() || text.trim().toLowerCase();
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ character: character.name, name, text, effect: effectOf(text) }];
    }),
  );
}

export const attackBuffs = (abilities: AttachmentAbility[] | undefined) =>
  (abilities ?? []).flatMap(({ effect }) => (effect && 'attack' in effect ? [effect.attack] : []));

const affects = (scope: Scope, melee: boolean) =>
  scope === undefined || melee === (scope === 'melee');

const numberedKeyword = /^(sustained hits|rapid fire|melta|cleave) (\S+)$/i;
function keywordValue(value: string) {
  if (!/^(?:[0-9]{1,2}|[1-9]?d[36](?:[+-][0-9]{1,2})?)$/i.test(value)) return 0;
  const dice = parseDice(value);
  return dice === null ? 0 : mean(dice);
}

/** Add applicable grants, keeping only the best version of a repeated numbered keyword. */
export function withGrantedKeywords(original: string[], buffs: AttackBuff[], melee: boolean) {
  const added = buffs.flatMap((buff) =>
    buff.kind === 'keywords' && affects(buff.scope, melee) ? buff.keywords : [],
  );
  const result = [...original];
  for (const keyword of added) {
    if (result.some((name) => name.trim().toLowerCase() === keyword.toLowerCase())) continue;
    const incoming = numberedKeyword.exec(keyword);
    const index =
      incoming === null
        ? -1
        : result.findIndex(
            (name) =>
              numberedKeyword.exec(name.trim())?.[1]?.toLowerCase() === incoming[1]?.toLowerCase(),
          );
    if (index < 0) result.push(keyword);
    else if (
      keywordValue(incoming?.[2] ?? '') >
      keywordValue(numberedKeyword.exec(result[index] ?? '')?.[2] ?? '')
    ) {
      result[index] = keyword;
    }
  }
  return result;
}

export const strongerDice = (own: string | null, grant: string | null) =>
  own === null || (grant !== null && keywordValue(grant) > keywordValue(own)) ? grant : own;

const rerollRank = { none: 0, ones: 1, failures: 2, fish: 3 };

/** Use the profile's actual phase and combine automatic buffs with the configured switches. */
export function withAttackModifiers(
  base: WeaponMods,
  buffs: AttackBuff[] | undefined,
  melee: boolean,
  charged: boolean,
): WeaponMods {
  if (!buffs?.length) return base;
  const mods = { ...base };
  for (const buff of buffs) {
    if (buff.kind === 'keywords' || !affects(buff.scope, melee) || (buff.charged && !charged))
      continue;
    if (buff.kind === 'modifier') mods[buff.field] += buff.value;
    else if (buff.kind === 'critical') mods[buff.field] = Math.min(mods[buff.field], buff.value);
    else if (rerollRank[buff.value] > rerollRank[mods[buff.field]]) mods[buff.field] = buff.value;
  }
  return mods;
}

export function defenceBuffs(abilities: AttachmentAbility[]) {
  const result = {
    fnp: null as number | null,
    fnpPsychic: null as number | null,
    fnpMortal: null as number | null,
    invuln: null as number | null,
    stealth: false,
    hitModifier: 0,
    woundModifier: 0,
    damageReduction: 0,
    halveDamage: false,
  };
  for (const { effect } of abilities) {
    if (!effect || !('defence' in effect)) continue;
    const buff = effect.defence;
    if (buff.kind === 'stealth') result.stealth = true;
    else if (buff.kind === 'penalty') result[buff.field] += buff.value;
    else if (buff.kind === 'damage') {
      result.damageReduction += buff.minus;
      result.halveDamage ||= buff.halve;
    } else {
      for (const field of buff.fields)
        result[field] = Math.min(result[field] ?? buff.value, buff.value);
    }
  }
  return result;
}
