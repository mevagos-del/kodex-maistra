import { ABILITIES, type AbilityId, type CharacterBuild, type CharacterRuntimeState, type CharacterSnapshot, type ContentId, type ContentRef, type InventoryEntry, type RuleResult, type ValidationIssue } from './domain';
import { MUSICAL_INSTRUMENT_VARIANTS, SRD_RULE_SOURCE, type CharacterReferences } from './references';
import { deriveCharacter, resolveProficiencyGrants, skillBonus, validateChoices, validateInventoryRuntime, validateRuntimeResources, validateRuntimeState } from './rules';
import { deriveFighterLevelOne } from './fighterLevelOne';
import { RARE_LANGUAGES, STANDARD_LANGUAGES } from './languages';
import { deriveLevelOneSpellcasting } from './spellcastingLevelOne';
import { evaluateOriginFeats } from './originFeatsLevelOne';
import { deriveSpeciesLevelOne } from './speciesLevelOne';

const unresolved = <T>(reason: string, ...requiredData: string[]): RuleResult<T> => ({ status: 'unresolved', reason, requiredData });
const resolved = <T>(value: T): RuleResult<T> => ({ status: 'resolved', value, source: SRD_RULE_SOURCE });
const issue = (code: string, path: string, message: string, kind: ValidationIssue['kind']): ValidationIssue => ({ code, path, message, kind, severity: 'error' });

export const SKILL_ABILITY: Readonly<Record<string, AbilityId>> = {
  'skill:acrobatics': 'dex', 'skill:animal-handling': 'wis', 'skill:arcana': 'int', 'skill:athletics': 'str',
  'skill:deception': 'cha', 'skill:history': 'int', 'skill:insight': 'wis', 'skill:intimidation': 'cha',
  'skill:investigation': 'int', 'skill:medicine': 'wis', 'skill:nature': 'int', 'skill:perception': 'wis',
  'skill:performance': 'cha', 'skill:persuasion': 'cha', 'skill:religion': 'int', 'skill:sleight-of-hand': 'dex',
  'skill:stealth': 'dex', 'skill:survival': 'wis',
};

function selected(build: CharacterBuild, id: string): ContentId | undefined {
  const matches = build.choices.filter((choice) => choice.requirementId === id && choice.source.ruleset === 'srd-5.2.1' && choice.source.verified && choice.source.sourceId === SRD_RULE_SOURCE.sourceId);
  return matches.length === 1 && matches[0].selectedIds.length === 1 ? matches[0].selectedIds[0] : undefined;
}

