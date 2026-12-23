import type { OfficialClassEntry, OfficialRaceEntry, OfficialRuleSource } from '@/data/rules/types';
import type { SpellEntry } from '@/data/rules/spells';
import type { FeatEntry } from '@/data/rules/feats';
import type { OfficialItemEntry } from '@/data/rules/types';
import type { AbilityId, ContentId, RuleSource } from './domain';
import { SRD_CLASS_EQUIPMENT, type ClassEquipmentPackage } from './classEquipment';

export type BackgroundRule = {
  id: ContentId;
  nameUk: string;
  source: RuleSource;
  abilityChoices: readonly [AbilityId, AbilityId, AbilityId];
  originFeatId: ContentId;
  skillIds: readonly [ContentId, ContentId];
  toolId: ContentId;
  equipmentChoices: readonly string[];
  originFeatSpellList?: 'cleric' | 'wizard';
  toolKindRequired?: boolean;
  equipmentPackages?: readonly BackgroundEquipmentPackage[];
};
export type BackgroundEquipmentItem = { id: ContentId; quantity: number; detail?: string };
export type BackgroundEquipmentPackage = { id: string; items: readonly BackgroundEquipmentItem[]; gp: number };
export type CustomBackgroundRule = Omit<BackgroundRule, 'source'> & {
  source: RuleSource & { ruleset: 'homebrew' };
  approval: { approvedBy: string; approvedAt: string } | null;
};
export type ClassSpellcastingRule = { ability: AbilityId; cantrips: number; preparedSpells: number; slots: number; pactSlotLevel?: number; mode: 'slots' | 'pact'; preparation?: 'spellbook' | 'class-list'; spellbookSpells?: number; focusItemIds?: readonly ContentId[] };
export type FeatRule = { id: ContentId; category: 'origin' | 'fightingStyle' | 'general'; repeatable: boolean; source: RuleSource };
export type SpellRule = { id: ContentId; level: number; school: string; classes: readonly string[]; components: readonly string[]; materialComponent?: string; ritual: boolean; source: RuleSource };
export type ItemRule = { id: ContentId; source: RuleSource; armorCategory?: 'light' | 'medium' | 'heavy' | 'shield'; armorBase?: number; dexterityCap?: number | null; shieldBonus?: number; strengthMinimum?: number; weaponCategory?: 'simple' | 'martial'; weaponMode?: 'melee' | 'ranged'; finesse?: boolean; light?: boolean; thrown?: boolean; twoHanded?: boolean; versatile?: boolean; heavy?: boolean; damage?: string; mastery?: string; toolType?: string; toolVariants?: readonly string[] };
export type FighterLevelRule = { level: number; proficiencyBonus: number; secondWind: number; weaponMastery: number; actionSurge: number; featureIds: readonly ContentId[] };
export type RogueSecondLevelRule = { proficiencyBonus: number; featureIds: readonly ContentId[] };
export type WizardLevelRule = { level: number; proficiencyBonus: number; cantrips: number; preparedSpells: number; slots: Readonly<Record<string, number>>; featureIds: readonly ContentId[] };
export type WarlockLevelRule = { level: number; proficiencyBonus: number; invocations: number; cantrips: number; preparedSpells: number; pactSlots: number; pactSlotLevel: number; featureIds: readonly ContentId[] };
export const HUNTER_PREY = [
  { id: 'option:colossus-slayer', nameUk: 'Убивця велетнів', effect: 'Раз за хід, коли влучаєте зброєю по цілі, якій бракує хітів, зброя завдає додатково 1к8 шкоди.' },
  { id: 'option:horde-breaker', nameUk: 'Нищитель орд', effect: 'Раз за свій хід під час атаки зброєю можете атакувати тією ж зброєю іншу істоту в межах досяжності зброї та 5 футів від першої цілі. Цього ходу ви ще не мали атакувати другу істоту.' },
] as const;

// SRD 5.2.1, pp. 42, 46. Only verified non-flying forms are offered.
export const DRUID_FORMS: readonly { id: ContentId; nameUk: string; minimum: number }[] = [
  ['rat','Щур'], ['riding-horse','Верховий кінь'], ['spider','Павук'], ['wolf','Вовк'],
  ['cat','Кіт'], ['boar','Вепр'], ['frog','Жаба'], ['panther','Пантера'], ['octopus','Восьминіг'],
  ['ape','Мавпа','4'], ['black-bear','Чорний ведмідь','4'], ['crocodile','Крокодил','4'], ['warhorse','Бойовий кінь','4'],
].map(([slug,nameUk,minimum]) => ({ id: `option:form-${slug}` as ContentId, nameUk, minimum: Number(minimum ?? 2) }));

