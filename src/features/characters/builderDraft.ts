import { CHARACTER_SCHEMA_VERSION, type AbilityId, type CharacterBuild, type CharacterChoice, type CharacterDraft, type CharacterRuntimeState, type ContentId } from './domain';
import { deriveLevelOneCharacter } from './levelOne';
import { MUSICAL_INSTRUMENT_VARIANTS, SRD_RULE_SOURCE, WARLOCK_LEVEL_ONE_INVOCATIONS, type CharacterReferences } from './references';
import { validateAbilityAllocation, validateBackgroundIncreases, validateChoices, validateRuntimeResources, validateRuntimeState } from './rules';
import { RARE_LANGUAGES, STANDARD_LANGUAGES } from './languages';
import { skilledToolIds } from './originFeatsLevelOne';

export const BUILDER_DRAFT_KEY = 'kodex-character-builder-v1';
export const BUILDER_RECOVERY_KEY = 'kodex-character-builder-recovery-v1';
const STORAGE_VERSION = 1;
export const BUILDER_STEPS = ['Основне', 'Клас', 'Вид і передісторія', 'Характеристики', 'Володіння та особливості', 'Спорядження', 'Підсумок'] as const;

const selected = (build: CharacterBuild, requirementId: string) => build.choices.find((entry) => entry.requirementId === requirementId)?.selectedIds ?? [];

