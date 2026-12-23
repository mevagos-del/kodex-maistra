import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { loadSpells } from './load-spells.mjs';

const root = new URL('../src/features/characters/', import.meta.url);
async function load(name, imports = {}) {
  const source = await readFile(new URL(name, root), 'utf8');
  let output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [specifier, url] of Object.entries(imports)) output = output.replaceAll(`'${specifier}'`, `'${url}'`);
  return `data:text/javascript;base64,${Buffer.from(output).toString('base64')}`;
}
const domainUrl = await load('domain.ts');
const languagesUrl = await load('languages.ts', { './domain': domainUrl });
const classEquipmentUrl = await load('classEquipment.ts');
const referencesUrl = await load('references.ts', { './domain': domainUrl, './classEquipment': classEquipmentUrl });
const backgroundsUrl = await load('backgrounds.ts', { './references': referencesUrl });
const rulesUrl = await load('rules.ts', { './domain': domainUrl, './references': referencesUrl });
const fighterUrl = await load('fighterLevelOne.ts', { './domain': domainUrl, './references': referencesUrl });
const spellcastingUrl = await load('spellcastingLevelOne.ts', { './domain': domainUrl, './references': referencesUrl });
const originFeatsUrl = await load('originFeatsLevelOne.ts', { './domain': domainUrl, './references': referencesUrl });
const speciesUrl = await load('speciesLevelOne.ts', { './domain': domainUrl, './references': referencesUrl });
const levelOneUrl = await load('levelOne.ts', { './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './fighterLevelOne': fighterUrl, './languages': languagesUrl, './spellcastingLevelOne': spellcastingUrl, './originFeatsLevelOne': originFeatsUrl, './speciesLevelOne': speciesUrl });
const progressionMathUrl = await load('progressionMath.ts', { './domain': domainUrl, './levelOne': levelOneUrl, './rules': rulesUrl });
const wizardProgressionUrl = await load('wizardProgression.ts', { './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './fighterLevelOne': fighterUrl, './levelOne': levelOneUrl, './progressionMath': progressionMathUrl });
const warlockProgressionUrl = await load('warlockProgression.ts', { './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './fighterLevelOne': fighterUrl, './levelOne': levelOneUrl, './progressionMath': progressionMathUrl });
const fighterProgressionUrl = await load('fighterProgression.ts', { './languages': languagesUrl, './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './fighterLevelOne': fighterUrl, './levelOne': levelOneUrl, './wizardProgression': wizardProgressionUrl, './warlockProgression': warlockProgressionUrl, './progressionMath': progressionMathUrl });
const progressionUrl = await load('progression.ts', { './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './levelOne': levelOneUrl, './fighterProgression': fighterProgressionUrl });
const builderDraftUrl = await load('builderDraft.ts', { './domain': domainUrl, './references': referencesUrl, './levelOne': levelOneUrl, './rules': rulesUrl, './languages': languagesUrl, './originFeatsLevelOne': originFeatsUrl });
const serializationUrl = await load('serialization.ts', { './domain': domainUrl });
const domain = await import(domainUrl);
const refs = await import(referencesUrl);
const classEquipment = await import(classEquipmentUrl);
const backgrounds = await import(backgroundsUrl);
const rules = await import(rulesUrl);
const levelOne = await import(levelOneUrl);
const builderDraft = await import(builderDraftUrl);
const backup = await import(serializationUrl);
const progression = await import(progressionUrl);

function catalogReferences(spells = []) {
  return refs.createSrdReferences(
    loadLocalRules(resolve('src/data/rules/classes')).officialClasses,
    loadLocalRules(resolve('src/data/rules/races')).officialRaces,
    backgrounds.SRD_BACKGROUNDS,
    spells,
    loadLocalRules(resolve('src/data/rules/feats.ts')).officialFeats,
    loadLocalRules(resolve('src/data/rules/items')).officialItems,
  );
}

const loaded = new Map();
function loadLocalRules(path) {
  const filename = [path, `${path}.ts`, resolve(path, 'index.ts')].find((candidate) => existsSync(candidate) && candidate.endsWith('.ts'));
  assert.ok(filename, `Missing static module ${path}`);
  if (loaded.has(filename)) return loaded.get(filename);
  const exports = {};
  loaded.set(filename, exports);
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', compiled)((specifier) => loadLocalRules(specifier === '@/features/catalog/utils/referenceSearch'
    ? resolve('src/features/catalog/utils/referenceSearch.ts') : resolve(dirname(filename), specifier)), exports);
  return exports;
}

const srd = refs.SRD_RULE_SOURCE;
const homebrew = { ruleset: 'homebrew', sourceId: 'custom', verified: false };
const score = (str, dex, con, int, wis, cha) => ({ str, dex, con, int, wis, cha });
const background = {
  id: 'background:acolyte', nameUk: 'Служка', source: srd,
  abilityChoices: ['int', 'wis', 'cha'], originFeatId: 'feat:magic-initiate',
  skillIds: ['skill:insight', 'skill:religion'], toolId: 'tool:calligrapher', equipmentChoices: ['a', 'b'],
};
const references = {
  classes: { 'class:fighter': { id: 'class:fighter', source: srd, skillChoiceCount: 2, skillIds: [] }, 'class:rogue': { id: 'class:rogue', source: srd, skillChoiceCount: 4, skillIds: [] } },
  species: { 'species:dwarf': { id: 'species:dwarf', source: srd } },
  backgrounds: { [background.id]: background },
};
const classRef = (id) => ({ id, source: srd });
const level = (characterLevel, id, classLevel) => ({ characterLevel, class: classRef(id), classLevel, choices: [] });
const build = () => ({
  schemaVersion: domain.CHARACTER_SCHEMA_VERSION, ruleset: 'srd-5.2.1', referenceVersion: '2024-11', id: 'test-1', name: 'Тест',
  species: classRef('species:dwarf'),
  background: { background: classRef(background.id), increases: [{ ability: 'wis', amount: 2 }, { ability: 'cha', amount: 1 }], feat: classRef(background.originFeatId), skillIds: [...background.skillIds], toolIds: [background.toolId], equipmentChoiceId: 'a' },
  abilities: { method: 'standard-array', scores: score(15, 14, 13, 12, 10, 8), source: srd },
  levels: [level(1, 'class:fighter', 1)], choices: [], grants: [], startingEquipmentChoiceIds: [], spells: [], overrides: [],
});

function assertCanonicalResources(character, catalog, runtime) {
  const canonical = levelOne.deriveLevelOneCharacter(character, catalog, runtime);
  assert.equal(canonical.validation.valid, true, JSON.stringify(canonical.validation.issues));
  const check = (resources, expected = false) => assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, resources }).validation.valid, expected);
  check([...runtime.resources, { id: 'unexpected', maximum: 1, current: 1, recovery: 'long-rest' }]);
  if (!runtime.resources.length) return;
  const [first, ...rest] = runtime.resources;
  check(rest);
  check([{ ...first, id: 'wrong-owner' }, ...rest]);
  check([{ ...first, maximum: first.maximum + 10, current: first.maximum + 10 }, ...rest]);
  check([{ ...first, current: -1 }, ...rest]);
  check([{ ...first, current: first.maximum + 1 }, ...rest]);
  check([{ ...first, recovery: first.recovery === 'short-rest' ? 'long-rest' : 'short-rest' }, ...rest]);
  check([first, first, ...rest]);
  check([{ ...first, current: Math.max(0, first.maximum - 1) }, ...rest], true);
}

test('ability modifiers and level proficiency boundaries', () => {
  assert.equal(rules.abilityModifier(8), -1);
  assert.equal(rules.abilityModifier(9), -1);
  assert.equal(rules.abilityModifier(20), 5);
  assert.deepEqual([1, 4, 5, 9, 13, 17, 20].map(rules.proficiencyBonus), [2, 2, 3, 4, 5, 6, 6]);
  assert.throws(() => rules.abilityModifier(0), RangeError);
  assert.throws(() => rules.proficiencyBonus(21), RangeError);
});

test('standard array, point buy and manual isolation', () => {
  const allocation = build().abilities;
  assert.equal(rules.validateAbilityAllocation(allocation).valid, true);
  assert.equal(rules.validateAbilityAllocation({ ...allocation, scores: score(15, 15, 13, 12, 10, 8) }).valid, false);
  assert.equal(rules.validateAbilityAllocation({ method: 'point-buy', scores: score(15, 14, 13, 12, 10, 8), source: srd }).valid, true);
  assert.equal(rules.validateAbilityAllocation({ method: 'point-buy', scores: score(14, 14, 13, 12, 10, 8), source: srd }).valid, true);
  assert.equal(rules.validateAbilityAllocation({ method: 'point-buy', scores: score(15, 15, 15, 15, 15, 15), source: srd }).valid, false);
  assert.equal(rules.validateAbilityAllocation({ method: 'point-buy', scores: score(16, 14, 13, 12, 10, 8), source: srd }).valid, false);
  assert.equal(rules.validateAbilityAllocation({ method: 'manual', scores: score(10, 10, 10, 10, 10, 10), source: srd }).valid, false);
});

test('4d6 drop lowest uses injected random and checks roll allocation', () => {
  const sequence = [0, 0.2, 0.5, 0.99];
  let cursor = 0;
  assert.deepEqual(rules.roll4d6DropLowest(() => sequence[cursor++]), { dice: [1, 2, 4, 6], score: 12 });
  const rolled = rules.rollAbilityScores(() => 0);
  assert.deepEqual(rolled.scores, [3, 3, 3, 3, 3, 3]);
  assert.equal(rules.validateAbilityAllocation({ method: 'rolled-4d6', scores: score(3, 3, 3, 3, 3, 3), rolls: rolled.rolls, source: srd }).valid, true);
  assert.equal(rules.validateAbilityAllocation({ method: 'rolled-4d6', scores: score(4, 3, 3, 3, 3, 3), rolls: rolled.rolls, source: srd }).valid, false);
  assert.throws(() => rules.roll4d6DropLowest(() => 1), RangeError);
});

test('background increases require eligible distinct abilities and correct pattern', () => {
  assert.equal(rules.validateBackgroundIncreases(background, [{ ability: 'wis', amount: 2 }, { ability: 'cha', amount: 1 }]).valid, true);
  assert.equal(rules.validateBackgroundIncreases(background, [{ ability: 'wis', amount: 2 }, { ability: 'wis', amount: 1 }]).valid, false);
  assert.equal(rules.validateBackgroundIncreases(background, [{ ability: 'str', amount: 2 }, { ability: 'cha', amount: 1 }]).valid, false);
  assert.equal(rules.applyBackgroundIncreases(score(15, 14, 13, 12, 10, 8), background, [{ ability: 'wis', amount: 2 }, { ability: 'cha', amount: 1 }]).value.wis, 12);
  assert.equal(rules.applyBackgroundIncreases(score(15, 14, 13, 12, 20, 8), background, [{ ability: 'wis', amount: 2 }, { ability: 'cha', amount: 1 }]).status, 'unresolved');
});

test('all four SRD backgrounds preserve exact level-1 choices and equipment alternatives', () => {
  const rows = backgrounds.SRD_BACKGROUNDS;
  assert.deepEqual(rows.map((row) => row.id), ['background:acolyte', 'background:criminal', 'background:sage', 'background:soldier']);
  assert.deepEqual(rows.map((row) => row.originFeatId), ['feat:magic-initiate', 'feat:alert', 'feat:magic-initiate', 'feat:savage-attacker']);
  assert.deepEqual(rows.map((row) => row.equipmentPackages[0].gp), [8, 16, 8, 14]);
  for (const row of rows) {
    assert.equal(row.source.license, 'CC-BY-4.0');
    assert.equal(row.abilityChoices.length, 3);
    assert.equal(row.skillIds.length, 2);
    assert.equal(row.equipmentPackages[1].gp, 50);
    assert.deepEqual(row.equipmentChoices, row.equipmentPackages.map((pack) => pack.id));
    assert.equal(rules.validateBackgroundIncreases(row, [{ ability: row.abilityChoices[0], amount: 2 }, { ability: row.abilityChoices[1], amount: 1 }]).valid, true);
  }
  assert.equal(rows[0].equipmentPackages[0].items.find((entry) => entry.id === 'item:parchment').quantity, 10);
  assert.equal(rows[2].equipmentPackages[0].items.find((entry) => entry.id === 'item:parchment').quantity, 8);
  assert.equal(rows[1].equipmentPackages[0].items.find((entry) => entry.id === 'item:dagger').quantity, 2);
  assert.equal(rows[3].toolKindRequired, true);
  const selected = { ...build(), background: { ...build().background, background: classRef(rows[3].id), increases: [{ ability: 'str', amount: 2 }, { ability: 'dex', amount: 1 }], feat: classRef('feat:savage-attacker'), skillIds: [...rows[3].skillIds], toolIds: [rows[3].toolId], equipmentChoiceId: 'soldier:a' } };
  assert.ok(rules.validateDraft(selected, { ...references, backgrounds: { [rows[3].id]: rows[3] } }).issues.some((entry) => entry.code === 'missing-tool-kind'));
});

test('SRD background references resolve against current feat and item registries', () => {
  const feats = loadLocalRules(resolve('src/data/rules/feats.ts')).officialFeats;
  const items = loadLocalRules(resolve('src/data/rules/items')).officialItems;
  const featIds = new Set(feats.filter((entry) => entry.source.origin === 'srd').map((entry) => `feat:${entry.slug}`));
  const itemIds = new Set(items.filter((entry) => entry.source.id === 'srd-5-2-1').map((entry) => `item:${entry.slug}`));
  for (const row of backgrounds.SRD_BACKGROUNDS) {
    assert.ok(featIds.has(row.originFeatId), row.id);
    assert.ok(itemIds.has(`item:${row.toolId.slice(5)}`), row.toolId);
    for (const pack of row.equipmentPackages) for (const entry of pack.items) assert.ok(itemIds.has(entry.id), `${row.id}: ${entry.id}`);
  }
});

test('all 12 SRD class identities and 9 SRD species expose level-1 base facts and choice groups', () => {
  const classes = loadLocalRules(resolve('src/data/rules/classes')).officialClasses;
  const species = loadLocalRules(resolve('src/data/rules/races')).officialRaces;
  const actual = refs.createSrdReferences(classes, species, backgrounds.SRD_BACKGROUNDS);
  assert.equal(Object.keys(actual.classes).length, 12);
  assert.equal(Object.keys(actual.species).length, 9);
  assert.equal(actual.species['species:aasimar'], undefined);
  assert.equal(Object.keys(actual.backgrounds).length, 4);
  for (const entry of Object.values(actual.classes)) {
    assert.ok([6, 8, 10, 12].includes(entry.hitDie), entry.id);
    assert.equal(entry.savingThrowIds.length, 2, entry.id);
    assert.ok(entry.skillIds.length >= entry.skillChoiceCount, entry.id);
    assert.ok(Array.isArray(entry.armorTrainingIds), entry.id);
    assert.ok(Array.isArray(entry.weaponTrainingIds), entry.id);
    assert.ok(Array.isArray(entry.toolIds), entry.id);
    assert.ok(entry.featureIds.length >= 1, entry.id);
    assert.equal(entry.equipmentChoiceIds.length, entry.id === 'class:fighter' ? 3 : 2, entry.id);
  }
  for (const entry of Object.values(actual.species)) {
    assert.ok(entry.sizeOptions.length >= 1, entry.id);
    assert.ok(entry.speedFeet >= 30, entry.id);
    assert.ok(Array.isArray(entry.choiceRequirements), entry.id);
    assert.ok(entry.traitIds.length >= 1, entry.id);
  }
});

test('level-one derivation resolves verified basic stats but never hides unsupported features', async () => {
  const classes = loadLocalRules(resolve('src/data/rules/classes')).officialClasses;
  const species = loadLocalRules(resolve('src/data/rules/races')).officialRaces;
  const { officialSpells } = await loadSpells();
  const actual = refs.createSrdReferences(classes, species, backgrounds.SRD_BACKGROUNDS, officialSpells);
  const character = build();
  character.background = {
    background: classRef('background:criminal'), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }],
    feat: classRef('feat:alert'), skillIds: ['skill:sleight-of-hand', 'skill:stealth'], toolIds: ['tool:thieves-tools'], equipmentChoiceId: 'criminal:a',
  };
  character.choices = [{ requirementId: 'class:fighter:skills', selectedIds: ['skill:athletics', 'skill:perception'], source: srd }];
  character.startingEquipmentChoiceIds = ['class:fighter:a'];
  const snapshot = levelOne.deriveLevelOneCharacter(character, actual);
  assert.equal(snapshot.hpMaximum.value, 13);
  assert.equal(snapshot.savingThrows.value.str, 4);
  assert.equal(snapshot.initiative.value, 5);
  assert.equal(snapshot.speedFeet.value, 30);
  assert.equal(snapshot.size.value, 'medium');
  assert.equal(snapshot.baseArmorClass.value, 13);
  assert.equal(snapshot.skills.value['skill:athletics'], 4);
  assert.deepEqual(snapshot.baseProficiencies.value.armor, ['light', 'medium', 'heavy', 'shield']);
  assert.deepEqual(snapshot.baseProficiencies.value.weapons, ['simple', 'martial']);
  assert.ok(snapshot.baseProficiencies.value.tools.includes('tool:thieves-tools'));
  assert.ok(snapshot.classFeatures.value.length >= 1);
  assert.equal(snapshot.backgroundEquipment.value.gp, 16);
  assert.equal(snapshot.startingEquipment.value.gp, 4);
  assert.equal(snapshot.initialInventory.value.currencies.gp, 20);
  assert.ok(snapshot.initialInventory.value.items.every((entry) => !entry.equipped && entry.origin?.source.sourceId === srd.sourceId));
  assert.equal(new Set(snapshot.initialInventory.value.items.map((entry) => entry.id)).size, snapshot.initialInventory.value.items.length);
  assert.equal(snapshot.armorClass.status, 'unresolved');
  assert.equal(snapshot.spellcasting.status, 'unresolved');
  assert.equal(snapshot.validation.valid, false);
  assert.ok(snapshot.validation.issues.some((entry) => entry.code === 'unsupported-class-features' && entry.kind === 'unsupported'));
  assert.deepEqual(snapshot, levelOne.deriveLevelOneCharacter(character, actual));
});

test('initial HP and saving-throw base values cover every SRD class without implying feature coverage', () => {
  const classes = loadLocalRules(resolve('src/data/rules/classes')).officialClasses;
  const species = loadLocalRules(resolve('src/data/rules/races')).officialRaces;
  const actual = refs.createSrdReferences(classes, species, backgrounds.SRD_BACKGROUNDS);
  for (const classRule of Object.values(actual.classes)) {
    const character = build();
    character.levels = [level(1, classRule.id, 1)];
    character.background = {
      background: classRef('background:criminal'), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }],
      feat: classRef('feat:alert'), skillIds: ['skill:sleight-of-hand', 'skill:stealth'], toolIds: ['tool:thieves-tools'], equipmentChoiceId: 'criminal:a',
    };
    const selectedSkills = classRule.skillIds.filter((id) => !character.background.skillIds.includes(id)).slice(0, classRule.skillChoiceCount);
    character.choices = [{ requirementId: `${classRule.id}:skills`, selectedIds: selectedSkills, source: srd }];
    character.startingEquipmentChoiceIds = [classRule.equipmentChoiceIds[0]];
    const snapshot = levelOne.deriveLevelOneCharacter(character, actual);
    assert.equal(snapshot.hpMaximum.value, classRule.hitDie + 2 + 1, classRule.id);
    assert.equal(snapshot.savingThrows.status, 'resolved', classRule.id);
    assert.equal(snapshot.spellcasting.status, 'unresolved', classRule.id);
    if (!['class:fighter', 'class:barbarian', 'class:rogue', 'class:monk', 'class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(classRule.id)) assert.ok(snapshot.validation.issues.some((entry) => entry.code === 'unsupported-class-features'), classRule.id);
  }
});

test('all twelve class equipment alternatives preserve exact structured quantities and catalog IDs', () => {
  const classes = loadLocalRules(resolve('src/data/rules/classes')).officialClasses;
  const species = loadLocalRules(resolve('src/data/rules/races')).officialRaces;
  const items = loadLocalRules(resolve('src/data/rules/items')).officialItems;
  const itemIds = new Set(items.filter((entry) => entry.source.id === 'srd-5-2-1').map((entry) => `item:${entry.slug}`));
  const actual = refs.createSrdReferences(classes, species, backgrounds.SRD_BACKGROUNDS);
  assert.equal(Object.keys(classEquipment.SRD_CLASS_EQUIPMENT).length, 12);
  for (const [slug, packages] of Object.entries(classEquipment.SRD_CLASS_EQUIPMENT)) {
    assert.deepEqual(actual.classes[`class:${slug}`].equipmentChoiceIds, packages.map((entry) => entry.id));
    assert.equal(packages.length, classes.find((entry) => entry.slug === slug).startingEquipment.length, slug);
    assert.equal(new Set(packages.map((entry) => entry.id)).size, packages.length);
    for (const entry of packages) {
      assert.ok(Number.isInteger(entry.gp) && entry.gp >= 0, entry.id);
      for (const item of entry.items) {
        assert.ok(itemIds.has(item.id), `${entry.id}: ${item.id}`);
        assert.ok(Number.isInteger(item.quantity) && item.quantity > 0, entry.id);
      }
    }
  }
  assert.equal(classEquipment.SRD_CLASS_EQUIPMENT.fighter.length, 3);
  assert.equal(classEquipment.SRD_CLASS_EQUIPMENT.fighter[0].items.find((entry) => entry.id === 'item:javelin').quantity, 8);
  assert.equal(classEquipment.SRD_CLASS_EQUIPMENT.fighter[1].items.find((entry) => entry.id === 'item:ammunition').quantity, 20);
  assert.equal(classEquipment.SRD_CLASS_EQUIPMENT.monk[0].unlisted.length, 1);
  assert.equal(classEquipment.SRD_CLASS_EQUIPMENT.wizard[0].unlisted.length, 1);
  const character = build();
  character.startingEquipmentChoiceIds = ['class:fighter:c'];
  character.background = {
    background: classRef('background:criminal'), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }],
    feat: classRef('feat:alert'), skillIds: ['skill:sleight-of-hand', 'skill:stealth'], toolIds: ['tool:thieves-tools'], equipmentChoiceId: 'criminal:b',
  };
  assert.equal(levelOne.deriveLevelOneCharacter(character, actual).initialInventory.value.currencies.gp, 205);
  character.levels = [level(1, 'class:wizard', 1)];
  character.startingEquipmentChoiceIds = ['class:wizard:a'];
  const wizard = levelOne.deriveLevelOneCharacter(character, actual);
  assert.equal(wizard.initialInventory.status, 'resolved');
  assert.ok(wizard.initialInventory.value.items.some((entry) => entry.customName === 'Книга заклять' && !entry.item));
  character.levels = [level(1, 'class:fighter', 1)];
  character.startingEquipmentChoiceIds = ['class:fighter:a', 'class:fighter:c'];
  const conflicting = levelOne.deriveLevelOneCharacter(character, actual);
  assert.ok(conflicting.validation.issues.some((entry) => entry.code === 'missing-class-equipment-choice'));
  assert.equal(conflicting.validation.valid, false);
  assert.equal(conflicting.initialInventory.status, 'unresolved');
});

test('eight SRD caster base progressions expose verified first-level numbers without claiming spell selection', () => {
  const classes = loadLocalRules(resolve('src/data/rules/classes')).officialClasses;
  const species = loadLocalRules(resolve('src/data/rules/races')).officialRaces;
  const actual = refs.createSrdReferences(classes, species, backgrounds.SRD_BACKGROUNDS);
  const expected = {
    bard: ['cha', 2, 4, 2], cleric: ['wis', 3, 4, 2], druid: ['wis', 2, 4, 2],
    paladin: ['cha', 0, 2, 2], ranger: ['wis', 0, 2, 2], sorcerer: ['cha', 4, 2, 2],
    warlock: ['cha', 2, 2, 1], wizard: ['int', 3, 4, 2],
  };
  assert.equal(Object.values(actual.classes).filter((entry) => entry.spellcasting).length, 8);
  for (const [slug, [ability, cantrips, preparedSpells, slots]] of Object.entries(expected)) {
    const spellcasting = actual.classes[`class:${slug}`].spellcasting;
    assert.deepEqual([spellcasting.ability, spellcasting.cantrips, spellcasting.preparedSpells, spellcasting.slots], [ability, cantrips, preparedSpells, slots], slug);
    assert.equal(spellcasting.mode, slug === 'warlock' ? 'pact' : 'slots');
    if (slug === 'warlock') assert.equal(spellcasting.pactSlotLevel, 1);
  }
  assert.equal(actual.classes['class:fighter'].spellcasting, undefined);
});

test('missing level-one choices and wrong Magic Initiate spells are explicit', async () => {
  const classes = loadLocalRules(resolve('src/data/rules/classes')).officialClasses;
  const species = loadLocalRules(resolve('src/data/rules/races')).officialRaces;
  const { officialSpells } = await loadSpells();
  const actual = refs.createSrdReferences(classes, species, backgrounds.SRD_BACKGROUNDS, officialSpells);
  const character = build();
  character.background = {
    background: classRef('background:acolyte'), increases: [{ ability: 'wis', amount: 2 }, { ability: 'cha', amount: 1 }],
    feat: classRef('feat:magic-initiate'), originFeatSpellList: 'cleric', skillIds: ['skill:insight', 'skill:religion'],
    toolIds: ['tool:calligraphers-supplies'], equipmentChoiceId: 'acolyte:b', originFeatSpellAbility: 'wis',
    originFeatSpellIds: ['spell:guidance', 'spell:light', 'spell:bless'],
  };
  character.choices = [{ requirementId: 'class:fighter:skills', selectedIds: ['skill:athletics', 'skill:perception'], source: srd }];
  character.startingEquipmentChoiceIds = ['class:fighter:b'];
  assert.equal(levelOne.deriveLevelOneCharacter(character, actual).validation.issues.some((entry) => entry.code === 'invalid-feat-spells'), false);
  character.background.originFeatSpellIds = ['spell:guidance', 'spell:light', 'spell:fireball'];
  assert.ok(levelOne.deriveLevelOneCharacter(character, actual).validation.issues.some((entry) => entry.code === 'invalid-magic-initiate-spells'));
  character.choices = [];
  assert.ok(levelOne.deriveLevelOneCharacter(character, actual).validation.issues.some((entry) => entry.code === 'choice-count'));
});

test('species choices and provenance never silently resolve PHB-only or missing lineage', () => {
  const classes = loadLocalRules(resolve('src/data/rules/classes')).officialClasses;
  const species = loadLocalRules(resolve('src/data/rules/races')).officialRaces;
  const actual = refs.createSrdReferences(classes, species, backgrounds.SRD_BACKGROUNDS);
  const character = build();
  character.species = classRef('species:aasimar');
  assert.ok(levelOne.deriveLevelOneCharacter(character, actual).validation.issues.some((entry) => entry.code === 'missing-species'));
  character.species = classRef('species:elf');
  assert.equal(levelOne.deriveLevelOneCharacter(character, actual).speedFeet.status, 'unresolved');
  assert.ok(levelOne.deriveLevelOneCharacter(character, actual).validation.issues.some((entry) => entry.code === 'choice-count'));
  character.choices = [
    { requirementId: 'species:elf:lineage', selectedIds: ['option:elf-wood'], source: srd },
    { requirementId: 'species:elf:keen-senses', selectedIds: ['skill:survival'], source: srd },
    { requirementId: 'species:elf:spell-ability', selectedIds: ['option:spell-wis'], source: srd },
  ];
  assert.equal(levelOne.deriveLevelOneCharacter(character, actual).speedFeet.value, 35);
  character.choices[0].source = homebrew;
  const invalid = levelOne.deriveLevelOneCharacter(character, actual);
  assert.ok(invalid.validation.issues.some((entry) => entry.code === 'unsupported-choice-source'));
  assert.equal(invalid.speedFeet.status, 'unresolved');
});

test('mixed source metadata cannot resolve official level-one values', () => {
  const classes = loadLocalRules(resolve('src/data/rules/classes')).officialClasses;
  const species = loadLocalRules(resolve('src/data/rules/races')).officialRaces;
  const actual = refs.createSrdReferences(classes, species, backgrounds.SRD_BACKGROUNDS);
  const character = build();
  character.background = {
    background: classRef('background:criminal'), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }],
    feat: classRef('feat:alert'), skillIds: ['skill:sleight-of-hand', 'skill:stealth'], toolIds: ['tool:thieves-tools'], equipmentChoiceId: 'criminal:a',
  };
  character.background.background.source = { ...srd, ruleset: 'phb-2024' };
  let snapshot = levelOne.deriveLevelOneCharacter(character, actual);
  assert.equal(snapshot.abilities.status, 'unresolved');
  assert.equal(snapshot.backgroundEquipment.status, 'unresolved');
  assert.ok(snapshot.validation.issues.some((entry) => entry.code === 'background-source-mismatch'));
  character.background.background.source = srd;
  character.levels[0].class.source = { ...srd, ruleset: 'phb-2024' };
  snapshot = levelOne.deriveLevelOneCharacter(character, actual);
  assert.equal(snapshot.hpMaximum.status, 'unresolved');
  character.levels[0].class.source = srd;
  character.abilities.source = { ...srd, sourceId: 'unverified-copy' };
  snapshot = levelOne.deriveLevelOneCharacter(character, actual);
  assert.equal(snapshot.abilities.status, 'unresolved');
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(snapshot)));
});

