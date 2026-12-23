import { ABILITIES, type CharacterBuild, type CharacterRuntimeState, type CharacterSnapshot, type FeatureResourceDefinition, type RuleResult, type ValidationIssue } from './domain';
import { deriveFighterLevelOne } from './fighterLevelOne';
import { STANDARD_LANGUAGES, RARE_LANGUAGES } from './languages';
import { SKILL_ABILITY, deriveLevelOneCharacter } from './levelOne';
import { progressionAbilities, progressionHp, progressionSaves, progressionSkills } from './progressionMath';
import { METAMAGIC, DRUID_FORMS, landSpells, HUNTER_PREY, SRD_RULE_SOURCE, type CharacterReferences } from './references';
import { validateLevelOrder, validateRuntimeResources, validateRuntimeState } from './rules';
import { deriveWizardProgression } from './wizardProgression';
import { deriveWarlockProgression } from './warlockProgression';

const resolved = <T>(value: T): RuleResult<T> => ({ status: 'resolved', value, source: SRD_RULE_SOURCE });
const violation = (code: string, path: string, message: string): ValidationIssue => ({ code, path, message, kind: 'violation', severity: 'error' });

// Level-one derivation remains authoritative for creation grants and equipment.
// This projection supplies its canonical level-one resources without changing stored runtime.
export function deriveFighterProgression(build: CharacterBuild, references: CharacterReferences, runtime?: CharacterRuntimeState): CharacterSnapshot {
  const firstBuild: CharacterBuild = { ...build, levels: build.levels.slice(0, 1) };
  const firstWithoutRuntime = deriveLevelOneCharacter(firstBuild, references, undefined, build.levels.length);
  const firstResources = firstWithoutRuntime.featureResources;
  const projectedRuntime = runtime && firstResources?.status === 'resolved'
    ? { ...runtime, resources: firstResources.value.map((definition) => ({ id: definition.id, current: definition.maximum, maximum: definition.maximum, recovery: definition.shortRestRestore ? 'short-rest' as const : 'long-rest' as const })) }
    : runtime;
  const base = deriveLevelOneCharacter(firstBuild, references, projectedRuntime, build.levels.length);
  const issues: ValidationIssue[] = [...base.validation.issues, ...validateLevelOrder(build.levels, references, build.ruleset, build.referenceVersion).issues];
  const level = build.levels.length;
  const classRule = references.classes['class:fighter'];
  const row = classRule?.fighterLevels?.find((entry) => entry.level === level);
  if (!classRule || !row || classRule.hitDie !== 10 || classRule.fighterLevels?.length !== 5 ||
    classRule.fighterLevels.some((entry, index) => entry.level !== index + 1 || !Number.isInteger(entry.proficiencyBonus) || !Number.isInteger(entry.secondWind) || !Number.isInteger(entry.weaponMastery) || !Number.isInteger(entry.actionSurge)))
    issues.push(violation('unverified-fighter-progression', 'levels', 'Таблиця прогресії Воїна не підтверджена.'));
  if (base.abilities.status !== 'resolved' || base.abilityModifiers.status !== 'resolved' || base.hpMaximum.status !== 'resolved' ||
    base.skills.status !== 'resolved' || base.savingThrows?.status !== 'resolved' || base.featureResources?.status !== 'resolved' ||
    base.classFeatures?.status !== 'resolved' || base.baseProficiencies?.status !== 'resolved' || !runtime || !row || !classRule) {
    return { ...base, level, classLevels: { 'class:fighter': level }, validation: { valid: false, issues: [...issues, violation('incomplete-fighter-base', 'levels', 'Потрібен повний перевірений персонаж першого рівня.')] } };
  }
  const fourth = build.levels[3];
  const firstModifiers = base.abilityModifiers.value;
  const { scores, modifiers, delta, withinCap } = progressionAbilities(build, base.abilities.value, firstModifiers);
  if (!withinCap)
    issues.push(violation('fighter-asi-cap', 'levels.3.abilityIncreases', 'Характеристика після підвищення не може перевищувати 20.'));
  const proficiency = row.proficiencyBonus;
  const maximumHp = progressionHp(build, base.hpMaximum.value, firstModifiers.con, modifiers.con);
  if (runtime.currentHp !== undefined && runtime.currentHp > maximumHp)
    issues.push(violation('current-hp-above-maximum', 'runtime.currentHp', 'Поточні хіти перевищують новий максимум.'));
  const mastery = fourth?.choices.find((choice) => choice.requirementId === 'class:fighter:weapon-mastery-4')?.selectedIds[0];
  const initialMastery = build.choices.find((choice) => choice.requirementId === 'class:fighter:weapon-mastery')?.selectedIds ?? [];
  if (level >= 4 && (!mastery || initialMastery.includes(mastery) || !references.items?.[mastery]?.weaponCategory))
    issues.push(violation('invalid-fourth-mastery', 'levels.3.choices', 'Четвертий вид зброї має відрізнятися від попередніх і належати до доступної зброї.'));
  const combat = deriveFighterLevelOne(build, classRule, references, modifiers, scores.str, runtime);
  issues.push(...combat.issues);
  const featureResources: FeatureResourceDefinition[] = base.featureResources.value.map((definition) => definition.id === 'second-wind'
    ? { ...definition, maximum: row.secondWind } : definition);
  if (row.actionSurge) featureResources.push({ id: 'action-surge', maximum: row.actionSurge, source: { id: 'feature:fighter-сплеск-дії-1-використання', source: SRD_RULE_SOURCE }, shortRestRestore: row.actionSurge, longRestRestore: 'all' });
  issues.push(...validateRuntimeState(runtime).issues, ...validateRuntimeResources(runtime, featureResources).issues);
  const skills = progressionSkills(base.skills.value, base.baseProficiencies.value.skills, proficiency, delta);
  const saves = progressionSaves(base.savingThrows.value, classRule.savingThrowIds ?? [], proficiency, delta);
  const featureIds = [...base.classFeatures.value, ...classRule.fighterLevels!.filter((entry) => entry.level > 1 && entry.level <= level).flatMap((entry) => entry.featureIds.map((id) => ({ id, source: classRule.source })))];
  if (level >= 3) featureIds.push(...(classRule.championFeatureIds ?? []).map((id) => ({ id, source: classRule.source })));
  const uniqueFeatures = [...new Map(featureIds.map((entry) => [entry.id, entry])).values()];
  const attacks = combat.weaponAttacks.status === 'resolved' ? resolved(combat.weaponAttacks.value.map((attack) => ({ ...attack,
    attackModifier: attack.attackModifier + (proficiency - 2), masteryEnabled: attack.masteryEnabled || attack.itemId === mastery,
  }))) : combat.weaponAttacks;
  const initial = base.initiative?.status === 'resolved' ? base.initiative.value + delta('dex') +
    (base.grantedFeats?.status === 'resolved' && base.grantedFeats.value.some((feat) => feat.id === 'feat:alert') ? proficiency - 2 : 0) : null;
  const featCasting = base.featSpellcasting?.status === 'resolved' ? resolved(base.featSpellcasting.value.map((grant) => ({ ...grant,
    attackModifier: grant.attackModifier + delta(grant.ability) + proficiency - 2,
    saveDc: grant.saveDc + delta(grant.ability) + proficiency - 2,
  }))) : base.featSpellcasting;
  const asi = references.feats?.['feat:ability-score-improvement'];
  if (level >= 4 && (!asi || asi.category !== 'general')) issues.push(violation('unverified-fighter-asi', 'levels.3', 'Риса підвищення характеристик відсутня у відкритому каталозі.'));
  if (level >= 3 && classRule.championFeatureIds?.length !== 2) issues.push(violation('unverified-champion-features', 'levels.2', 'Особливості Чемпіона третього рівня не підтверджені.'));
  return { ...base, level, classLevels: { 'class:fighter': level }, abilities: resolved(scores), abilityModifiers: resolved(modifiers),
    proficiencyBonus: resolved(proficiency), hpMaximum: resolved(maximumHp), skills: resolved(skills), savingThrows: resolved(saves),
    initiative: initial === null ? base.initiative : resolved(initial), armorClass: combat.armorClass, weaponAttacks: attacks,
    featureResources: resolved(featureResources), classFeatures: resolved(uniqueFeatures), featSpellcasting: featCasting,
    grantedFeats: level >= 4 && asi && base.grantedFeats?.status === 'resolved'
      ? resolved([...base.grantedFeats.value, { id: asi.id, source: asi.source }]) : base.grantedFeats,
    attacksPerAction: resolved(level >= 5 ? 2 : 1), criticalHitMinimum: resolved(level >= 3 ? 19 : 20),
    initiativeAdvantage: resolved(level >= 3), athleticsAdvantage: resolved(level >= 3), validation: { valid: issues.length === 0, issues },
  };
}