export const DRUID_LANDS = [
  { id: 'option:arid', nameUk: 'Посушлива', spells: ['blur','burning-hands','fire-bolt','fireball'] },
  { id: 'option:polar', nameUk: 'Полярна', spells: ['fog-cloud','hold-person','ray-of-frost','sleet-storm'] },
  { id: 'option:temperate', nameUk: 'Помірна', spells: ['misty-step','shocking-grasp','sleep','lightning-bolt'] },
  { id: 'option:tropical', nameUk: 'Тропічна', spells: ['acid-splash','ray-of-sickness','web','stinking-cloud'] },
] as const;

export function activeForms(build: import('./domain').CharacterBuild, runtime?: import('./domain').CharacterRuntimeState) {
  const original = build.levels.flatMap(event => event.choices.filter(c => c.requirementId === 'class:druid:forms').flatMap(c => c.selectedIds));
  return runtime?.restChoices?.forms ?? original;
}

export function landSpells(id: ContentId | undefined, level: number): ContentId[] { // Circle of the Land
  const land = DRUID_LANDS.find(entry => entry.id === id);
  return level < 3 || !land ? [] : land.spells.slice(0, level >= 5 ? 4 : 3).map((slug): ContentId => `spell:${slug}`);
}

// SRD 5.2.1, с. 66–67. Застосування ефекту лишається за гравцем.
export const METAMAGIC = [
  { id: 'option:careful-spell', nameUk: 'Обережне закляття', cost: 1 },
  { id: 'option:distant-spell', nameUk: 'Далеке закляття', cost: 1 },
  { id: 'option:empowered-spell', nameUk: 'Посилене закляття', cost: 1 },
  { id: 'option:extended-spell', nameUk: 'Подовжене закляття', cost: 1 },
  { id: 'option:heightened-spell', nameUk: 'Підсилене закляття', cost: 2 },
  { id: 'option:quickened-spell', nameUk: 'Прискорене закляття', cost: 2 },
  { id: 'option:seeking-spell', nameUk: 'Самонавідне закляття', cost: 1 },
  { id: 'option:subtle-spell', nameUk: 'Непомітне закляття', cost: 1 },
  { id: 'option:transmuted-spell', nameUk: 'Перетворене закляття', cost: 1 },
  { id: 'option:twinned-spell', nameUk: 'Здвоєне закляття', cost: 1 },
] as const;

export type PreparedLevelRule = RogueSecondLevelRule & { wildShape?: number; points?: number; metamagic?: number;
  level: number; preparedSpells: number; slots: Record<string, number>; layOnHands?: number; channel?: number; favored?: number; cantrips?: number; inspirationDie?: string; always: ContentId[] };
export type ClassRule = {
  martialLevels?: readonly { level: number; proficiencyBonus: number; featureIds: ContentId[]; pool: number; die?: string }[];
  martialSubclass?: { id: ContentId; name: string; features: ContentId[] };
 id: ContentId; source: RuleSource; skillChoiceCount: number; skillIds: readonly ContentId[]; hitDie?: number; savingThrowIds?: readonly AbilityId[]; armorTrainingIds?: readonly string[]; weaponTrainingIds?: readonly string[]; toolIds?: readonly ContentId[]; toolChoiceCount?: number; featureIds?: readonly ContentId[]; equipmentChoiceIds?: readonly string[]; equipmentPackages?: readonly ClassEquipmentPackage[]; spellcasting?: ClassSpellcastingRule; preparedLevels?: readonly PreparedLevelRule[]; preparedSubclass?: { id: ContentId; name: string; features: ContentId[] }; rogueLevels?: readonly (RogueSecondLevelRule & { level: number; sneakAttack: string })[]; thiefFeatureIds?: readonly ContentId[]; rogueSecondLevel?: RogueSecondLevelRule; fighterLevels?: readonly FighterLevelRule[]; championFeatureIds?: readonly ContentId[]; wizardLevels?: readonly WizardLevelRule[]; evokerFeatureIds?: readonly ContentId[]; warlockLevels?: readonly WarlockLevelRule[]; fiendFeatureIds?: readonly ContentId[]; secondWindUses?: number; rageUses?: number; rageDamage?: number; sneakAttackDie?: string; martialArtsDie?: string; weaponMasteryCount?: number; layOnHandsPool?: number; favoredEnemyUses?: number; invocationCount?: number };
export type SpeciesRule = { id: ContentId; source: RuleSource; sizeOptions?: readonly ('small' | 'medium')[]; speedFeet?: number; hpBonusAtLevelOne?: number; traitIds?: readonly ContentId[]; variantTraitIds?: Readonly<Record<string, readonly ContentId[]>>; choiceRequirements?: readonly { id: string; minimum: number; maximum: number; allowedIds: readonly ContentId[] }[]; ancestryDamageTypes?: Readonly<Record<string, string>> };
export type CharacterReferences = {
  classes: Readonly<Record<string, ClassRule>>;
  species: Readonly<Record<string, SpeciesRule>>;
  backgrounds: Readonly<Record<string, BackgroundRule>>;
  spells?: Readonly<Record<string, SpellRule>>;
  feats?: Readonly<Record<string, FeatRule>>;
  items?: Readonly<Record<string, ItemRule>>;
};