test('ordered level history, total levels and unsupported multiclass', () => {
  const ordered = [level(1, 'class:fighter', 1), level(2, 'class:fighter', 2), level(3, 'class:rogue', 1)];
  assert.deepEqual(rules.classLevels(ordered), { 'class:fighter': 2, 'class:rogue': 1 });
  assert.equal(rules.validateLevelOrder(ordered, references).issues.at(-1).code, 'multiclass-unverified');
  assert.equal(rules.validateLevelOrder([level(2, 'class:fighter', 1)], references).valid, false);
  assert.equal(rules.validateLevelOrder([level(1, 'class:fighter', 2)], references).valid, false);
  assert.equal(rules.validateLevelOrder([level(1, 'class:unknown', 1)], references).valid, false);
});

test('choice requirements, duplicate grants and incomplete draft', () => {
  const requirement = { id: 'fighter-skill', minimum: 2, maximum: 2, allowedIds: ['skill:acrobatics', 'skill:athletics'] };
  assert.equal(rules.validateChoices([{ requirementId: 'fighter-skill', selectedIds: [...requirement.allowedIds], source: srd }], [requirement]).valid, true);
  assert.equal(rules.validateChoices([], [requirement]).valid, false);
  assert.equal(rules.validateChoices([{ requirementId: 'fighter-skill', selectedIds: ['skill:acrobatics', 'skill:acrobatics'], source: srd }], [requirement]).valid, false);
  assert.equal(rules.validateChoices([{ requirementId: 'unknown', selectedIds: [], source: srd }], [requirement]).issues.some((entry) => entry.code === 'unknown-choice'), true);
  const grant = { id: 'skill:athletics', kind: 'proficiency', source: classRef('class:fighter'), level: 1 };
  assert.equal(rules.dedupeGrants([grant, grant]).conflicts[0].code, 'duplicate-grant');
  const draft = { ...build(), background: undefined, name: '', levels: [] };
  assert.deepEqual(rules.validateDraft(draft, references).issues.map((entry) => entry.code).sort(), ['missing-background', 'missing-class', 'missing-name']);
});