export function deriveSupportedCharacter(build: CharacterBuild, references: CharacterReferences, runtime?: CharacterRuntimeState): CharacterSnapshot {
  if (build.levels.length === 1) return deriveLevelOneCharacter(build, references, runtime);
  const result = deriveClassProgression(build, references, runtime);
  const changes = runtime?.restChoices;
  if (changes) {
    const level = build.levels.length;
    const kind = build.levels[0].class.id;
    if (changes.prey !== undefined && (kind !== 'class:ranger' || level < 3 || !HUNTER_PREY.some(p => p.id === changes.prey)) ||
        changes.land !== undefined && (kind !== 'class:druid' || !landSpells(changes.land, level).length) ||
        changes.forms !== undefined && (kind !== 'class:druid' || !Array.isArray(changes.forms) ||
          changes.forms.length !== (level < 4 ? 4 : 6) || new Set(changes.forms).size !== changes.forms.length ||
          changes.forms.some(id => !DRUID_FORMS.some(f => f.id === id && level >= f.minimum)))) {
      return { ...result, validation: { valid: false, issues: [...result.validation.issues,
        violation('invalid-rest-choice', 'runtime.restChoices', 'Вибір після відпочинку не відповідає класу або рівню.')] } };
    }
  }
  if (result.abilityModifiers.status !== 'resolved' || result.proficiencyBonus.status !== 'resolved') return result;
  const mods = result.abilityModifiers.value;
  const pb = result.proficiencyBonus.value;
  if (result.speciesSpells?.status === 'resolved') result.speciesSpells = resolved(result.speciesSpells.value.map(grant => ({
    ...grant, attackModifier: mods[grant.ability] + pb, saveDc: 8 + mods[grant.ability] + pb,
  })));
  if (result.speciesMechanics?.status === 'resolved' && result.speciesMechanics.value.breathDamageType)
    result.speciesMechanics = resolved({ ...result.speciesMechanics.value, breathSaveDc: 8 + mods.con + pb });
  return result;
}

