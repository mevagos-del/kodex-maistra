import { ABILITIES, type AbilityAllocation, type AbilityId, type AbilityIncrease, type AbilityScores, type CharacterBuild, type CharacterChoice, type CharacterRuntimeState, type CharacterSnapshot, type ContentId, type ContentRef, type FeatureResourceDefinition, type Grant, type LevelDecision, type LevelEvent, type ProficiencyGrant, type RuleResult, type RuleSource, type ValidationIssue, type ValidationResult } from './domain';
import { SRD_RULE_SOURCE, WARLOCK_PROGRESSION_INVOCATIONS, type BackgroundRule, type CharacterReferences } from './references';

const unresolved = <T>(reason: string, ...requiredData: string[]): RuleResult<T> => ({ status: 'unresolved', reason, requiredData });
const resolved = <T>(value: T, source: RuleSource = SRD_RULE_SOURCE): RuleResult<T> => ({ status: 'resolved', value, source });
const issue = (code: string, path: string, message: string): ValidationIssue => ({ code, path, message, severity: 'error', kind: code.startsWith('missing-') ? 'missing' : code.startsWith('unsupported-') || code.endsWith('-unverified') ? 'unsupported' : code.startsWith('manual-') ? 'manual' : 'violation' });
const isScore = (value: number) => Number.isInteger(value) && value >= 1 && value <= 30;

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
export const POINT_COST: Readonly<Record<number, number>> = Object.freeze({ 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 });

export function validateInventoryRuntime(runtime: CharacterRuntimeState, references: CharacterReferences): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const invalid = (code: string, message: string) => issues.push(issue(code, 'runtime.inventory', message));
  if (runtime.inventoryInitialized !== undefined && runtime.inventoryInitialized !== true) invalid('invalid-inventory-state', 'Стан інвентарю пошкоджений.');
  if (new Set(runtime.inventory.map((entry) => entry.id)).size !== runtime.inventory.length) invalid('duplicate-inventory-id', 'Повторюються ID предметів.');
  for (const entry of runtime.inventory) {
    if (!entry.id || !Number.isSafeInteger(entry.quantity) || entry.quantity < 1 || typeof entry.equipped !== 'boolean') invalid('invalid-inventory-entry', 'Предмет має некоректний стан.');
    if (entry.item) {
      if (entry.customName || !references.items?.[entry.item.id] || entry.item.source.ruleset !== 'srd-5.2.1' || !entry.item.source.verified || entry.item.source.sourceId !== SRD_RULE_SOURCE.sourceId) invalid('invalid-catalog-item', 'Посилання на предмет не підтверджене каталогом.');
    } else if (!entry.customName?.trim() || entry.equipped || entry.source.ruleset !== 'homebrew' && !(entry.id === 'feature:wizard-spellbook' && entry.customName === 'Книга заклять' && entry.source.sourceId === SRD_RULE_SOURCE.sourceId)) invalid('invalid-custom-item', 'Власний предмет не може давати ефект екіпірування.');
  }
  const currency = runtime.currencies;
  const units = ['pp', 'gp', 'ep', 'sp', 'cp'] as const;
  if (!currency || Object.keys(currency).some((key) => !units.includes(key as typeof units[number])) || units.some((unit) => !Number.isSafeInteger(currency[unit]) || currency[unit] < 0)) invalid('invalid-currency-balance', 'Баланс валют має некоректне значення.');
  if (runtime.inventoryHistory !== undefined && (!Array.isArray(runtime.inventoryHistory) || runtime.inventoryHistory.length > 100 || runtime.inventoryHistory.some((entry) => !entry.id || !entry.description || !Number.isFinite(Date.parse(entry.at))))) invalid('invalid-inventory-history', 'Журнал інвентарю пошкоджений.');
  return issues;
}

export function abilityModifier(score: number): number {
  if (!isScore(score)) throw new RangeError('Ability score must be an integer from 1 to 30');
  return Math.floor((score - 10) / 2);
}

export function proficiencyBonus(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > 20) throw new RangeError('Character level must be 1–20');
  return 2 + Math.floor((level - 1) / 4);
}

export function roll4d6DropLowest(random: () => number): { dice: [number, number, number, number]; score: number } {
  const dice = Array.from({ length: 4 }, () => {
    const result = random();
    if (!Number.isFinite(result) || result < 0 || result >= 1) throw new RangeError('Random source must yield [0, 1)');
    return Math.floor(result * 6) + 1;
  }) as [number, number, number, number];
  return { dice, score: dice.reduce((sum, die) => sum + die, 0) - Math.min(...dice) };
}

export function rollAbilityScores(random: () => number): { rolls: [number, number, number, number][]; scores: number[] } {
  const results = Array.from({ length: 6 }, () => roll4d6DropLowest(random));
  return { rolls: results.map((result) => result.dice), scores: results.map((result) => result.score) };
}