test('source provenance, inventory and currency invalid states are rejected', () => {
  const original = build();
  const forged = { ...original, species: { ...original.species, source: homebrew } };
  assert.ok(rules.validateDraft(forged, references).issues.some((entry) => entry.code === 'species-source-mismatch'));
  const runtime = { temporaryHp: 0, spentSpellSlots: {}, resources: [], preparedSpellIds: [], inventory: [{ id: 'x', quantity: 0, equipped: false, source: srd }], currencies: { cp: 0, sp: 0, ep: 0, gp: -1, pp: 0 }, revision: 0 };
  const codes = rules.validateRuntimeState(runtime).issues.map((entry) => entry.code);
  assert.ok(codes.includes('invalid-currency'));
  assert.ok(codes.includes('invalid-inventory'));
  assert.equal(rules.validateAbilityAllocation({ ...original.abilities, source: homebrew }).issues[0].code, 'unsupported-ability-source');
});

test('supported prerequisites resolve; unsupported feature requirement stays explicit', () => {
  const abilities = { status: 'resolved', value: score(15, 14, 13, 12, 10, 8), source: srd };
  assert.equal(rules.checkPrerequisites([{ kind: 'level', minimum: 4 }, { kind: 'ability', ability: 'str', minimum: 13 }], 4, abilities, []).value, true);
  assert.equal(rules.checkPrerequisites([{ kind: 'ability', ability: 'wis', minimum: 13 }], 4, abilities, []).value, false);
  assert.equal(rules.checkPrerequisites([{ kind: 'feature', id: 'feature:fighting-style' }], 4, abilities, []).status, 'unresolved');
});

test('derived snapshot is deterministic and unsupported mechanics remain unresolved', () => {
  const character = build();
  const first = rules.deriveCharacter(character, references);
  assert.deepEqual(first, rules.deriveCharacter(character, references));
  assert.equal(first.validation.valid, true);
  assert.equal(first.abilities.value.wis, 12);
  assert.equal(first.abilityModifiers.value.str, 2);
  assert.equal(first.proficiencyBonus.value, 2);
  for (const key of ['skills', 'hpMaximum', 'armorClass', 'spellcasting']) assert.equal(first[key].status, 'unresolved');
  const manual = { ...character, abilities: { method: 'manual', scores: score(10, 10, 10, 10, 10, 10), source: homebrew } };
  assert.equal(rules.deriveCharacter(manual, references).abilities.status, 'manual');
  const multiclass = { ...character, levels: [level(1, 'class:fighter', 1), level(2, 'class:rogue', 1)] };
  assert.equal(rules.deriveCharacter(multiclass, references).proficiencyBonus.status, 'unresolved');
  assert.equal(rules.deriveCharacter(multiclass, references).validation.issues.some((entry) => entry.code === 'multiclass-unverified'), true);
});

