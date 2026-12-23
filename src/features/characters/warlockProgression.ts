import { type CharacterBuild, type CharacterRuntimeState, type CharacterSnapshot, type ContentId, type InvocationSpellGrant, type RuleResult, type ValidationIssue } from './domain';
import { deriveFighterLevelOne } from './fighterLevelOne';
import { deriveLevelOneCharacter } from './levelOne';
import { progressionAbilities, progressionHp, progressionSaves, progressionSkills } from './progressionMath';
import { FIEND_ALWAYS_PREPARED, SRD_RULE_SOURCE, WARLOCK_PROGRESSION_INVOCATIONS, type CharacterReferences } from './references';
import { validateLevelOrder, validateRuntimeResources, validateRuntimeState } from './rules';

const resolved = <T>(value: T): RuleResult<T> => ({ status: 'resolved', value, source: SRD_RULE_SOURCE });
const problem = (code: string, path: string, message: string): ValidationIssue => ({ code, path, message, severity: 'error', kind: 'violation' });

export function deriveWarlockProgression(build: CharacterBuild, references: CharacterReferences, runtime?: CharacterRuntimeState): CharacterSnapshot {
  const level = build.levels.length;
  const firstBuild = { ...build, levels: build.levels.slice(0, 1) };
  const firstRaw = deriveLevelOneCharacter(firstBuild, references, undefined, build.levels.length);
  const firstResources = firstRaw.featureResources;
  const initialCandidates = build.levels[1]?.decisions?.find((entry) => entry.requirementId === 'class:warlock:prepared')?.selected.map((entry) => entry.id) ?? runtime?.preparedSpellIds ?? [];
  const firstPrepared = initialCandidates.filter((id) => references.spells?.[id]?.level === 1 && references.spells[id].classes.includes('warlock')).slice(0, 2);
  const projected = runtime && firstResources?.status === 'resolved' ? { ...runtime,
    resources: firstResources.value.map((entry) => ({ id: entry.id, maximum: entry.maximum, current: entry.maximum, recovery: entry.shortRestRestore ? 'short-rest' as const : 'long-rest' as const })),
    preparedSpellIds: firstPrepared, spentSpellSlots: { '1': 0 }, spentSpellSlotIndices: { '1': [] },
    currentHp: firstRaw.hpMaximum.status === 'resolved' ? Math.min(runtime.currentHp ?? firstRaw.hpMaximum.value, firstRaw.hpMaximum.value) : runtime.currentHp,
  } : runtime;
  const base = deriveLevelOneCharacter(firstBuild, references, projected, build.levels.length);
  const issues: ValidationIssue[] = [...base.validation.issues, ...validateLevelOrder(build.levels, references, build.ruleset, build.referenceVersion).issues];
  const classRule = references.classes['class:warlock'];
  const rows = classRule?.warlockLevels;
  const row = rows?.[level - 1];
  const expected = [[1, 2, 2, 1, 1], [3, 2, 3, 2, 1], [3, 2, 4, 2, 2], [3, 3, 5, 2, 2], [5, 3, 6, 2, 3]];
  if (!classRule || classRule.hitDie !== 8 || rows?.length !== 5 || rows.some((entry, index) =>
    entry.level !== index + 1 || [entry.invocations, entry.cantrips, entry.preparedSpells, entry.pactSlots, entry.pactSlotLevel].some((value, field) => value !== expected[index][field]) || entry.proficiencyBonus !== (index === 4 ? 3 : 2)))
    issues.push(problem('unverified-warlock-table', 'levels', 'Таблиця прогресії Чорнокнижника не підтверджена.'));
  if (!runtime || !row || !classRule || base.abilities.status !== 'resolved' || base.abilityModifiers.status !== 'resolved' || base.hpMaximum.status !== 'resolved' || base.skills.status !== 'resolved' || base.savingThrows?.status !== 'resolved' || base.classFeatures?.status !== 'resolved' || base.featureResources?.status !== 'resolved' || base.baseProficiencies?.status !== 'resolved')
    return { ...base, level, classLevels: { 'class:warlock': level }, validation: { valid: false, issues: [...issues, problem('missing-warlock-base', 'levels', 'Потрібен повний перевірений Чорнокнижник першого рівня.')] } };

  const firstModifiers = base.abilityModifiers.value;
  const { scores, modifiers, delta, withinCap } = progressionAbilities(build, base.abilities.value, firstModifiers);
  if (!withinCap) issues.push(problem('warlock-asi-cap', 'levels.3.abilityIncreases', 'Характеристика не може перевищувати 20.'));
  const maximumHp = progressionHp(build, base.hpMaximum.value, firstModifiers.con, modifiers.con);
  if (runtime.currentHp !== undefined && runtime.currentHp > maximumHp) issues.push(problem('current-hp-above-maximum', 'runtime.currentHp', 'Поточні хіти перевищують максимум.'));
  let cantrips = build.spells.filter((entry) => references.spells?.[entry.spell.id]?.level === 0).map((entry) => entry.spell.id);
  let prepared = firstPrepared;
  let invocations = build.choices.find((choice) => choice.requirementId === 'class:warlock:invocation')?.selectedIds ?? [];
  for (let index = 1; index < level; index++) {
    const event = build.levels[index];
    const step = rows?.[index];
    const nextInvocations = event.choices.find((choice) => choice.requirementId === 'class:warlock:invocations')?.selectedIds ?? [];
    const nextCantrips = event.decisions?.find((decision) => decision.requirementId === 'class:warlock:cantrips')?.selected.map((ref) => ref.id) ?? [];
    const nextPrepared = event.decisions?.find((decision) => decision.requirementId === 'class:warlock:prepared')?.selected.map((ref) => ref.id) ?? [];
    const replacementCount = nextInvocations.filter((id) => !invocations.includes(id)).length - (nextInvocations.length - invocations.length);
    if (!step || replacementCount < 0 || replacementCount > 1 || nextInvocations.some((id) => !WARLOCK_PROGRESSION_INVOCATIONS.some((entry) => entry.id === id && entry.minimumLevel <= index + 1)))
      issues.push(problem('invalid-warlock-invocation-change', `levels.${index}.choices`, 'За рівень можна замінити не більш ніж одну інвокацію; умови рівня обов’язкові.'));
    if (!step || nextCantrips.length !== step.cantrips || new Set(nextCantrips).size !== nextCantrips.length || nextCantrips.filter((id) => !cantrips.includes(id)).length - (nextCantrips.length - cantrips.length) > 1 ||
      nextCantrips.some((id) => references.spells?.[id]?.level !== 0 || !references.spells[id].classes.includes('warlock')))
      issues.push(problem('invalid-warlock-cantrips', `levels.${index}.decisions`, 'Замовляння не відповідають списку класу або допустимій заміні.'));
    if (!step || nextPrepared.length !== step.preparedSpells || new Set(nextPrepared).size !== nextPrepared.length || nextPrepared.filter((id) => !prepared.includes(id)).length - (nextPrepared.length - prepared.length) > 1 ||
      nextPrepared.some((id) => !references.spells?.[id] || references.spells[id].level < 1 || references.spells[id].level > step.pactSlotLevel || !references.spells[id].classes.includes('warlock')))
      issues.push(problem('invalid-warlock-preparation', `levels.${index}.decisions`, 'Підготовлені закляття не відповідають списку класу, рівню комірки або допустимій заміні.'));
    invocations = nextInvocations; cantrips = nextCantrips; prepared = nextPrepared;
  }
  if (runtime.preparedSpellIds.length !== prepared.length || prepared.some((id) => !runtime.preparedSpellIds.includes(id))) issues.push(problem('warlock-runtime-preparation', 'runtime.preparedSpellIds', 'Поточна підготовка не відповідає рішенням рівня.'));
  const slotKey = String(row.pactSlotLevel);
  const spent = runtime.spentSpellSlots[slotKey] ?? 0;
  const indices = runtime.spentSpellSlotIndices?.[slotKey] ?? Array.from({ length: spent }, (_, i) => i);
  if (Object.keys(runtime.spentSpellSlots).some((key) => key !== slotKey) || !Number.isInteger(spent) || spent < 0 || spent > row.pactSlots || indices.length !== spent || new Set(indices).size !== indices.length || indices.some((value) => !Number.isInteger(value) || value < 0 || value >= row.pactSlots))
    issues.push(problem('invalid-warlock-pact-slots', 'runtime.spentSpellSlots', 'Витрачені комірки Магії пакту не відповідають рівню.'));
  const resources = [...base.featureResources.value, { id: 'magical-cunning', maximum: 1, source: { id: rows[1].featureIds[0], source: classRule.source }, longRestRestore: 'all' as const }];
  issues.push(...validateRuntimeState(runtime).issues, ...validateRuntimeResources(runtime, resources).issues);
  const proficiency = row.proficiencyBonus;
  const skills = progressionSkills(base.skills.value, base.baseProficiencies.value.skills, proficiency, delta);
  const saves = progressionSaves(base.savingThrows.value, classRule.savingThrowIds ?? [], proficiency, delta);
  const combat = deriveFighterLevelOne(build, classRule, references, modifiers, scores.str, runtime);
  issues.push(...combat.issues);
  const features = [...base.classFeatures.value, ...rows.filter((entry) => entry.level > 1 && entry.level <= level).flatMap((entry) => entry.featureIds.map((id) => ({ id, source: classRule.source })))];
  if (level >= 3) features.push(...(classRule.fiendFeatureIds ?? []).map((id) => ({ id, source: classRule.source })));
  if (level >= 3 && classRule.fiendFeatureIds?.length !== 2) issues.push(problem('unverified-fiend-features', 'levels.2', 'Особливості Покровителя-Нечистого не підтверджені.'));
  const alwaysPrepared = level >= 3 ? [...FIEND_ALWAYS_PREPARED[3], ...(level >= 5 ? FIEND_ALWAYS_PREPARED[5] : [])] : [];
  if (alwaysPrepared.some((id) => !references.spells?.[id])) issues.push(problem('missing-fiend-spell', 'levels', 'Закляття Нечистого відсутнє в каталозі.'));
  const invocationSpells: InvocationSpellGrant[] = invocations.flatMap((id) => {
    const option = WARLOCK_PROGRESSION_INVOCATIONS.find((entry) => entry.id === id);
    if (!option?.spellId || !references.spells?.[option.spellId]) return [];
    return [{ invocationId: id, spell: { id: option.spellId as ContentId, source: references.spells[option.spellId].source }, usage: 'at-will' as const, ...(option.selfTarget ? { requiresSelfTarget: true as const } : {}) }];
  });
  const asi = references.feats?.['feat:ability-score-improvement'];
  if (level >= 4 && (!asi || asi.category !== 'general')) issues.push(problem('unverified-warlock-asi', 'levels.3', 'Риса підвищення характеристик не підтверджена.'));
  const caster = base.spellcasting.status === 'resolved' && base.spellcasting.value.mode !== 'none' ? base.spellcasting.value : null;
  const featCasting = base.featSpellcasting?.status === 'resolved' ? resolved(base.featSpellcasting.value.map((grant) => ({ ...grant,
    attackModifier: grant.attackModifier + delta(grant.ability) + proficiency - 2,
    saveDc: grant.saveDc + delta(grant.ability) + proficiency - 2,
  }))) : base.featSpellcasting;
  return { ...base, level, classLevels: { 'class:warlock': level }, abilities: resolved(scores), abilityModifiers: resolved(modifiers), proficiencyBonus: resolved(proficiency), hpMaximum: resolved(maximumHp),
    skills: resolved(skills), savingThrows: resolved(saves), armorClass: combat.armorClass,
    weaponAttacks: combat.weaponAttacks.status === 'resolved' ? resolved(combat.weaponAttacks.value.map((attack) => ({ ...attack, attackModifier: attack.attackModifier + proficiency - 2 }))) : combat.weaponAttacks,
    initiative: base.initiative?.status === 'resolved' ? resolved(base.initiative.value + delta('dex') + (base.grantedFeats?.status === 'resolved' && base.grantedFeats.value.some((feat) => feat.id === 'feat:alert') ? proficiency - 2 : 0)) : base.initiative,
    featureResources: resolved(resources), classFeatures: resolved([...new Map(features.map((entry) => [entry.id, entry])).values()]), invocationSpells: resolved(invocationSpells), featSpellcasting: featCasting,
    spellcasting: caster ? resolved({ ...caster, attackModifier: modifiers.cha + proficiency, saveDc: 8 + modifiers.cha + proficiency, cantripIds: cantrips, preparedSpellIds: prepared,
      alwaysPreparedSpellIds: alwaysPrepared, slots: { [slotKey]: row.pactSlots }, spentSlots: { [slotKey]: spent }, pactSlotLevel: row.pactSlotLevel }) : base.spellcasting,
    spellcastingStats: resolved({ ability: 'cha', attackModifier: modifiers.cha + proficiency, saveDc: 8 + modifiers.cha + proficiency }),
    baseSpellcasting: resolved({ ability: 'cha', cantrips: row.cantrips, preparedSpells: row.preparedSpells, slots: row.pactSlots, pactSlotLevel: row.pactSlotLevel, mode: 'pact' }),
    grantedFeats: level >= 4 && asi && base.grantedFeats?.status === 'resolved' ? resolved([...base.grantedFeats.value, { id: asi.id, source: asi.source }]) : base.grantedFeats,
    validation: { valid: issues.length === 0, issues },
  };
}