export function validateAbilityAllocation(allocation: AbilityAllocation): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (allocation.method !== 'manual' && (allocation.source.ruleset !== 'srd-5.2.1' || !allocation.source.verified || allocation.source.sourceId !== SRD_RULE_SOURCE.sourceId)) issues.push(issue('unsupported-ability-source', 'abilities.source', 'Метод характеристик не підтверджено SRD 5.2.1.'));
  const values = ABILITIES.map((key) => allocation.scores[key]);
  if (values.some((value) => !isScore(value))) issues.push(issue('invalid-ability-score', 'abilities.scores', 'Усі шість характеристик мають бути цілими числами від 1 до 30.'));
  if (allocation.method === 'standard-array' && [...values].sort((a, b) => a - b).join(',') !== [...STANDARD_ARRAY].sort((a, b) => a - b).join(',')) {
    issues.push(issue('invalid-standard-array', 'abilities.scores', 'Значення не відповідають стандартному масиву.'));
  }
  if (allocation.method === 'point-buy') {
    if (values.some((value) => !Object.hasOwn(POINT_COST, value))) issues.push(issue('invalid-point-buy-score', 'abilities.scores', 'Для розподілу очок допустимі значення 8–15.'));
    else if (values.reduce((sum, value) => sum + POINT_COST[value], 0) > 27) issues.push(issue('invalid-point-budget', 'abilities.scores', 'Не можна витратити понад 27 очок.'));
  }
  if (allocation.method === 'rolled-4d6') {
    if (allocation.rolls?.length !== 6 || allocation.rolls.some((roll) => roll.length !== 4 || roll.some((die) => !Number.isInteger(die) || die < 1 || die > 6))) {
      issues.push(issue('invalid-rolls', 'abilities.rolls', 'Потрібні шість перевірених кидків 4к6.'));
    } else {
      const totals = allocation.rolls.map((roll) => roll.reduce((sum, die) => sum + die, 0) - Math.min(...roll));
      if ([...totals].sort((a, b) => a - b).join(',') !== [...values].sort((a, b) => a - b).join(',')) issues.push(issue('roll-allocation-mismatch', 'abilities.scores', 'Розподіл не відповідає результатам кидків.'));
    }
  }
  if (allocation.method === 'manual' && allocation.source.ruleset !== 'homebrew') issues.push(issue('manual-source', 'abilities.source', 'Ручні значення потрібно явно позначити як власне правило.'));
  return { valid: issues.length === 0, issues };
}

export function validateBackgroundIncreases(background: BackgroundRule, increases: readonly AbilityIncrease[]): ValidationResult {
  const issues: ValidationIssue[] = [];
  const allowed = new Set(background.abilityChoices);
  const used = new Set<AbilityId>();
  for (const increase of increases) {
    if (!allowed.has(increase.ability) || used.has(increase.ability) || !Number.isInteger(increase.amount) || increase.amount < 1 || increase.amount > 2) {
      issues.push(issue('invalid-background-increase', 'background.increases', 'Бонус має стосуватися різних характеристик передісторії.'));
    }
    used.add(increase.ability);
  }
  const amounts = increases.map((increase) => increase.amount).sort().join(',');
  if (amounts !== '1,2' && amounts !== '1,1,1') issues.push(issue('invalid-background-pattern', 'background.increases', 'Виберіть +2/+1 або +1/+1/+1.'));
  return { valid: issues.length === 0, issues };
}

export function applyBackgroundIncreases(base: AbilityScores, background: BackgroundRule, increases: readonly AbilityIncrease[]): RuleResult<AbilityScores> {
  const validation = validateBackgroundIncreases(background, increases);
  if (!validation.valid) return unresolved('Неправильний вибір підвищень передісторії.', 'background.increases');
  const scores = { ...base };
  for (const increase of increases) scores[increase.ability] += increase.amount;
  if (ABILITIES.some((ability) => scores[ability] > 20)) return unresolved('Після бонусів передісторії значення не може перевищувати 20.', 'background.increases');
  return resolved(scores, background.source);
}