test('progression history rejects gaps, wrong class levels, malformed decisions and unverified higher levels', () => {
  const first = build();
  const next = progression.draftNextLevel(first, classRef('class:fighter'));
  assert.deepEqual(progression.readProgression(first), { level: 1, startingClass: 'class:fighter', classLevels: { 'class:fighter': 1 }, classOrder: ['class:fighter'], subclassOwners: {}, multiclassRules: 'unsupported', combinedSpellSlots: 'unresolved' });
  assert.equal(next.classLevel, 2);
  assert.ok(progression.previewNextLevel(first, next, references).issues.some((entry) => entry.code === 'invalid-hp-advancement'));
  const withHp = { ...next, hp: { method: 'fixed', amount: 6, source: srd } };
  const result = progression.previewNextLevel(first, withHp, references);
  assert.equal(result.status, 'unsupported');
  assert.ok(result.issues.some((entry) => entry.code === 'unsupported-class-progression'));
  assert.deepEqual([progression.inspectProgressionHistory({ ...first, levels: [first.levels[0], withHp] }, references).structurallyValid,
    progression.inspectProgressionHistory({ ...first, levels: [first.levels[0], withHp] }, references).supported], [true, false]);
  assert.throws(() => progression.commitNextLevel(first, withHp, references));
  assert.equal(first.levels.length, 1);
  assert.throws(() => builderDraft.reconcileRuntime({ ...first, levels: [first.levels[0], withHp] },
    { resources: [], preparedSpellIds: [], inventory: [], spentSpellSlots: {}, temporaryHp: 0, currencies: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 }, revision: 0 }, references), /higher levels/);
  assert.ok(rules.validateLevelOrder([first.levels[0], { ...withHp, characterLevel: 3 }], references).issues.some((entry) => entry.code === 'invalid-level-order'));
  assert.ok(rules.validateLevelOrder([first.levels[0], { ...withHp, classLevel: 3 }], references).issues.some((entry) => entry.code === 'invalid-class-level'));
  assert.equal(rules.validateLevelOrder([first.levels[0], null], references).valid, false);
  assert.ok(rules.validateLevelOrder([first.levels[0], { ...withHp, subclass: { source: srd } }], references).issues.some((entry) => entry.code === 'invalid-subclass'));
  assert.ok(rules.validateLevelOrder([first.levels[0], { ...withHp, decisions: [{ kind: 'feat', requirementId: 7, selected: [], source: srd }] }], references).issues.some((entry) => entry.code === 'invalid-level-decision'));
  const badDecision = { kind: 'feat', requirementId: 'class:fighter:feat', selected: [classRef('spell:fireball')], source: srd };
  assert.ok(rules.validateLevelOrder([first.levels[0], { ...withHp, decisions: [badDecision, badDecision] }], references).issues.some((entry) => entry.code === 'invalid-level-decision'));
  const multiclass = { ...withHp, class: classRef('class:rogue'), classLevel: 1 };
  assert.deepEqual(progression.readProgression({ ...first, levels: [first.levels[0], multiclass] }).classLevels, { 'class:fighter': 1, 'class:rogue': 1 });
  assert.ok(rules.validateLevelOrder([first.levels[0], multiclass], references).issues.some((entry) => entry.code === 'multiclass-unverified'));
});

test('reference adapter excludes PHB-only and keeps background registry empty by default', () => {
  const official = { id: 'srd-5-2-1', license: 'CC-BY-4.0' };
  const phb = { id: 'phb-2024', license: 'Офіційне видання' };
  const result = refs.createSrdReferences(
    [{ slug: 'fighter', source: official, hitDie: 'd10', savingThrows: ['Сила', 'Статура'], skillChoices: { choose: 2, from: ['Атлетика', 'Сприйняття'] }, armorProficiencies: ['легкі обладунки'], weaponProficiencies: ['проста зброя'], toolProficiencies: [], progression: [] }, { slug: 'other', source: phb, skillChoices: { choose: 2 } }],
    [{ slug: 'dwarf', source: official, size: 'Середній', speed: '30 фт', traits: [] }, { slug: 'other', source: phb }],
    [background, { ...background, id: 'background:custom', source: homebrew }],
  );
  assert.deepEqual(Object.keys(result.classes), ['class:fighter']);
  assert.deepEqual(Object.keys(result.species), ['species:dwarf']);
  assert.deepEqual(Object.keys(result.backgrounds), ['background:acolyte']);
  assert.deepEqual(refs.EMPTY_BACKGROUND_REGISTRY, {});
});

test('versioned backup envelope excludes private data and rejects incompatible versions', () => {
  const runtime = { temporaryHp: 0, spentSpellSlots: {}, resources: [], preparedSpellIds: [], inventory: [], currencies: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 }, revision: 0 };
  const envelope = backup.createCharacterBackup(build(), runtime, '2026-11-27T00:00:00.000Z');
  assert.deepEqual(backup.parseCharacterBackup(JSON.stringify(envelope)), envelope);
  assert.equal(envelope.progressionVersion, 1);
  const legacy = { ...envelope };
  delete legacy.progressionVersion;
  assert.deepEqual(backup.parseCharacterBackup(JSON.stringify(legacy)), legacy);
  assert.throws(() => backup.parseCharacterBackup(JSON.stringify({ ...legacy, progressionVersion: 99 })));
  assert.throws(() => backup.parseCharacterBackup(JSON.stringify({ ...legacy, runtime: { ...runtime, progressionVersion: 99 } })));
  assert.equal(envelope.includedPrivateData, false);
  assert.throws(() => backup.parseCharacterBackup(JSON.stringify({ ...envelope, schemaVersion: 2 })));
  assert.throws(() => backup.parseCharacterBackup(JSON.stringify({ ...envelope, includedPrivateData: true })));
});

test('catalog-backed Human Soldier Fighter 1 resolves the complete level-one slice', () => {
  const catalog = catalogReferences();
  const soldier = backgrounds.SRD_BACKGROUNDS.find((entry) => entry.id === 'background:soldier');
  assert.ok(soldier);
  const character = build();
  character.name = 'Солдат-воїн';
  character.species = classRef('species:human');
  character.background = {
    background: classRef(soldier.id), increases: [{ ability: 'str', amount: 2 }, { ability: 'con', amount: 1 }],
    feat: classRef('feat:savage-attacker'), skillIds: [...soldier.skillIds], toolIds: [soldier.toolId],
    toolKind: 'dice', equipmentChoiceId: 'soldier:a',
  };
  character.abilities = { method: 'standard-array', scores: score(15, 13, 14, 12, 10, 8), source: srd };
  character.startingEquipmentChoiceIds = ['class:fighter:a'];
  character.choices = [
    { requirementId: 'class:fighter:skills', selectedIds: ['skill:insight', 'skill:survival'], source: srd },
    { requirementId: 'species:human:size', selectedIds: ['size:medium'], source: srd },
    { requirementId: 'species:human:skill', selectedIds: ['skill:perception'], source: srd },
    { requirementId: 'species:human:feat', selectedIds: ['feat:alert'], source: srd },
    { requirementId: 'origin:languages', selectedIds: ['option:language-elvish', 'option:language-dwarvish'], source: srd },
    { requirementId: 'class:fighter:fighting-style', selectedIds: ['feat:defense'], source: srd },
    { requirementId: 'class:fighter:weapon-mastery', selectedIds: ['item:greatsword', 'item:flail', 'item:javelin'], source: srd },
  ];
  const draft = levelOne.deriveLevelOneCharacter(character, catalog);
  assert.equal(draft.initialInventory.status, 'resolved', JSON.stringify(draft.validation.issues));
  const runtime = { temporaryHp: 0, spentSpellSlots: {}, resources: draft.featureResources.value.map((entry) => ({ id: entry.id, maximum: entry.maximum, current: entry.maximum, recovery: entry.shortRestRestore ? 'short-rest' : 'long-rest' })), preparedSpellIds: [],
    inventory: draft.initialInventory.value.items.map((entry) => ({ ...entry, equipped: ['item:chain-mail', 'item:greatsword'].includes(entry.item.id) })),
    currencies: draft.initialInventory.value.currencies, revision: 0 };
  const result = levelOne.deriveLevelOneCharacter(character, catalog, runtime);
  assert.equal(result.validation.valid, true, JSON.stringify(result.validation.issues));
  const committed = progression.commitNextLevel({ ...character, levels: [] }, character.levels[0], catalog, runtime);
  assert.equal(Object.isFrozen(committed.levels[0]), true);
  assert.deepEqual(levelOne.deriveLevelOneCharacter(committed, catalog, runtime), result);
  assertCanonicalResources(character, catalog, runtime);
  const invalidResources = [
    { ...runtime, resources: [] },
    { ...runtime, resources: runtime.resources.map((entry) => entry.id === 'second-wind' ? { ...entry, maximum: 99, current: 99 } : entry) },
    { ...runtime, resources: [...runtime.resources, { id: 'invented', maximum: 1, current: 1, recovery: 'long-rest' }] },
  ];
  for (const invalidRuntime of invalidResources) {
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, invalidRuntime).validation.valid, false);
  }
  for (const field of ['abilities', 'abilityModifiers', 'proficiencyBonus', 'skills', 'baseProficiencies', 'hpMaximum', 'armorClass', 'spellcasting', 'savingThrows', 'initiative', 'speedFeet', 'size', 'languages', 'startingEquipment', 'backgroundEquipment', 'initialInventory', 'originFeat', 'speciesTraits', 'classFeatures', 'grantedFeats', 'featureResources', 'weaponAttacks']) {
    assert.equal(result[field]?.status, 'resolved', field);
  }
  assert.equal(result.abilities.value.str, 17);
  assert.equal(result.hpMaximum.value, 12);
  assert.equal(result.armorClass.value, 17);
  assert.equal(result.initiative.value, 3);
  assert.equal(result.speedFeet.value, 30);
  assert.equal(result.savingThrows.value.str, 5);
  assert.equal(result.skills.value['skill:perception'], 2);
  assert.equal(result.featureResources.value[0].maximum, 2);
  assert.equal(result.weaponAttacks.value.find((entry) => entry.itemId === 'item:greatsword').attackModifier, 5);
  assert.equal(result.weaponAttacks.value.find((entry) => entry.itemId === 'item:greatsword').damageModifier, 3);
  assert.equal(result.featureResources.value.find((entry) => entry.id === 'heroic-inspiration').maximum, 1);
  assert.deepEqual(result.grantedFeats.value.map((entry) => entry.id), ['feat:savage-attacker', 'feat:alert', 'feat:defense']);
  assert.deepEqual(result, levelOne.deriveLevelOneCharacter(character, catalog, runtime));
  const spent = { ...runtime, resources: runtime.resources.map((entry) => ({ ...entry, current: Math.max(0, entry.maximum - 1) })) };
  const storage = new Map();
  const adapter = { getItem: (key) => storage.get(key) ?? null, setItem: (key, data) => storage.set(key, data) };
  const storedBuild = { ...character, referenceVersion: 'srd-5.2.1' };
  builderDraft.writeBuilderDraft(adapter, { build: storedBuild, runtime: spent, step: 6, updatedAt: '2026-11-30T00:00:00.000Z' });
  assert.deepEqual(builderDraft.readBuilderDraft(adapter, catalog).draft.runtime.resources, spent.resources);
  builderDraft.writeBuilderDraft(adapter, { build: storedBuild, runtime: { ...spent, resources: [{ ...spent.resources[0], maximum: 99, current: 99 }, ...spent.resources.slice(1)] }, step: 6, updatedAt: '2026-11-30T00:00:00.000Z' });
  assert.equal(builderDraft.readBuilderDraft(adapter, catalog).status, 'invalid');
  assert.equal(backup.parseCharacterBackup(JSON.stringify(backup.createCharacterBackup(character, runtime, '2026-11-27T00:00:00.000Z'))).build.name, character.name);
  const missing = { ...character, choices: character.choices.filter((entry) => entry.requirementId !== 'class:fighter:fighting-style') };
  assert.equal(levelOne.deriveLevelOneCharacter(missing, catalog, runtime).validation.valid, false);
  const unimplementedStyle = builderDraft.setChoice(character, 'class:fighter:fighting-style', ['feat:dueling']);
  assert.ok(levelOne.deriveLevelOneCharacter(unimplementedStyle, catalog, runtime).validation.issues.some((entry) => entry.code === 'unsupported-fighting-style'));
  const invalid = { ...character, background: { ...character.background, toolKind: 'unknown' } };
  assert.equal(levelOne.deriveLevelOneCharacter(invalid, catalog, runtime).validation.valid, false);
  const stolen = { ...runtime, inventory: runtime.inventory.slice(1) };
  assert.ok(levelOne.deriveLevelOneCharacter(character, catalog, stolen).validation.issues.some((entry) => entry.code === 'inventory-mismatch'));
  const alternate = { ...character, startingEquipmentChoiceIds: ['class:fighter:b'],
    background: { ...character.background, equipmentChoiceId: 'soldier:b' },
    choices: character.choices.map((entry) => entry.requirementId === 'class:fighter:weapon-mastery'
      ? { ...entry, selectedIds: ['item:scimitar', 'item:shortsword', 'item:longbow'] } : entry) };
  const altDraft = levelOne.deriveLevelOneCharacter(alternate, catalog);
  assert.equal(altDraft.initialInventory.status, 'resolved');
  const altRuntime = { ...runtime, inventory: altDraft.initialInventory.value.items.map((entry) => ({ ...entry,
    equipped: ['item:studded-leather-armor', 'item:longbow'].includes(entry.item.id) })), currencies: altDraft.initialInventory.value.currencies };
  const alt = levelOne.deriveLevelOneCharacter(alternate, catalog, altRuntime);
  assert.equal(alt.validation.valid, true, JSON.stringify(alt.validation.issues));
  assert.equal(alt.armorClass.value, 14);
  assert.equal(alt.weaponAttacks.value.find((entry) => entry.itemId === 'item:longbow').attackModifier, 3);
  assert.equal(alt.initialInventory.value.currencies.gp, 61);
});

