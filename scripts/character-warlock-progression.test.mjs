import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { readFile } from 'node:fs/promises';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());
const { createCharacterLibrary } = await server.ssrLoadModule('/src/features/characters/characterLibrary.ts');
const { deriveSupportedCharacter } = await server.ssrLoadModule('/src/features/characters/fighterProgression.ts');
const { previewNextLevel } = await server.ssrLoadModule('/src/features/characters/progression.ts');
const { recoverPactSlotsWithCunning, toggleSpellSlot } = await server.ssrLoadModule('/src/features/characters/characterSpells.ts');
const { applyRest, grantFiendBlessing, setResourceRemaining } = await server.ssrLoadModule('/src/features/characters/characterResources.ts');
const { WARLOCK_PROGRESSION_INVOCATIONS } = await server.ssrLoadModule('/src/features/characters/references.ts');
const environment = await coverageEnvironment();
const source = environment.source;
const catalog = environment.catalog;
const ref = (id) => ({ id, source: catalog.spells[id]?.source ?? source });
const store = () => { const values = new Map(); return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }; };
function warlock(species = 'species:human') {
  const { build, runtime, gaps } = assembleCombination(environment, 'class:warlock', species, 'background:soldier');
  assert.deepEqual(gaps, []);
  const storage = store();
  const library = createCharacterLibrary(storage, catalog, () => `warlock-${species}`);
  return { library, storage, record: library.create(build, runtime) };
}
function nextEvent(record, level, extra = {}) {
  const snapshot = deriveSupportedCharacter(record.build, catalog, record.runtime);
  assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
  const previous = record.build.levels.at(-1).choices.find((choice) => choice.requirementId === 'class:warlock:invocations')?.selectedIds ?? record.build.choices.find((choice) => choice.requirementId === 'class:warlock:invocation')?.selectedIds ?? [];
  const row = catalog.classes['class:warlock'].warlockLevels[level - 1];
  const invocations = [...previous, ...WARLOCK_PROGRESSION_INVOCATIONS.filter((entry) => entry.minimumLevel <= level && !previous.includes(entry.id)).slice(0, row.invocations - previous.length).map((entry) => entry.id)];
  assert.equal(invocations.length, row.invocations);
  const caster = snapshot.spellcasting.value;
  const cantrips = [...caster.cantripIds];
  const eligibleCantrips = Object.values(catalog.spells).filter((spell) => spell.level === 0 && spell.classes.includes('warlock') && !cantrips.includes(spell.id));
  cantrips.push(...eligibleCantrips.slice(0, row.cantrips - cantrips.length).map((spell) => spell.id));
  const prepared = [...caster.preparedSpellIds];
  const newSpells = Object.values(catalog.spells).filter((spell) => spell.level > 0 && spell.level <= row.pactSlotLevel && spell.classes.includes('warlock') && !prepared.includes(spell.id));
  prepared.push(...newSpells.slice(0, row.preparedSpells - prepared.length).map((spell) => spell.id));
  assert.equal(prepared.length, row.preparedSpells);
  const decision = (kind, requirementId, ids) => ({ kind, requirementId, selected: ids.map(ref), source });
  return { characterLevel: level, class: record.build.levels[0].class, classLevel: level, rulesetVersion: record.build.referenceVersion,
    hp: { method: 'fixed', amount: 5, source }, choices: [{ requirementId: 'class:warlock:invocations', selectedIds: invocations, source }],
    decisions: [decision('spell-known', 'class:warlock:cantrips', cantrips), decision('spell-prepared', 'class:warlock:prepared', prepared)],
    ...(level === 3 ? { subclass: { id: 'subclass:warlock-fiend', source } } : {}),
    ...(level === 4 ? { abilityIncreases: [{ ability: 'cha', amount: 2 }] } : {}), ...extra };
}

test('Warlock 1–5 validates Pact progression, Fiend, ASI and serialized runtime', () => {
  const { library, storage, record: first } = warlock();
  let current = first;
  for (let level = 2; level <= 5; level++) {
    current = library.advance(current.id, current.revision, nextEvent(current, level));
    const snapshot = deriveSupportedCharacter(current.build, catalog, current.runtime);
    assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
    const row = catalog.classes['class:warlock'].warlockLevels[level - 1];
    assert.deepEqual(snapshot.spellcasting.value.slots, { [row.pactSlotLevel]: row.pactSlots });
    assert.equal(snapshot.spellcasting.value.preparedSpellIds.length, row.preparedSpells);
    assert.equal(snapshot.spellcasting.value.cantripIds.length, row.cantrips);
    assert.equal(snapshot.featureResources.value.find((entry) => entry.id === 'magical-cunning').maximum, 1);
    if (level >= 3) assert.equal(snapshot.spellcasting.value.alwaysPreparedSpellIds.length, level >= 5 ? 6 : 4);
  }
  assert.deepEqual(createCharacterLibrary(storage, catalog).load(current.id), current);
});