export function validateLevelOrder(levels: readonly LevelEvent[], references: CharacterReferences, ruleset: CharacterBuild['ruleset'] = 'srd-5.2.1', referenceVersion?: string): ValidationResult {
  const issues: ValidationIssue[] = [];
  const perClass: Record<string, number> = {};
  if (!Array.isArray(levels) || levels.length > 20) return { valid: false, issues: [issue('too-many-levels', 'levels', 'Максимальний рівень персонажа — 20.')] };
  const choiceIds = new Set<string>();
  levels.forEach((event, index) => {
    const path = `levels.${index}`;
    if (!event || !Number.isInteger(event.characterLevel) || event.characterLevel !== index + 1) issues.push(issue('invalid-level-order', path, 'Рівні персонажа мають іти послідовно.'));
    if (!event || !event.class) return;
    const classId = event?.class?.id;
    const classRule = classId ? references.classes[classId] : undefined;
    if (!classId || !classRule?.source || event.class.source?.ruleset !== ruleset || !event.class.source.verified || event.class.source.sourceId !== classRule.source.sourceId)
      issues.push(issue('unsupported-class', `${path}.class`, 'Клас не підтверджено для цього набору правил.'));
    if (classId) perClass[classId] = (perClass[classId] ?? 0) + 1;
    if (!Number.isInteger(event?.classLevel) || event.classLevel !== perClass[classId] || event.classLevel < 1 || event.classLevel > 20)
      issues.push(issue('invalid-class-level', `${path}.classLevel`, 'Рівень класу не відповідає історії.'));
    if (event.rulesetVersion !== undefined && referenceVersion !== undefined && event.rulesetVersion !== referenceVersion)
      issues.push(issue('event-ruleset-mismatch', `${path}.rulesetVersion`, 'Версія джерела події не відповідає збірці.'));
    if (index > 0 && (!event.hp || !Number.isInteger(event.hp.amount) || event.hp.amount < 1 || event.hp.source?.ruleset !== ruleset || !event.hp.source.verified || !event.hp.source.sourceId))
      issues.push(issue('invalid-hp-advancement', `${path}.hp`, 'Для нового рівня потрібне підтверджене рішення про хіти.'));
    if (event.hp && (!['fixed', 'rolled', 'manual'].includes(event.hp.method) || !Number.isInteger(event.hp.amount) || event.hp.amount < 1))
      issues.push(issue('invalid-hp-advancement', `${path}.hp`, 'Некоректний приріст хітів.'));
    if (event.subclass && (typeof event.subclass.id !== 'string' || !event.subclass.id.startsWith('subclass:') || event.subclass.source?.ruleset !== ruleset || !event.subclass.source.verified))
      issues.push(issue('invalid-subclass', `${path}.subclass`, 'Некоректне джерело підкласу.'));
    const supportedFighter = levels.every((level) => level?.class?.id === 'class:fighter') && ruleset === 'srd-5.2.1';
    const supportedWizard = levels.every((level) => level?.class?.id === 'class:wizard') && ruleset === 'srd-5.2.1';
    const supportedWarlock = levels.every((level) => level?.class?.id === 'class:warlock') && ruleset === 'srd-5.2.1';
    const supportedRogue = levels.every((level) => level?.class?.id === 'class:rogue') && ruleset === 'srd-5.2.1';
    if (event.subclass && !(ruleset === 'srd-5.2.1' && index === 2 && event.subclass.source.sourceId === classRule?.source.sourceId &&
      (classRule?.preparedSubclass?.id === event.subclass.id || supportedFighter && event.subclass.id === 'subclass:fighter-champion' || supportedWizard && event.subclass.id === 'subclass:wizard-evoker' || supportedWarlock && event.subclass.id === 'subclass:warlock-fiend' || classRule?.martialSubclass?.id === event.subclass.id || supportedRogue && event.subclass.id === 'subclass:rogue-thief')))
      issues.push(issue('subclass-unverified', `${path}.subclass`, 'Цей підклас або рівень підкласу ще не підтримується.'));
    if (supportedFighter && index > 0) {
      if (event.hp?.method === 'fixed' && event.hp.amount !== 6 || event.hp?.method === 'rolled' && (event.hp.amount < 1 || event.hp.amount > 10) || event.hp?.method === 'manual' || event.hp?.source.sourceId !== classRule?.source.sourceId)
        issues.push(issue('invalid-fighter-hp', `${path}.hp`, 'Оберіть 6 або підтверджений результат к10 від 1 до 10.'));
      if (index === 2 && !event.subclass) issues.push(issue('missing-fighter-subclass', `${path}.subclass`, 'На третьому рівні оберіть підтриманий підклас.'));
      if (index !== 2 && event.subclass) issues.push(issue('unexpected-fighter-subclass', `${path}.subclass`, 'Підклас обирають лише на третьому рівні.'));
      if (index === 3) {
        const increases: readonly AbilityIncrease[] = event.abilityIncreases ?? [];
        if (!(increases.length === 1 && increases[0].amount === 2 || increases.length === 2 && increases.every((entry: AbilityIncrease) => entry.amount === 1) && increases[0].ability !== increases[1].ability) || increases.some((entry: AbilityIncrease) => !ABILITIES.includes(entry.ability)))
          issues.push(issue('invalid-fighter-asi', `${path}.abilityIncreases`, 'Розподіліть +2 до однієї або +1 до двох різних характеристик.'));
        const mastery = event.choices.filter((choice: CharacterChoice) => choice.requirementId === 'class:fighter:weapon-mastery-4');
        const selected = mastery[0]?.selectedIds;
        if (mastery.length !== 1 || selected?.length !== 1 || !references.items?.[selected[0]]?.weaponCategory)
          issues.push(issue('missing-fighter-mastery', `${path}.choices`, 'Оберіть четвертий вид зброї для Майстерності.'));
      } else if (event.abilityIncreases?.length) issues.push(issue('unexpected-fighter-asi', `${path}.abilityIncreases`, 'Підвищення характеристик доступне на четвертому рівні.'));
      if (index !== 3 && event.choices.length || event.decisions?.length) issues.push(issue('unsupported-fighter-decision', path, 'Додаткові рішення цього рівня ще не підтримуються.'));
    }
    if (supportedWizard && index > 0) {
      if (event.hp?.method === 'fixed' && event.hp.amount !== 4 || event.hp?.method === 'rolled' && (event.hp.amount < 1 || event.hp.amount > 6) || event.hp?.method === 'manual' || event.hp?.source.sourceId !== classRule?.source.sourceId)
        issues.push(issue('invalid-wizard-hp', `${path}.hp`, 'Оберіть 4 або підтверджений результат к6 від 1 до 6.'));
      if (index === 2 && !event.subclass) issues.push(issue('missing-wizard-subclass', `${path}.subclass`, 'На третьому рівні оберіть підтриманий підклас Чарівника.'));
      if (index !== 2 && event.subclass) issues.push(issue('unexpected-wizard-subclass', `${path}.subclass`, 'Підклас Чарівника обирають на третьому рівні.'));
      const scholar = event.choices.filter((choice: CharacterChoice) => choice.requirementId === 'class:wizard:scholar');
      if (index === 1 && (scholar.length !== 1 || scholar[0].selectedIds.length !== 1)) issues.push(issue('missing-wizard-scholar', `${path}.choices`, 'Оберіть навичку Науковця для Експертизи.'));
      if (event.choices.length !== (index === 1 ? 1 : 0)) issues.push(issue('unsupported-wizard-choice', `${path}.choices`, 'Цей вибір Чарівника не підтримується.'));
      if (index === 3) {
        const increases = event.abilityIncreases ?? [];
        if (!(increases.length === 1 && increases[0].amount === 2 || increases.length === 2 && increases.every((entry: AbilityIncrease) => entry.amount === 1) && increases[0].ability !== increases[1].ability) || increases.some((entry: AbilityIncrease) => !ABILITIES.includes(entry.ability)))
          issues.push(issue('invalid-wizard-asi', `${path}.abilityIncreases`, 'Розподіліть +2 до однієї або +1 до двох різних характеристик.'));
      } else if (event.abilityIncreases?.length) issues.push(issue('unexpected-wizard-asi', `${path}.abilityIncreases`, 'Підвищення характеристик доступне на четвертому рівні.'));
      const expected: Record<string, number> = { 'class:wizard:spellbook': 2, 'class:wizard:prepared': [0, 5, 6, 7, 9][index],
        ...(index === 2 ? { 'class:wizard:evoker-savant': 2 } : {}), ...(index === 3 ? { 'class:wizard:cantrip': 1 } : {}),
        ...([2, 4].includes(index) ? { 'class:wizard:evoker-new-slot': 1 } : {}) };
      const decisionsForLevel = event.decisions ?? [];
      if (decisionsForLevel.length !== Object.keys(expected).length || decisionsForLevel.some((decision: LevelDecision) => expected[decision.requirementId] !== decision.selected.length ||
        (decision.requirementId === 'class:wizard:prepared' ? decision.kind !== 'spell-prepared' : decision.kind !== 'spell-known')) ||
        Object.keys(expected).some((key) => decisionsForLevel.filter((decision: LevelDecision) => decision.requirementId === key).length !== 1))
        issues.push(issue('missing-wizard-decisions', `${path}.decisions`, 'Завершіть вибір книги, підготовки й замовлянь для нового рівня.'));
    }
    if (supportedWarlock && index > 0) {
      const row = classRule?.warlockLevels?.[index];
      const previous = classRule?.warlockLevels?.[index - 1];
      if (event.hp?.method === 'fixed' && event.hp.amount !== 5 || event.hp?.method === 'rolled' && (event.hp.amount < 1 || event.hp.amount > 8) || event.hp?.method === 'manual' || event.hp?.source.sourceId !== classRule?.source.sourceId)
        issues.push(issue('invalid-warlock-hp', `${path}.hp`, 'Оберіть 5 або підтверджений результат к8 від 1 до 8.'));
      if (index === 2 && event.subclass?.id !== 'subclass:warlock-fiend') issues.push(issue('missing-warlock-subclass', `${path}.subclass`, 'На третьому рівні оберіть підтриманого Покровителя: Нечистого.'));
      if (index !== 2 && event.subclass) issues.push(issue('unexpected-warlock-subclass', `${path}.subclass`, 'Покровителя обирають на третьому рівні.'));
      const invocations = event.choices.filter((choice: CharacterChoice) => choice.requirementId === 'class:warlock:invocations');
      const selected = invocations[0]?.selectedIds ?? [];
      if (!row || invocations.length !== 1 || event.choices.length !== 1 || selected.length !== row.invocations || new Set(selected).size !== selected.length ||
        selected.some((id: ContentId) => !WARLOCK_PROGRESSION_INVOCATIONS.some((entry) => entry.id === id && entry.minimumLevel <= index + 1)))
        issues.push(issue('invalid-warlock-invocations', `${path}.choices`, 'Оберіть підтверджені інвокації у кількості для рівня.'));
      const decisions = event.decisions ?? [];
      const cantrip = decisions.filter((decision: LevelDecision) => decision.requirementId === 'class:warlock:cantrips');
      const prepared = decisions.filter((decision: LevelDecision) => decision.requirementId === 'class:warlock:prepared');
      if (!row || cantrip.length !== 1 || prepared.length !== 1 || decisions.length !== 2 ||
        cantrip[0].kind !== 'spell-known' || prepared[0].kind !== 'spell-prepared' ||
        cantrip[0].selected.length !== row.cantrips || prepared[0].selected.length !== row.preparedSpells ||
        !previous || row.preparedSpells !== previous.preparedSpells + 1)
        issues.push(issue('missing-warlock-spells', `${path}.decisions`, 'Оберіть замовляння та підготовлені закляття згідно з прогресією.'));
      if (index === 3) {
        const increases = event.abilityIncreases ?? [];
        if (!(increases.length === 1 && increases[0].amount === 2 || increases.length === 2 && increases.every((entry: AbilityIncrease) => entry.amount === 1) && increases[0].ability !== increases[1].ability) || increases.some((entry: AbilityIncrease) => !ABILITIES.includes(entry.ability)))
          issues.push(issue('invalid-warlock-asi', `${path}.abilityIncreases`, 'Розподіліть +2 до однієї або +1 до двох характеристик.'));
      } else if (event.abilityIncreases?.length) issues.push(issue('unexpected-warlock-asi', `${path}.abilityIncreases`, 'Підвищення характеристик доступне на четвертому рівні.'));
    }
    if (!Array.isArray(event.choices) || event.decisions !== undefined && !Array.isArray(event.decisions)) {
      issues.push(issue('invalid-level-decisions', path, 'Рішення рівня мають бути списками.'));
      return;
    }
    for (const choice of event.choices) {
      const owner = typeof choice?.requirementId === 'string' && (choice.requirementId.startsWith(`${classId}:`) || choice.requirementId.startsWith(`level:${event.characterLevel}:`));
      if (!owner || !Array.isArray(choice.selectedIds) || !choice.source?.verified || !choice.source.sourceId || choice.source.ruleset !== ruleset ||
        new Set(choice.selectedIds).size !== choice.selectedIds.length || choiceIds.has(`${event.characterLevel}:${choice.requirementId}`))
        issues.push(issue('invalid-level-choice', `${path}.choices`, 'Повторний або непідтверджений вибір рівня.'));
      if (choice?.requirementId) choiceIds.add(`${event.characterLevel}:${choice.requirementId}`);
    }
    const decisions = new Set<string>();
    for (const decision of event.decisions ?? []) {
      const prefixes: Record<string, string> = { feature: 'feature:', proficiency: '', 'ability-increase': 'option:', feat: 'feat:', 'spell-known': 'spell:', 'spell-prepared': 'spell:', resource: 'feature:' };
      const prefix = prefixes[decision?.kind ?? ''];
      const owner = typeof decision?.requirementId === 'string' && (decision.requirementId.startsWith(`${classId}:`) || decision.requirementId.startsWith(`level:${event.characterLevel}:`));
      if (!owner || prefix === undefined || !Array.isArray(decision.selected) || !decision.selected.length ||
        !decision.source?.verified || !decision.source.sourceId || decision.source.ruleset !== ruleset || decisions.has(`${decision.kind}:${decision.requirementId}`) ||
        decision.selected.some((ref: ContentRef) => !ref?.id?.startsWith(prefix) || !ref.source?.verified || !ref.source.sourceId || ref.source.ruleset !== ruleset ||
          (ref.id.startsWith('feat:') && (!references.feats?.[ref.id] || references.feats[ref.id].source.sourceId !== ref.source.sourceId)) ||
          (ref.id.startsWith('spell:') && (!references.spells?.[ref.id] || references.spells[ref.id].source.sourceId !== ref.source.sourceId))) ||
        new Set(decision.selected.map((ref: ContentRef) => ref.id)).size !== decision.selected.length)
        issues.push(issue('invalid-level-decision', `${path}.decisions`, 'Рішення рівня має бути унікальним і підтвердженим.'));
      if (decision) decisions.add(`${decision.kind}:${decision.requirementId}`);
    }
  });
  const additionalProgression = levels.length <= 5 && levels.every((event) => ['class:paladin', 'class:ranger', 'class:bard', 'class:cleric', 'class:druid', 'class:sorcerer'].includes(event?.class?.id)) ||
    levels.length <= 5 && levels.every((event) => ['class:rogue', 'class:barbarian', 'class:monk'].includes(event?.class?.id));
  if (levels.length > 1 && !((additionalProgression || levels.length <= 5 && (levels.every((event) => event?.class?.id === 'class:fighter') || levels.every((event) => event?.class?.id === 'class:wizard') || levels.every((event) => event?.class?.id === 'class:warlock'))) && ruleset === 'srd-5.2.1'))
    issues.push(issue('higher-level-unverified', 'levels', 'Розрахунки цих рівнів ще не підтверджені.'));
  if (Object.keys(perClass).length > 1) issues.push(issue('multiclass-unverified', 'levels', 'Вимоги мультикласу та отримані володіння ще не перевіряються рушієм.'));
  return { valid: issues.length === 0, issues };
}