test('builder draft preserves independent choices, reconciles equipment and restores versioned storage', () => {
  const catalog = catalogReferences();
  const fresh = builderDraft.newBuilderDraft('draft-1');
  assert.equal(fresh.step, 0);
  assert.equal(fresh.build.name, '');
  assert.equal(builderDraft.readyForStep(fresh, 0, catalog), false);
  assert.equal(levelOne.deriveLevelOneCharacter(fresh.build, catalog, fresh.runtime).validation.valid, false);
  let character = { ...fresh.build, name: 'Олена' };
  assert.equal(builderDraft.readyForStep({ ...fresh, build: character }, 0, catalog), true);
  character = builderDraft.setFighterClass(character);
  character = builderDraft.setHumanSpecies(character);
  character = builderDraft.setSoldierBackground(character, catalog);
  character = builderDraft.setChoice(character, 'species:human:size', ['size:medium']);
  character = builderDraft.setChoice(character, 'species:human:skill', ['skill:perception']);
  character = builderDraft.setChoice(character, 'species:human:feat', ['feat:alert']);
  character = builderDraft.setChoice(character, 'origin:languages', ['option:language-elvish', 'option:language-dwarvish']);
  character = builderDraft.setChoice(character, 'class:fighter:skills', ['skill:insight', 'skill:survival']);
  character = builderDraft.setChoice(character, 'class:fighter:fighting-style', ['feat:defense']);
  character = builderDraft.setChoice(character, 'class:fighter:weapon-mastery', ['item:greatsword', 'item:flail', 'item:javelin']);
  for (const [ability, value] of Object.entries(score(15, 13, 14, 12, 10, 8))) character = builderDraft.setStandardScore(character, ability, value);
  character = { ...character, background: { ...character.background, increases: [{ ability: 'str', amount: 2 }, { ability: 'con', amount: 1 }], toolKind: 'dice', equipmentChoiceId: 'soldier:a' }, startingEquipmentChoiceIds: ['class:fighter:a'] };
  const runtime = builderDraft.reconcileRuntime(character, fresh.runtime, catalog);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((step) => builderDraft.readyForStep({ ...fresh, build: character, runtime }, step, catalog)), [true, true, true, true, true, true]);
  assert.ok(runtime.inventory.length > 0);
  assert.equal(runtime.currencies.gp, 18);
  const equipped = { ...runtime, inventory: runtime.inventory.map((entry) => ({ ...entry, equipped: ['item:chain-mail', 'item:greatsword'].includes(entry.item?.id) })) };
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, equipped).validation.valid, true);
  assert.equal(builderDraft.readyForStep({ ...fresh, build: character, runtime: equipped }, 6, catalog), true);
  assert.equal(builderDraft.readyForStep({ ...fresh, build: { ...character, name: '' }, runtime: equipped }, 0, catalog), false);
  const changed = builderDraft.setChoice(character, 'species:human:size', ['size:small']);
  assert.deepEqual(builderDraft.setChoice(changed, 'species:human:size', []).choices.filter((entry) => entry.requirementId === 'species:human:size'), []);
  assert.equal(changed.choices.find((entry) => entry.requirementId === 'class:fighter:fighting-style').selectedIds[0], 'feat:defense');
  const otherPack = builderDraft.reconcileRuntime({ ...character, startingEquipmentChoiceIds: ['class:fighter:c'] }, equipped, catalog);
  assert.ok(otherPack.inventory.every((entry) => !entry.equipped));
  assert.equal(otherPack.currencies.gp, 169);
  const draft = { ...fresh, build: character, runtime: equipped, step: 6 };
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  builderDraft.writeBuilderDraft(storage, draft);
  assert.equal(builderDraft.readBuilderDraft(storage, catalog).status, 'restored');
  assert.deepEqual(builderDraft.readBuilderDraft(storage, catalog).draft.build, character);
  const legacyDraftEnvelope = JSON.parse(store.get(builderDraft.BUILDER_DRAFT_KEY));
  delete legacyDraftEnvelope.progressionVersion;
  store.set(builderDraft.BUILDER_DRAFT_KEY, JSON.stringify(legacyDraftEnvelope));
  assert.equal(builderDraft.readBuilderDraft(storage, catalog).status, 'restored');
  store.set(builderDraft.BUILDER_DRAFT_KEY, JSON.stringify({ ...legacyDraftEnvelope, progressionVersion: 99 }));
  assert.equal(builderDraft.readBuilderDraft(storage, catalog).status, 'invalid');
  store.set(builderDraft.BUILDER_DRAFT_KEY, '{bad json');
  assert.equal(builderDraft.readBuilderDraft(storage, catalog).status, 'invalid');
  store.set(builderDraft.BUILDER_DRAFT_KEY, JSON.stringify({ format: 'kodex-builder-draft', storageVersion: 2, draft }));
  assert.equal(builderDraft.readBuilderDraft(storage, catalog).status, 'invalid');
  store.delete(builderDraft.BUILDER_DRAFT_KEY);
  assert.equal(builderDraft.readBuilderDraft(storage, catalog).status, 'empty');
});

test('martial level-one slices resolve Fighter, Barbarian, Rogue and Monk without bypasses', () => {
  const catalog = catalogReferences();
  const cases = [
    { classId: 'class:fighter', speciesId: 'species:human', backgroundId: 'background:criminal', classSkills: ['skill:athletics', 'skill:perception'], mastery: ['item:greatsword', 'item:flail', 'item:javelin'], classPack: 'class:fighter:a', backgroundPack: 'criminal:a', equipped: ['item:chain-mail', 'item:greatsword'], extra: [
      ['species:human:size', ['size:medium']], ['species:human:skill', ['skill:insight']], ['species:human:feat', ['feat:savage-attacker']], ['class:fighter:fighting-style', ['feat:defense']],
    ], scores: score(15, 13, 14, 12, 10, 8), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }], ac: 17, resource: 'second-wind' },
    { classId: 'class:fighter', speciesId: 'species:halfling', backgroundId: 'background:soldier', classSkills: ['skill:insight', 'skill:survival'], mastery: ['item:scimitar', 'item:shortsword', 'item:longbow'], classPack: 'class:fighter:b', backgroundPack: 'soldier:b', equipped: ['item:studded-leather-armor', 'item:longbow'], extra: [['class:fighter:fighting-style', ['feat:defense']]], scores: score(15, 13, 14, 12, 10, 8), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }], ac: 15, resource: 'second-wind' },
    { classId: 'class:barbarian', speciesId: 'species:halfling', backgroundId: 'background:soldier', classSkills: ['skill:perception', 'skill:survival'], mastery: ['item:greataxe', 'item:handaxe'], classPack: 'class:barbarian:a', backgroundPack: 'soldier:a', equipped: ['item:greataxe'], extra: [], scores: score(15, 14, 13, 12, 10, 8), increases: [{ ability: 'str', amount: 2 }, { ability: 'con', amount: 1 }], ac: 14, resource: 'rage' },
    { classId: 'class:rogue', speciesId: 'species:halfling', backgroundId: 'background:soldier', classSkills: ['skill:acrobatics', 'skill:insight', 'skill:perception', 'skill:stealth'], mastery: ['item:shortsword', 'item:shortbow'], classPack: 'class:rogue:a', backgroundPack: 'soldier:a', equipped: ['item:leather-armor', 'item:shortsword'], extra: [
      ['class:rogue:expertise', ['skill:stealth', 'skill:perception']], ['class:rogue:language', ['option:language-elvish']],
    ], scores: score(14, 15, 13, 12, 10, 8), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }], ac: 14 },
    { classId: 'class:monk', speciesId: 'species:halfling', backgroundId: 'background:soldier', classSkills: ['skill:acrobatics', 'skill:stealth'], mastery: [], classPack: 'class:monk:b', backgroundPack: 'soldier:b', equipped: [], extra: [['class:monk:tool', ['item:smiths-tools']]], scores: score(14, 15, 13, 10, 12, 8), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }], ac: 14 },
  ];
  for (const entry of cases) {
    const background = catalog.backgrounds[entry.backgroundId];
    let character = builderDraft.newBuilderDraft(entry.classId).build;
    character = builderDraft.setMartialClass(character, entry.classId);
    character = builderDraft.setMartialSpecies(character, entry.speciesId);
    character = builderDraft.setMartialBackground(character, catalog, entry.backgroundId);
    character = { ...character, name: 'Перевірка', abilities: { method: 'standard-array', scores: entry.scores, source: srd }, background: { ...character.background, increases: entry.increases, equipmentChoiceId: entry.backgroundPack, ...(background.toolKindRequired ? { toolKind: 'dice' } : {}) }, startingEquipmentChoiceIds: [entry.classPack] };
    character = builderDraft.setChoice(character, `${entry.classId}:skills`, entry.classSkills);
    character = builderDraft.setChoice(character, 'origin:languages', ['option:language-draconic', 'option:language-dwarvish']);
    if (entry.mastery.length) character = builderDraft.setChoice(character, `${entry.classId}:weapon-mastery`, entry.mastery);
    for (const [id, ids] of entry.extra) character = builderDraft.setChoice(character, id, ids);
    const inventory = levelOne.deriveLevelOneCharacter(character, catalog).initialInventory;
    assert.equal(inventory.status, 'resolved', `${entry.classId}: ${JSON.stringify(inventory)}`);
    const runtime = { ...builderDraft.reconcileRuntime(character, builderDraft.newBuilderDraft('runtime').runtime, catalog), inventory: inventory.value.items.map((item) => ({ ...item, equipped: entry.equipped.includes(item.item.id) })), currencies: inventory.value.currencies };
    const result = levelOne.deriveLevelOneCharacter(character, catalog, runtime);
    assert.equal(result.validation.valid, true, `${entry.classId}: ${JSON.stringify(result.validation.issues)}`);
    assertCanonicalResources(character, catalog, runtime);
    assert.equal(result.armorClass.status, 'resolved');
    assert.equal(result.armorClass.value, entry.ac, `${entry.classId}: ${JSON.stringify(runtime.inventory.filter((item) => item.equipped).map((item) => ({ id: item.item?.id, rule: catalog.items?.[item.item?.id] })))}`);
    assert.equal(result.spellcasting.status, 'resolved');
    assert.equal(result.languages.status, 'resolved');
    assert.equal(result.languages.value.length, entry.classId === 'class:rogue' ? 5 : 3);
    if (entry.resource) assert.ok(result.featureResources.value.some((resource) => resource.id === entry.resource));
    const reconciled = builderDraft.reconcileRuntime(character, runtime, catalog);
    if (entry.resource) {
      const resource = reconciled.resources.find((value) => value.id === entry.resource);
      assert.equal(resource.current, resource.maximum);
      assert.equal(builderDraft.reconcileRuntime(character, { ...reconciled, resources: reconciled.resources.map((value) => value.id === entry.resource ? { ...value, current: 0 } : value) }, catalog).resources.find((value) => value.id === entry.resource).current, 0);
    }
    if (entry.classId === 'class:barbarian') {
      assert.equal(result.weaponAttacks.value.find((attack) => attack.itemId === 'item:greataxe').conditionalExtraDamage, '+2 під час Люті');
      assert.equal(result.featureResources.value.find((resource) => resource.id === 'rage').maximum, 2);
    }
    if (entry.classId === 'class:rogue') {
      assert.equal(result.skills.value['skill:stealth'], 7);
      assert.equal(result.weaponAttacks.value.find((attack) => attack.itemId === 'item:shortsword').conditionalExtraDamage, '1к6 Прихованої атаки за умовами правила');
      assert.ok(result.languages.value.includes('option:language-thieves-cant'));
      const missingExpertise = { ...character, choices: character.choices.filter((choice) => choice.requirementId !== 'class:rogue:expertise') };
      assert.ok(levelOne.deriveLevelOneCharacter(missingExpertise, catalog, runtime).validation.issues.some((issue) => issue.code === 'missing-rogue-expertise'));
      assert.equal(builderDraft.readyForStep({ build: missingExpertise, runtime, step: 4 }, 4, catalog), false);
      const invalidExpertise = builderDraft.setChoice(character, 'class:rogue:expertise', ['skill:stealth', 'skill:arcana']);
      assert.equal(builderDraft.readyForStep({ build: invalidExpertise, runtime, step: 4 }, 4, catalog), false);
    }
    if (entry.classId === 'class:monk') {
      assert.equal(result.weaponAttacks.value.find((attack) => attack.itemId === 'feature:monk-martial-arts' && attack.ability === 'dex').damage, '1к6');
      const packageA = { ...character, startingEquipmentChoiceIds: ['class:monk:a'] };
      const packageAInventory = levelOne.deriveLevelOneCharacter(packageA, catalog).initialInventory;
      assert.equal(packageAInventory.status, 'resolved');
      assert.ok(packageAInventory.value.items.some((item) => item.item.id === 'item:smiths-tools'));
      const packageARuntime = builderDraft.reconcileRuntime(packageA, runtime, catalog);
      assert.equal(levelOne.deriveLevelOneCharacter(packageA, catalog, packageARuntime).validation.valid, true);
      const invalidTool = builderDraft.setChoice(character, 'class:monk:tool', ['item:gaming-set']);
      assert.equal(builderDraft.readyForStep({ build: invalidTool, runtime, step: 4 }, 4, catalog), false);
    }
    assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 6 }, 6, catalog), true);
    assert.deepEqual(result, levelOne.deriveLevelOneCharacter(character, catalog, runtime));
    assert.equal(levelOne.deriveLevelOneCharacter({ ...character, choices: character.choices.filter((choice) => choice.requirementId !== `${entry.classId}:skills`) }, catalog, runtime).validation.valid, false);
    assert.ok(levelOne.deriveLevelOneCharacter({ ...character, choices: character.choices.filter((choice) => choice.requirementId !== 'origin:languages') }, catalog, runtime).validation.issues.some((issue) => issue.code === 'missing-origin-languages'));
    assert.equal(levelOne.deriveLevelOneCharacter({ ...character, overrides: [{ field: 'armorClass', value: 30, reason: 'test', source: homebrew }] }, catalog, runtime).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: [{ spell: classRef('spell:shield'), kind: 'known', source: classRef(entry.classId) }] }, catalog, runtime).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, resources: [{ id: 'invalid', current: 3, maximum: 2, recovery: 'short-rest' }] }).validation.valid, false);
  }
});