// SRD 5.2.1 Equipment, Musical Instrument (Varies). The item catalog has one canonical item ID.
export const MUSICAL_INSTRUMENT_VARIANTS = ['bagpipes', 'drum', 'dulcimer', 'flute', 'horn', 'lute', 'lyre', 'pan-flute', 'shawm', 'viol'] as const;

export const SRD_RULE_SOURCE: RuleSource = {
  ruleset: 'srd-5.2.1', sourceId: 'srd-5-2-1',
  edition: 'D&D 2024',
  sourceUrl: 'https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf',
  license: 'CC-BY-4.0', verified: true,
};

export const WARLOCK_LEVEL_ONE_INVOCATIONS = [
  { id: 'option:warlock-armor-of-shadows', nameUk: 'Обладунок тіней', summary: 'Можеш накладати «Обладунок мага» на себе без витрати комірки.' },
  { id: 'option:warlock-eldritch-mind', nameUk: 'Потойбічний розум', summary: 'Маєш Перевагу на ряткидки Статури для підтримання Концентрації.' },
  { id: 'option:warlock-pact-of-the-blade', nameUk: 'Договір клинка', summary: 'Можеш створити або прив’язати допустиму зброю; її використання й тип шкоди обираються під час гри.' },
  { id: 'option:warlock-pact-of-the-chain', nameUk: 'Договір ланцюга', summary: 'Можеш накладати «Знайти фамільяра» без витрати комірки; особлива форма й дії фамільяра визначаються під час гри.' },
] as const;

export type WarlockInvocationOption = { id: ContentId; nameUk: string; summary: string; minimumLevel: number; spellId?: string; selfTarget?: boolean };
export const WARLOCK_PROGRESSION_INVOCATIONS: readonly WarlockInvocationOption[] = [
  ...WARLOCK_LEVEL_ONE_INVOCATIONS.map((entry) => ({ ...entry, minimumLevel: 1, spellId: entry.id === 'option:warlock-armor-of-shadows' ? 'spell:mage-armor' : entry.id === 'option:warlock-pact-of-the-chain' ? 'spell:find-familiar' : undefined, selfTarget: entry.id === 'option:warlock-armor-of-shadows' })),
  { id: 'option:warlock-devils-sight', nameUk: 'Диявольський зір', summary: 'Бачиш звичайно в тьмяному світлі та темряві, зокрема магічній, у межах 120 футів.', minimumLevel: 2 },
  { id: 'option:warlock-mask-of-many-faces', nameUk: 'Маска багатьох облич', summary: 'Можеш накладати «Маскування себе» без витрати комірки.', minimumLevel: 2, spellId: 'spell:disguise-self' },
  { id: 'option:warlock-misty-visions', nameUk: 'Туманні видіння', summary: 'Можеш накладати «Безмовний образ» без витрати комірки.', minimumLevel: 2, spellId: 'spell:silent-image' },
  { id: 'option:warlock-otherworldly-leap', nameUk: 'Потойбічний стрибок', summary: 'Можеш накладати «Стрибок» на себе без витрати комірки.', minimumLevel: 2, spellId: 'spell:jump', selfTarget: true },
  { id: 'option:warlock-ascendant-step', nameUk: 'Висхідний крок', summary: 'Можеш накладати «Левітацію» на себе без витрати комірки.', minimumLevel: 5, spellId: 'spell:levitate', selfTarget: true },
  { id: 'option:warlock-master-of-myriad-forms', nameUk: 'Майстер безлічі форм', summary: 'Можеш накладати «Зміну себе» без витрати комірки.', minimumLevel: 5, spellId: 'spell:alter-self' },
] as const;

export const FIEND_ALWAYS_PREPARED: Readonly<Record<number, readonly ContentId[]>> = {
  3: ['spell:burning-hands', 'spell:command', 'spell:scorching-ray', 'spell:suggestion'],
  5: ['spell:fireball', 'spell:stinking-cloud'],
};

const licensedSrd = (source: OfficialRuleSource) => source.id === 'srd-5-2-1' && source.license === 'CC-BY-4.0';
const castingAbility: Readonly<Record<string, AbilityId>> = { bard: 'cha', cleric: 'wis', druid: 'wis', paladin: 'cha', ranger: 'wis', sorcerer: 'cha', warlock: 'cha', wizard: 'int' };