export function classLevels(levels: readonly LevelEvent[]): Readonly<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const event of levels) result[event.class.id] = (result[event.class.id] ?? 0) + 1;
  return result;
}

export type ChoiceRequirement = { id: string; minimum: number; maximum: number; allowedIds: readonly ContentId[] };
export function validateChoices(choices: readonly CharacterChoice[], requirements: readonly ChoiceRequirement[]): ValidationResult {
  const issues: ValidationIssue[] = [];
  const known = new Set(requirements.map((requirement) => requirement.id));
  if (choices.some((choice) => !known.has(choice.requirementId))) issues.push(issue('unknown-choice', 'choices', 'Вибір не має підтвердженої вимоги.'));
  for (const requirement of requirements) {
    const matches = choices.filter((choice) => choice.requirementId === requirement.id);
    const selected = matches.flatMap((choice) => choice.selectedIds);
    if (selected.length < requirement.minimum || selected.length > requirement.maximum || matches.length > 1) issues.push(issue('choice-count', `choices.${requirement.id}`, 'Необхідно завершити вибір у дозволених межах.'));
    if (selected.some((id) => !requirement.allowedIds.includes(id)) || new Set(selected).size !== selected.length) issues.push(issue('invalid-choice', `choices.${requirement.id}`, 'Вибрано недоступну або повторну опцію.'));
  }
  return { valid: issues.length === 0, issues };
}

