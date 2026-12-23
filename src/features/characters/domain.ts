export const CHARACTER_SCHEMA_VERSION = 1 as const;
export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type AbilityId = (typeof ABILITIES)[number];
export type AbilityScores = Record<AbilityId, number>;
export type ContentId = `${'class' | 'subclass' | 'species' | 'background' | 'feat' | 'feature' | 'spell' | 'item' | 'skill' | 'tool' | 'option' | 'size'}:${string}`;
export type RuleSource = {
  ruleset: 'srd-5.2.1' | 'phb-2024' | 'homebrew';
  edition?: 'D&D 2024' | 'custom';
  sourceId: string;
  sourceUrl?: string;
  license?: string;
  verified: boolean;
};
export type ContentRef = { id: ContentId; source: RuleSource };
export type RuleResult<T> =
  | { status: 'resolved'; value: T; source: RuleSource }
  | { status: 'unresolved'; reason: string; requiredData: string[] }
  | { status: 'manual'; value?: T; reason: string; source: RuleSource };

export type AbilityMethod = 'standard-array' | 'point-buy' | 'rolled-4d6' | 'manual';
export type AbilityAllocation = {
  method: AbilityMethod;
  scores: AbilityScores;
  rolls?: readonly (readonly number[])[];
  source: RuleSource;
};
export type AbilityIncrease = { ability: AbilityId; amount: number };
export type BackgroundChoice = {
  background: ContentRef;
  increases: readonly AbilityIncrease[];
  feat?: ContentRef;
  skillIds: readonly ContentId[];
  toolIds: readonly ContentId[];
  equipmentChoiceId?: string;
  toolKind?: string;
  originFeatSpellList?: 'cleric' | 'wizard';
  originFeatSpellAbility?: AbilityId;
  originFeatSpellIds?: readonly ContentId[];
};
export type CharacterChoice = {
  requirementId: string;
  selectedIds: readonly ContentId[];
  source: RuleSource;
};
export type LevelEvent = Readonly<{
  druidAtEntry?: { land?: ContentId; forms?: readonly ContentId[] };
  characterLevel: number;
  class: ContentRef;
  classLevel: number;
  subclass?: ContentRef;
  choices: readonly CharacterChoice[];
  hp?: Readonly<{ method: 'fixed' | 'rolled' | 'manual'; amount: number; source: RuleSource }>;
  abilityIncreases?: readonly AbilityIncrease[];
  // Future level decisions are recorded, never inferred from localized rule text.
  decisions?: readonly LevelDecision[];
  rulesetVersion?: string;
}>;
export type LevelDecision = Readonly<{
  kind: 'feature' | 'proficiency' | 'ability-increase' | 'feat' | 'spell-known' | 'spell-prepared' | 'resource';
  requirementId: string;
  selected: readonly ContentRef[];
  source: RuleSource;
}>;
export type Grant = {
  id: ContentId;
  kind: 'proficiency' | 'expertise' | 'feature' | 'feat' | 'spell' | 'resource';
  source: ContentRef;
  level: number;
};
export type ProficiencyGrant = { id: ContentId; kind: 'skill' | 'tool'; sources: readonly ContentRef[] };
export type InventoryEntry = { id: string; item?: ContentRef; customName?: string; quantity: number; equipped: boolean; source: RuleSource; origin?: ContentRef; detail?: string };
export type Currency = { cp: number; sp: number; ep: number; gp: number; pp: number };
export type InventoryActivity = { id: string; at: string; description: string };
export type SpellSelection = { spell: ContentRef; kind: 'known' | 'granted'; source: ContentRef };
export type LevelOneSpellcasting = {
  mode: 'slots' | 'pact'; ability: AbilityId; attackModifier: number; saveDc: number;
  cantripIds: readonly ContentId[]; spellbookIds: readonly ContentId[];
  preparedSpellIds: readonly ContentId[]; alwaysPreparedSpellIds: readonly ContentId[];
  slots: Readonly<Record<string, number>>; spentSlots: Readonly<Record<string, number>>;
  focusIds: readonly ContentId[]; pactSlotLevel?: number; slotRecovery: 'long-rest' | 'short-or-long-rest';
};
export type FeatSpellcastingGrant = {
  feat: ContentRef;
  origin: 'background' | 'human';
  list: 'cleric' | 'druid' | 'wizard';
  ability: AbilityId;
  attackModifier: number;
  saveDc: number;
  cantripIds: readonly ContentId[];
  alwaysPreparedSpellId: ContentId;
  freeUseResourceId: string;
  canUseSpellSlots: true;
};
export type InvocationSpellGrant = { invocationId: ContentId; spell: ContentRef; usage: 'at-will'; requiresSelfTarget?: true };
export type SpeciesSpellGrant = { spell: ContentRef; ability: AbilityId; attackModifier: number; saveDc: number; kind: 'cantrip' | 'always-prepared'; freeUseResourceId?: string; canUseSpellSlots: boolean };
export type SpeciesMechanics = { darkvisionFeet?: number; resistance?: string; breathSaveDc?: number; breathDamage?: string; breathDamageType?: string; lineage?: ContentId };
export type ResourceState = { id: string; current: number; maximum: number; recovery: 'short-rest' | 'long-rest' | 'special' | 'manual' };
export type FeatureResourceDefinition = { id: string; maximum: number; source: ContentRef; shortRestRestore?: number; longRestRestore?: 'all'; timing?: 'once-per-turn' | 'after-long-rest' };
export type WeaponAttack = { itemId: ContentId; attackModifier: number; damage: string; damageModifier: number; ability: AbilityId; masteryEnabled: boolean; source: RuleSource; alternateDamage?: string; conditionalExtraDamage?: string; conditionalDamageRule?: string };
export type ManualOverride = { field: string; value: unknown; reason: string; source: RuleSource };

