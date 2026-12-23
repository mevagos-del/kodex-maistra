import type { AbilityId, AbilityScores, CharacterBuild, ContentId, FeatSpellcastingGrant, FeatureResourceDefinition, ValidationIssue } from './domain';
import { MUSICAL_INSTRUMENT_VARIANTS, SRD_RULE_SOURCE, type BackgroundRule, type CharacterReferences } from './references';

const messages: Record<string, string> = {
  'invalid-human-origin-feat': 'Оберіть перевірену рису походження для людини.',
  'duplicate-origin-feat': 'Неповторювану рису походження не можна отримати двічі.',
  'missing-magic-initiate-list': 'Оберіть дозволений список заклять для «Посвяченого у магію».',
  'missing-magic-initiate-ability': 'Оберіть заклинальну характеристику риси.',
  'missing-magic-initiate-spells': 'Оберіть два різні замовляння й одне закляття 1 рівня.',
  'invalid-magic-initiate-spells': 'Вибрані закляття мають належати потрібному списку та рівню SRD.',
  'duplicate-magic-initiate-list': 'Повторне отримання риси потребує іншого списку заклять.',
  'missing-skilled-choices': 'Оберіть три різні навички або інструменти для риси «Умілий».',
  'invalid-or-duplicate-skilled-choice': 'Оберіть три різні відомі навички або інструменти.',
  'incomplete-skilled-grants': 'Потрібні три вибрані володіння від риси «Умілий».',
};
const issue = (code: string, path: string, kind: ValidationIssue['kind']): ValidationIssue => ({ code, path, kind, severity: 'error', message: messages[code] ?? code });
export const MAGIC_INITIATE_LISTS = ['cleric', 'druid', 'wizard'] as const;
export const MAGIC_INITIATE_ABILITIES = ['int', 'wis', 'cha'] as const;

function selection(build: CharacterBuild, id: string): readonly ContentId[] {
  const matches = build.choices.filter((entry) => entry.requirementId === id && entry.source.ruleset === 'srd-5.2.1' && entry.source.verified && entry.source.sourceId === SRD_RULE_SOURCE.sourceId);
  return matches.length === 1 ? matches[0].selectedIds : [];
}

export function skilledToolIds(references: CharacterReferences): ContentId[] {
  return Object.values(references.items ?? {}).filter((item) => item.toolType).flatMap((item): ContentId[] => {
    const variants = item.id === 'item:musical-instrument' ? MUSICAL_INSTRUMENT_VARIANTS : item.toolVariants;
    return variants?.length ? variants.map((variant): ContentId => `tool:${item.id.slice(5)}-${variant}`) : [`tool:${item.id.slice(5)}`];
  });
}