export type RulePrerequisite =
  | { kind: 'level'; minimum: number }
  | { kind: 'ability'; ability: AbilityId; minimum: number }
  | { kind: 'feature'; id: ContentId };
export function checkPrerequisites(prerequisites: readonly RulePrerequisite[], level: number, abilities: RuleResult<AbilityScores>, grants: readonly Grant[]): RuleResult<boolean> {
  if (!Number.isInteger(level) || level < 1 || level > 20) return unresolved('Рівень персонажа не підтверджено.', 'levels');
  for (const prerequisite of prerequisites) {
    if (prerequisite.kind === 'level') {
      if (level < prerequisite.minimum) return resolved(false);
    } else if (prerequisite.kind === 'ability') {
      if (abilities.status !== 'resolved') return unresolved('Характеристики ще не перевірені.', 'abilities');
      if (abilities.value[prerequisite.ability] < prerequisite.minimum) return resolved(false);
    } else if (!grants.some((grant) => grant.kind === 'feature' && grant.id === prerequisite.id && grant.source.source.ruleset === 'srd-5.2.1' && grant.source.source.verified)) {
      return unresolved('Наявність потрібного уміння не підтверджено.', prerequisite.id);
    }
  }
  return resolved(true);
}

export function resolveProficiencyGrants(grants: readonly { id: ContentId; kind: 'skill' | 'tool'; source: ContentRef }[]): ProficiencyGrant[] {
  const resolved = new Map<string, ProficiencyGrant>();
  for (const grant of grants) {
    const key = `${grant.kind}:${grant.id}`;
    const prior = resolved.get(key);
    if (!prior) resolved.set(key, { id: grant.id, kind: grant.kind, sources: [grant.source] });
    else if (!prior.sources.some((source) => source.id === grant.source.id && source.source.sourceId === grant.source.source.sourceId)) {
      resolved.set(key, { ...prior, sources: [...prior.sources, grant.source] });
    }
  }
  return [...resolved.values()];
}