function firstLevelSpellcasting(entry: OfficialClassEntry): ClassSpellcastingRule | undefined {
  const ability = castingAbility[entry.slug];
  const row = entry.progression.find((candidate) => candidate.level === 1)?.spellcasting;
  if (!ability || !row || typeof row.prepared_spells !== 'number') return undefined;
  const cantrips = row.cantrips ?? 0;
  if (typeof cantrips !== 'number') return undefined;
  if (entry.slug === 'warlock') {
    if (typeof row.pact_slots !== 'number' || typeof row.pact_slot_level !== 'number') return undefined;
    return { ability, cantrips, preparedSpells: row.prepared_spells, slots: row.pact_slots, pactSlotLevel: row.pact_slot_level, mode: 'pact', preparation: 'class-list', focusItemIds: ['item:arcane-focus'] };
  }
  if (typeof row.slot_1 !== 'number') return undefined;
  return { ability, cantrips, preparedSpells: row.prepared_spells, slots: row.slot_1, mode: 'slots',
    ...(entry.slug === 'wizard' ? { preparation: 'spellbook' as const, spellbookSpells: 6, focusItemIds: ['item:arcane-focus'] as ContentId[] } : {}),
    ...(entry.slug === 'cleric' ? { preparation: 'class-list' as const, focusItemIds: ['item:holy-symbol'] as ContentId[] } : {}),
    ...(entry.slug === 'bard' ? { preparation: 'class-list' as const, focusItemIds: ['item:musical-instrument'] as ContentId[] } : {}),
    ...(entry.slug === 'druid' ? { preparation: 'class-list' as const, focusItemIds: ['item:druidic-focus'] as ContentId[] } : {}),
    ...(entry.slug === 'sorcerer' ? { preparation: 'class-list' as const, focusItemIds: ['item:arcane-focus'] as ContentId[] } : {}),
    ...(entry.slug === 'paladin' ? { preparation: 'class-list' as const, focusItemIds: ['item:holy-symbol'] as ContentId[] } : {}),
    ...(entry.slug === 'ranger' ? { preparation: 'class-list' as const, focusItemIds: ['item:druidic-focus'] as ContentId[] } : {}),
  };
}

const abilityByName: Record<string, AbilityId> = { 'Сила': 'str', 'Спритність': 'dex', 'Статура': 'con', 'Інтелект': 'int', 'Мудрість': 'wis', 'Харизма': 'cha' };
const skillByName: Record<string, ContentId> = {
  'Акробатика': 'skill:acrobatics', 'Догляд за тваринами': 'skill:animal-handling', 'Арканознавство': 'skill:arcana',
  'Атлетика': 'skill:athletics', 'Обман': 'skill:deception', 'Історія': 'skill:history', 'Проникливість': 'skill:insight',
  'Залякування': 'skill:intimidation', 'Розслідування': 'skill:investigation', 'Медицина': 'skill:medicine',
  'Природа': 'skill:nature', 'Сприйняття': 'skill:perception', 'Переконання': 'skill:persuasion', 'Релігія': 'skill:religion',
  'Спритність рук': 'skill:sleight-of-hand', 'Скритність': 'skill:stealth', 'Виживання': 'skill:survival', 'Виступ': 'skill:performance',
};
const armorByName: Readonly<Record<string, string>> = { 'легкі обладунки': 'light', 'середні обладунки': 'medium', 'важкі обладунки': 'heavy', 'щити': 'shield' };
const weaponByName: Readonly<Record<string, string>> = {
  'проста зброя': 'simple', 'військова зброя': 'martial',
  'військова зброя з властивістю «Легка»': 'martial-light',
  'військова зброя з властивістю «Фехтувальна» або «Легка»': 'martial-finesse-or-light',
};
const toolByName: Readonly<Record<string, ContentId>> = { 'набір травника': 'tool:herbalism-kit', 'злодійські інструменти': 'tool:thieves-tools' };
const toolChoiceByName: Readonly<Record<string, number>> = { 'три музичні інструменти на вибір': 3, 'ремісничий або музичний інструмент на вибір': 1 };
const allSkillIds = Object.values(skillByName);
const choice = (slug: string, key: string, allowedIds: readonly ContentId[]) => ({ id: `species:${slug}:${key}`, minimum: 1, maximum: 1, allowedIds });
const options = (prefix: string, names: readonly string[]): ContentId[] => names.map((name): ContentId => `option:${prefix}-${name}`);
const sizes: ContentId[] = ['size:small', 'size:medium'];
const spellAbilities: ContentId[] = ['option:spell-int', 'option:spell-wis', 'option:spell-cha'];
const speciesChoices: Record<string, SpeciesRule['choiceRequirements']> = {
  dragonborn: [choice('dragonborn', 'ancestry', options('dragon', ['black', 'blue', 'brass', 'bronze', 'copper', 'gold', 'green', 'red', 'silver', 'white']))],
  dwarf: [],
  elf: [choice('elf', 'lineage', options('elf', ['drow', 'high', 'wood'])), choice('elf', 'keen-senses', ['skill:insight', 'skill:perception', 'skill:survival']), choice('elf', 'spell-ability', spellAbilities)],
  gnome: [choice('gnome', 'lineage', options('gnome', ['forest', 'rock'])), choice('gnome', 'spell-ability', spellAbilities)],
  goliath: [choice('goliath', 'ancestry', options('giant', ['cloud', 'fire', 'frost', 'hill', 'stone', 'storm']))],
  halfling: [],
  human: [choice('human', 'size', sizes), choice('human', 'skill', allSkillIds), choice('human', 'feat', ['feat:alert', 'feat:magic-initiate', 'feat:savage-attacker', 'feat:skilled'])],
  orc: [],
  tiefling: [choice('tiefling', 'size', sizes), choice('tiefling', 'legacy', options('tiefling', ['abyssal', 'chthonic', 'infernal'])), choice('tiefling', 'spell-ability', spellAbilities)],
};