test('martial dependent choices, conflicts and pre-language drafts remain explicit', () => {
  const catalog = catalogReferences();
  let character = builderDraft.newBuilderDraft('dependency-test').build;
  character = builderDraft.setMartialClass(character, 'class:rogue');
  character = builderDraft.setMartialSpecies(character, 'species:human');
  character = builderDraft.setMartialBackground(character, catalog, 'background:soldier');
  character = builderDraft.setChoice(character, 'species:human:feat', ['feat:alert']);
  character = builderDraft.setChoice(character, 'species:human:skill', ['skill:stealth']);
  character = builderDraft.setChoice(character, 'class:rogue:skills', ['skill:acrobatics', 'skill:insight', 'skill:perception', 'skill:stealth']);
  character = builderDraft.setChoice(character, 'class:rogue:expertise', ['skill:stealth', 'skill:perception']);
  const criminal = builderDraft.setMartialBackground(character, catalog, 'background:criminal');
  assert.equal(builderDraft.readyForStep({ build: criminal, runtime: builderDraft.newBuilderDraft('conflict').runtime, step: 2 }, 2, catalog), true);
  assert.equal(criminal.choices.some((choice) => choice.requirementId === 'species:human:feat'), false);
  assert.equal(criminal.choices.some((choice) => choice.requirementId === 'class:rogue:skills'), true);
  assert.equal(criminal.choices.some((choice) => choice.requirementId === 'class:rogue:expertise'), false);
  const halfling = builderDraft.setMartialSpecies(character, 'species:halfling');
  assert.equal(halfling.choices.some((choice) => choice.requirementId.startsWith('species:') || choice.requirementId === 'class:rogue:expertise'), false);
  const monk = builderDraft.setMartialClass(character, 'class:monk');
  assert.equal(monk.choices.some((choice) => choice.requirementId.startsWith('class:')), false);
  assert.deepEqual(monk.startingEquipmentChoiceIds, []);
  const oldDraft = { ...builderDraft.newBuilderDraft('older'), build: { ...character, choices: character.choices.filter((choice) => choice.requirementId !== 'origin:languages') }, step: 4 };
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  builderDraft.writeBuilderDraft(storage, oldDraft);
  const restored = builderDraft.readBuilderDraft(storage, catalog);
  assert.equal(restored.status, 'restored');
  assert.ok(levelOne.deriveLevelOneCharacter(restored.draft.build, catalog, restored.draft.runtime).validation.issues.some((entry) => entry.code === 'missing-origin-languages'));
});

test('Wizard and Cleric level-one spellcasting complete distinct verified flows', async () => {
  const { officialSpells } = await loadSpells();
  const catalog = catalogReferences(officialSpells);
  assert.equal(catalog.items['item:shield'].shieldBonus, 2);
  assert.equal(catalog.spells['spell:detect-magic'].ritual, true);
  assert.ok(catalog.spells['spell:chromatic-orb'].components.includes('Матеріальний'));
  assert.match(catalog.spells['spell:chromatic-orb'].materialComponent, /50/);
  const cases = [
    { classId: 'class:wizard', backgroundId: 'background:criminal', classPack: 'class:wizard:a', backgroundPack: 'criminal:a',
      scores: score(12, 14, 13, 15, 10, 8), increases: [{ ability: 'int', amount: 2 }, { ability: 'con', amount: 1 }],
      skills: ['skill:arcana', 'skill:history'], cantrips: ['light', 'mage-hand', 'ray-of-frost'],
      book: ['detect-magic', 'feather-fall', 'mage-armor', 'magic-missile', 'sleep', 'thunderwave'],
      prepared: ['detect-magic', 'mage-armor', 'magic-missile', 'sleep'], ac: 12, hp: 8, attack: 5, dc: 13 },
    { classId: 'class:cleric', backgroundId: 'background:soldier', classPack: 'class:cleric:a', backgroundPack: 'soldier:a',
      scores: score(12, 14, 13, 10, 15, 8), increases: [{ ability: 'con', amount: 2 }, { ability: 'str', amount: 1 }],
      skills: ['skill:insight', 'skill:religion'], cantrips: ['guidance', 'sacred-flame', 'thaumaturgy'], book: [],
      prepared: ['bless', 'cure-wounds', 'guiding-bolt', 'shield-of-faith'], ac: 17, hp: 10, attack: 4, dc: 12 },
  ];
  for (const entry of cases) {
    let character = builderDraft.newBuilderDraft(entry.classId).build;
    character = builderDraft.setMartialClass(character, entry.classId);
    character = builderDraft.setMartialSpecies(character, 'species:halfling');
    character = builderDraft.setMartialBackground(character, catalog, entry.backgroundId);
    character = { ...character, name: 'Магічна перевірка', abilities: { method: 'standard-array', scores: entry.scores, source: srd },
      background: { ...character.background, increases: entry.increases, equipmentChoiceId: entry.backgroundPack, ...(entry.backgroundId === 'background:soldier' ? { toolKind: 'dice' } : {}) },
      startingEquipmentChoiceIds: [entry.classPack] };
    character = builderDraft.setChoice(character, `${entry.classId}:skills`, entry.skills);
    character = builderDraft.setChoice(character, 'origin:languages', ['option:language-draconic', 'option:language-dwarvish']);
    if (entry.classId === 'class:cleric') character = builderDraft.setChoice(character, 'class:cleric:divine-order', ['option:cleric-protector']);
    character = { ...character, spells: [...entry.cantrips, ...entry.book].map((slug) => ({ spell: classRef(`spell:${slug}`), kind: 'known', source: classRef(entry.classId) })) };
    const initial = levelOne.deriveLevelOneCharacter(character, catalog).initialInventory;
    assert.equal(initial.status, 'resolved', `${entry.classId}: ${JSON.stringify(initial)}`);
    const baseRuntime = builderDraft.reconcileRuntime(character, builderDraft.newBuilderDraft('spell-runtime').runtime, catalog);
    const runtime = { ...baseRuntime, preparedSpellIds: entry.prepared.map((slug) => `spell:${slug}`), spentSpellSlots: { '1': 0 },
      inventory: baseRuntime.inventory.map((item) => ({ ...item, equipped: entry.classId === 'class:cleric' && ['item:chain-shirt', 'item:shield', 'item:mace'].includes(item.item?.id) })) };
    const result = levelOne.deriveLevelOneCharacter(character, catalog, runtime);
    assert.equal(result.validation.valid, true, `${entry.classId}: ${JSON.stringify(result.validation.issues)}`);
    assertCanonicalResources(character, catalog, runtime);
    assert.equal(result.hpMaximum.value, entry.hp);
    assert.equal(result.armorClass.value, entry.ac, `${entry.classId}: ${JSON.stringify(runtime.inventory.filter((item) => item.equipped).map((item) => ({ id: item.item?.id, rule: catalog.items?.[item.item?.id] })))}`);
    assert.equal(result.spellcasting.value.attackModifier, entry.attack);
    assert.equal(result.spellcasting.value.saveDc, entry.dc);
    assert.equal(result.spellcasting.value.slots['1'], 2);
    assert.equal(result.spellcasting.value.preparedSpellIds.length, 4);
    assert.equal(result.spellcasting.value.cantripIds.length, 3);
    assert.equal(result.spellcasting.value.spellbookIds.length, entry.book.length);
    assert.ok(result.spellcasting.value.focusIds.includes(entry.classId === 'class:wizard' ? 'feature:wizard-spellbook' : 'item:holy-symbol'));
    assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 5 }, 5, catalog), true);
    assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 6 }, 6, catalog), true);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, runtime).validation.valid, true);
    assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: character.spells.slice(1) }, catalog, runtime).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: [...character.spells, character.spells[0]] }, catalog, runtime).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: runtime.preparedSpellIds.slice(1) }).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, spentSpellSlots: { '1': 3 } }).validation.valid, false);
    const invalidSpell = { ...character, spells: [...character.spells.slice(1), { spell: classRef('spell:fireball'), kind: 'known', source: classRef(entry.classId) }] };
    assert.equal(levelOne.deriveLevelOneCharacter(invalidSpell, catalog, runtime).validation.valid, false);
    if (entry.classId === 'class:wizard') {
      assert.ok(result.initialInventory.value.items.some((item) => item.customName === 'Книга заклять' && !item.item));
      assert.ok(result.featureResources.value.some((resource) => resource.id === 'arcane-recovery' && resource.maximum === 1));
      assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: ['spell:bless', ...runtime.preparedSpellIds.slice(1)] }).validation.valid, false);
      const store = new Map();
      const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, data) => store.set(key, data) };
      builderDraft.writeBuilderDraft(storage, { build: character, runtime, step: 6, updatedAt: new Date().toISOString() });
      assert.equal(builderDraft.readBuilderDraft(storage, catalog).status, 'restored');
    } else {
      assert.ok(result.baseProficiencies.value.armor.includes('heavy'));
      assert.ok(result.baseProficiencies.value.weapons.includes('martial'));
      const thaumaturge = builderDraft.setChoice(character, 'class:cleric:divine-order', ['option:cleric-thaumaturge']);
      const extraCantrip = { ...thaumaturge, spells: [...thaumaturge.spells, { spell: classRef('spell:light'), kind: 'known', source: classRef(entry.classId) }] };
      const alternate = levelOne.deriveLevelOneCharacter(extraCantrip, catalog, { ...runtime, inventory: runtime.inventory.map((item) => ({ ...item, equipped: false })) });
      assert.equal(alternate.validation.valid, true, JSON.stringify(alternate.validation.issues));
      assert.equal(alternate.spellcasting.value.cantripIds.length, 4);
      assert.equal(alternate.skills.value['skill:arcana'], result.skills.value['skill:arcana'] + 2);
    }
  }
});