export function readyForStep(draft: CharacterDraft, step: number, references: CharacterReferences): boolean {
  const { build } = draft;
  const classRule = references.classes[build.levels[0]?.class.id ?? ''];
  const species = references.species[build.species?.id ?? ''];
  const background = references.backgrounds[build.background?.background.id ?? ''];
  if (step === 0) return Boolean(build.name.trim());
  if (step === 1) return Boolean(classRule && ['class:fighter', 'class:barbarian', 'class:rogue', 'class:monk', 'class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(classRule.id) && build.levels.length === 1);
  if (step === 2) return Boolean(species && ['species:human', 'species:halfling', 'species:dwarf', 'species:orc', 'species:elf', 'species:gnome', 'species:tiefling', 'species:dragonborn', 'species:goliath'].includes(species.id) && background && ['background:soldier', 'background:criminal', 'background:acolyte', 'background:sage'].includes(background.id));
  if (step === 3) return Boolean(build.abilities && validateAbilityAllocation(build.abilities).valid && build.background && background && validateBackgroundIncreases(background, build.background.increases).valid);
  if (step === 4) {
    if (!classRule || !species || !background) return false;
    const classSkills = selected(build, `${classRule.id}:skills`);
    const languages = selected(build, 'origin:languages');
    const humanSkill = selected(build, 'species:human:skill')[0];
    const elfSkill = selected(build, 'species:elf:keen-senses')[0];
    const distinct = [...background.skillIds, ...classSkills, ...(humanSkill ? [humanSkill] : []), ...(elfSkill ? [elfSkill] : [])];
    const humanFeat = selected(build, 'species:human:feat')[0];
    const repeatableDifferentList = humanFeat === 'feat:magic-initiate' && background.originFeatId === humanFeat && selected(build, 'species:human:magic-initiate:list')[0] !== `option:spell-list-${background.originFeatSpellList}`;
    const speciesSelections = build.choices.filter((entry) => entry.requirementId.startsWith(`${species.id}:`) && species.choiceRequirements?.some((requirement) => requirement.id === entry.requirementId));
    const speciesChoicesReady = Boolean(species.choiceRequirements && validateChoices(speciesSelections, species.choiceRequirements).valid);
    const speciesReady = speciesChoicesReady && (species.id !== 'species:human' || Boolean(humanSkill && references.feats?.[humanFeat]?.category === 'origin' && (humanFeat !== background.originFeatId || repeatableDifferentList)));
    const skilled = selected(build, 'species:human:skilled');
    const allowedSkills = species.choiceRequirements?.find((entry) => entry.id === 'species:human:skill')?.allowedIds ?? [];
    const skilledReady = humanFeat !== 'feat:skilled' || skilled.length === 3 && new Set(skilled).size === 3 && skilled.every((id) => id.startsWith('skill:')
      ? allowedSkills.includes(id)
      : skilledToolIds(references).includes(id));
    const style = selected(build, 'class:fighter:fighting-style')[0];
    const mastery = selected(build, `${classRule.id}:weapon-mastery`);
    const expertise = selected(build, 'class:rogue:expertise');
    const rogueLanguage = selected(build, 'class:rogue:language');
    const monkTool = selected(build, 'class:monk:tool');
    const bardInstruments = selected(build, 'class:bard:instruments');
    return classSkills.length === classRule.skillChoiceCount && new Set(classSkills).size === classSkills.length && classSkills.every((id) => classRule.skillIds.includes(id)) && speciesReady &&
      languages.length === 2 && new Set(languages).size === 2 && languages.every((id) => STANDARD_LANGUAGES.some((entry) => entry.id === id)) &&
      skilledReady && (classRule.id !== 'class:fighter' || Boolean(style && ['feat:defense', 'feat:archery', 'feat:great-weapon-fighting', 'feat:two-weapon-fighting'].includes(style) && references.feats?.[style]?.category === 'fightingStyle')) &&
      (!classRule.weaponMasteryCount || mastery.length === classRule.weaponMasteryCount && new Set(mastery).size === mastery.length && mastery.every((id) => references.items?.[id]?.weaponCategory)) &&
      (classRule.id !== 'class:monk' || monkTool.length === 1 && references.items?.[monkTool[0]]?.toolType === 'ремісничі') &&
      (classRule.id !== 'class:cleric' || ['option:cleric-protector', 'option:cleric-thaumaturge'].includes(selected(build, 'class:cleric:divine-order')[0] ?? '')) &&
      (classRule.id !== 'class:druid' || ['option:druid-magician', 'option:druid-warden'].includes(selected(build, 'class:druid:primal-order')[0] ?? '')) &&
      (classRule.id !== 'class:warlock' || WARLOCK_LEVEL_ONE_INVOCATIONS.some((option) => option.id === selected(build, 'class:warlock:invocation')[0])) &&
      (classRule.id !== 'class:bard' || bardInstruments.length === 3 && new Set(bardInstruments).size === 3 && bardInstruments.every((id) => id.startsWith('option:instrument-') && MUSICAL_INSTRUMENT_VARIANTS.includes(id.slice('option:instrument-'.length) as typeof MUSICAL_INSTRUMENT_VARIANTS[number]))) &&
      (classRule.id !== 'class:rogue' || expertise.length === 2 && new Set(expertise).size === 2 && expertise.every((id) => distinct.includes(id)) &&
        rogueLanguage.length === 1 && [...STANDARD_LANGUAGES, ...RARE_LANGUAGES].some((entry) => entry.id === rogueLanguage[0]) && !languages.includes(rogueLanguage[0])) &&
      (!background.toolKindRequired || Boolean(build.background?.toolKind && references.items?.['item:gaming-set']?.toolVariants?.includes(build.background.toolKind)));
  }
  if (step === 5) return Boolean(classRule && background && build.startingEquipmentChoiceIds.length === 1 && classRule.equipmentChoiceIds?.includes(build.startingEquipmentChoiceIds[0]) &&
    (build.startingEquipmentChoiceIds[0] !== 'class:bard:a' || selected(build, 'class:bard:instruments').includes(selected(build, 'class:bard:starting-instrument')[0])) &&
    build.background?.equipmentChoiceId && background.equipmentChoices.includes(build.background.equipmentChoiceId) &&
    (!['class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(classRule.id) || deriveLevelOneCharacter(build, references, draft.runtime).spellcasting.status === 'resolved') &&
    !deriveLevelOneCharacter(build, references, draft.runtime).validation.issues.some((entry) => entry.code.includes('magic-initiate')));
  return deriveLevelOneCharacter(build, references, draft.runtime).validation.valid;
}

export function newBuilderDraft(id: string): CharacterDraft {
  const build: CharacterBuild = {
    schemaVersion: CHARACTER_SCHEMA_VERSION, ruleset: 'srd-5.2.1', referenceVersion: 'srd-5.2.1',
    progressionVersion: 1,
    id, name: '', levels: [], choices: [], grants: [], startingEquipmentChoiceIds: [], spells: [], overrides: [],
  };
  return { build, runtime: { temporaryHp: 0, spentSpellSlots: {}, resources: [], preparedSpellIds: [], inventory: [], currencies: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 }, revision: 0 }, step: 0, updatedAt: new Date().toISOString() };
}

export function setChoice(build: CharacterBuild, requirementId: string, selectedIds: readonly ContentId[]): CharacterBuild {
  const choices: CharacterChoice[] = build.choices.filter((entry) => entry.requirementId !== requirementId &&
    !(requirementId === 'species:human:feat' && entry.requirementId.startsWith('species:human:magic-initiate:')) &&
    !(requirementId === 'species:human:feat' && entry.requirementId === 'species:human:skilled') &&
    !(requirementId === 'species:human:magic-initiate:list' && ['species:human:magic-initiate:cantrips', 'species:human:magic-initiate:spell'].includes(entry.requirementId)));
  if (selectedIds.length) choices.push({ requirementId, selectedIds, source: SRD_RULE_SOURCE });
  return { ...build, choices };
}

export function setMartialClass(build: CharacterBuild, classId: ContentId): CharacterBuild {
  if (build.levels[0]?.class.id === classId) return build;
  return { ...build, levels: [{ characterLevel: 1, classLevel: 1, class: { id: classId, source: SRD_RULE_SOURCE }, choices: [] }],
    choices: build.choices.filter((entry) => !entry.requirementId.startsWith('class:')), spells: [], startingEquipmentChoiceIds: [] };
}
export const setFighterClass = (build: CharacterBuild): CharacterBuild => setMartialClass(build, 'class:fighter');

export function setMartialSpecies(build: CharacterBuild, speciesId: ContentId): CharacterBuild {
  if (build.species?.id === speciesId) return build;
  return { ...build, species: { id: speciesId, source: SRD_RULE_SOURCE }, choices: build.choices.filter((entry) => !entry.requirementId.startsWith('species:') && entry.requirementId !== 'class:rogue:expertise') };
}
export const setHumanSpecies = (build: CharacterBuild): CharacterBuild => setMartialSpecies(build, 'species:human');

export function setMartialBackground(build: CharacterBuild, references: CharacterReferences, backgroundId: ContentId): CharacterBuild {
  const background = references.backgrounds[backgroundId];
  if (!background || build.background?.background.id === background.id) return build;
  const choices = build.choices.filter((entry) => {
    if (entry.requirementId === 'species:human:feat' && entry.selectedIds.includes(background.originFeatId) && !references.feats?.[background.originFeatId]?.repeatable) return false;
    if (entry.requirementId.startsWith('species:human:magic-initiate:') && background.originFeatSpellList && build.choices.some((candidate) => candidate.requirementId === 'species:human:magic-initiate:list' && candidate.selectedIds.includes(`option:spell-list-${background.originFeatSpellList}`))) return false;
    if (entry.requirementId === 'class:rogue:expertise') return false;
    return true;
  });
  return { ...build, background: { background: { id: background.id, source: background.source }, increases: [], feat: { id: background.originFeatId, source: background.source },
    skillIds: [...background.skillIds], toolIds: [background.toolId], ...(background.originFeatSpellList ? { originFeatSpellList: background.originFeatSpellList } : {}) }, choices,
  };
}
export const setSoldierBackground = (build: CharacterBuild, references: CharacterReferences): CharacterBuild => setMartialBackground(build, references, 'background:soldier');

export function setStandardScore(build: CharacterBuild, ability: AbilityId, score: number): CharacterBuild {
  const prior = build.abilities?.scores ?? { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  return { ...build, abilities: { method: 'standard-array', scores: { ...prior, [ability]: score }, source: SRD_RULE_SOURCE } };
}

export function reconcileRuntime(build: CharacterBuild, runtime: CharacterRuntimeState, references: CharacterReferences): CharacterRuntimeState {
  if (build.levels.length > 1) throw new Error('Runtime reconciliation for higher levels is not supported');
  const snapshot = deriveLevelOneCharacter(build, references);
  const inventory = snapshot.initialInventory;
  const previousResources = new Map(runtime.resources.map((entry) => [entry.id, entry]));
  const resources = snapshot.featureResources?.status === 'resolved' ? snapshot.featureResources.value.map((entry) => {
    const previous = previousResources.get(entry.id);
    const spent = previous ? previous.maximum - previous.current : 0;
    return { id: entry.id, maximum: entry.maximum, current: previous ? Math.max(0, entry.maximum - spent) : entry.maximum,
      recovery: entry.shortRestRestore ? 'short-rest' as const : 'long-rest' as const };
  }) : [];
  const classId = build.levels[0]?.class.id;
  const classSlug = classId?.slice(6);
  const spellbook = new Set(build.spells.filter((entry) => entry.spell.id && references.spells?.[entry.spell.id]?.level === 1).map((entry) => entry.spell.id));
  const preparedSpellIds = runtime.preparedSpellIds.filter((id) => id !== 'spell:speak-with-animals' || classId !== 'class:druid').filter((id) => references.spells?.[id]?.level === 1 && references.spells[id].classes.includes(classSlug ?? '') &&
    (classId !== 'class:wizard' || spellbook.has(id)));
  const spentSpellSlots = ['class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(classId ?? '') ? runtime.spentSpellSlots : {};
  if (inventory?.status !== 'resolved') return { ...runtime, resources, preparedSpellIds, spentSpellSlots, inventory: [], currencies: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 } };
  const previous = new Map(runtime.inventory.map((entry) => [entry.id, entry]));
  return { ...runtime, resources, preparedSpellIds, spentSpellSlots, inventory: inventory.value.items.map((entry) => ({ ...entry, equipped: Boolean(entry.item && previous.get(entry.id)?.item?.id === entry.item.id && previous.get(entry.id)?.equipped) })), currencies: inventory.value.currencies };
}

export function readBuilderDraft(storage: Pick<Storage, 'getItem'>, references: CharacterReferences): { draft: CharacterDraft | null; status: 'empty' | 'restored' | 'invalid' } {
  try {
    const raw = storage.getItem(BUILDER_DRAFT_KEY);
    if (!raw) return { draft: null, status: 'empty' };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') throw new Error('draft');
    const envelope = value as { format?: string; storageVersion?: number; progressionVersion?: number; draft?: CharacterDraft };
    if (envelope.format !== 'kodex-builder-draft' || envelope.storageVersion !== STORAGE_VERSION ||
      envelope.progressionVersion !== undefined && envelope.progressionVersion !== 1) throw new Error('version');
    const draft = envelope.draft;
    if (!draft) throw new Error('draft');
    if (draft.build?.schemaVersion !== CHARACTER_SCHEMA_VERSION || draft.build.progressionVersion !== undefined && draft.build.progressionVersion !== 1 ||
      draft.runtime?.progressionVersion !== undefined && draft.runtime.progressionVersion !== 1 ||
      draft.build.ruleset !== 'srd-5.2.1' || draft.build.referenceVersion !== 'srd-5.2.1' ||
      typeof draft.build.id !== 'string' || typeof draft.build.name !== 'string' || !Array.isArray(draft.build.levels) || !Array.isArray(draft.build.choices) ||
      !Array.isArray(draft.build.startingEquipmentChoiceIds) || !Array.isArray(draft.build.spells) || !Array.isArray(draft.build.grants) || !Array.isArray(draft.build.overrides) ||
      !draft.runtime || !Array.isArray(draft.runtime.inventory) || !Array.isArray(draft.runtime.resources) || !Array.isArray(draft.runtime.preparedSpellIds) ||
      !draft.runtime.currencies || !Number.isInteger(draft.step) || draft.step < 0 || draft.step >= BUILDER_STEPS.length) throw new Error('shape');
    if (draft.build.levels.some((entry) => !entry || typeof entry !== 'object' || !entry.class?.id) ||
      draft.build.choices.some((entry) => !entry || typeof entry.requirementId !== 'string' || !Array.isArray(entry.selectedIds) || !entry.source) ||
      draft.runtime.inventory.some((entry) => !entry || typeof entry.id !== 'string' || (!entry.item && typeof entry.customName !== 'string') || !entry.source)) throw new Error('nested');
    const expected = deriveLevelOneCharacter(draft.build, references).featureResources;
    if (!validateRuntimeState(draft.runtime).valid || expected?.status === 'resolved' && (draft.step === 6 || Boolean(draft.completedAt) || draft.runtime.resources.length > 0) && !validateRuntimeResources(draft.runtime, expected.value).valid) throw new Error('runtime');
    const canonical = reconcileRuntime(draft.build, draft.runtime, references);
    return { draft: { ...draft, runtime: canonical }, status: 'restored' };
  } catch {
    return { draft: null, status: 'invalid' };
  }
}

export function writeBuilderDraft(storage: Pick<Storage, 'setItem'>, draft: CharacterDraft): void {
  storage.setItem(BUILDER_DRAFT_KEY, JSON.stringify({ format: 'kodex-builder-draft', storageVersion: STORAGE_VERSION, progressionVersion: 1, draft }));
}