test('Warlock rejects invalid subclass, spells, invocations and Dwarf progression', () => {
  const { library, record } = warlock();
  const valid = nextEvent(record, 2);
  assert.equal(previewNextLevel(record.build, { ...valid, choices: [] }, catalog, record.runtime).status, 'unsupported');
  assert.equal(previewNextLevel(record.build, { ...valid, subclass: { id: 'subclass:warlock-fiend', source } }, catalog, record.runtime).status, 'unsupported');
  assert.equal(previewNextLevel(record.build, { ...valid, decisions: valid.decisions.map((decision) => decision.requirementId === 'class:warlock:prepared' ? { ...decision, selected: [ref('spell:fireball'), ...decision.selected.slice(1)] } : decision) }, catalog, record.runtime).status, 'unsupported');
  const second = library.advance(record.id, record.revision, valid);
  const invalid = nextEvent(second, 3);
  assert.equal(previewNextLevel(second.build, { ...invalid, choices: [{ ...invalid.choices[0], selectedIds: ['option:warlock-ascendant-step', ...invalid.choices[0].selectedIds.slice(1)] }] }, catalog, second.runtime).status, 'unsupported');
  const dwarf = warlock('species:dwarf');
  assert.equal(previewNextLevel(dwarf.record.build, nextEvent(dwarf.record, 2), catalog, dwarf.record.runtime).status, 'resolved');
});

test('Magical Cunning and rests preserve Pact slot state', () => {
  const { library, record } = warlock();
  const second = library.advance(record.id, record.revision, nextEvent(record, 2));
  const snapshot = deriveSupportedCharacter(second.build, catalog, second.runtime);
  const spent = toggleSpellSlot(second.runtime, snapshot, '1', 0);
  assert.equal(spent.spentSpellSlots['1'], 1);
  const recovered = recoverPactSlotsWithCunning(spent, snapshot);
  assert.equal(recovered.spentSpellSlots['1'], 0);
  assert.equal(recovered.resources.find((entry) => entry.id === 'magical-cunning').current, 0);
  assert.throws(() => recoverPactSlotsWithCunning(recovered, snapshot));
  const short = applyRest(toggleSpellSlot(recovered, snapshot, '1', 1), snapshot, 'short');
  assert.equal(short.spentSpellSlots['1'], 0);
  assert.equal(short.resources.find((entry) => entry.id === 'magical-cunning').current, 0);
  const long = applyRest(short, snapshot, 'long');
  assert.equal(long.resources.find((entry) => entry.id === 'magical-cunning').current, 1);
});

test('Pact slots retain spent count when slot level advances; invalid resources fail', () => {
  const { library, record } = warlock('species:halfling');
  const second = library.advance(record.id, record.revision, nextEvent(record, 2));
  const secondSnapshot = deriveSupportedCharacter(second.build, catalog, second.runtime);
  const spent = toggleSpellSlot(second.runtime, secondSnapshot, '1', 0);
  const withSpent = library.updateRuntime(second.id, second.revision, () => spent);
  const third = library.advance(withSpent.id, withSpent.revision, nextEvent(withSpent, 3));
  assert.deepEqual(third.runtime.spentSpellSlots, { '2': 1 });
  assert.deepEqual(third.runtime.spentSpellSlotIndices, { '2': [0] });
  const thirdSnapshot = deriveSupportedCharacter(third.build, catalog, third.runtime);
  assert.equal(thirdSnapshot.validation.valid, true, JSON.stringify(thirdSnapshot.validation.issues));
  const blessing = grantFiendBlessing(third.runtime, thirdSnapshot);
  assert.equal(blessing.temporaryHp, Math.max(1, thirdSnapshot.abilityModifiers.value.cha + 3));
  assert.equal(grantFiendBlessing({ ...blessing, temporaryHp: blessing.temporaryHp + 1 }, thirdSnapshot).temporaryHp, blessing.temporaryHp + 1);
  assert.throws(() => setResourceRemaining(third.runtime, thirdSnapshot, 'magical-cunning', 0), /розділі заклять/);
  const inflated = { ...third.runtime, resources: third.runtime.resources.map((entry) => entry.id === 'magical-cunning' ? { ...entry, maximum: 2 } : entry) };
  assert.equal(deriveSupportedCharacter(third.build, catalog, inflated).validation.valid, false);
  const skipped = { ...third.runtime, resources: third.runtime.resources.filter((entry) => entry.id !== 'magical-cunning') };
  assert.equal(deriveSupportedCharacter(third.build, catalog, skipped).validation.valid, false);
});

test('Warlock UI uses shared progression, Fiend and current snapshot in library', async () => {
  const page = await readFile(new URL('../src/pages/CharacterSheetPage.tsx', import.meta.url), 'utf8');
  const levelUp = await readFile(new URL('../src/pages/CharacterLevelUp.tsx', import.meta.url), 'utf8');
  const list = await readFile(new URL('../src/pages/MyCharactersPage.tsx', import.meta.url), 'utf8');
  const spells = await readFile(new URL('../src/pages/CharacterSpellsTab.tsx', import.meta.url), 'utf8');
  assert.match(levelUp, /CharacterWarlockLevelUp/);
  assert.match(page, /onMagicalCunning=\{useMagicalCunning\}/);
  assert.match(page, /onFiendBlessing=\{useFiendBlessing\}/);
  assert.match(page, /Тимчасові хіти/);
  assert.match(spells, /Використати Магічну хитрість/);
  assert.match(list, /deriveSupportedCharacter\(record\.build, references, record\.runtime\)/);
});