test('Bard and Druid level-one slices validate choices, spellcasting, resources and equipment', async () => {
  const catalog = catalogReferences((await loadSpells()).officialSpells);
  const cases = [
    { classId: 'class:bard', backgroundId: 'background:soldier', classPack: 'class:bard:a', backgroundPack: 'soldier:a',
      skills: ['skill:performance', 'skill:persuasion', 'skill:arcana'], cantrips: ['vicious-mockery', 'minor-illusion'],
      prepared: ['charm-person', 'healing-word', 'cure-wounds', 'sleep'], equipment: ['item:leather-armor'], ac: 14, attack: 4, dc: 12 },
    { classId: 'class:druid', backgroundId: 'background:criminal', classPack: 'class:druid:a', backgroundPack: 'criminal:a',
      skills: ['skill:perception', 'skill:nature'], cantrips: ['guidance', 'produce-flame', 'druidcraft'],
      prepared: ['entangle', 'goodberry', 'faerie-fire', 'cure-wounds'], equipment: ['item:leather-armor', 'item:shield'], ac: 16, attack: 4, dc: 12 },
  ];
  for (const entry of cases) {
    let character = builderDraft.newBuilderDraft(entry.classId).build;
    character = builderDraft.setMartialClass(character, entry.classId);
    character = builderDraft.setMartialSpecies(character, 'species:halfling');
    character = builderDraft.setMartialBackground(character, catalog, entry.backgroundId);
    character = { ...character, name: 'Перевірка SRD', abilities: { method: 'standard-array', scores: score(8, 14, 13, 12, entry.classId === 'class:druid' ? 15 : 10, entry.classId === 'class:bard' ? 15 : 10), source: srd },
      background: { ...character.background, increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }], equipmentChoiceId: entry.backgroundPack, ...(entry.backgroundId === 'background:soldier' ? { toolKind: 'dice' } : {}) }, startingEquipmentChoiceIds: [entry.classPack] };
    character = builderDraft.setChoice(character, `${entry.classId}:skills`, entry.skills);
    character = builderDraft.setChoice(character, 'origin:languages', ['option:language-draconic', 'option:language-dwarvish']);
    if (entry.classId === 'class:bard') {
      character = builderDraft.setChoice(character, 'class:bard:instruments', ['option:instrument-lute', 'option:instrument-flute', 'option:instrument-drum']);
      character = builderDraft.setChoice(character, 'class:bard:starting-instrument', ['option:instrument-lute']);
    } else character = builderDraft.setChoice(character, 'class:druid:primal-order', ['option:druid-magician']);
    character = { ...character, spells: entry.cantrips.map((slug) => ({ spell: classRef(`spell:${slug}`), kind: 'known', source: classRef(entry.classId) })) };
    const baseRuntime = builderDraft.reconcileRuntime(character, builderDraft.newBuilderDraft('spell-runtime').runtime, catalog);
    const runtime = { ...baseRuntime, preparedSpellIds: entry.prepared.map((slug) => `spell:${slug}`), spentSpellSlots: { '1': 0 },
      inventory: baseRuntime.inventory.map((item) => ({ ...item, equipped: entry.equipment.includes(item.item?.id) })) };
    const result = levelOne.deriveLevelOneCharacter(character, catalog, runtime);
    assert.equal(result.validation.valid, true, `${entry.classId}: ${JSON.stringify(result.validation.issues)}`);
    assertCanonicalResources(character, catalog, runtime);
    assert.equal(result.hpMaximum.value, 10);
    assert.equal(result.armorClass.value, entry.ac);
    assert.equal(result.spellcasting.value.attackModifier, entry.attack);
    assert.equal(result.spellcasting.value.saveDc, entry.dc);
    assert.equal(result.spellcasting.value.slots['1'], 2);
    assert.equal(result.spellcasting.value.preparedSpellIds.length, 4);
    assert.equal(result.spellcasting.value.cantripIds.length, entry.cantrips.length);
    assert.ok(result.spellcasting.value.focusIds.includes(entry.classId === 'class:bard' ? 'item:musical-instrument' : 'item:druidic-focus'));
    assert.ok(result.classFeatures.value.every((feature) => feature.source.sourceId === srd.sourceId));
    assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 4 }, 4, catalog), true);
    assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 5 }, 5, catalog), true);
    assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 6 }, 6, catalog), true);
    assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: character.spells.slice(1) }, catalog, runtime).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: [...character.spells, character.spells[0]] }, catalog, runtime).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: [...runtime.preparedSpellIds, runtime.preparedSpellIds[0]] }).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: ['spell:magic-missile', ...runtime.preparedSpellIds.slice(1)] }).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, spentSpellSlots: { '1': 3 } }).validation.valid, false);
    if (entry.classId === 'class:bard') {
      const inspiration = result.featureResources.value.find((resource) => resource.id === 'bardic-inspiration');
      assert.equal(inspiration.maximum, 2);
      assert.ok(result.classFeatures.value.some((feature) => feature.id === inspiration.source.id));
      assert.equal(baseRuntime.resources.find((resource) => resource.id === 'bardic-inspiration').current, 2);
      assert.equal(result.initialInventory.value.items.find((item) => item.item?.id === 'item:musical-instrument').detail, 'lute');
      assert.equal(result.baseProficiencies.value.tools.filter((id) => id.startsWith('tool:musical-instrument-')).length, 3);
      const missing = builderDraft.setChoice(character, 'class:bard:instruments', ['option:instrument-lute']);
      assert.equal(levelOne.deriveLevelOneCharacter(missing, catalog, runtime).validation.valid, false);
      const invalidPack = builderDraft.setChoice(character, 'class:bard:starting-instrument', ['option:instrument-viol']);
      assert.equal(levelOne.deriveLevelOneCharacter(invalidPack, catalog, runtime).validation.valid, false);
      const lowCharisma = { ...character, abilities: { ...character.abilities, scores: score(15, 14, 13, 12, 10, 8) } };
      assert.equal(levelOne.deriveLevelOneCharacter(lowCharisma, catalog, runtime).featureResources.value.find((resource) => resource.id === 'bardic-inspiration').maximum, 1);
      const spentInspiration = { ...runtime, resources: runtime.resources.map((resource) => resource.id === 'bardic-inspiration' ? { ...resource, current: 0 } : resource) };
      const reconciledLowCharisma = builderDraft.reconcileRuntime(lowCharisma, spentInspiration, catalog);
      assert.deepEqual(reconciledLowCharisma.resources.find((resource) => resource.id === 'bardic-inspiration'), { id: 'bardic-inspiration', current: 0, maximum: 1, recovery: 'long-rest' });
      assert.equal(levelOne.deriveLevelOneCharacter(lowCharisma, catalog, reconciledLowCharisma).validation.valid, true);
      const oneSpent = { ...runtime, resources: runtime.resources.map((resource) => resource.id === 'bardic-inspiration' ? { ...resource, current: 1 } : resource) };
      const reduced = builderDraft.reconcileRuntime(lowCharisma, oneSpent, catalog);
      assert.equal(reduced.resources.find((resource) => resource.id === 'bardic-inspiration').current, 0);
      assert.equal(levelOne.deriveLevelOneCharacter(lowCharisma, catalog, reduced).validation.valid, true);
    } else {
      assert.ok(result.languages.value.includes('option:language-druidic'));
      assert.deepEqual(result.spellcasting.value.alwaysPreparedSpellIds, ['spell:speak-with-animals']);
      assert.equal(result.skills.value['skill:nature'], 5);
      assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: ['spell:speak-with-animals', ...runtime.preparedSpellIds.slice(1)] }).validation.valid, false);
      const warden = builderDraft.setChoice({ ...character, spells: character.spells.slice(0, 2) }, 'class:druid:primal-order', ['option:druid-warden']);
      const wardenResult = levelOne.deriveLevelOneCharacter(warden, catalog, runtime);
      assert.equal(wardenResult.validation.valid, true, JSON.stringify(wardenResult.validation.issues));
      assert.ok(wardenResult.baseProficiencies.value.armor.includes('medium'));
      assert.ok(wardenResult.baseProficiencies.value.weapons.includes('martial'));
      assert.equal(levelOne.deriveLevelOneCharacter(builderDraft.setChoice(character, 'class:druid:primal-order', []), catalog, runtime).validation.valid, false);
    }
    const coinBuild = { ...character, startingEquipmentChoiceIds: [`${entry.classId}:b`] };
    const coinRuntime = builderDraft.reconcileRuntime(coinBuild, builderDraft.newBuilderDraft('coins').runtime, catalog);
    const coinResult = levelOne.deriveLevelOneCharacter(coinBuild, catalog, { ...coinRuntime, preparedSpellIds: runtime.preparedSpellIds, spentSpellSlots: { '1': 0 } });
    assert.equal(coinResult.validation.valid, true, `${entry.classId} coins: ${JSON.stringify(coinResult.validation.issues)}`);
    assert.equal(coinResult.startingEquipment.value.items.length, 0);
    assert.equal(coinResult.startingEquipment.value.gp, entry.classId === 'class:bard' ? 90 : 50);
    const store = new Map();
    const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
    builderDraft.writeBuilderDraft(storage, { build: character, runtime, step: 6, updatedAt: new Date().toISOString() });
    const restored = builderDraft.readBuilderDraft(storage, catalog);
    assert.equal(restored.status, 'restored');
    assert.equal(levelOne.deriveLevelOneCharacter(restored.draft.build, catalog, restored.draft.runtime).validation.valid, true);
  }
});