export function dedupeGrants(grants: readonly Grant[]): { grants: Grant[]; conflicts: ValidationIssue[] } {
  const result: Grant[] = [];
  const conflicts: ValidationIssue[] = [];
  const seen = new Set<string>();
  for (const grant of grants) {
    const key = `${grant.kind}:${grant.id}`;
    if (seen.has(key)) {
      if (grant.kind !== 'proficiency' || result.some((entry) => entry.kind === grant.kind && entry.id === grant.id && entry.source.id === grant.source.id)) {
        conflicts.push(issue('duplicate-grant', `grants.${key}`, 'Повторне надання з того самого джерела або неволодіння потребує перевірки.'));
      }
      continue;
    }
    seen.add(key);
    result.push(grant);
  }
  return { grants: result, conflicts };
}

export function skillBonus(abilityScore: number, characterLevel: number, rank: 0 | 1 | 2): number {
  return abilityModifier(abilityScore) + proficiencyBonus(characterLevel) * rank;
}

export function validateDraft(build: CharacterBuild, references: CharacterReferences): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (build.schemaVersion !== 1 || build.progressionVersion !== undefined && build.progressionVersion !== 1)
    issues.push(issue('unsupported-build-version', 'schemaVersion', 'Версія збірки персонажа невідома.'));
  if (!build.name.trim()) issues.push(issue('missing-name', 'name', 'Вкажіть ім’я персонажа.'));
  if (!build.referenceVersion.trim()) issues.push(issue('missing-reference-version', 'referenceVersion', 'Потрібна версія довідника.'));
  if (build.ruleset !== 'srd-5.2.1') issues.push(issue('unsupported-ruleset', 'ruleset', 'Власні правила потребують окремого підтвердження.'));
  if (!build.species || !references.species[build.species.id]) issues.push(issue('missing-species', 'species', 'Оберіть підтверджений вид.'));
  else if (build.species.source.ruleset !== references.species[build.species.id].source.ruleset || !build.species.source.verified || build.species.source.sourceId !== references.species[build.species.id].source.sourceId) issues.push(issue('species-source-mismatch', 'species.source', 'Джерело виду не збігається з довідником.'));
  if (!build.background || !references.backgrounds[build.background.background.id]) issues.push(issue('missing-background', 'background', 'Оберіть підтверджену передісторію.'));
  else if (build.background.background.source.ruleset !== references.backgrounds[build.background.background.id].source.ruleset || !build.background.background.source.verified || build.background.background.source.sourceId !== references.backgrounds[build.background.background.id].source.sourceId) issues.push(issue('background-source-mismatch', 'background.background.source', 'Джерело передісторії не збігається з довідником.'));
  if (!build.abilities) issues.push(issue('missing-abilities', 'abilities', 'Розподіліть характеристики.'));
  else issues.push(...validateAbilityAllocation(build.abilities).issues);
  if (!build.levels.length) issues.push(issue('missing-class', 'levels', 'Оберіть перший рівень класу.'));
  issues.push(...validateLevelOrder(build.levels, references, build.ruleset, build.referenceVersion).issues);
  issues.push(...dedupeGrants(build.grants).conflicts);
  if (build.background) {
    const background = references.backgrounds[build.background.background.id];
    if (background) {
      issues.push(...validateBackgroundIncreases(background, build.background.increases).issues);
      if (build.background.feat?.id !== background.originFeatId || build.background.feat.source.ruleset !== background.source.ruleset || !build.background.feat.source.verified || build.background.feat.source.sourceId !== background.source.sourceId) issues.push(issue('missing-origin-feat', 'background.feat', 'Риса походження не відповідає передісторії.'));
      if (background.originFeatSpellList && build.background.originFeatSpellList !== background.originFeatSpellList) issues.push(issue('missing-origin-feat-list', 'background.originFeatSpellList', 'Список заклять риси походження не відповідає передісторії.'));
      if (build.background.skillIds.length !== 2 || background.skillIds.some((id) => !build.background?.skillIds.includes(id))) issues.push(issue('missing-background-skills', 'background.skillIds', 'Не додано навички передісторії.'));
      if (!build.background.toolIds.includes(background.toolId)) issues.push(issue('missing-background-tool', 'background.toolIds', 'Не додано інструмент передісторії.'));
      if (background.toolKindRequired && !build.background.toolKind?.trim()) issues.push(issue('missing-tool-kind', 'background.toolKind', 'Оберіть конкретний вид ігрового набору.'));
      if (background.equipmentChoices.length && !background.equipmentChoices.includes(build.background.equipmentChoiceId ?? '')) issues.push(issue('missing-background-equipment', 'background.equipmentChoiceId', 'Не вибрано спорядження передісторії.'));
    }
  }
  if (build.overrides.some((override) => !override.reason.trim() || override.source.ruleset !== 'homebrew')) issues.push(issue('invalid-override', 'overrides', 'Ручні зміни потребують причини та позначки власного правила.'));
  if (build.spells.some((entry) => entry.spell.source.ruleset !== 'srd-5.2.1' && build.ruleset === 'srd-5.2.1')) issues.push(issue('unsupported-spell-source', 'spells', 'Закляття не підтверджено для цього набору правил.'));
  return { valid: issues.length === 0, issues };
}