export function deriveLevelOneCharacter(build: CharacterBuild, references: CharacterReferences, runtime?: CharacterRuntimeState, speciesLevel = 1): CharacterSnapshot {
  const base = deriveCharacter(build, references);
  const issues: ValidationIssue[] = [...base.validation.issues];
  const event = build.levels[0];
  if (build.levels.length !== 1 || event?.characterLevel !== 1 || event.classLevel !== 1) issues.push(issue('unsupported-level', 'levels', 'Ця функція підтримує лише перший рівень одного класу.', 'unsupported'));
  const storedClass = event && references.classes[event.class.id];
  const verifiedClass = storedClass && build.ruleset === 'srd-5.2.1' && event.class.source.ruleset === storedClass.source.ruleset && event.class.source.verified && event.class.source.sourceId === storedClass.source.sourceId ? storedClass : undefined;
  const divineOrder = selected(build, 'class:cleric:divine-order');
  const primalOrder = selected(build, 'class:druid:primal-order');
  const classRule = verifiedClass?.id === 'class:cleric' && divineOrder === 'option:cleric-protector'
    ? { ...verifiedClass, armorTrainingIds: [...(verifiedClass.armorTrainingIds ?? []), 'heavy'], weaponTrainingIds: [...(verifiedClass.weaponTrainingIds ?? []), 'martial'] }
    : verifiedClass?.id === 'class:druid' && primalOrder === 'option:druid-warden'
      ? { ...verifiedClass, armorTrainingIds: [...(verifiedClass.armorTrainingIds ?? []), 'medium'], weaponTrainingIds: [...(verifiedClass.weaponTrainingIds ?? []), 'martial'] }
    : verifiedClass;
  const storedSpecies = build.species && references.species[build.species.id];
  const speciesRule = storedSpecies && build.ruleset === 'srd-5.2.1' && build.species?.source.ruleset === storedSpecies.source.ruleset && build.species.source.verified && build.species.source.sourceId === storedSpecies.source.sourceId ? storedSpecies : undefined;
  const storedBackground = build.background && references.backgrounds[build.background.background.id];
  const backgroundRule = storedBackground && build.ruleset === 'srd-5.2.1' && build.background?.background.source.ruleset === storedBackground.source.ruleset && build.background.background.source.verified && build.background.background.source.sourceId === storedBackground.source.sourceId ? storedBackground : undefined;
  if (build.choices.some((choice) => choice.source.ruleset !== 'srd-5.2.1' || !choice.source.verified || choice.source.sourceId !== SRD_RULE_SOURCE.sourceId)) issues.push(issue('unsupported-choice-source', 'choices', 'Вибір не належить підтвердженому джерелу SRD.', 'unsupported'));
  if (build.overrides.length) issues.push(issue('homebrew-isolation', 'overrides', 'Власні зміни не можуть проходити офіційну перевірку SRD.', 'unsupported'));
  if (build.spells.length && event && ['class:fighter', 'class:barbarian', 'class:rogue', 'class:monk'].includes(event.class.id)) issues.push(issue('unsupported-martial-spells', 'spells', 'Ці класи не мають власних заклять на першому рівні.', 'violation'));
  if (classRule) {
    if (!classRule.hitDie || !classRule.savingThrowIds || !classRule.skillIds.length) issues.push(issue('unsupported-class-traits', 'levels.0.class', 'Базові факти класу не повністю структуровані.', 'unsupported'));
    if (!classRule.armorTrainingIds || !classRule.weaponTrainingIds || !classRule.toolIds) issues.push(issue('unsupported-class-proficiencies', 'levels.0.class', 'Володіння класу не повністю структуровані.', 'unsupported'));
    if (classRule.toolChoiceCount && !['class:monk', 'class:bard'].includes(classRule.id)) issues.push(issue('unsupported-class-tool-choice', 'choices', 'Потрібен канонічний реєстр конкретних різновидів інструмента.', 'unsupported'));
    if (classRule.id === 'class:bard') {
      const choices = build.choices.filter((entry) => entry.requirementId === 'class:bard:instruments' && entry.source.sourceId === SRD_RULE_SOURCE.sourceId && entry.source.verified);
      const ids = choices.length === 1 ? choices[0].selectedIds : [];
      if (ids.length !== 3 || new Set(ids).size !== 3 || ids.some((id) => !MUSICAL_INSTRUMENT_VARIANTS.includes(id.slice('option:instrument-'.length) as typeof MUSICAL_INSTRUMENT_VARIANTS[number]) || !id.startsWith('option:instrument-'))) issues.push(issue('missing-bard-instruments', 'choices.class:bard:instruments', 'Оберіть три різні музичні інструменти.', 'missing'));
    }
    if (classRule.id === 'class:monk') {
      const tool = selected(build, 'class:monk:tool');
      if (!tool || references.items?.[tool]?.toolType !== 'ремісничі') issues.push(issue('missing-monk-tool', 'choices.class:monk:tool', 'Оберіть конкретний ремісничий інструмент монаха.', 'missing'));
    }
    if (classRule.id === 'class:rogue') {
      const language = selected(build, 'class:rogue:language');
      if (!language || ![...STANDARD_LANGUAGES, ...RARE_LANGUAGES].some((entry) => entry.id === language)) issues.push(issue('missing-rogue-language', 'choices.class:rogue:language', 'Оберіть додаткову мову пройдисвіта.', 'missing'));
    }
    if (classRule.skillIds.length) {
      const check = validateChoices(build.choices.filter((choice) => choice.requirementId === `${classRule.id}:skills`), [{ id: `${classRule.id}:skills`, minimum: classRule.skillChoiceCount, maximum: classRule.skillChoiceCount, allowedIds: classRule.skillIds }]);
      issues.push(...check.issues);
    }
    if (classRule.equipmentChoiceIds && (build.startingEquipmentChoiceIds.length !== 1 || !classRule.equipmentChoiceIds.includes(build.startingEquipmentChoiceIds[0]))) {
      issues.push(issue('missing-class-equipment-choice', 'startingEquipmentChoiceIds', 'Оберіть один із доступних стартових варіантів класу.', 'missing'));
    }
  }
  if (speciesRule) {
    if (!speciesRule.sizeOptions || !speciesRule.speedFeet || !speciesRule.choiceRequirements || !speciesRule.traitIds) issues.push(issue('unsupported-species-structure', 'species', 'Вибір або базові параметри виду не повністю структуровані.', 'unsupported'));
    else {
      const speciesChoices = build.choices.filter((choice) => choice.requirementId.startsWith(`${speciesRule.id}:`));
      const baseIds = new Set(speciesRule.choiceRequirements.map((entry) => entry.id));
      issues.push(...validateChoices(speciesChoices.filter((choice) => baseIds.has(choice.requirementId)), speciesRule.choiceRequirements).issues);
      const featId = selected(build, 'species:human:feat');
      const allowedExtra = featId === 'feat:magic-initiate' ? ['species:human:magic-initiate:list', 'species:human:magic-initiate:ability', 'species:human:magic-initiate:cantrips', 'species:human:magic-initiate:spell']
        : featId === 'feat:skilled' ? ['species:human:skilled'] : [];
      if (speciesChoices.some((choice) => !baseIds.has(choice.requirementId) && !allowedExtra.includes(choice.requirementId))) issues.push(issue('unknown-species-choice', 'choices', 'Вибір виду не відповідає обраній рисі.', 'violation'));
    }
  }
  const selectedLanguages = build.choices.filter((choice) => choice.requirementId === 'origin:languages' && choice.source.ruleset === 'srd-5.2.1' && choice.source.verified && choice.source.sourceId === SRD_RULE_SOURCE.sourceId);
  const originLanguages = selectedLanguages.length === 1 ? selectedLanguages[0].selectedIds : [];
  const originLanguagesValid = originLanguages.length === 2 && new Set(originLanguages).size === 2 && originLanguages.every((id) => STANDARD_LANGUAGES.some((entry) => entry.id === id));
  if (!originLanguagesValid) issues.push(issue('missing-origin-languages', 'choices.origin:languages', 'Оберіть дві різні стандартні мови.', 'missing'));
  const rogueLanguage = classRule?.id === 'class:rogue' ? selected(build, 'class:rogue:language') : undefined;
  if (rogueLanguage && originLanguages.includes(rogueLanguage)) issues.push(issue('duplicate-language', 'choices.class:rogue:language', 'Додаткова мова пройдисвіта має відрізнятися від уже обраних.', 'violation'));
  const toolKindValid = !backgroundRule?.toolKindRequired || Boolean(build.background?.toolKind && references.items?.[`item:${backgroundRule.toolId.slice(5)}`]?.toolVariants?.includes(build.background.toolKind));
  if (backgroundRule?.toolKindRequired && !toolKindValid) issues.push(issue('invalid-tool-kind', 'background.toolKind', 'Оберіть підтверджений різновид ігрового набору.', 'violation'));

  const modifiers = base.abilityModifiers;
  const ability = modifiers.status === 'resolved' ? modifiers.value : null;
  const saves = ability && classRule?.savingThrowIds
    ? resolved(Object.fromEntries(ABILITIES.map((id) => [id, ability[id] + (classRule.savingThrowIds?.includes(id) ? 2 : 0)])) as Record<AbilityId, number>)
    : unresolved<Record<AbilityId, number>>('Потрібні перевірені характеристики й ряткидки класу.', 'abilities', 'class.saves');
  const classSkillChoices = classRule ? build.choices.filter((choice) => choice.requirementId === `${classRule.id}:skills` && choice.source.ruleset === 'srd-5.2.1' && choice.source.verified && choice.source.sourceId === SRD_RULE_SOURCE.sourceId) : [];
  const chosenSkills = classSkillChoices.length === 1 ? classSkillChoices[0].selectedIds : [];
  const humanFeatId = selected(build, 'species:human:feat');
  const speciesSkill = selected(build, `species:${build.species?.id.slice(8) ?? ''}:skill`) ?? selected(build, 'species:elf:keen-senses');
  const speciesSkillRequirement = speciesRule?.choiceRequirements?.find((requirement) => requirement.id === 'species:human:skill' || requirement.id === 'species:elf:keen-senses');
  const speciesSkillValid = !speciesSkillRequirement || Boolean(speciesSkill && speciesSkillRequirement.allowedIds.includes(speciesSkill));
  const baseSkillIds = [...(backgroundRule?.skillIds ?? []), ...chosenSkills, ...(speciesSkill ? [speciesSkill] : [])];
  const expertise = classRule?.id === 'class:rogue' ? build.choices.filter((choice) => choice.requirementId === 'class:rogue:expertise' && choice.source.ruleset === 'srd-5.2.1' && choice.source.verified && choice.source.sourceId === SRD_RULE_SOURCE.sourceId) : [];
  const expertiseIds = expertise.length === 1 ? expertise[0].selectedIds : [];
  const expertiseValid = classRule?.id !== 'class:rogue' || expertiseIds.length === 2 && new Set(expertiseIds).size === 2 && expertiseIds.every((id) => baseSkillIds.includes(id));
  if (!expertiseValid) issues.push(issue('missing-rogue-expertise', 'choices.class:rogue:expertise', 'Оберіть дві навички для Експертизи.', 'missing'));
  const verifiedScores = base.abilities.status === 'resolved' ? base.abilities.value : null;
  const classSkillsValid = classRule && chosenSkills.length === classRule.skillChoiceCount && new Set(chosenSkills).size === chosenSkills.length && chosenSkills.every((id) => classRule.skillIds.includes(id));
  const monkTool = classRule?.id === 'class:monk' ? selected(build, 'class:monk:tool') : undefined;
  const bardInstruments = classRule?.id === 'class:bard' ? build.choices.find((entry) => entry.requirementId === 'class:bard:instruments')?.selectedIds ?? [] : [];
  const bardTools = bardInstruments.filter((id) => id.startsWith('option:instrument-') && MUSICAL_INSTRUMENT_VARIANTS.includes(id.slice('option:instrument-'.length) as typeof MUSICAL_INSTRUMENT_VARIANTS[number])).map((id): ContentId => `tool:musical-instrument-${id.slice('option:instrument-'.length)}`);
  const originFeats = evaluateOriginFeats(build, references, backgroundRule, speciesRule?.id === 'species:human' ? humanFeatId : undefined, ability);
  issues.push(...originFeats.issues);
  const proficiencyGrants = resolveProficiencyGrants([
    ...(backgroundRule?.skillIds ?? []).map((id) => ({ id, kind: 'skill' as const, source: { id: backgroundRule!.id, source: backgroundRule!.source } })),
    ...chosenSkills.map((id) => ({ id, kind: 'skill' as const, source: { id: classRule!.id, source: classRule!.source } })),
    ...(speciesSkill && speciesRule ? [{ id: speciesSkill, kind: 'skill' as const, source: { id: speciesRule.id, source: speciesRule.source } }] : []),
    ...(classRule?.toolIds ?? []).map((id) => ({ id, kind: 'tool' as const, source: { id: classRule!.id, source: classRule!.source } })),
    ...(monkTool && classRule ? [{ id: `tool:${monkTool.slice(5)}` as ContentId, kind: 'tool' as const, source: { id: classRule.id, source: classRule.source } }] : []),
    ...bardTools.map((id) => ({ id, kind: 'tool' as const, source: { id: classRule!.id, source: classRule!.source } })),
    ...(backgroundRule ? [{ id: backgroundRule.toolId, kind: 'tool' as const, source: { id: backgroundRule.id, source: backgroundRule.source } }] : []),
    ...originFeats.skillIds.map((id) => ({ id, kind: 'skill' as const, source: { id: 'feat:skilled' as const, source: SRD_RULE_SOURCE } })),
    ...originFeats.toolIds.map((id) => ({ id, kind: 'tool' as const, source: { id: 'feat:skilled' as const, source: SRD_RULE_SOURCE } })),
  ]);
  const skillIds = proficiencyGrants.filter((grant) => grant.kind === 'skill').map((grant) => grant.id);
  const toolIds = proficiencyGrants.filter((grant) => grant.kind === 'tool').map((grant) => grant.id);
  const baseProficiencies = classRule && backgroundRule && classRule.armorTrainingIds && classRule.weaponTrainingIds && classRule.toolIds && (!classRule.toolChoiceCount || classRule.id === 'class:monk' && Boolean(monkTool) || classRule.id === 'class:bard' && bardTools.length === 3 && new Set(bardTools).size === 3) && toolKindValid && classSkillsValid && speciesSkillValid
    ? resolved({ armor: classRule.armorTrainingIds, weapons: classRule.weaponTrainingIds, tools: toolIds, skills: skillIds })
    : unresolved<{ armor: readonly string[]; weapons: readonly string[]; tools: readonly ContentId[]; skills: readonly ContentId[] }>('Вибір або конфлікт базових володінь не завершено.', 'class.proficiencies', 'background.proficiencies');
  const skills = verifiedScores && classRule && backgroundRule && classSkillsValid && speciesSkillValid && expertiseValid && !originFeats.issues.some((entry) => entry.code.startsWith('invalid-or-duplicate-skilled') || entry.code.startsWith('incomplete-skilled'))
    ? resolved(Object.fromEntries(Object.entries(SKILL_ABILITY).map(([id, abilityId]) => [id, skillBonus(verifiedScores[abilityId], 1, expertiseIds.includes(id as ContentId) ? 2 : skillIds.includes(id as ContentId) ? 1 : 0) +
      (classRule.id === 'class:cleric' && divineOrder === 'option:cleric-thaumaturge' && ['skill:arcana', 'skill:religion'].includes(id) || classRule.id === 'class:druid' && primalOrder === 'option:druid-magician' && ['skill:arcana', 'skill:nature'].includes(id) ? Math.max(1, Math.floor((verifiedScores.wis - 10) / 2)) : 0)])))
    : unresolved<Record<string, number>>('Джерела навичок або класові модифікатори ще не повністю перевірені.', 'class-skills', 'features');
  const hp = ability && classRule?.hitDie && speciesRule?.hpBonusAtLevelOne !== undefined && build.levels.length === 1
    ? resolved(classRule.hitDie + ability.con + speciesRule.hpBonusAtLevelOne)
    : unresolved<number>('Потрібні перевірені хіти класу, характеристики й виду.', 'class.hitDie', 'species.hpBonus');
  const sizeOption = speciesRule && selected(build, `${speciesRule.id}:size`);
  const size = speciesRule?.sizeOptions?.length === 1
    ? resolved(speciesRule.sizeOptions[0])
    : sizeOption && speciesRule?.sizeOptions?.includes(sizeOption.slice(5) as 'small' | 'medium')
      ? resolved(sizeOption.slice(5) as 'small' | 'medium')
      : unresolved<'small' | 'medium'>('Потрібен вибір розміру виду.', 'species.size');
  const elfLineage = selected(build, 'species:elf:lineage');
  const speed = speciesRule?.speedFeet && (speciesRule.id !== 'species:elf' || elfLineage)
    ? resolved(speciesRule.speedFeet + (speciesRule.id === 'species:elf' && elfLineage === 'option:elf-wood' ? 5 : 0))
    : unresolved<number>('Швидкість виду не структурована.', 'species.speed');
  const equipment = backgroundRule?.equipmentPackages?.find((pack) => pack.id === build.background?.equipmentChoiceId);
  const selectedClassPackage = build.startingEquipmentChoiceIds.length === 1 ? classRule?.equipmentPackages?.find((pack) => pack.id === build.startingEquipmentChoiceIds[0]) : undefined;
  const bardStartingInstrument = selected(build, 'class:bard:starting-instrument');
  const bardInstrumentValid = selectedClassPackage?.id !== 'class:bard:a' || Boolean(bardStartingInstrument && bardInstruments.includes(bardStartingInstrument));
  if (!bardInstrumentValid) issues.push(issue('missing-bard-starting-instrument', 'choices.class:bard:starting-instrument', 'Для пакета A оберіть один із трьох інструментів Барда.', 'missing'));
  const classEquipment = selectedClassPackage?.id === 'class:monk:a' && monkTool && references.items?.[monkTool]?.toolType === 'ремісничі'
    ? { ...selectedClassPackage, items: [...selectedClassPackage.items, { id: monkTool, quantity: 1 }], unlisted: [] }
    : selectedClassPackage?.id === 'class:bard:a' && bardInstrumentValid && bardStartingInstrument
      ? { ...selectedClassPackage, items: selectedClassPackage.items.map((entry) => entry.detail === 'chosen kind' ? { ...entry, detail: bardStartingInstrument.slice('option:instrument-'.length) } : entry) }
    : selectedClassPackage?.id === 'class:wizard:a' && selectedClassPackage.unlisted?.length === 1 && selectedClassPackage.unlisted[0] === 'Spellbook'
      ? { ...selectedClassPackage, unlisted: [] }
    : selectedClassPackage;
  if (classEquipment?.unlisted?.length) issues.push(issue('unsupported-class-equipment-identity', 'startingEquipmentChoiceIds', 'Деякі предмети пакета класу ще не мають точного ID у каталозі.', 'unsupported'));
  if (classEquipment?.items.some((entry) => entry.detail === 'chosen kind')) issues.push(issue('missing-equipment-kind', 'startingEquipmentChoiceIds', 'Потрібен конкретний різновид предмета.', 'missing'));
  const backgroundEquipment = equipment
    ? resolved({ items: equipment.items, gp: equipment.gp })
    : unresolved<{ items: readonly { id: ContentId; quantity: number; detail?: string }[]; gp: number }>('Не вибрано підтверджений пакет передісторії.', 'background.equipment');
  const initialInventory = classEquipment && equipment && classRule && backgroundRule && !classEquipment.unlisted?.length && !classEquipment.items.some((entry) => entry.detail === 'chosen kind') && toolKindValid
    ? resolved({
      items: ([
        { pack: classEquipment, origin: { id: classRule.id, source: classRule.source } },
        { pack: equipment, origin: { id: backgroundRule.id, source: backgroundRule.source } },
      ] as const).flatMap(({ pack, origin }) => pack.items.map((entry, index): InventoryEntry => ({
        id: `${pack.id}:${index}`, item: { id: entry.id, source: origin.source },
        quantity: entry.quantity, equipped: false, source: origin.source, origin,
        ...(entry.detail ? { detail: entry.detail === 'same kind as proficiency' ? build.background?.toolKind : entry.detail } : {}),
      }))).concat(classRule.id === 'class:wizard' ? [{ id: 'feature:wizard-spellbook', customName: 'Книга заклять', quantity: 1, equipped: false,
        source: classRule.source, origin: { id: classRule.id, source: classRule.source } }] : []),
      currencies: { cp: 0, sp: 0, ep: 0, gp: classEquipment.gp + equipment.gp, pp: 0 },
    })
    : unresolved<{ items: readonly InventoryEntry[]; currencies: { cp: number; sp: number; ep: number; gp: number; pp: number } }>('Потрібні два підтверджені пакети без невизначених предметів.', 'class.equipment', 'background.equipment');
  const originFeat: RuleResult<ContentRef> = backgroundRule && build.background?.feat?.id === backgroundRule.originFeatId && build.background.feat.source.verified && build.background.feat.source.sourceId === backgroundRule.source.sourceId
    ? resolved(build.background.feat)
    : unresolved('Риса походження не підтверджена.', 'background.feat');
  const initiative = ability && originFeat.status === 'resolved'
    ? resolved(ability.dex + (originFeat.value.id === 'feat:alert' || selected(build, 'species:human:feat') === 'feat:alert' ? 2 : 0))
    : unresolved<number>('Потрібні перевірені характеристики й риси.', 'abilities', 'feats');
  const humanFeat = humanFeatId && references.feats?.[humanFeatId];
  const humanSupported = speciesRule?.id === 'species:human' && speciesSkillValid && Boolean(humanFeat?.category === 'origin' && (humanFeatId !== backgroundRule?.originFeatId || humanFeat.repeatable));
  const speciesEffects = deriveSpeciesLevelOne(build, speciesRule, references, ability, speciesLevel);
  issues.push(...speciesEffects.issues);
  const speciesSupported = humanSupported || Boolean(speciesRule && speciesRule.id !== 'species:human' && speciesEffects.issues.length === 0);
  if (speciesRule?.id === 'species:human' && !humanSupported) issues.push(issue('unsupported-human-feat', 'choices.species:human:feat', 'Риса людини відсутня, дублюється або її обов’язкові вибори ще не підтримуються.', 'unsupported'));
  else if (speciesRule?.traitIds?.length && !speciesSupported && speciesEffects.issues.length === 0) issues.push(issue('unsupported-species-effects', 'species', 'Дія расових особливостей ще не формалізована.', 'unsupported'));
  const fighter = classRule && ['class:fighter', 'class:barbarian', 'class:rogue', 'class:monk', 'class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(classRule.id) ? deriveFighterLevelOne(build, classRule, references, ability, verifiedScores?.str ?? null, runtime) : undefined;
  const caster = classRule && ['class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(classRule.id) ? deriveLevelOneSpellcasting(build, classRule, references, ability, runtime) : undefined;
  const featureResources = fighter && fighter.resources.status === 'resolved'
    ? resolved([...fighter.resources.value, ...(humanSupported ? [{ id: 'heroic-inspiration', maximum: 1, source: { id: 'species:human' as const, source: SRD_RULE_SOURCE }, timing: 'after-long-rest' as const }] : []), ...originFeats.resources, ...speciesEffects.resources])
    : fighter?.resources;
  if (fighter) issues.push(...fighter.issues);
  if (caster) issues.push(...caster.issues);
  if (runtime) {
    issues.push(...validateRuntimeState(runtime).issues);
    issues.push(...validateInventoryRuntime(runtime, references));
    if (featureResources?.status === 'resolved') issues.push(...validateRuntimeResources(runtime, featureResources.value).issues);
  }
  if (classRule && (!fighter?.completeFeatures || ['class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(classRule.id) && !caster)) issues.push(issue('unsupported-class-features', 'levels.0.class', 'Уміння першого рівня класу ще не повністю підтверджені.', 'unsupported'));
  if (backgroundRule && !(originFeat.status === 'resolved' && references.feats?.[backgroundRule.originFeatId]?.category === 'origin')) issues.push(issue('unsupported-origin-feat-effects', 'background.feat', 'Ефекти риси походження ще не всі формалізовані.', 'unsupported'));
  if (fighter && initialInventory.status === 'resolved' && runtime && !runtime.inventoryInitialized) {
    const owned = new Map(initialInventory.value.items.map((entry) => [entry.id, entry]));
    if (runtime.inventory.length !== owned.size || runtime.inventory.some((entry) => !owned.has(entry.id) || owned.get(entry.id)?.item?.id !== entry.item?.id || owned.get(entry.id)?.customName !== entry.customName || owned.get(entry.id)?.quantity !== entry.quantity)) {
      issues.push(issue('inventory-mismatch', 'runtime.inventory', 'Екіпірування не відповідає вибраним стартовим пакетам.', 'violation'));
    }
  }
  return {
    ...base, hpMaximum: hp, savingThrows: saves, skills, baseProficiencies, proficiencyGrants: resolved(proficiencyGrants), initiative,
    speedFeet: fighter && speed.status === 'resolved' ? resolved(speed.value - fighter.speedPenalty) : speed, size,
    languages: originLanguagesValid && (classRule?.id !== 'class:rogue' || Boolean(rogueLanguage && [...STANDARD_LANGUAGES, ...RARE_LANGUAGES].some((entry) => entry.id === rogueLanguage) && !originLanguages.includes(rogueLanguage))) ? resolved(['option:language-common', ...originLanguages, ...(classRule?.id === 'class:rogue' ? ['option:language-thieves-cant', rogueLanguage!] : []), ...(classRule?.id === 'class:druid' ? ['option:language-druidic'] : [])] as ContentId[]) : unresolved('Потрібні підтверджені мови походження та класу.', 'origin.languages', 'class.languages'),
    ...(caster ? { spellcasting: caster.spellcasting } : fighter?.completeFeatures && runtime ? { spellcasting: resolved({ mode: 'none' as const }) } : {}),
    baseArmorClass: ability ? resolved(10 + ability.dex) : unresolved('Потрібна Спритність.', 'abilities.dex'),
    armorClass: fighter?.armorClass ?? unresolved('Потрібні вибір і екіпірування обладунків та всі класові формули КЗ.', 'inventory.armor', 'features'),
    ...(fighter ? { featureResources, weaponAttacks: fighter.weaponAttacks, invocationSpells: fighter.invocationSpells } : {}), featSpellcasting: originFeats.issues.length ? unresolved('Обов’язкові вибори риси походження не завершені.', 'origin-feat.choices') : resolved(originFeats.grants),
    speciesSpells: speciesEffects.issues.length ? unresolved('Магія виду потребує перевірених виборів або заклять.', 'species.spells') : resolved(speciesEffects.spells),
    speciesMechanics: speciesEffects.issues.length ? unresolved('Риси виду потребують перевірених виборів.', 'species.choices') : resolved(speciesEffects.mechanics),
    ...(speciesSupported && originFeat.status === 'resolved' ? { grantedFeats: resolved([originFeat.value, ...(humanFeatId && humanSupported ? [{ id: humanFeatId, source: SRD_RULE_SOURCE }] : []), ...(fighter?.style ? [{ id: fighter.style, source: SRD_RULE_SOURCE }] : [])]) } : {}),
    startingEquipment: classEquipment && !classEquipment.unlisted?.length && !classEquipment.items.some((entry) => entry.detail === 'chosen kind')
      ? resolved({ items: classEquipment.items, gp: classEquipment.gp })
      : unresolved('Пакет класу не обраний або містить предмет без точного ID.', 'class.equipment'),
    backgroundEquipment, initialInventory, originFeat,
    ...(classRule?.spellcasting ? { baseSpellcasting: resolved(classRule.spellcasting) } : {}),
    ...(classRule?.spellcasting && ability && ['class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(classRule.id)
      ? { spellcastingStats: resolved({ ability: classRule.spellcasting.ability, attackModifier: ability[classRule.spellcasting.ability] + 2, saveDc: 8 + ability[classRule.spellcasting.ability] + 2 }) } : {}),
    speciesTraits: speciesRule?.traitIds ? resolved([...speciesRule.traitIds, ...(speciesEffects.mechanics.lineage ? speciesRule.variantTraitIds?.[speciesEffects.mechanics.lineage] ?? [] : [])].map((id) => ({ id, source: speciesRule.source }))) : unresolved('Риси виду не структуровані.', 'species.traits'),
    classFeatures: classRule?.featureIds ? resolved(classRule.featureIds.map((id) => ({ id, source: classRule.source }))) : unresolved('Уміння класу не структуровані.', 'class.features'),
    validation: { valid: issues.length === 0, issues },
  };
}