export type CharacterBuild = {
  schemaVersion: typeof CHARACTER_SCHEMA_VERSION;
  progressionVersion?: 1;
  ruleset: 'srd-5.2.1' | 'homebrew';
  referenceVersion: string;
  id: string;
  name: string;
  playerName?: string;
  portrait?: string;
  description?: string;
  species?: ContentRef;
  background?: BackgroundChoice;
  abilities?: AbilityAllocation;
  levels: readonly LevelEvent[];
  choices: readonly CharacterChoice[];
  grants: readonly Grant[];
  startingEquipmentChoiceIds: readonly string[];
  spells: readonly SpellSelection[];
  overrides: readonly ManualOverride[];
};
export type CharacterRuntimeState = {
  progressionVersion?: 1;
  currentHp?: number;
  temporaryHp: number;
  spentSpellSlots: Readonly<Record<string, number>>;
  spentSpellSlotIndices?: Readonly<Record<string, readonly number[]>>;
  resources: readonly ResourceState[];
  restChoices?: { prey?: ContentId; land?: ContentId; forms?: readonly ContentId[] };
  preparedSpellIds: readonly ContentId[];
  favoriteSpellIds?: readonly ContentId[];
  inventory: readonly InventoryEntry[];
  currencies: Currency;
  inventoryInitialized?: true;
  inventoryHistory?: readonly InventoryActivity[];
  revision: number;
};
export type CharacterDraft = { build: CharacterBuild; runtime: CharacterRuntimeState; step: number; updatedAt: string; completedAt?: string };
export type ValidationIssue = { code: string; path: string; message: string; severity: 'error' | 'warning'; kind: 'missing' | 'unsupported' | 'manual' | 'violation' };
export type ValidationResult = { valid: boolean; issues: readonly ValidationIssue[] };
export type CharacterSnapshot = {
  schemaVersion: typeof CHARACTER_SCHEMA_VERSION;
  ruleset: CharacterBuild['ruleset'];
  characterId: string;
  name: string;
  level: number;
  classLevels: Readonly<Record<string, number>>;
  abilities: RuleResult<AbilityScores>;
  abilityModifiers: RuleResult<AbilityScores>;
  proficiencyBonus: RuleResult<number>;
  skills: RuleResult<Readonly<Record<string, number>>>;
  baseProficiencies?: RuleResult<{ armor: readonly string[]; weapons: readonly string[]; tools: readonly ContentId[]; skills: readonly ContentId[] }>;
  proficiencyGrants?: RuleResult<readonly ProficiencyGrant[]>;
  hpMaximum: RuleResult<number>;
  armorClass: RuleResult<number>;
  baseArmorClass?: RuleResult<number>;
  spellcasting: RuleResult<LevelOneSpellcasting | { mode: 'none' }>;
  baseSpellcasting?: RuleResult<{ ability: AbilityId; cantrips: number; preparedSpells: number; slots: number; pactSlotLevel?: number; mode: 'slots' | 'pact' }>;
  spellcastingStats?: RuleResult<{ ability: AbilityId; attackModifier: number; saveDc: number }>;
  savingThrows?: RuleResult<Readonly<Record<AbilityId, number>>>;
  initiative?: RuleResult<number>;
  speedFeet?: RuleResult<number>;
  climbSpeedFeet?: RuleResult<number>;
  size?: RuleResult<'small' | 'medium'>;
  languages?: RuleResult<readonly ContentId[]>;
  startingEquipment?: RuleResult<{ items: readonly { id: ContentId; quantity: number; detail?: string }[]; gp: number }>;
  backgroundEquipment?: RuleResult<{ items: readonly { id: ContentId; quantity: number; detail?: string }[]; gp: number }>;
  initialInventory?: RuleResult<{ items: readonly InventoryEntry[]; currencies: Currency }>;
  originFeat?: RuleResult<ContentRef>;
  speciesTraits?: RuleResult<readonly ContentRef[]>;
  classFeatures?: RuleResult<readonly ContentRef[]>;
  grantedFeats?: RuleResult<readonly ContentRef[]>;
  featureResources?: RuleResult<readonly FeatureResourceDefinition[]>;
  featSpellcasting?: RuleResult<readonly FeatSpellcastingGrant[]>;
  invocationSpells?: RuleResult<readonly InvocationSpellGrant[]>;
  speciesSpells?: RuleResult<readonly SpeciesSpellGrant[]>;
  speciesMechanics?: RuleResult<SpeciesMechanics>;
  weaponAttacks?: RuleResult<readonly WeaponAttack[]>;
  attacksPerAction?: RuleResult<number>;
  criticalHitMinimum?: RuleResult<number>;
  initiativeAdvantage?: RuleResult<boolean>;
  athleticsAdvantage?: RuleResult<boolean>;
  validation: ValidationResult;
};

export interface CharacterStore {
  load(id: string): Promise<CharacterDraft | null>;
  save(draft: CharacterDraft, expectedRevision: number): Promise<{ revision: number } | { conflict: true }>;
  remove(id: string): Promise<void>;
}