export function validateRuntimeResources(runtime: CharacterRuntimeState, definitions: readonly FeatureResourceDefinition[]): ValidationResult {
  const issues: ValidationIssue[] = [];
  const expected = new Map(definitions.map((entry) => [entry.id, entry]));
  if (runtime.resources.length !== expected.size || runtime.resources.some((entry) => {
    const definition = expected.get(entry.id);
    return !definition || entry.maximum !== definition.maximum || entry.recovery !== (definition.shortRestRestore ? 'short-rest' : 'long-rest');
  })) issues.push(issue('resource-mismatch', 'runtime.resources', 'Ресурси не відповідають підтвердженим умінням персонажа.'));
  return { valid: issues.length === 0, issues };
}

export function validateRuntimeState(runtime: CharacterRuntimeState): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (runtime.progressionVersion !== undefined && runtime.progressionVersion !== 1)
    issues.push(issue('unsupported-runtime-version', 'runtime.progressionVersion', 'Версія стану персонажа невідома.'));
  if (new Set(runtime.resources.map((entry) => entry.id)).size !== runtime.resources.length || runtime.resources.some((entry) => !Number.isInteger(entry.maximum) || entry.maximum < 0 || !Number.isInteger(entry.current) || entry.current < 0 || entry.current > entry.maximum)) issues.push(issue('invalid-resource-state', 'runtime.resources', 'Ресурси мають цілі значення в межах підтвердженого максимуму.'));
  if (runtime.inventory.some((entry) => !Number.isInteger(entry.quantity) || entry.quantity < 1)) issues.push(issue('invalid-inventory', 'runtime.inventory', 'Кількість предметів має бути додатним цілим числом.'));
  if (Object.values(runtime.currencies).some((amount) => !Number.isInteger(amount) || amount < 0)) issues.push(issue('invalid-currency', 'runtime.currencies', 'Валюти не можуть бути від’ємними або дробовими.'));
  if (runtime.currentHp !== undefined && (!Number.isInteger(runtime.currentHp) || runtime.currentHp < 0)) issues.push(issue('invalid-current-hp', 'runtime.currentHp', 'Поточні хіти не можуть бути від’ємними або дробовими.'));
  if (!Number.isInteger(runtime.temporaryHp) || runtime.temporaryHp < 0) issues.push(issue('invalid-temporary-hp', 'runtime.temporaryHp', 'Тимчасові хіти не можуть бути від’ємними або дробовими.'));
  if (new Set(runtime.preparedSpellIds).size !== runtime.preparedSpellIds.length) issues.push(issue('duplicate-prepared-spell', 'runtime.preparedSpellIds', 'Закляття підготовлене більше одного разу.'));
  return { valid: issues.length === 0, issues };
}

