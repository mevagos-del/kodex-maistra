import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());
const { createCharacterLibrary, CHARACTER_LIBRARY_KEY } = await server.ssrLoadModule('/src/features/characters/characterLibrary.ts');
const { deriveSupportedCharacter } = await server.ssrLoadModule('/src/features/characters/fighterProgression.ts');
const { previewNextLevel } = await server.ssrLoadModule('/src/features/characters/progression.ts');
const { characterIdentity } = await server.ssrLoadModule('/src/features/characters/characterDisplay.ts');
const environment = await coverageEnvironment();
const source = environment.source;

function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}
function character(species = 'species:human') {
  const { build, runtime } = assembleCombination(environment, 'class:fighter', species, 'background:soldier');
  const local = storage();
  const library = createCharacterLibrary(local, environment.catalog, () => `fighter-${species}`);
  const record = library.create(build, runtime);
  return { library, local, record };
}
function event(record, level, extra = {}) {
  return { characterLevel: level, class: record.build.levels[0].class, classLevel: level, choices: [], decisions: [], rulesetVersion: record.build.referenceVersion,
    hp: { method: 'fixed', amount: 6, source }, ...extra };
}
function advance(library, record, level, extra = {}) { return library.advance(record.id, record.revision, event(record, level, extra)); }
function fourthMastery(record) {
  const owned = record.build.choices.find((choice) => choice.requirementId === 'class:fighter:weapon-mastery')?.selectedIds ?? [];
  return Object.values(environment.catalog.items).find((item) => item.weaponCategory && !owned.includes(item.id)).id;
}

test('Fighter 1–5 is ordered, canonical, resource-safe and reloadable', () => {
  const { library, local, record: first } = character();
  const initial = deriveSupportedCharacter(first.build, environment.catalog, first.runtime);
  assert.equal(initial.validation.valid, true);
  const spent = library.updateRuntime(first.id, first.revision, (runtime) => ({ ...runtime, resources: runtime.resources.map((entry) => entry.id === 'second-wind' ? { ...entry, current: 1 } : entry) }));
  const damaged = library.updateHp(spent.id, spent.revision, initial.hpMaximum.value - 3);
  const second = advance(library, damaged, 2);
  let snapshot = deriveSupportedCharacter(second.build, environment.catalog, second.runtime);
  assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
  assert.equal(snapshot.featureResources.value.find((item) => item.id === 'action-surge').maximum, 1);
  assert.equal(second.runtime.resources.find((item) => item.id === 'second-wind').current, 1);
  assert.equal(second.runtime.currentHp, damaged.runtime.currentHp);
  assert.throws(() => advance(library, damaged, 2), /іншій вкладці/);
  const third = advance(library, second, 3, { subclass: { id: 'subclass:fighter-champion', source } });
  snapshot = deriveSupportedCharacter(third.build, environment.catalog, third.runtime);
  assert.equal(snapshot.criticalHitMinimum.value, 19);
  assert.equal(snapshot.initiativeAdvantage.value, true);
  assert.equal(snapshot.classFeatures.value.some((feature) => feature.id.includes('champion')), true);
  const mastery = fourthMastery(third);
  const fourth = advance(library, third, 4, { abilityIncreases: [{ ability: 'con', amount: 2 }],
    choices: [{ requirementId: 'class:fighter:weapon-mastery-4', selectedIds: [mastery], source }] });
  snapshot = deriveSupportedCharacter(fourth.build, environment.catalog, fourth.runtime);
  assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
  assert.equal(fourth.runtime.resources.find((item) => item.id === 'second-wind').current, 2);
  assert.equal(snapshot.hpMaximum.value, initial.hpMaximum.value + 3 * (6 + initial.abilityModifiers.value.con) + 4);
  assert.equal(fourth.runtime.currentHp, damaged.runtime.currentHp);
  const fifth = advance(library, fourth, 5, { hp: { method: 'rolled', amount: 4, source } });
  snapshot = deriveSupportedCharacter(fifth.build, environment.catalog, fifth.runtime);
  assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
  assert.equal(snapshot.proficiencyBonus.value, 3);
  assert.equal(snapshot.attacksPerAction.value, 2);
  assert.equal(characterIdentity(fifth.build).className, 'Воїн');
  assert.equal(snapshot.hpMaximum.value, deriveSupportedCharacter(fourth.build, environment.catalog, fourth.runtime).hpMaximum.value + 4 + snapshot.abilityModifiers.value.con);
  assert.deepEqual(createCharacterLibrary(local, environment.catalog).load(fifth.id), fifth);
  assert.equal(JSON.parse(local.getItem(CHARACTER_LIBRARY_KEY)).records.length, 1);
});

test('missing subclass/ASI, bad HP, Dwarf progression and level 6 fail closed', () => {
  const { library, record } = character('species:halfling');
  assert.equal(previewNextLevel(record.build, event(record, 2, { hp: { method: 'rolled', amount: 11, source } }), environment.catalog, record.runtime).status, 'unsupported');
  const second = advance(library, record, 2);
  assert.throws(() => advance(library, second, 3), /підклас/);
  const third = advance(library, second, 3, { subclass: { id: 'subclass:fighter-champion', source } });
  assert.throws(() => advance(library, third, 4), /характеристик/);
  assert.throws(() => advance(library, third, 4, { abilityIncreases: [{ ability: 'str', amount: 2 }], choices: [{ requirementId: 'class:fighter:weapon-mastery-4', selectedIds: [third.build.choices.find((choice) => choice.requirementId === 'class:fighter:weapon-mastery').selectedIds[0]], source }] }), /четвертий|Четвертий|майстерності/);
  assert.equal(library.load(third.id).revision, third.revision);
  const dwarf = character('species:dwarf');
  assert.equal(advance(dwarf.library, dwarf.record, 2).build.levels.length, 2);
  const fourth = advance(library, third, 4, { abilityIncreases: [{ ability: 'con', amount: 2 }], choices: [{ requirementId: 'class:fighter:weapon-mastery-4', selectedIds: [fourthMastery(third)], source }] });
  const fifth = advance(library, fourth, 5);
  assert.throws(() => advance(library, fifth, 6), /Рівень|рівн/);
});