test('Sorcerer level-one slice validates spells, innate sorcery and draft recovery', async () => {
  const catalog = catalogReferences((await loadSpells()).officialSpells);
  let character = builderDraft.newBuilderDraft('sorcerer-test').build;
  character = builderDraft.setMartialClass(character, 'class:sorcerer');
  character = builderDraft.setMartialSpecies(character, 'species:halfling');
  character = builderDraft.setMartialBackground(character, catalog, 'background:soldier');
  character = { ...character, name: 'Перевірка Чаклуна',
    abilities: { method: 'standard-array', scores: score(8, 14, 13, 12, 10, 15), source: srd },
    background: { ...character.background, increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }], equipmentChoiceId: 'soldier:a', toolKind: 'dice' },
    startingEquipmentChoiceIds: ['class:sorcerer:a'],
    spells: ['light', 'prestidigitation', 'shocking-grasp', 'fire-bolt'].map((slug) => ({ spell: classRef(`spell:${slug}`), kind: 'known', source: classRef('class:sorcerer') })) };
  character = builderDraft.setChoice(character, 'class:sorcerer:skills', ['skill:arcana', 'skill:persuasion']);
  character = builderDraft.setChoice(character, 'origin:languages', ['option:language-draconic', 'option:language-dwarvish']);
  const baseRuntime = builderDraft.reconcileRuntime(character, builderDraft.newBuilderDraft('sorcerer-runtime').runtime, catalog);
  const runtime = { ...baseRuntime, preparedSpellIds: ['spell:burning-hands', 'spell:detect-magic'], spentSpellSlots: { '1': 0 } };
  const result = levelOne.deriveLevelOneCharacter(character, catalog, runtime);
  assert.equal(result.validation.valid, true, JSON.stringify(result.validation.issues));
  assertCanonicalResources(character, catalog, runtime);
  assert.equal(result.hpMaximum.value, 8);
  assert.equal(result.armorClass.value, 13);
  assert.equal(result.initiative.value, 3);
  assert.equal(result.speedFeet.value, 30);
  assert.equal(result.savingThrows.value.con, 4);
  assert.equal(result.savingThrows.value.cha, 4);
  assert.equal(result.skills.value['skill:arcana'], 3);
  assert.equal(result.skills.value['skill:persuasion'], 4);
  assert.equal(result.spellcasting.value.attackModifier, 4);
  assert.equal(result.spellcasting.value.saveDc, 12);
  assert.equal(result.spellcasting.value.cantripIds.length, 4);
  assert.equal(result.spellcasting.value.preparedSpellIds.length, 2);
  assert.equal(result.spellcasting.value.slots['1'], 2);
  assert.ok(result.initialInventory.value.items.some((entry) => entry.item?.id === 'item:arcane-focus'));
  assert.ok(result.spellcasting.value.focusIds.includes('item:arcane-focus'));
  const innate = result.featureResources.value.find((entry) => entry.id === 'innate-sorcery');
  assert.equal(innate.maximum, 2);
  assert.ok(result.classFeatures.value.some((entry) => entry.id === innate.source.id));
  assert.equal(baseRuntime.resources.find((entry) => entry.id === 'innate-sorcery').current, 2);
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, resources: baseRuntime.resources.map((entry) => entry.id === 'innate-sorcery' ? { ...entry, current: 3 } : entry) }).validation.valid, false);
  assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 5 }, 5, catalog), true);
  assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 6 }, 6, catalog), true);
  assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: character.spells.slice(1) }, catalog, runtime).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: [...character.spells, character.spells[0]] }, catalog, runtime).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: [...character.spells, { spell: classRef('spell:ray-of-frost'), kind: 'known', source: classRef('class:sorcerer') }] }, catalog, runtime).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter({ ...character, spells: [...character.spells.slice(0, 3), { spell: classRef('spell:guidance'), kind: 'known', source: classRef('class:sorcerer') }] }, catalog, runtime).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: runtime.preparedSpellIds.slice(1) }).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: ['spell:burning-hands', 'spell:burning-hands'] }).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: ['spell:healing-word', 'spell:detect-magic'] }).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, spentSpellSlots: { '1': 3 } }).validation.valid, false);
  const coinBuild = { ...character, startingEquipmentChoiceIds: ['class:sorcerer:b'] };
  const coinRuntime = builderDraft.reconcileRuntime(coinBuild, builderDraft.newBuilderDraft('coins').runtime, catalog);
  assert.equal(levelOne.deriveLevelOneCharacter(coinBuild, catalog, { ...coinRuntime, preparedSpellIds: runtime.preparedSpellIds, spentSpellSlots: { '1': 0 } }).validation.valid, true);
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  builderDraft.writeBuilderDraft(storage, { build: character, runtime, step: 6, updatedAt: new Date().toISOString() });
  const restored = builderDraft.readBuilderDraft(storage, catalog);
  assert.equal(restored.status, 'restored');
  assert.equal(levelOne.deriveLevelOneCharacter(restored.draft.build, catalog, restored.draft.runtime).validation.valid, true);
});

test('Paladin and Ranger level-one slices validate mastery, class resources and spell preparation', async () => {
  const catalog = catalogReferences((await loadSpells()).officialSpells);
  const cases = [
    { classId: 'class:paladin', skills: ['skill:insight', 'skill:persuasion'], mastery: ['item:longsword', 'item:javelin'],
      scores: score(15, 12, 14, 10, 8, 13), increases: [{ ability: 'str', amount: 2 }, { ability: 'con', amount: 1 }],
      prepared: ['spell:heroism', 'spell:searing-smite'], armor: ['item:chain-mail', 'item:shield'], hp: 12, ac: 18, attack: 3, dc: 11,
      resourceId: 'lay-on-hands', maximum: 5, focus: 'item:holy-symbol' },
    { classId: 'class:ranger', skills: ['skill:animal-handling', 'skill:perception', 'skill:stealth'], mastery: ['item:scimitar', 'item:longbow'],
      scores: score(8, 15, 13, 12, 14, 10), increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }],
      prepared: ['spell:cure-wounds', 'spell:ensnaring-strike'], armor: ['item:studded-leather-armor'], hp: 12, ac: 15, attack: 4, dc: 12,
      resourceId: 'favored-enemy', maximum: 2, focus: 'item:druidic-focus' },
  ];
  for (const entry of cases) {
    let character = builderDraft.newBuilderDraft(entry.classId).build;
    character = builderDraft.setMartialClass(character, entry.classId);
    character = builderDraft.setMartialSpecies(character, 'species:halfling');
    character = builderDraft.setMartialBackground(character, catalog, 'background:soldier');
    character = { ...character, name: 'Перевірка SRD', abilities: { method: 'standard-array', scores: entry.scores, source: srd },
      background: { ...character.background, increases: entry.increases, equipmentChoiceId: 'soldier:a', toolKind: 'dice' },
      startingEquipmentChoiceIds: [`${entry.classId}:a`] };
    character = builderDraft.setChoice(character, `${entry.classId}:skills`, entry.skills);
    character = builderDraft.setChoice(character, `${entry.classId}:weapon-mastery`, entry.mastery);
    character = builderDraft.setChoice(character, 'origin:languages', ['option:language-draconic', 'option:language-dwarvish']);
    const initial = builderDraft.reconcileRuntime(character, builderDraft.newBuilderDraft('runtime').runtime, catalog);
    const runtime = { ...initial, preparedSpellIds: entry.prepared, spentSpellSlots: { '1': 0 },
      inventory: initial.inventory.map((item) => ({ ...item, equipped: Boolean(item.item && [...entry.armor, entry.mastery[0]].includes(item.item.id)) })) };
    const result = levelOne.deriveLevelOneCharacter(character, catalog, runtime);
    assert.equal(result.validation.valid, true, `${entry.classId}: ${JSON.stringify(result.validation.issues)}`);
    assertCanonicalResources(character, catalog, runtime);
    assert.equal(result.hpMaximum.value, entry.hp);
    assert.equal(result.armorClass.value, entry.ac);
    assert.equal(result.spellcasting.value.attackModifier, entry.attack);
    assert.equal(result.spellcasting.value.saveDc, entry.dc);
    assert.equal(result.spellcasting.value.cantripIds.length, 0);
    assert.equal(result.spellcasting.value.preparedSpellIds.length, 2);
    assert.equal(result.spellcasting.value.slots['1'], 2);
    assert.ok(result.spellcasting.value.focusIds.includes(entry.focus));
    assert.ok(result.weaponAttacks.value.some((attack) => attack.masteryEnabled));
    const resource = result.featureResources.value.find((candidate) => candidate.id === entry.resourceId);
    assert.equal(resource.maximum, entry.maximum);
    assert.ok(result.classFeatures.value.some((feature) => feature.id === resource.source.id));
    assert.equal(initial.resources.find((candidate) => candidate.id === entry.resourceId).current, entry.maximum);
    assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 5 }, 5, catalog), true);
    assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 6 }, 6, catalog), true);
    const noMastery = builderDraft.setChoice(character, `${entry.classId}:weapon-mastery`, []);
    assert.equal(levelOne.deriveLevelOneCharacter(noMastery, catalog, runtime).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: entry.prepared.slice(1) }).validation.valid, false);
    assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, spentSpellSlots: { '1': 3 } }).validation.valid, false);
    if (entry.classId === 'class:ranger') {
      assert.deepEqual(result.spellcasting.value.alwaysPreparedSpellIds, ['spell:hunters-mark']);
      assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: ['spell:hunters-mark', entry.prepared[1]] }).validation.valid, false);
    }
  }
});

test('Warlock level-one Pact Magic and invocation validate without ordinary slots', async () => {
  const catalog = catalogReferences((await loadSpells()).officialSpells);
  let character = builderDraft.newBuilderDraft('class:warlock').build;
  character = builderDraft.setMartialClass(character, 'class:warlock');
  character = builderDraft.setMartialSpecies(character, 'species:halfling');
  character = builderDraft.setMartialBackground(character, catalog, 'background:soldier');
  character = { ...character, name: 'Пакт SRD',
    abilities: { method: 'standard-array', scores: score(8, 14, 13, 12, 10, 15), source: srd },
    background: { ...character.background, increases: [{ ability: 'dex', amount: 2 }, { ability: 'con', amount: 1 }], equipmentChoiceId: 'soldier:a', toolKind: 'dice' },
    startingEquipmentChoiceIds: ['class:warlock:a'] };
  character = builderDraft.setChoice(character, 'class:warlock:skills', ['skill:arcana', 'skill:deception']);
  character = builderDraft.setChoice(character, 'class:warlock:invocation', ['option:warlock-eldritch-mind']);
  character = builderDraft.setChoice(character, 'origin:languages', ['option:language-draconic', 'option:language-dwarvish']);
  character = { ...character, spells: ['eldritch-blast', 'mage-hand'].map((slug) => ({ spell: classRef(`spell:${slug}`), kind: 'known', source: classRef('class:warlock') })) };
  const initial = builderDraft.reconcileRuntime(character, builderDraft.newBuilderDraft('runtime').runtime, catalog);
  const runtime = { ...initial, preparedSpellIds: ['spell:hex', 'spell:hellish-rebuke'], spentSpellSlots: { '1': 0 },
    inventory: initial.inventory.map((item) => ({ ...item, equipped: item.item?.id === 'item:leather-armor' })) };
  const result = levelOne.deriveLevelOneCharacter(character, catalog, runtime);
  assert.equal(result.validation.valid, true, JSON.stringify(result.validation.issues));
  assertCanonicalResources(character, catalog, runtime);
  assert.equal(result.spellcasting.value.mode, 'pact');
  assert.equal(result.spellcasting.value.pactSlotLevel, 1);
  assert.equal(result.spellcasting.value.slotRecovery, 'short-or-long-rest');
  assert.equal(result.spellcasting.value.slots['1'], 1);
  assert.equal(result.spellcasting.value.cantripIds.length, 2);
  assert.equal(result.spellcasting.value.preparedSpellIds.length, 2);
  assert.ok(result.spellcasting.value.focusIds.includes('item:arcane-focus'));
  assert.equal(result.hpMaximum.value, 10);
  assert.equal(result.armorClass.value, 14);
  assert.equal(result.spellcasting.value.attackModifier, 4);
  assert.equal(result.spellcasting.value.saveDc, 12);
  assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 5 }, 5, catalog), true);
  assert.equal(builderDraft.readyForStep({ build: character, runtime, step: 6 }, 6, catalog), true);
  const noInvocation = builderDraft.setChoice(character, 'class:warlock:invocation', []);
  assert.equal(levelOne.deriveLevelOneCharacter(noInvocation, catalog, runtime).validation.valid, false);
  const unsupportedInvocation = builderDraft.setChoice(character, 'class:warlock:invocation', ['option:warlock-pact-of-the-tome']);
  assert.equal(levelOne.deriveLevelOneCharacter(unsupportedInvocation, catalog, runtime).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, spentSpellSlots: { '1': 2 } }).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: ['spell:hex'] }).validation.valid, false);
  assert.equal(levelOne.deriveLevelOneCharacter(character, catalog, { ...runtime, preparedSpellIds: ['spell:hex', 'spell:cure-wounds'] }).validation.valid, false);
  const storage = new Map();
  const adapter = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) };
  builderDraft.writeBuilderDraft(adapter, { build: character, runtime, step: 6, updatedAt: new Date().toISOString() });
  const restored = builderDraft.readBuilderDraft(adapter, catalog);
  assert.equal(restored.status, 'restored');
  assert.equal(levelOne.deriveLevelOneCharacter(restored.draft.build, catalog, restored.draft.runtime).validation.valid, true);
});