export function deriveCharacter(build: CharacterBuild, references: CharacterReferences): CharacterSnapshot {
  const validation = validateDraft(build, references);
  const level = build.levels.length;
  let abilities: RuleResult<AbilityScores> = unresolved('Характеристики або передісторію не завершено.', 'abilities', 'background');
  if (build.ruleset === 'srd-5.2.1' && build.abilities && validateAbilityAllocation(build.abilities).valid && build.background) {
    const background = references.backgrounds[build.background.background.id];
    if (background && build.background.background.source.ruleset === background.source.ruleset && build.background.background.source.verified && build.background.background.source.sourceId === background.source.sourceId) {
      const increased = applyBackgroundIncreases(build.abilities.scores, background, build.background.increases);
      abilities = build.abilities.method === 'manual' && increased.status === 'resolved'
        ? { status: 'manual', value: increased.value, reason: 'Ручні характеристики потребують окремого схвалення.', source: build.abilities.source }
        : increased;
    }
  }
  const modifiers = abilities.status === 'resolved'
    ? resolved(Object.fromEntries(ABILITIES.map((key) => [key, abilityModifier(abilities.value[key])])) as AbilityScores, abilities.source)
    : unresolved<AbilityScores>('Потрібні перевірені характеристики.', 'abilities');
  return {
    schemaVersion: build.schemaVersion, ruleset: build.ruleset, characterId: build.id, name: build.name,
    level, classLevels: classLevels(build.levels), abilities, abilityModifiers: modifiers,
    proficiencyBonus: level === 1 && validation.issues.every((entry) => !entry.code.startsWith('invalid-level') && entry.code !== 'unsupported-class')
      ? resolved(proficiencyBonus(level)) : unresolved('Прогресію рівня ще не підтверджено.', 'levels'),
    skills: unresolved('Відсутня повна модель джерел володіння та здібностей навичок.', 'skill-grants', 'skill-abilities'),
    hpMaximum: unresolved('Потрібні структуровані HP кожного класового рівня і всі модифікатори.', 'hit-dice', 'hp-level-events', 'features'),
    armorClass: unresolved('Потрібні екіпірування й повна модель захисту.', 'armor', 'features'),
    spellcasting: unresolved('Потрібні правила підготовки, Pact Magic і мультикласової магії.', 'spellcasting-rules'),
    validation,
  };
}