// Only explicitly mapped structured facts are executable; localized prose and progression rows are not.
export function createSrdReferences(classes: readonly OfficialClassEntry[], species: readonly OfficialRaceEntry[], backgrounds: readonly BackgroundRule[] = [], spells: readonly SpellEntry[] = [], feats: readonly FeatEntry[] = [], items: readonly OfficialItemEntry[] = []): CharacterReferences {
  const classRules: Record<string, ClassRule> = {};
  const speciesRules: Record<string, SpeciesRule> = {};
  const backgroundRules: Record<string, BackgroundRule> = {};
  const spellRules: Record<string, SpellRule> = {};
  const featRules: Record<string, FeatRule> = {};
  const itemRules: Record<string, ItemRule> = {};
  for (const entry of classes) {
    if (!licensedSrd(entry.source)) continue;
    const hitDie = /^d(6|8|10|12)$/.exec(entry.hitDie)?.[1];
    const names = entry.skillChoices.from;
    const skills = names.length === 1 && names[0] === 'будь-які навички' ? allSkillIds : names.map((name) => skillByName[name]).filter((id): id is ContentId => Boolean(id));
    const armor = entry.armorProficiencies.map((name) => armorByName[name]);
    const weapons = entry.weaponProficiencies.map((name) => weaponByName[name]);
    const fixedTools = entry.toolProficiencies.map((name) => toolByName[name]).filter((id): id is ContentId => Boolean(id));
    const toolChoices = entry.toolProficiencies.map((name) => toolChoiceByName[name] ?? 0);
    const levelOneResources = entry.progression?.find((row) => row.level === 1)?.resources;
    classRules[`class:${entry.slug}`] = {
      id: `class:${entry.slug}`, source: SRD_RULE_SOURCE, skillChoiceCount: entry.skillChoices.choose,
      skillIds: skills.length === (names.length === 1 && names[0] === 'будь-які навички' ? allSkillIds.length : names.length) ? skills : [],
      ...(hitDie ? { hitDie: Number(hitDie) } : {}),
      ...(entry.savingThrows.every((name) => abilityByName[name]) ? { savingThrowIds: entry.savingThrows.map((name) => abilityByName[name]) } : {}),
      ...(armor.every(Boolean) ? { armorTrainingIds: armor } : {}),
      ...(weapons.every(Boolean) ? { weaponTrainingIds: weapons } : {}),
      ...(fixedTools.length + toolChoices.filter(Boolean).length === entry.toolProficiencies.length ? { toolIds: fixedTools, toolChoiceCount: toolChoices.reduce((sum, count) => sum + count, 0) } : {}),
      featureIds: entry.features?.filter((feature) => feature.level === 1).map((feature): ContentId => `feature:${feature.id}`),
      ...(entry.slug === 'rogue' && entry.progression?.some((row) => row.level === 2) ? {
        rogueSecondLevel: {
          proficiencyBonus: Number(entry.progression.find((row) => row.level === 2)?.proficiencyBonus),
          featureIds: entry.features?.filter((feature) => feature.level === 2).map((feature): ContentId => `feature:${feature.id}`) ?? [],
        } satisfies RogueSecondLevelRule,
      } : {}),
      ...(['monk', 'barbarian'].includes(entry.slug) ? {
        martialLevels: entry.progression.slice(0, 5).map(row => ({
          level: row.level, proficiencyBonus: Number(row.proficiencyBonus),
          pool: Number(entry.slug === 'monk' ? row.resources?.focus_points ?? 0 : row.resources?.rages),
          die: entry.slug === 'monk' ? String(row.resources?.martial_arts_die) : undefined,
          featureIds: entry.features.filter(f => f.level === row.level).map((f): ContentId => `feature:${f.id}`),
        })),
        martialSubclass: entry.subclasses?.filter(sub => licensedSrd(sub.source) && ['barbarian-berserker', 'monk-open-hand'].includes(sub.id))
          .map(sub => ({ id: `subclass:${sub.id}` as ContentId, name: sub.nameUk,
            features: sub.features.filter(f => f.level === 3).map((f): ContentId => `feature:${f.id}`) }))[0],
      } : {}),
      ...(entry.slug === 'rogue' ? {
        rogueLevels: entry.progression.slice(0, 5).map((row) => ({ level: row.level, proficiencyBonus: Number(row.proficiencyBonus),
          sneakAttack: String(row.resources?.sneak_attack ?? ''),
          featureIds: entry.features.filter((feature) => feature.level === row.level).map((feature): ContentId => `feature:${feature.id}`) })),
        thiefFeatureIds: entry.subclasses?.find((subclass) => subclass.id === 'rogue-thief' && licensedSrd(subclass.source))
          ?.features.filter((feature) => feature.level === 3).map((feature): ContentId => `feature:${feature.id}`),
      } : {}),
      ...(['paladin', 'ranger', 'bard', 'cleric', 'druid', 'sorcerer'].includes(entry.slug) ? {
        preparedSubclass: entry.subclasses?.filter(sub => licensedSrd(sub.source) &&
          ['paladin-devotion', 'ranger-hunter', 'bard-lore', 'cleric-life', 'druid-land', 'sorcerer-draconic'].includes(sub.id)).map(sub => ({
            id: `subclass:${sub.id}` as ContentId, name: sub.nameUk,
            features: sub.features.filter(f => f.level === 3).map((f): ContentId => `feature:${f.id}`),
          }))[0],
        preparedLevels: entry.progression.slice(0, 5).map((row): PreparedLevelRule => ({
          level: row.level, proficiencyBonus: Number(row.proficiencyBonus),
          featureIds: entry.features.filter((feature) => feature.level === row.level).map((feature): ContentId => `feature:${feature.id}`),
          preparedSpells: Number(row.spellcasting?.prepared_spells),
          slots: Object.fromEntries([1, 2, 3].flatMap((slot) => {
            const count = Number(row.spellcasting?.[`slot_${slot}` as keyof typeof row.spellcasting]);
            return count > 0 ? [[String(slot), count]] : [];
          })),
          ...(entry.slug === 'bard' ? { cantrips: Number(row.spellcasting?.cantrips), inspirationDie: String(row.resources?.bardic_die) }
            : entry.slug === 'sorcerer' ? { cantrips: Number(row.spellcasting?.cantrips),
              points: row.level >= 2 ? Number(row.resources?.sorcery_points) : 0,
              metamagic: row.level >= 2 ? Number(row.resources?.metamagic_options) : 0 }
            : entry.slug === 'cleric' ? { cantrips: Number(row.spellcasting?.cantrips), channel: row.level >= 2 ? Number(row.resources?.channel_divinity) : 0 }
            : entry.slug === 'druid' ? { cantrips: Number(row.spellcasting?.cantrips), wildShape: row.level >= 2 ? Number(row.resources?.wild_shape) : 0 }
            : entry.slug === 'ranger' ? { favored: Number(row.resources?.favored_enemy) }
            : { layOnHands: Number(row.resources?.lay_on_hands), channel: row.level >= 3 ? Number(row.resources?.channel_divinity) : 0 }),
          // SRD 5.2.1, с. 53–56: Кара, Клятва відданості, Вірний скакун.
          always: entry.slug === 'sorcerer' ? (row.level < 3 ? [] : ['spell:alter-self','spell:chromatic-orb','spell:command','spell:dragons-breath',
            ...(row.level >= 5 ? ['spell:fear','spell:fly'] as ContentId[] : [])])
            : entry.slug === 'cleric' ? (row.level < 3 ? [] : ['spell:aid', 'spell:bless', 'spell:cure-wounds', 'spell:lesser-restoration',
            ...(row.level >= 5 ? ['spell:mass-healing-word', 'spell:revivify'] as ContentId[] : [])])
            : entry.slug === 'druid' ? ['spell:speak-with-animals'] : entry.slug === 'bard' ? [] : entry.slug === 'ranger' ? ['spell:hunters-mark'] : ([
            ...(row.level >= 2 ? ['spell:divine-smite'] : []),
            ...(row.level >= 3 ? ['spell:protection-from-evil-and-good', 'spell:shield-of-faith'] : []),
            ...(row.level >= 5 ? ['spell:aid', 'spell:zone-of-truth', 'spell:find-steed'] : []),
          ] as ContentId[]),
        })),
      } : {}),
      ...(entry.slug === 'fighter' ? {
        fighterLevels: entry.progression.filter((row) => row.level <= 5).map((row) => ({ level: row.level,
          proficiencyBonus: Number(row.proficiencyBonus.replace('+', '')), secondWind: Number(row.resources?.second_wind),
          weaponMastery: Number(row.resources?.weapon_mastery), actionSurge: Number(row.resources?.action_surge ?? 0),
          featureIds: entry.features?.filter((feature) => feature.level === row.level).map((feature): ContentId => `feature:${feature.id}`) ?? [],
        })),
        championFeatureIds: entry.subclasses?.find((subclass) => subclass.id === 'fighter-champion' && licensedSrd(subclass.source))?.features.filter((feature) => feature.level === 3).map((feature): ContentId => `feature:${feature.id}`),
      } : {}),
      ...(entry.slug === 'wizard' ? {
        wizardLevels: entry.progression.filter((row) => row.level <= 5).map((row) => ({ level: row.level,
          proficiencyBonus: Number(row.proficiencyBonus.replace('+', '')),
          cantrips: Number(row.spellcasting?.cantrips), preparedSpells: Number(row.spellcasting?.prepared_spells),
          slots: Object.fromEntries([1, 2, 3].flatMap((slot) => { const value = row.spellcasting?.[`slot_${slot}` as keyof typeof row.spellcasting]; return typeof value === 'number' ? [[String(slot), value]] : []; })),
          featureIds: entry.features?.filter((feature) => feature.level === row.level).map((feature): ContentId => `feature:${feature.id}`) ?? [],
        })),
        evokerFeatureIds: entry.subclasses?.find((subclass) => subclass.id === 'wizard-evoker' && licensedSrd(subclass.source))?.features.filter((feature) => feature.level === 3).map((feature): ContentId => `feature:${feature.id}`),
      } : {}),
      ...(entry.slug === 'warlock' ? {
        warlockLevels: entry.progression.filter((row) => row.level <= 5).map((row) => ({ level: row.level,
          proficiencyBonus: Number(row.proficiencyBonus.replace('+', '')),
          invocations: Number(row.resources?.eldritch_invocations), cantrips: Number(row.spellcasting?.cantrips),
          preparedSpells: Number(row.spellcasting?.prepared_spells), pactSlots: Number(row.spellcasting?.pact_slots),
          pactSlotLevel: Number(row.spellcasting?.pact_slot_level),
          featureIds: entry.features?.filter((feature) => feature.level === row.level).map((feature): ContentId => `feature:${feature.id}`) ?? [],
        })),
        fiendFeatureIds: entry.subclasses?.find((subclass) => subclass.id === 'warlock-fiend' && licensedSrd(subclass.source))?.features.filter((feature) => feature.level === 3).map((feature): ContentId => `feature:${feature.id}`),
      } : {}),
      equipmentChoiceIds: SRD_CLASS_EQUIPMENT[entry.slug]?.map((pack) => pack.id),
      equipmentPackages: SRD_CLASS_EQUIPMENT[entry.slug],
      ...(entry.hasSpellcasting && firstLevelSpellcasting(entry) ? { spellcasting: firstLevelSpellcasting(entry) } : {}),
      ...(entry.slug === 'fighter' && typeof levelOneResources?.second_wind === 'number' ? { secondWindUses: levelOneResources.second_wind } : {}),
      ...(typeof levelOneResources?.weapon_mastery === 'number' ? { weaponMasteryCount: levelOneResources.weapon_mastery } : {}),
      ...(entry.slug === 'barbarian' && typeof levelOneResources?.rages === 'number' ? { rageUses: levelOneResources.rages } : {}),
      ...(entry.slug === 'barbarian' && typeof levelOneResources?.rage_damage === 'string' && /^\+\d+$/.test(levelOneResources.rage_damage) ? { rageDamage: Number(levelOneResources.rage_damage.slice(1)) } : {}),
      ...(entry.slug === 'rogue' && typeof levelOneResources?.sneak_attack === 'string' ? { sneakAttackDie: levelOneResources.sneak_attack } : {}),
      ...(entry.slug === 'paladin' && typeof levelOneResources?.lay_on_hands === 'number' ? { layOnHandsPool: levelOneResources.lay_on_hands } : {}),
      ...(entry.slug === 'ranger' && typeof levelOneResources?.favored_enemy === 'number' ? { favoredEnemyUses: levelOneResources.favored_enemy } : {}),
      ...(entry.slug === 'warlock' && typeof levelOneResources?.eldritch_invocations === 'number' ? { invocationCount: levelOneResources.eldritch_invocations } : {}),
      ...(entry.slug === 'monk' && typeof levelOneResources?.martial_arts_die === 'string' ? { martialArtsDie: levelOneResources.martial_arts_die } : {}),
    };
  }
  for (const entry of species) {
    if (!licensedSrd(entry.source)) continue;
    const sizeOptions: SpeciesRule['sizeOptions'] = entry.size === 'Малий' ? ['small'] : entry.size === 'Середній' ? ['medium'] : entry.size === 'Малий або Середній' ? ['small', 'medium'] : undefined;
    const speed = /^(\d+) фт$/.exec(entry.speed);
    speciesRules[`species:${entry.slug}`] = {
      id: `species:${entry.slug}`, source: SRD_RULE_SOURCE,
      ...(sizeOptions ? { sizeOptions } : {}), ...(speed ? { speedFeet: Number(speed[1]) } : {}),
      hpBonusAtLevelOne: entry.slug === 'dwarf' ? 1 : 0,
      traitIds: entry.traits.filter((trait) => typeof trait.scanLine?.level !== 'number' || trait.scanLine.level <= 1).map((trait): ContentId => `feature:${trait.id}`),
      variantTraitIds: Object.fromEntries((entry.variants ?? []).map((variant) => {
        const key = entry.slug === 'dragonborn' ? variant.slug : entry.slug === 'goliath' ? variant.slug.replace(/-giant$/, '') : entry.slug === 'elf' ? variant.slug.replace(/-elf$/, '') : variant.slug.replace(/-gnome$/, '');
        const prefix = entry.slug === 'dragonborn' ? 'dragon' : entry.slug === 'goliath' ? 'giant' : entry.slug;
        return [`option:${prefix}-${key}`, variant.traits.map((trait): ContentId => `feature:${trait.id}`)];
      })),
      ...(Object.hasOwn(speciesChoices, entry.slug) ? { choiceRequirements: speciesChoices[entry.slug] } : {}),
      ...(entry.slug === 'dragonborn' ? { ancestryDamageTypes: Object.fromEntries((entry.variants ?? []).map((variant) => [`option:dragon-${variant.slug}`, String(variant.traits[0]?.scanLine?.damage_type ?? '')])) } : {}),
    };
  }
  for (const entry of backgrounds) {
    if (entry.source.ruleset !== 'srd-5.2.1' || !entry.source.verified || entry.source.license !== 'CC-BY-4.0') continue;
    backgroundRules[entry.id] = entry;
  }
  for (const entry of spells) {
    if (entry.source.license !== 'CC-BY-4.0' || entry.edition !== 'D&D 2024') continue;
    spellRules[`spell:${entry.slug}`] = { id: `spell:${entry.slug}`, level: entry.level, school: entry.school, classes: entry.classes, components: entry.components, ...(entry.materialComponent ? { materialComponent: entry.materialComponent } : {}), ritual: entry.ritual, source: SRD_RULE_SOURCE };
  }
  for (const entry of feats) {
    if (entry.source.origin !== 'srd' || entry.source.license !== 'CC-BY-4.0' || !(['origin', 'fightingStyle'].includes(entry.category) || entry.slug === 'ability-score-improvement')) continue;
    featRules[`feat:${entry.slug}`] = { id: `feat:${entry.slug}`, category: entry.category as FeatRule['category'], repeatable: entry.repeatable, source: SRD_RULE_SOURCE };
  }
  const armorNames = { 'легкі': 'light', 'середні': 'medium', 'важкі': 'heavy', 'щит': 'shield' } as const;
  for (const entry of items) {
    if (!licensedSrd(entry.source)) continue;
    if (itemRules[`item:${entry.slug}`]) continue;
    itemRules[`item:${entry.slug}`] = {
      id: `item:${entry.slug}`, source: SRD_RULE_SOURCE,
      ...(entry.armorCategory ? { armorCategory: armorNames[entry.armorCategory] } : {}),
      ...(entry.armorBase !== undefined ? { armorBase: entry.armorBase } : {}),
      ...(entry.dexterityCap !== undefined ? { dexterityCap: entry.dexterityCap } : {}),
      ...(entry.shieldBonusValue !== undefined ? { shieldBonus: entry.shieldBonusValue } : {}),
      ...(entry.strengthMinimum !== undefined ? { strengthMinimum: entry.strengthMinimum } : {}),
      ...(entry.weaponCategory ? { weaponCategory: entry.weaponCategory === 'проста' ? 'simple' : 'martial' } : {}),
      ...(entry.weaponMode ? { weaponMode: entry.weaponMode === 'ближнього бою' ? 'melee' : 'ranged' } : {}),
      ...(entry.weaponProperties?.includes('Фехтувальна') ? { finesse: true } : {}),
      ...(entry.weaponProperties?.includes('Легка') ? { light: true } : {}),
      ...(entry.weaponProperties?.some((property) => property.startsWith('Метальна')) ? { thrown: true } : {}),
      ...(entry.weaponProperties?.includes('Дворучна') ? { twoHanded: true } : {}),
      ...(entry.weaponProperties?.includes('Універсальна') ? { versatile: true } : {}),
      ...(entry.weaponProperties?.includes('Важка') ? { heavy: true } : {}),
      ...(entry.damage ? { damage: entry.damage } : {}),
      ...(entry.mastery ? { mastery: entry.mastery } : {}),
      ...(entry.toolType ? { toolType: entry.toolType } : {}),
      ...(entry.toolVariants ? { toolVariants: entry.toolVariants } : {}),
    };
  }
  return { classes: classRules, species: speciesRules, backgrounds: backgroundRules, spells: spellRules, feats: featRules, items: itemRules };
}

// An empty registry is useful for drafts that have not loaded verified backgrounds yet.
export const EMPTY_BACKGROUND_REGISTRY: Readonly<Record<string, BackgroundRule>> = Object.freeze({});
