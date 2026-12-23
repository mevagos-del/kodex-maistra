import type { AbilityScores, CharacterBuild, CharacterRuntimeState, ContentId, LevelOneSpellcasting, RuleResult, ValidationIssue } from './domain';
import { SRD_RULE_SOURCE, type CharacterReferences, type ClassRule } from './references';

const resolved = <T>(value: T): RuleResult<T> => ({ status: 'resolved', value, source: SRD_RULE_SOURCE });
const unresolved = <T>(): RuleResult<T> => ({ status: 'unresolved', reason: 'Вибір або прогресія заклять першого рівня не завершені.', requiredData: ['class.spellcasting', 'build.spells', 'runtime.preparedSpellIds', 'runtime.spentSpellSlots'] });
const issue = (code: string, path: string, message: string, kind: ValidationIssue['kind']): ValidationIssue => ({ code, path, message, kind, severity: 'error' });

export function deriveLevelOneSpellcasting(build: CharacterBuild, classRule: ClassRule, references: CharacterReferences, modifiers: AbilityScores | null, runtime?: CharacterRuntimeState): { spellcasting: RuleResult<LevelOneSpellcasting>; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const classSlug = classRule.id.slice(6);
  const rule = classRule.spellcasting;
  const isPact = classSlug === 'warlock';
  if (!['wizard', 'cleric', 'bard', 'druid', 'sorcerer', 'paladin', 'ranger', 'warlock'].includes(classSlug) || !rule || rule.mode !== (isPact ? 'pact' : 'slots') || rule.slots !== (isPact ? 1 : 2) || rule.cantrips !== (['paladin', 'ranger'].includes(classSlug) ? 0 : ['bard', 'druid', 'warlock'].includes(classSlug) ? 2 : classSlug === 'sorcerer' ? 4 : 3) || rule.preparedSpells !== (['sorcerer', 'paladin', 'ranger', 'warlock'].includes(classSlug) ? 2 : 4) ||
    (classSlug === 'wizard' && (rule.preparation !== 'spellbook' || rule.spellbookSpells !== 6 || rule.ability !== 'int')) ||
    (classSlug === 'cleric' && (rule.preparation !== 'class-list' || rule.ability !== 'wis')) ||
    (classSlug === 'bard' && (rule.preparation !== 'class-list' || rule.ability !== 'cha')) ||
    (classSlug === 'druid' && (rule.preparation !== 'class-list' || rule.ability !== 'wis')) ||
    (classSlug === 'sorcerer' && (rule.preparation !== 'class-list' || rule.ability !== 'cha')) ||
    (classSlug === 'paladin' && (rule.preparation !== 'class-list' || rule.ability !== 'cha')) ||
    (classSlug === 'ranger' && (rule.preparation !== 'class-list' || rule.ability !== 'wis')) ||
    (isPact && (rule.preparation !== 'class-list' || rule.ability !== 'cha' || rule.pactSlotLevel !== 1))) {
    issues.push(issue('unsupported-caster-progression', 'levels.0.class', 'Прогресія заклинання цього класу не підтверджена.', 'unsupported'));
  }
  const divineOrder = build.choices.filter((choice) => choice.requirementId === 'class:cleric:divine-order');
  const order = classSlug === 'cleric' && divineOrder.length === 1 && divineOrder[0].selectedIds.length === 1 && divineOrder[0].source.sourceId === SRD_RULE_SOURCE.sourceId && divineOrder[0].source.verified
    ? divineOrder[0].selectedIds[0] : undefined;
  if (classSlug === 'cleric' && !['option:cleric-protector', 'option:cleric-thaumaturge'].includes(order ?? '')) {
    issues.push(issue('missing-divine-order', 'choices.class:cleric:divine-order', 'Оберіть божественний порядок Жерця.', 'missing'));
  }
  const primalOrder = build.choices.filter((choice) => choice.requirementId === 'class:druid:primal-order');
  const druidOrder = classSlug === 'druid' && primalOrder.length === 1 && primalOrder[0].selectedIds.length === 1 && primalOrder[0].source.sourceId === SRD_RULE_SOURCE.sourceId && primalOrder[0].source.verified
    ? primalOrder[0].selectedIds[0] : undefined;
  if (classSlug === 'druid' && !['option:druid-magician', 'option:druid-warden'].includes(druidOrder ?? '')) issues.push(issue('missing-primal-order', 'choices.class:druid:primal-order', 'Оберіть первісний порядок Друїда.', 'missing'));
  const cantrips: ContentId[] = [];
  const spellbook: ContentId[] = [];
  for (const selection of build.spells) {
    const spell = references.spells?.[selection.spell.id];
    if (selection.kind !== 'known' || selection.source.id !== classRule.id ||
      selection.source.source.sourceId !== SRD_RULE_SOURCE.sourceId || selection.source.source.ruleset !== 'srd-5.2.1' || !selection.source.source.verified ||
      selection.spell.source.sourceId !== SRD_RULE_SOURCE.sourceId || selection.spell.source.ruleset !== 'srd-5.2.1' || !selection.spell.source.verified ||
      !spell || spell.source.sourceId !== SRD_RULE_SOURCE.sourceId || !spell.classes.includes(classSlug) || ![0, 1].includes(spell.level)) {
      issues.push(issue('ineligible-class-spell', 'spells', 'Закляття не належить перевіреному списку цього класу або рівню.', 'violation'));
      continue;
    }
    (spell.level === 0 ? cantrips : spellbook).push(spell.id);
  }
  const expectedCantrips = (rule?.cantrips ?? 0) + (classSlug === 'cleric' && order === 'option:cleric-thaumaturge' || classSlug === 'druid' && druidOrder === 'option:druid-magician' ? 1 : 0);
  if (cantrips.length !== expectedCantrips || new Set(cantrips).size !== cantrips.length) issues.push(issue('invalid-cantrip-selection', 'spells', `Оберіть ${expectedCantrips} різні замовляння класу.`, 'missing'));
  if (classSlug === 'wizard' && (spellbook.length !== 6 || new Set(spellbook).size !== 6)) issues.push(issue('invalid-spellbook', 'spells', 'Книга заклять має містити шість різних заклять Чарівника 1 рівня.', 'missing'));
  if (classSlug !== 'wizard' && spellbook.length) issues.push(issue('class-has-no-spellbook', 'spells', 'Цей клас готує закляття зі свого списку, а не з книги.', 'violation'));
  const prepared = runtime?.preparedSpellIds ?? [];
  if (!runtime || prepared.length !== rule?.preparedSpells || new Set(prepared).size !== prepared.length || prepared.some((id) => {
    const spell = references.spells?.[id];
    return !spell || spell.level !== 1 || !spell.classes.includes(classSlug) || classSlug === 'wizard' && !spellbook.includes(id);
  })) issues.push(issue('invalid-prepared-spells', 'runtime.preparedSpellIds', `Підготуйте ${rule?.preparedSpells ?? 0} різні закляття 1 рівня зі списку класу.`, 'missing'));
  if (classSlug === 'druid' && prepared.includes('spell:speak-with-animals')) issues.push(issue('druid-granted-spell-duplicate', 'runtime.preparedSpellIds', 'Розмова з тваринами вже підготовлена рисою класу понад ліміт.', 'violation'));
  if (classSlug === 'ranger' && prepared.includes('spell:hunters-mark')) issues.push(issue('ranger-granted-spell-duplicate', 'runtime.preparedSpellIds', 'Мітка мисливця вже підготовлена рисою класу понад ліміт.', 'violation'));
  if (classSlug === 'druid' && (!references.spells?.['spell:speak-with-animals']?.classes.includes('druid') || references.spells['spell:speak-with-animals'].level !== 1)) issues.push(issue('missing-druidic-spell', 'spells', 'Не знайдено підтверджене закляття Друїдичної мови.', 'unsupported'));
  if (classSlug === 'ranger' && (!references.spells?.['spell:hunters-mark']?.classes.includes('ranger') || references.spells['spell:hunters-mark'].level !== 1)) issues.push(issue('missing-favored-enemy-spell', 'spells', 'Не знайдено підтверджену Мітку мисливця.', 'unsupported'));
  const spent = runtime?.spentSpellSlots ?? {};
  if (!runtime || Object.keys(spent).some((key) => key !== '1') || !Number.isInteger(spent['1'] ?? 0) || (spent['1'] ?? 0) < 0 || (spent['1'] ?? 0) > (rule?.slots ?? 0)) {
    issues.push(issue('invalid-spell-slot-state', 'runtime.spentSpellSlots', 'Кількість витрачених комірок перевищує прогресію класу.', 'violation'));
  }
  const indices = runtime?.spentSpellSlotIndices;
  if (indices !== undefined && (typeof indices !== 'object' || indices === null || Object.keys(indices).some((key) => key !== '1') || Object.entries(indices).some(([key, values]) => !Array.isArray(values) || values.length !== (spent[key] ?? 0) || new Set(values).size !== values.length || values.some((index) => !Number.isInteger(index) || index < 0 || index >= (rule?.slots ?? 0))))) {
    issues.push(issue('invalid-spell-slot-indices', 'runtime.spentSpellSlotIndices', 'Стан окремих комірок не відповідає кількості витрачених.', 'violation'));
  }
  if (!modifiers) issues.push(issue('missing-spellcasting-ability', 'abilities', 'Для магії потрібна підтверджена характеристика.', 'missing'));
  if (classSlug === 'wizard' && runtime && !runtime.inventory.some((item) => item.id === 'feature:wizard-spellbook' && item.customName === 'Книга заклять')) {
    issues.push(issue('missing-wizard-spellbook', 'runtime.inventory', 'Книга заклять Чарівника відсутня в початковому інвентарі.', 'missing'));
  }
  if (issues.length || !rule || !modifiers || !runtime) return { spellcasting: unresolved(), issues };
  const focusIds: ContentId[] = runtime.inventory.flatMap((item) => item.item && rule.focusItemIds?.includes(item.item.id) ? [item.item.id] : []);
  if (classSlug === 'wizard') focusIds.push('feature:wizard-spellbook');
  return { issues, spellcasting: resolved({ mode: rule.mode, ability: rule.ability, attackModifier: modifiers[rule.ability] + 2,
    saveDc: 8 + modifiers[rule.ability] + 2, cantripIds: cantrips, spellbookIds: spellbook,
    preparedSpellIds: prepared, alwaysPreparedSpellIds: classSlug === 'druid' ? ['spell:speak-with-animals'] : classSlug === 'ranger' ? ['spell:hunters-mark'] : [], slots: { '1': rule.slots }, spentSlots: { '1': spent['1'] ?? 0 }, focusIds,
    slotRecovery: isPact ? 'short-or-long-rest' : 'long-rest', ...(isPact ? { pactSlotLevel: rule.pactSlotLevel } : {}) }) };
}
