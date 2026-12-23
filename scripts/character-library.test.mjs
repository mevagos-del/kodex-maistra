import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const environment = await coverageEnvironment();
const source = await readFile(new URL('../src/features/characters/characterLibrary.ts', import.meta.url), 'utf8');
let compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
for (const [name, url] of Object.entries({ './domain': environment.moduleUrls.domain, './levelOne': environment.moduleUrls.levelOne, './references': environment.moduleUrls.references, './fighterProgression': environment.moduleUrls.fighterProgression, './progression': environment.moduleUrls.progression })) compiled = compiled.replaceAll(`'${name}'`, `'${url}'`);
const { createCharacterLibrary, CHARACTER_LIBRARY_KEY } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

function memoryStorage() {
  const entries = new Map();
  return { entries, getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
}
function fixture(name, classId = 'class:fighter') {
  const { build, runtime } = assembleCombination(environment, classId, 'species:halfling', 'background:soldier');
  return { build: { ...build, id: `draft:${name}`, name }, runtime };
}

test('completed characters have independent records and idempotent draft completion', () => {
  const storage = memoryStorage();
  let next = 0;
  const library = createCharacterLibrary(storage, environment.catalog, () => `saved:${++next}`);
  const first = fixture('Перший');
  const second = fixture('Другий', 'class:barbarian');
  storage.setItem('kodex-character-builder-v1', 'existing draft');
  const one = library.create(first.build, first.runtime);
  const two = library.create(second.build, second.runtime);
  assert.equal(one.id, 'saved:1');
  assert.equal(two.id, 'saved:2');
  assert.equal(library.create(first.build, first.runtime).id, one.id);
  assert.equal(library.list().length, 2);
  assert.equal(one.build.id, one.id);
  assert.equal(one.originDraftId, first.build.id);
  assert.equal(storage.getItem('kodex-character-builder-v1'), 'existing draft');
  const maximum = environment.levelOne.deriveLevelOneCharacter(one.build, environment.catalog, one.runtime).hpMaximum.value;
  const spent = library.updateHp(one.id, 0, maximum - 3);
  assert.equal(spent.runtime.currentHp, maximum - 3);
  assert.equal(library.load(two.id).runtime.currentHp, environment.levelOne.deriveLevelOneCharacter(two.build, environment.catalog, two.runtime).hpMaximum.value);
  assert.equal(createCharacterLibrary(storage, environment.catalog).load(one.id).runtime.currentHp, maximum - 3);
  assert.throws(() => library.updateHp(one.id, 0, 0), /іншій вкладці/);
  assert.equal(library.updateHp(one.id, 1, 999).runtime.currentHp, maximum);
  assert.equal(library.updateHp(one.id, 2, -99).runtime.currentHp, 0);
  assert.throws(() => library.updateHp(one.id, 3, 1.5), /ціле/);
  const resource = library.load(two.id).runtime.resources[0];
  if (resource) {
    const changed = library.updateRuntime(two.id, 0, (runtime, snapshot) => ({ ...runtime, resources: runtime.resources.map((entry) => entry.id === resource.id ? { ...entry, current: snapshot.featureResources.value.find((definition) => definition.id === entry.id).maximum - 1 } : entry) }));
    assert.equal(changed.runtime.resources.find((entry) => entry.id === resource.id).current, resource.maximum - 1);
    assert.equal(library.load(one.id).runtime.currentHp, 0);
    assert.throws(() => library.updateRuntime(two.id, 0, (runtime) => runtime), /іншій вкладці/);
    assert.throws(() => library.updateRuntime(two.id, 1, (runtime) => ({ ...runtime, resources: [...runtime.resources, { id: 'invented', current: 1, maximum: 1, recovery: 'long-rest' }] })), /не проходить перевірку/);
  }
  library.remove(one.id);
  assert.equal(library.load(one.id), null);
  assert.equal(library.load(two.id).id, two.id);
});

test('an already completed draft offers an independent, validated and idempotent copy', () => {
  const storage = memoryStorage();
  let next = 0;
  const library = createCharacterLibrary(storage, environment.catalog, () => `saved:copy-${++next}`);
  const first = fixture('Копія');
  const original = library.createWithOutcome(first.build, first.runtime);
  assert.equal(original.created, true);
  const damaged = library.updateHp(original.record.id, original.record.revision, original.record.runtime.currentHp - 2);
  assert.equal(library.createWithOutcome(first.build, first.runtime).created, false);
  const changed = { ...first.build, name: 'Незалежний персонаж' };
  const copy = library.createIndependentCopy(changed, first.runtime);
  assert.equal(copy.created, true);
  assert.notEqual(copy.record.id, original.record.id);
  assert.equal(copy.record.build.name, changed.name);
  assert.equal(copy.record.originDraftId, `copy:${first.build.id}`);
  assert.equal(library.createIndependentCopy(changed, first.runtime).record.id, copy.record.id);
  assert.equal(library.list().length, 2);
  assert.deepEqual(library.load(damaged.id), damaged);
  assert.notEqual(copy.record.runtime.currentHp, damaged.runtime.currentHp);
  assert.throws(() => library.createIndependentCopy({ ...changed, id: 'unknown-draft' }, first.runtime), /початкову чернетку/);
  assert.throws(() => library.createIndependentCopy({ ...changed, name: '' }, first.runtime), /перевіреного персонажа/);
  assert.equal(library.list().length, 2);
});

test('invalid builds, corrupt records and storage failures do not overwrite existing data', () => {
  const storage = memoryStorage();
  const library = createCharacterLibrary(storage, environment.catalog, () => 'saved:valid');
  const valid = fixture('Перевірений');
  assert.throws(() => library.create({ ...valid.build, name: '' }, valid.runtime), /перевіреного/);
  assert.equal(storage.entries.size, 0);
  const record = library.create(valid.build, valid.runtime);
  const original = storage.getItem(CHARACTER_LIBRARY_KEY);
  storage.setItem(CHARACTER_LIBRARY_KEY, '{broken');
  assert.throws(() => library.list(), /пошкоджена/);
  assert.equal(storage.getItem(CHARACTER_LIBRARY_KEY), '{broken');
  storage.setItem(CHARACTER_LIBRARY_KEY, JSON.stringify({ format: 'kodex-character-library', storageVersion: 1, records: [{ ...record, runtime: { ...record.runtime, currentHp: 999 } }] }));
  assert.throws(() => library.list(), /хітів/);
  storage.setItem(CHARACTER_LIBRARY_KEY, original);
  const blocked = createCharacterLibrary({ getItem: storage.getItem, setItem: () => { throw new Error('quota'); } }, environment.catalog);
  assert.throws(() => blocked.updateHp(record.id, 0, 0), /Не вдалося зберегти/);
  assert.equal(library.load(record.id).runtime.currentHp, record.runtime.currentHp);
});

test('legacy library loads without rewriting spent state; unknown progression versions fail closed', () => {
  const storage = memoryStorage();
  const library = createCharacterLibrary(storage, environment.catalog, () => 'saved:legacy');
  const { build, runtime } = fixture('Спадковий', 'class:barbarian');
  const created = library.create(build, runtime);
  const spent = library.updateRuntime(created.id, 0, (state) => ({ ...state, resources: state.resources.map((entry) => ({ ...entry, current: entry.maximum - 1 })) }));
  const stored = JSON.parse(storage.getItem(CHARACTER_LIBRARY_KEY));
  delete stored.progressionVersion;
  delete stored.records[0].build.progressionVersion;
  delete stored.records[0].runtime.progressionVersion;
  storage.setItem(CHARACTER_LIBRARY_KEY, JSON.stringify(stored));
  const legacyRaw = storage.getItem(CHARACTER_LIBRARY_KEY);
  assert.deepEqual(library.load(created.id).runtime, spent.runtime);
  assert.equal(storage.getItem(CHARACTER_LIBRARY_KEY), legacyRaw);
  storage.setItem(CHARACTER_LIBRARY_KEY, JSON.stringify({ ...stored, progressionVersion: 99 }));
  const futureRaw = storage.getItem(CHARACTER_LIBRARY_KEY);
  assert.throws(() => library.list(), /Непідтримувана версія/);
  assert.equal(storage.getItem(CHARACTER_LIBRARY_KEY), futureRaw);
});