export function evaluateOriginFeats(build: CharacterBuild, references: CharacterReferences, background: BackgroundRule | undefined,
  humanFeatId: ContentId | undefined, modifiers: AbilityScores | null) {
  const issues: ValidationIssue[] = [];
  const grants: FeatSpellcastingGrant[] = [];
  const resources: FeatureResourceDefinition[] = [];
  const skillIds: ContentId[] = [];
  const toolIds: ContentId[] = [];
  const feat = references.feats?.[humanFeatId ?? ''];
  if (humanFeatId && (!feat || feat.category !== 'origin')) issues.push(issue('invalid-human-origin-feat', 'choices.species:human:feat', 'violation'));
  if (humanFeatId && humanFeatId === background?.originFeatId && !feat?.repeatable) issues.push(issue('duplicate-origin-feat', 'choices.species:human:feat', 'violation'));

  function magic(origin: 'background' | 'human', list: string | undefined, ability: AbilityId | undefined, ids: readonly ContentId[]) {
    const path = origin === 'background' ? 'background.originFeatSpellIds' : 'choices.species:human:magic-initiate';
    if (!MAGIC_INITIATE_LISTS.includes(list as typeof MAGIC_INITIATE_LISTS[number])) issues.push(issue('missing-magic-initiate-list', path, 'missing'));
    if (!ability || !MAGIC_INITIATE_ABILITIES.includes(ability as typeof MAGIC_INITIATE_ABILITIES[number])) issues.push(issue('missing-magic-initiate-ability', path, 'missing'));
    if (ids.length !== 3 || new Set(ids).size !== 3) issues.push(issue('missing-magic-initiate-spells', path, 'missing'));
    const spells = ids.map((id) => references.spells?.[id]);
    if (ids.length === 3 && (spells.some((spell) => !spell || spell.source.sourceId !== SRD_RULE_SOURCE.sourceId) ||
      spells.slice(0, 2).some((spell) => spell?.level !== 0 || !spell.classes.includes(list ?? '')) ||
      spells[2]?.level !== 1 || !spells[2].classes.includes(list ?? ''))) issues.push(issue('invalid-magic-initiate-spells', path, 'violation'));
    if (!list || !MAGIC_INITIATE_LISTS.includes(list as typeof MAGIC_INITIATE_LISTS[number]) || !ability || !MAGIC_INITIATE_ABILITIES.includes(ability as typeof MAGIC_INITIATE_ABILITIES[number]) || ids.length !== 3 || new Set(ids).size !== 3 ||
      spells.some((spell) => !spell || spell.source.sourceId !== SRD_RULE_SOURCE.sourceId) || spells.slice(0, 2).some((spell) => spell?.level !== 0 || !spell.classes.includes(list)) || spells[2]?.level !== 1 || !spells[2].classes.includes(list) || !modifiers) return;
    const resourceId = `magic-initiate:${origin}`;
    grants.push({ feat: { id: 'feat:magic-initiate', source: SRD_RULE_SOURCE }, origin, list: list as FeatSpellcastingGrant['list'], ability,
      attackModifier: modifiers[ability] + 2, saveDc: 8 + modifiers[ability] + 2,
      cantripIds: ids.slice(0, 2), alwaysPreparedSpellId: ids[2], freeUseResourceId: resourceId, canUseSpellSlots: true });
    resources.push({ id: resourceId, maximum: 1, source: { id: 'feat:magic-initiate', source: SRD_RULE_SOURCE }, longRestRestore: 'all' });
  }

  if (background?.originFeatId === 'feat:magic-initiate') {
    magic('background', background.originFeatSpellList, build.background?.originFeatSpellAbility, build.background?.originFeatSpellIds ?? []);
  }
  if (humanFeatId === 'feat:magic-initiate') {
    const list = selection(build, 'species:human:magic-initiate:list')[0]?.slice('option:spell-list-'.length);
    const ability = selection(build, 'species:human:magic-initiate:ability')[0]?.slice('option:ability-'.length) as AbilityId | undefined;
    const ids = [...selection(build, 'species:human:magic-initiate:cantrips'), ...selection(build, 'species:human:magic-initiate:spell')];
    if (selection(build, 'species:human:magic-initiate:cantrips').length !== 2 || selection(build, 'species:human:magic-initiate:spell').length !== 1) issues.push(issue('missing-magic-initiate-spells', 'choices.species:human:magic-initiate', 'missing'));
    if (background?.originFeatId === 'feat:magic-initiate' && list === background.originFeatSpellList) issues.push(issue('duplicate-magic-initiate-list', 'choices.species:human:magic-initiate:list', 'violation'));
    magic('human', list, ability, ids);
  }
  if (humanFeatId === 'feat:skilled') {
    const ids = selection(build, 'species:human:skilled');
    const allowedTools = new Set(skilledToolIds(references));
    const allowedSkills = new Set(references.species['species:human']?.choiceRequirements?.find((entry) => entry.id === 'species:human:skill')?.allowedIds ?? []);
    if (ids.length !== 3 || new Set(ids).size !== 3) issues.push(issue('missing-skilled-choices', 'choices.species:human:skilled', 'missing'));
    for (const id of ids) {
      if (id.startsWith('skill:') && allowedSkills.has(id) && !skillIds.includes(id)) skillIds.push(id);
      else if (id.startsWith('tool:') && allowedTools.has(id) && !toolIds.includes(id)) toolIds.push(id);
      else issues.push(issue('invalid-or-duplicate-skilled-choice', 'choices.species:human:skilled', 'violation'));
    }
    if (skillIds.length + toolIds.length !== 3) issues.push(issue('incomplete-skilled-grants', 'choices.species:human:skilled', 'missing'));
  }
  return { issues, grants, resources, skillIds, toolIds };
}
