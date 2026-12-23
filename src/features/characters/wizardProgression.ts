import { type CharacterBuild, type CharacterRuntimeState, type CharacterSnapshot, type ContentId, type RuleResult, type ValidationIssue } from './domain';
import { deriveFighterLevelOne } from './fighterLevelOne';
import { deriveLevelOneCharacter } from './levelOne';
import { progressionAbilities, progressionHp, progressionSaves, progressionSkills } from './progressionMath';
import { SRD_RULE_SOURCE, type CharacterReferences } from './references';
import { validateLevelOrder, validateRuntimeResources, validateRuntimeState } from './rules';

const resolved = <T>(value: T): RuleResult<T> => ({ status: 'resolved', value, source: SRD_RULE_SOURCE });
const issue = (code: string, path: string, message: string): ValidationIssue => ({ code, path, message, kind: code.startsWith('missing') ? 'missing' : 'violation', severity: 'error' });
const scholarSkills: ContentId[] = ['skill:arcana', 'skill:history', 'skill:investigation', 'skill:medicine', 'skill:nature', 'skill:religion'];

export function deriveWizardProgression(build: CharacterBuild, references: CharacterReferences, runtime?: CharacterRuntimeState): CharacterSnapshot {
  const firstBuild = { ...build, levels: build.levels.slice(0, 1) };
  const firstRaw = deriveLevelOneCharacter(firstBuild, references, undefined, build.levels.length);
  const levelOneSpells = build.spells.filter((entry) => references.spells?.[entry.spell.id]?.level === 1).map((entry) => entry.spell.id);
  const firstResources = firstRaw.featureResources;
  const projected = runtime && firstResources?.status === 'resolved' ? { ...runtime,
    currentHp: firstRaw.hpMaximum.status === 'resolved' ? Math.min(runtime.currentHp ?? firstRaw.hpMaximum.value, firstRaw.hpMaximum.value) : runtime.currentHp,
    resources: firstResources.value.map((entry) => ({ id: entry.id, maximum: entry.maximum, current: entry.maximum, recovery: entry.shortRestRestore ? 'short-rest' as const : 'long-rest' as const })),
    preparedSpellIds: levelOneSpells.slice(0, 4), spentSpellSlots: { '1': 0 }, spentSpellSlotIndices: { '1': [] },
  } : runtime;
  const base = deriveLevelOneCharacter(firstBuild, references, projected, build.levels.length);
  const issues: ValidationIssue[] = [...base.validation.issues, ...validateLevelOrder(build.levels, references, build.ruleset, build.referenceVersion).issues];
  const level = build.levels.length;
  const classRule = references.classes['class:wizard'];
  const row = classRule?.wizardLevels?.find((entry) => entry.level === level);
  if (!classRule || !row || classRule.hitDie !== 6 || classRule.wizardLevels?.length !== 5 ||
    classRule.wizardLevels.some((entry, index) => entry.level !== index + 1 || !Number.isInteger(entry.proficiencyBonus) || !Number.isInteger(entry.preparedSpells) || !Number.isInteger(entry.cantrips)))
    issues.push(issue('unverified-wizard-table', 'levels', 'Таблиця прогресії Чарівника не підтверджена.'));
  if (!runtime || !row || !classRule || base.abilities.status !== 'resolved' || base.abilityModifiers.status !== 'resolved' ||
    base.hpMaximum.status !== 'resolved' || base.skills.status !== 'resolved' || base.savingThrows?.status !== 'resolved' ||
    base.classFeatures?.status !== 'resolved' || base.featureResources?.status !== 'resolved' || base.baseProficiencies?.status !== 'resolved') {
    return { ...base, level, classLevels: { 'class:wizard': level }, validation: { valid: false, issues: [...issues, issue('missing-wizard-base', 'levels', 'Потрібен повний перевірений Чарівник першого рівня.')] } };
  }
  const firstModifiers = base.abilityModifiers.value;
  const { scores, modifiers, delta, withinCap } = progressionAbilities(build, base.abilities.value, firstModifiers);
  if (!withinCap) issues.push(issue('wizard-asi-cap', 'levels.3.abilityIncreases', 'Характеристика не може перевищувати 20.'));
  const maximumHp = progressionHp(build, base.hpMaximum.value, firstModifiers.con, modifiers.con);
  if (runtime.currentHp !== undefined && runtime.currentHp > maximumHp) issues.push(issue('current-hp-above-maximum', 'runtime.currentHp', 'Поточні хіти перевищують максимум.'));

  const spellbook = build.spells.filter((entry) => references.spells?.[entry.spell.id]?.level === 1).map((entry) => entry.spell.id);
  const cantrips = build.spells.filter((entry) => references.spells?.[entry.spell.id]?.level === 0).map((entry) => entry.spell.id);
  const historicalBook = [...spellbook];
  for (let index = 1; index < level; index++) {
    const event = build.levels[index];
    const step = classRule.wizardLevels?.[index];
    const maxSpellLevel = Math.max(0, ...Object.keys(step?.slots ?? {}).map(Number));
    for (const decision of event.decisions ?? []) {
      if (!['class:wizard:spellbook', 'class:wizard:evoker-savant', 'class:wizard:evoker-new-slot', 'class:wizard:cantrip'].includes(decision.requirementId)) continue;
      for (const ref of decision.selected) {
        const spell = references.spells?.[ref.id];
        const isCantrip = decision.requirementId === 'class:wizard:cantrip';
        const evoker = decision.requirementId.startsWith('class:wizard:evoker');
        if (!spell || !spell.classes.includes('wizard') || spell.level !== (isCantrip ? 0 : spell.level) ||
          !isCantrip && (spell.level < 1 || spell.level > maxSpellLevel) || evoker && (spell.school !== 'Евокація' || decision.requirementId === 'class:wizard:evoker-savant' && spell.level > 2) ||
          (isCantrip ? cantrips : historicalBook).includes(ref.id)) {
          issues.push(issue('invalid-wizard-acquisition', `levels.${index}.decisions`, 'Закляття книги або замовляння недоступне, повторюється чи має хибну школу.'));
        } else (isCantrip ? cantrips : historicalBook).push(ref.id);
      }
    }
    const prepared = event.decisions?.find((decision) => decision.requirementId === 'class:wizard:prepared')?.selected.map((ref) => ref.id) ?? [];
    if (prepared.length !== step?.preparedSpells || new Set(prepared).size !== prepared.length || prepared.some((id) => !historicalBook.includes(id)))
      issues.push(issue('invalid-wizard-level-preparation', `levels.${index}.decisions`, 'Підготовлені закляття рівня мають належати до наявної книги.'));
    spellbook.splice(0, spellbook.length, ...historicalBook);
  }
  if (cantrips.length !== row.cantrips || new Set(cantrips).size !== cantrips.length || spellbook.length !== 6 + 2 * (level - 1) + (level >= 3 ? 3 : 0) + (level >= 5 ? 1 : 0))
    issues.push(issue('invalid-wizard-spell-count', 'levels', 'Кількість заклять у книзі або замовлянь не відповідає прогресії.'));
  const prepared = runtime.preparedSpellIds;
  if (prepared.length !== row.preparedSpells || new Set(prepared).size !== prepared.length || prepared.some((id) => !spellbook.includes(id)))
    issues.push(issue('invalid-wizard-preparation', 'runtime.preparedSpellIds', 'Підготовка має містити різні закляття з книги в межах ліміту.'));
  const spent = runtime.spentSpellSlots;
  const indices = runtime.spentSpellSlotIndices;
  if (Object.keys(spent).some((key) => row.slots[key] === undefined || !Number.isInteger(spent[key]) || spent[key] < 0 || spent[key] > row.slots[key]) ||
    indices && Object.entries(indices).some(([key, values]) => row.slots[key] === undefined || !Array.isArray(values) || values.length !== (spent[key] ?? 0) || new Set(values).size !== values.length || values.some((value) => !Number.isInteger(value) || value < 0 || value >= row.slots[key])))
    issues.push(issue('invalid-wizard-slots', 'runtime.spentSpellSlots', 'Витрачені комірки не відповідають прогресії.'));
  const scholar = build.levels[1]?.choices.find((choice) => choice.requirementId === 'class:wizard:scholar')?.selectedIds[0];
  if (level >= 2 && (!scholar || !scholarSkills.includes(scholar) || !base.baseProficiencies.value.skills.includes(scholar)))
    issues.push(issue('invalid-wizard-scholar', 'levels.1.choices', 'Науковець потребує володіння вибраною допустимою навичкою.'));
  const proficiency = row.proficiencyBonus;
  const sharedSkills = progressionSkills(base.skills.value, base.baseProficiencies.value.skills, proficiency, delta);
  const skills = Object.fromEntries(Object.entries(sharedSkills).map(([id, value]) => [id, value + (scholar === id ? proficiency : 0)]));
  const saves = progressionSaves(base.savingThrows.value, classRule.savingThrowIds ?? [], proficiency, delta);
  const combat = deriveFighterLevelOne(build, classRule, references, modifiers, scores.str, runtime);
  issues.push(...combat.issues, ...validateRuntimeState(runtime).issues, ...validateRuntimeResources(runtime, base.featureResources.value).issues);
  const featureIds = [...base.classFeatures.value, ...classRule.wizardLevels!.filter((entry) => entry.level > 1 && entry.level <= level).flatMap((entry) => entry.featureIds.map((id) => ({ id, source: classRule.source })))];
  if (level >= 3) featureIds.push(...(classRule.evokerFeatureIds ?? []).map((id) => ({ id, source: classRule.source })));
  if (level >= 3 && classRule.evokerFeatureIds?.length !== 2) issues.push(issue('unverified-evoker-features', 'levels.2', 'Особливості Евокатора третього рівня не підтверджені.'));
  const firstCaster = base.spellcasting.status === 'resolved' && base.spellcasting.value.mode !== 'none' ? base.spellcasting.value : null;
  const asi = references.feats?.['feat:ability-score-improvement'];
  if (level >= 4 && (!asi || asi.category !== 'general')) issues.push(issue('unverified-wizard-asi', 'levels.3', 'Риса підвищення характеристик відсутня у відкритому каталозі.'));
  const featCasting = base.featSpellcasting?.status === 'resolved' ? resolved(base.featSpellcasting.value.map((grant) => ({ ...grant, attackModifier: grant.attackModifier + delta(grant.ability) + proficiency - 2, saveDc: grant.saveDc + delta(grant.ability) + proficiency - 2 }))) : base.featSpellcasting;
  return { ...base, level, classLevels: { 'class:wizard': level }, abilities: resolved(scores), abilityModifiers: resolved(modifiers),
    proficiencyBonus: resolved(proficiency), hpMaximum: resolved(maximumHp), skills: resolved(skills), savingThrows: resolved(saves),
    armorClass: combat.armorClass, weaponAttacks: combat.weaponAttacks.status === 'resolved' ? resolved(combat.weaponAttacks.value.map((attack) => ({ ...attack, attackModifier: attack.attackModifier + proficiency - 2 }))) : combat.weaponAttacks,
    initiative: base.initiative?.status === 'resolved' ? resolved(base.initiative.value + delta('dex') + (base.grantedFeats?.status === 'resolved' && base.grantedFeats.value.some((feat) => feat.id === 'feat:alert') ? proficiency - 2 : 0)) : base.initiative,
    classFeatures: resolved([...new Map(featureIds.map((entry) => [entry.id, entry])).values()]),
    spellcasting: firstCaster ? resolved({ ...firstCaster, attackModifier: modifiers.int + proficiency, saveDc: 8 + modifiers.int + proficiency,
      cantripIds: cantrips, spellbookIds: spellbook, preparedSpellIds: prepared, slots: row.slots,
      spentSlots: Object.fromEntries(Object.keys(row.slots).map((key) => [key, spent[key] ?? 0])) }) : base.spellcasting,
    spellcastingStats: resolved({ ability: 'int', attackModifier: modifiers.int + proficiency, saveDc: 8 + modifiers.int + proficiency }),
    baseSpellcasting: resolved({ ability: 'int', cantrips: row.cantrips, preparedSpells: row.preparedSpells, slots: row.slots['1'], mode: 'slots' }),
    featSpellcasting: featCasting, grantedFeats: level >= 4 && asi && base.grantedFeats?.status === 'resolved' ? resolved([...base.grantedFeats.value, { id: asi.id, source: asi.source }]) : base.grantedFeats,
    validation: { valid: issues.length === 0, issues },
  };
}