function deriveClassProgression(build: CharacterBuild, references: CharacterReferences, runtime?: CharacterRuntimeState): CharacterSnapshot {
  const casterId = build.levels[0]?.class.id;
  const cleric = casterId === 'class:cleric';
  const druid = casterId === 'class:druid';
  const wisdomCaster = cleric || druid;
  const sorcerer = casterId === 'class:sorcerer';
  if (sorcerer || wisdomCaster || casterId === 'class:paladin' || casterId === 'class:ranger' || casterId === 'class:bard') {
    const bard = casterId === 'class:bard';
    const ranger = casterId === 'class:ranger';
    const paladin = casterId === 'class:paladin';
    const rule = references.classes[casterId];
    const limitedSwap = bard || sorcerer;
    const full = limitedSwap || wisdomCaster;
    const die = sorcerer ? 6 : full ? 8 : 10;
    const level = build.levels.length;
    const land = build.levels[2]?.choices.find(c => c.requirementId === 'class:druid:land')?.selectedIds[0];
    const levels = rule?.preparedLevels?.map(data => !druid ? data : {
      ...data, always: [...data.always, ...landSpells(build.levels[data.level-1]?.druidAtEntry?.land ?? land, data.level)],
    });
    const storedRow = levels?.[level - 1];
    const row = druid && storedRow && runtime?.restChoices?.land
      ? { ...storedRow, always: [...(rule?.preparedLevels?.[level-1].always ?? []), ...landSpells(runtime.restChoices.land, level)] }
      : storedRow;
    const defense = references.feats?.['feat:defense'];
    const asi = references.feats?.['feat:ability-score-improvement'];
    const issues = [...validateLevelOrder(build.levels, references, build.ruleset, build.referenceVersion).issues];
    // Перевірка стартових грантів не повинна залежати від нинішньої підготовки.
    const starting = { ...build, levels: build.levels.slice(0, 1) };
    const initial = deriveLevelOneCharacter(starting, references, undefined, level).featureResources;
    const original = build.levels[1]?.decisions?.[0]?.selected?.filter(ref => references.spells?.[ref.id]?.level === 1).slice(0, rule?.preparedLevels?.[0].preparedSpells).map((ref) => ref.id) ?? [];
    const base = deriveLevelOneCharacter(starting, references, runtime && {
      ...runtime, preparedSpellIds: original, spentSpellSlots: {}, spentSpellSlotIndices: {},
      resources: initial?.status === 'resolved' ? initial.value.map(r => ({
        id: r.id, maximum: r.maximum, current: r.maximum, recovery: r.shortRestRestore ? 'short-rest' as const : 'long-rest' as const,
      })) : [],
    }, level);
    issues.push(...base.validation.issues);
    if (!rule || rule.hitDie !== die || !row || row.level !== level || paladin && row.layOnHands !== 5 * level || ranger && !row.favored || !rule.preparedSubclass ||
      level >= 3 && (rule.preparedSubclass.features.length !== (cleric ? 3 : 2) || paladin && row.channel !== 2) ||
      sorcerer && (row.points !== level || row.metamagic !== 2) || cleric && row.channel !== 2 || druid && row.wildShape !== 2 ||
      level >= 4 && asi?.category !== 'general' || !full && defense?.category !== 'fightingStyle' || !runtime ||
      base.hpMaximum.status !== 'resolved' || base.abilityModifiers.status !== 'resolved' || base.abilities.status !== 'resolved' ||
      base.classFeatures?.status !== 'resolved' || base.featureResources?.status !== 'resolved' || base.spellcasting.status !== 'resolved' ||
      base.spellcasting.value.mode !== 'slots' || base.grantedFeats?.status !== 'resolved' || base.skills.status !== 'resolved' ||
      base.savingThrows?.status !== 'resolved' || base.baseProficiencies?.status !== 'resolved') {
      issues.push(violation('unverified-paladin-progression', 'levels', 'Прогресію класу не підтверджено.'));
      return { ...base, validation: { valid: false, issues } };
    }
    const validList = (ids: readonly string[], data: typeof row) => ids.length === data.preparedSpells && new Set(ids).size === ids.length &&
      ids.every((id) => {
        const spell = references.spells?.[id];
        return spell && spell.classes.includes(casterId.slice(6)) && data.slots[spell.level] > 0 && !data.always.includes(spell.id);
      });
    const trained = base.baseProficiencies.value.skills;
    const languages = base.languages?.status === 'resolved' ? base.languages.value : [];
    const chosen = (index: number, key: string) => build.levels[index]?.choices.find(c => c.requirementId === casterId + ':' + key)?.selectedIds ?? [];
    const expertise = chosen(1, 'expertise');
    const extra = chosen(2, 'lore-skills');
    const learned = chosen(1, 'languages');
    let cantrips = base.spellcasting.value.cantripIds;
    const bonusCantrips = cantrips.length - (levels?.[0].cantrips ?? 0);
    const initialForms = chosen(1, 'forms');
    for (let i = 1; i < level; i++) {
      const next = build.levels[i];
      const data = levels?.[i];
      const path = 'levels.' + i;
      const hp = next.hp;
      if (!hp || hp.source?.sourceId !== rule.source.sourceId || (hp.method === 'fixed' ? hp.amount !== die / 2 + 1 : hp.method !== 'rolled' || !Number.isInteger(hp.amount) || hp.amount < 1 || hp.amount > die))
        issues.push(violation('invalid-paladin-hp', path, `Оберіть фіксований приріст або результат к${die}.`));
      const style = chosen(i, 'fighting-style');
      const prey = chosen(i, 'prey');
      if (sorcerer) {
        const picks = chosen(i, 'metamagic');
        if (picks.length !== data?.metamagic || picks.some(id => !METAMAGIC.some(option => option.id === id)) ||
          i > 1 && chosen(i-1, 'metamagic').filter(id => !picks.includes(id)).length > 1)
          issues.push(violation('invalid-metamagic', path, 'Оберіть два різні варіанти Метамагії. За рівень можна замінити один.'));
      }
      const expected = sorcerer ? 1 : cleric ? 0 : druid ? Number(i <= 3) : i === 1 ? (ranger ? 3 : 1) : i === 2 && !paladin ? 1 : 0;
      if (next.choices.length !== expected || next.choices.some(c => c.source?.sourceId !== rule.source.sourceId) ||
        druid && i === 2 && (chosen(i, 'land').length !== 1 || !landSpells(land, 3).length) ||
        druid && (i === 1 || i === 3) && (chosen(i, 'forms').length !== (i === 1 ? 4 : 2) ||
          chosen(i, 'forms').some(id => !DRUID_FORMS.some(f => f.id === id && f.minimum <= i+1) || i === 3 && (next.druidAtEntry?.forms ?? initialForms).includes(id))) ||
        i === 1 && !full && (style.length !== 1 || style[0] !== defense?.id) ||
        i === 1 && (ranger || bard) && (expertise.length !== (bard ? 2 : 1) || expertise.some(id => !trained.includes(id))) ||
        i === 1 && ranger && (learned.length !== 2 || learned.some(id => languages.includes(id) || ![...STANDARD_LANGUAGES,...RARE_LANGUAGES].some(l => l.id === id))) ||
        i === 2 && ranger && (prey.length !== 1 || !HUNTER_PREY.some(option => option.id === prey[0])) ||
        i === 2 && bard && (extra.length !== 3 || extra.some(id => !Object.hasOwn(SKILL_ABILITY,id) || trained.includes(id))))
        issues.push(violation('invalid-class-choice', path, 'Перевірте вибори класу: потрібні різні допустимі варіанти.'));
      if (i === 2 && next.subclass?.id !== rule.preparedSubclass.id)
        issues.push(violation('missing-subclass', path, 'Оберіть доступний підклас.'));
      const inc = next.abilityIncreases ?? [];
      if (i === 3 ? inc.some((item) => !ABILITIES.includes(item.ability)) || !(inc.length === 1 && inc[0].amount === 2 ||
        inc.length === 2 && inc.every((item) => item.amount === 1) && inc[0].ability !== inc[1].ability) : inc.length)
        issues.push(violation('invalid-paladin-asi', path, 'На четвертому рівні розподіліть +2 або +1/+1.'));
      const decision = next.decisions?.[0];
      if (full) {
        const known = next.decisions?.[1];
        const ids = known?.selected.map(ref => ref.id) ?? [];
        const previous = build.levels[i-1].decisions?.[0]?.selected ?? [];
        if (known?.requirementId !== casterId + ':cantrips' || known.kind !== 'spell-known' ||
          ids.length !== (data?.cantrips ?? 0) + bonusCantrips || new Set(ids).size !== ids.length ||
          cantrips.filter(id => !ids.includes(id)).length > 1 ||
          ids.some(id => references.spells?.[id]?.level !== 0 || !references.spells[id].classes.includes(casterId.slice(6))) ||
          limitedSwap && i > 1 && previous.filter(ref => !data?.always.includes(ref.id) && !decision?.selected.some(r => r.id === ref.id)).length > 1)
          issues.push(violation('invalid-bard-spells', path, 'Перевірте замовляння та кількість замін.'));
        cantrips = ids;
      }
      if (!data || data.always.some((id) => !references.spells?.[id]) || next.decisions?.length !== (full ? 2 : 1) ||
        decision?.kind !== 'spell-prepared' || decision.requirementId !== casterId + ':prepared' ||
        !validList(decision.selected.map((ref) => ref.id), data))
        issues.push(violation('invalid-paladin-prepared', path, 'Доповніть список підготовлених заклять до ліміту рівня.'));
    }
    if (!validList(runtime.preparedSpellIds, row) || limitedSwap && runtime.preparedSpellIds.some(id => !build.levels.at(-1)?.decisions?.[0]?.selected.some(ref => ref.id === id))) issues.push(violation('invalid-preparation', 'runtime', 'Некоректна підготовка заклять.'));
    for (const key of new Set([...Object.keys(runtime.spentSpellSlots), ...Object.keys(runtime.spentSpellSlotIndices ?? {})])) {
      const spent = runtime.spentSpellSlots[key] ?? 0;
      const indices = runtime.spentSpellSlotIndices?.[key];
      if (!row.slots[key] || !Number.isInteger(spent) || spent < 0 || spent > row.slots[key] ||
        indices !== undefined && (!Array.isArray(indices) || indices.length !== spent || new Set(indices).size !== spent || indices.some((n) => !Number.isInteger(n) || n < 0 || n >= row.slots[key])))
        issues.push(violation('invalid-paladin-slots', 'runtime', 'Некоректний стан комірок.'));
    }
    const first = base.abilityModifiers.value;
    const { scores, modifiers, delta, withinCap } = progressionAbilities(build, base.abilities.value, first);
    const resources: FeatureResourceDefinition[] = base.featureResources.value.map((entry) =>
      entry.id === 'bardic-inspiration' ? { ...entry, maximum: Math.max(1, modifiers.cha), shortRestRestore: level >= 5 ? Math.max(1, modifiers.cha) : undefined } :
      entry.id === 'favored-enemy' ? { ...entry, maximum: row.favored! } :
      entry.id === 'lay-on-hands' ? { ...entry, maximum: row.layOnHands! } : entry);
    if (sorcerer) resources.push({ id: 'sorcery-points', maximum: level, longRestRestore: 'all', source: { id: 'feature:sorcerer-джерело-магії', source: rule.source } });
    if (sorcerer && level === 5) resources.push({ id: 'sorcerous-restoration', maximum: 1, longRestRestore: 'all', source: { id: 'feature:sorcerer-чаклунське-відновлення', source: rule.source } });
    if (cleric) resources.push({ id: 'channel-divinity', maximum: row.channel!, shortRestRestore: 1, longRestRestore: 'all', source: { id: 'feature:cleric-божественний-канал', source: rule.source } });
    if (druid) resources.push({ id: 'wild-shape', maximum: row.wildShape!, shortRestRestore: 1, longRestRestore: 'all', source: { id: 'feature:druid-дика-подоба', source: rule.source } });
    if (druid && level >= 5) resources.push({ id: 'wild-resurgence', maximum: 1, longRestRestore: 'all', source: { id: 'feature:druid-дике-відродження', source: rule.source } });
    if (paladin) resources.push({ id: 'paladins-smite', maximum: 1, longRestRestore: 'all', source: { id: 'spell:divine-smite', source: rule.source } });
    if (paladin && level >= 3) resources.push({ id: 'channel-divinity', maximum: row.channel!, shortRestRestore: 1, longRestRestore: 'all', source: { id: 'feature:paladin-божественний-канал', source: rule.source } });
    if (paladin && level >= 5) resources.push({ id: 'faithful-steed', maximum: 1, longRestRestore: 'all', source: { id: 'spell:find-steed', source: rule.source } });
    issues.push(...validateRuntimeState(runtime).issues, ...validateRuntimeResources(runtime, resources).issues);
    const draconic = sorcerer && level >= 3;
    const maximum = progressionHp(build, base.hpMaximum.value, first.con, modifiers.con) + (draconic ? level : 0);
    if (!withinCap || (runtime.currentHp ?? 0) > maximum) issues.push(violation('invalid-paladin-values', 'levels', 'Перевищено максимум характеристики або хітів.'));
    const combat = deriveFighterLevelOne(build, { ...rule, armorTrainingIds: base.baseProficiencies.value.armor,
      weaponTrainingIds: base.baseProficiencies.value.weapons }, references, modifiers, scores.str, runtime);
    issues.push(...combat.issues);
    const wearsArmor = runtime.inventory.some((entry) => entry.equipped && entry.item && ['light', 'medium', 'heavy'].includes(references.items?.[entry.item.id]?.armorCategory ?? ''));
    const pb = row.proficiencyBonus;
    const castingDelta = delta(ranger || wisdomCaster ? 'wis' : 'cha') + pb - 2;
    const caster = base.spellcasting.value;
    const features = [...(rule.preparedLevels ?? []).slice(1, level).flatMap((entry) => entry.featureIds), ...(level >= 3 ? rule.preparedSubclass.features : [])];
    const skills = progressionSkills(base.skills.value, trained, pb, delta);
    for (const id of Object.keys(skills)) {
      if (wisdomCaster && bonusCantrips && (id === 'skill:arcana' || id === (cleric ? 'skill:religion' : 'skill:nature')))
        skills[id] += Math.max(1, modifiers.wis) - Math.max(1, first.wis);
      if (expertise.some(key => key === id) || extra.some(key => key === id)) skills[id] += pb;
      else if (bard && !trained.some(key => key === id)) skills[id] += Math.floor(pb / 2);
    }
    return { ...base, level, classLevels: { [casterId]: level }, hpMaximum: resolved(maximum),
      abilities: resolved(scores), abilityModifiers: resolved(modifiers), proficiencyBonus: resolved(pb),
      skills: resolved(skills),
      languages: resolved([...languages, ...learned]),
      baseProficiencies: resolved({ ...base.baseProficiencies.value, skills: [...trained, ...extra] }),
      ...(base.proficiencyGrants?.status === 'resolved' ? { proficiencyGrants: resolved([...base.proficiencyGrants.value,
        ...extra.map(id => ({ id, kind: 'skill' as const, sources: [{ id: 'feature:bard-lore-bonus-proficiencies' as const, source: rule.source }] }))]) } : {}),
      savingThrows: resolved(progressionSaves(base.savingThrows.value, rule.savingThrowIds ?? [], pb, delta)),
      initiative: base.initiative?.status === 'resolved' ? resolved(base.initiative.value + delta('dex') + (base.grantedFeats.value.some((feat) => feat.id === 'feat:alert') ? pb - 2 : 0)) : base.initiative,
      attacksPerAction: resolved(!full && level >= 5 ? 2 : 1),
      weaponAttacks: combat.weaponAttacks.status === 'resolved' ? resolved(combat.weaponAttacks.value.map((attack) => ({ ...attack, attackModifier: attack.attackModifier + (attack.attackModifier > modifiers[attack.ability] ? pb - 2 : 0) }))) : combat.weaponAttacks,
      armorClass: draconic && !wearsArmor && combat.armorClass.status === 'resolved' ? resolved(Math.max(combat.armorClass.value, 10 + modifiers.dex + modifiers.cha)) : !full && wearsArmor && combat.armorClass.status === 'resolved' ? resolved(combat.armorClass.value + 1) : combat.armorClass,
      classFeatures: resolved([...base.classFeatures.value, ...features.map((id) => ({ id, source: rule.source }))]),
      grantedFeats: resolved([...base.grantedFeats.value, ...(full || !defense ? [] : [{ id: defense.id, source: defense.source }]), ...(level >= 4 && asi ? [{ id: asi.id, source: asi.source }] : [])]),
      featureResources: resolved(resources),
      featSpellcasting: base.featSpellcasting?.status === 'resolved' ? resolved(base.featSpellcasting.value.map((grant) => ({
        ...grant, attackModifier: grant.attackModifier + delta(grant.ability) + pb - 2, saveDc: grant.saveDc + delta(grant.ability) + pb - 2,
      }))) : base.featSpellcasting,
      spellcasting: resolved({ ...caster, cantripIds: cantrips, attackModifier: caster.attackModifier + castingDelta, saveDc: caster.saveDc + castingDelta,
        slots: row.slots, spentSlots: Object.fromEntries(Object.keys(row.slots).map((key) => [key, runtime.spentSpellSlots[key] ?? 0])),
        preparedSpellIds: runtime.preparedSpellIds, alwaysPreparedSpellIds: row.always }),
      validation: { valid: issues.length === 0, issues } };
  }
  const classId = build.levels[0]?.class.id;
  const monk = classId === 'class:monk';
  const barbarian = classId === 'class:barbarian';
  if (classId === 'class:rogue' || monk || barbarian) {
    const rule = references.classes[classId];
    const level = build.levels.length;
    const martial = rule?.martialLevels?.find(entry => entry.level === level);
    const rogue = rule?.rogueLevels?.find(entry => entry.level === level);
    const row = martial ?? rogue;
    const subclass = classId === 'class:rogue' ? 'subclass:rogue-thief' : rule?.martialSubclass?.id;
    const die = barbarian ? 12 : 8;
    const projected = runtime && martial ? { ...runtime, resources: runtime.resources
      .filter(r => !['monk-focus', 'uncanny-metabolism'].includes(r.id))
      .map(r => r.id === 'rage' ? { ...r, maximum: 2, current: Math.min(2, r.current) } : r) } : runtime;
    const base = deriveLevelOneCharacter({ ...build, levels: build.levels.slice(0, 1) }, references, projected, level);
    const issues = [...base.validation.issues, ...validateLevelOrder(build.levels, references, build.ruleset, build.referenceVersion).issues];
    const skill = build.levels[2]?.choices?.[0]?.selectedIds?.[0];
    const mastery = build.levels[3]?.choices?.[0]?.selectedIds?.[0];
    for (const [offset, next] of build.levels.slice(1).entries()) {
      const index = offset + 1;
      const hp = next?.hp;
      if (!hp || (hp.method === 'fixed' ? hp.amount !== die / 2 + 1 : hp.method !== 'rolled' || !Number.isInteger(hp.amount) || hp.amount < 1 || hp.amount > die))
        issues.push(violation('invalid-rogue-hp', `levels.${index}.hp`, `Оберіть ${die / 2 + 1} або результат к${die}.`));
      if (index === 2 ? next?.subclass?.id !== subclass : !!next?.subclass)
        issues.push(violation('invalid-rogue-subclass', `levels.${index}.subclass`, 'Підклас обирають на третьому рівні.'));
      const increases = next?.abilityIncreases ?? [];
      const requirement = barbarian && index === 2 ? 'class:barbarian:primal-knowledge'
        : barbarian && index === 3 ? 'class:barbarian:weapon-mastery-3' : null;
      const choice = next?.choices?.[0];
      if (requirement && (next.choices?.length !== 1 || choice?.requirementId !== requirement ||
        choice.selectedIds?.length !== 1 || choice.source?.sourceId !== rule?.source.sourceId ||
        !choice.source?.verified || choice.source.ruleset !== build.ruleset ||
        (index === 2 ? !skill || !rule?.skillIds.includes(skill) || base.baseProficiencies?.status !== 'resolved' || base.baseProficiencies.value.skills.includes(skill)
          : !mastery || references.items?.[mastery]?.weaponMode !== 'melee' || !references.items?.[mastery]?.weaponCategory ||
            build.choices.some(c => c.requirementId === 'class:barbarian:weapon-mastery' && c.selectedIds.includes(mastery)))))
        issues.push(violation('invalid-barbarian-choice', requirement, index === 2 ? 'Оберіть нову навичку Варвара.' : 'Оберіть нову зброю ближнього бою.'));
      if (!requirement && next?.choices?.length || next?.decisions?.length || (index === 3
        ? !(increases.length === 1 && increases[0].amount === 2 || increases.length === 2 && increases.every((entry) => entry.amount === 1) && increases[0].ability !== increases[1].ability)
        : increases.length > 0) || increases.some((entry) => !ABILITIES.includes(entry.ability)))
        issues.push(violation('unexpected-rogue-choice', `levels.${index}`, 'На четвертому рівні розподіліть +2 або +1/+1; інших рішень тут немає.'));
    }
    const asi = references.feats?.['feat:ability-score-improvement'];
    if (!rule || rule.hitDie !== die || !row || row.proficiencyBonus !== (level === 5 ? 3 : 2) ||
      (martial ? !runtime || base.featureResources?.status !== 'resolved' || !rule.martialSubclass?.features.length ||
        martial.pool !== (monk ? level : level < 3 ? 2 : 3) || monk && martial.die !== (level === 5 ? 'к8' : 'к6')
        : rogue?.sneakAttack !== `${Math.ceil(level / 2)}к6` || level >= 3 && rule.thiefFeatureIds?.length !== 2) ||
      level >= 4 && asi?.category !== 'general' || base.hpMaximum.status !== 'resolved' || base.abilities.status !== 'resolved' ||
      base.abilityModifiers.status !== 'resolved' || base.classFeatures?.status !== 'resolved' || base.skills.status !== 'resolved' ||
      base.savingThrows?.status !== 'resolved' || base.baseProficiencies?.status !== 'resolved') {
      issues.push(violation('unverified-rogue-progression', 'levels', 'Прогресію класу не підтверджено.'));
      return { ...base, validation: { valid: false, issues } };
    }
    const first = base.abilityModifiers.value;
    const { scores, modifiers, delta, withinCap } = progressionAbilities(build, base.abilities.value, first);
    if (!withinCap) issues.push(violation('rogue-asi-cap', 'levels.3', 'Характеристика не може перевищувати 20.'));
    const proficiency = row.proficiencyBonus;
    const maximum = progressionHp(build, base.hpMaximum.value, first.con, modifiers.con);
    if ((runtime?.currentHp ?? 0) > maximum) issues.push(violation('current-hp-above-maximum', 'runtime.currentHp', 'Поточні хіти перевищують максимум.'));
    const combat = deriveFighterLevelOne(build, rule, references, modifiers, scores.str, runtime);
    const expertise = build.choices.find((choice) => choice.requirementId === 'class:rogue:expertise')?.selectedIds ?? [];
    const skills = progressionSkills(base.skills.value, base.baseProficiencies.value.skills, proficiency, delta);
    for (const id of expertise) skills[id] += proficiency - 2;
    const extraSkill = barbarian && skill && rule.skillIds.includes(skill) && !base.baseProficiencies.value.skills.includes(skill) ? skill : null;
    if (extraSkill) skills[extraSkill] += proficiency;
    const resources: FeatureResourceDefinition[] = base.featureResources?.status === 'resolved' ? [...base.featureResources.value] : [];
    if (martial && runtime) {
      if (monk) resources.push(
        { id: 'monk-focus', maximum: martial.pool, shortRestRestore: martial.pool, longRestRestore: 'all', source: { id: 'feature:monk-фокус-монаха', source: rule.source } },
        { id: 'uncanny-metabolism', maximum: 1, longRestRestore: 'all', source: { id: 'feature:monk-надзвичайний-метаболізм', source: rule.source } });
      else for (const [i, r] of resources.entries()) if (r.id === 'rage') resources[i] = { ...r, maximum: martial.pool };
      issues.push(...validateRuntimeState(runtime).issues, ...validateRuntimeResources(runtime, resources).issues);
    }
    const fast = (monk || barbarian && level >= 5) && !runtime?.inventory.some(item => {
      const armor = item.equipped && item.item && references.items?.[item.item.id]?.armorCategory;
      return monk ? Boolean(armor) : armor === 'heavy';
    });
    const features = [...(rule.martialLevels ?? rule.rogueLevels ?? []).filter((entry) => entry.level > 1 && entry.level <= level).flatMap((entry) => entry.featureIds),
      ...(level >= 3 ? rule.martialSubclass?.features ?? rule.thiefFeatureIds ?? [] : [])];
    return { ...base, level, classLevels: { [classId]: level },
      ...(martial ? { featureResources: resolved(resources) } : {}),
      ...(extraSkill && base.proficiencyGrants?.status === 'resolved' ? {
        baseProficiencies: resolved({ ...base.baseProficiencies.value, skills: [...base.baseProficiencies.value.skills, extraSkill] }),
        proficiencyGrants: resolved([...base.proficiencyGrants.value, { kind: 'skill' as const, id: extraSkill, sources: [{ id: 'feature:barbarian-первісне-знання' as const, source: rule.source }] }]),
      } : {}),
      speedFeet: fast && base.speedFeet?.status === 'resolved' ? resolved(base.speedFeet.value + 10) : base.speedFeet, hpMaximum: resolved(maximum),
      climbSpeedFeet: level >= 3 && build.levels[2]?.subclass?.id === 'subclass:rogue-thief' ? base.speedFeet : undefined,
      abilities: resolved(scores), abilityModifiers: resolved(modifiers), proficiencyBonus: resolved(proficiency),
      armorClass: combat.armorClass, skills: resolved(skills), savingThrows: resolved(progressionSaves(base.savingThrows.value, rule.savingThrowIds ?? [], proficiency, delta)),
      initiative: base.initiative?.status === 'resolved' ? resolved(base.initiative.value + delta('dex') +
        (base.grantedFeats?.status === 'resolved' && base.grantedFeats.value.some((feat) => feat.id === 'feat:alert') ? proficiency - 2 : 0)) : base.initiative,
      weaponAttacks: combat.weaponAttacks.status === 'resolved' ? resolved(combat.weaponAttacks.value.map((attack) => ({
        ...attack, attackModifier: attack.attackModifier + (attack.attackModifier > modifiers[attack.ability] ? proficiency - 2 : 0),
        ...(barbarian && attack.itemId === mastery ? { masteryEnabled: true } : {}),
        ...(monk && attack.alternateDamage ? { alternateDamage: '1' + martial?.die } : {}),
        ...(monk && attack.itemId === 'feature:monk-martial-arts' ? { damage: '1' + martial?.die } : {}),
        ...(rogue && attack.conditionalExtraDamage ? { conditionalExtraDamage: `${rogue.sneakAttack} Прихованої атаки за умовами правила` } : {}),
      }))) : combat.weaponAttacks,
      featSpellcasting: base.featSpellcasting?.status === 'resolved' ? resolved(base.featSpellcasting.value.map((grant) => ({
        ...grant, attackModifier: grant.attackModifier + delta(grant.ability) + proficiency - 2, saveDc: grant.saveDc + delta(grant.ability) + proficiency - 2,
      }))) : base.featSpellcasting,
      grantedFeats: level >= 4 && asi && base.grantedFeats?.status === 'resolved' ? resolved([...base.grantedFeats.value, { id: asi.id, source: asi.source }]) : base.grantedFeats,
      classFeatures: resolved([...base.classFeatures.value, ...features.map((id) => ({ id, source: rule.source }))]),
      validation: { valid: issues.length === 0, issues } };
  }
  return build.levels[0]?.class.id === 'class:wizard' ? deriveWizardProgression(build, references, runtime) : build.levels[0]?.class.id === 'class:warlock' ? deriveWarlockProgression(build, references, runtime) : deriveFighterProgression(build, references, runtime);
}
