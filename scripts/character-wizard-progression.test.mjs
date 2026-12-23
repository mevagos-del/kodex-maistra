import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());
const { createCharacterLibrary } = await server.ssrLoadModule('/src/features/characters/characterLibrary.ts');
const { deriveSupportedCharacter } = await server.ssrLoadModule('/src/features/characters/fighterProgression.ts');
const { previewNextLevel } = await server.ssrLoadModule('/src/features/characters/progression.ts');
const { recoverArcaneSlots, memorizeAfterShortRest } = await server.ssrLoadModule('/src/features/characters/characterSpells.ts');
const environment = await coverageEnvironment();
const source = environment.source;
const catalog = environment.catalog;
const ref = (id) => ({ id, source });

function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}
function wizard(species = 'species:human') {
  const { build, runtime, gaps } = assembleCombination(environment, 'class:wizard', species, 'background:soldier');
  assert.deepEqual(gaps, []);
  const local = storage();
  const library = createCharacterLibrary(local, catalog, () => `wizard-${species}`);
  const record = library.create(build, runtime);
  return { library, local, record };
}
function spellChoices(record, level) {
  const owned = new Set(record.build.spells.map((entry) => entry.spell.id));
  for (const event of record.build.levels.slice(1)) for (const decision of event.decisions ?? [])
    if (decision.kind === 'spell-known') for (const entry of decision.selected) owned.add(entry.id);
  const slotLevel = level >= 5 ? 3 : level >= 3 ? 2 : 1;
  const eligible = (spell) => spell.classes.includes('wizard') && spell.level >= 1 && spell.level <= slotLevel && !owned.has(spell.id);
  const book = Object.values(catalog.spells).filter(eligible).slice(0, 2).map((spell) => spell.id);
  assert.equal(book.length, 2);
  book.forEach((id) => owned.add(id));
  const extraIds = level === 3 ? Object.values(catalog.spells).filter((spell) => eligible(spell) && spell.school === 'Евокація').slice(0, 3).map((spell) => spell.id)
    : level === 5 ? Object.values(catalog.spells).filter((spell) => eligible(spell) && spell.school === 'Евокація' && spell.level < 3).slice(0, 1).map((spell) => spell.id) : [];
  assert.equal(extraIds.length, level === 3 ? 3 : level === 5 ? 1 : 0);
  extraIds.forEach((id) => owned.add(id));
  const preparedCount = catalog.classes['class:wizard'].wizardLevels[level - 1].preparedSpells;
  const prepared = [...record.build.spells.filter((entry) => catalog.spells[entry.spell.id]?.level === 1).map((entry) => entry.spell.id),
    ...record.build.levels.slice(1).flatMap((event) => event.decisions?.filter((decision) => decision.kind === 'spell-known' && decision.requirementId !== 'class:wizard:cantrip').flatMap((decision) => decision.selected.map((entry) => entry.id)) ?? []), ...book, ...extraIds].slice(0, preparedCount);
  assert.equal(prepared.length, preparedCount);
  const decision = (kind, requirementId, ids) => ({ kind, requirementId, selected: ids.map(ref), source });
  const decisions = [decision('spell-known', 'class:wizard:spellbook', book), decision('spell-prepared', 'class:wizard:prepared', prepared)];
  if (level === 3) decisions.push(decision('spell-known', 'class:wizard:evoker-savant', extraIds.slice(0, 2)));
  if (level === 3 || level === 5) decisions.push(decision('spell-known', 'class:wizard:evoker-new-slot', level === 3 ? extraIds.slice(2) : extraIds));
  if (level === 4) {
    const cantrip = Object.values(catalog.spells).find((spell) => spell.classes.includes('wizard') && spell.level === 0 && !record.build.spells.some((entry) => entry.spell.id === spell.id));
    assert.ok(cantrip);
    decisions.push(decision('spell-known', 'class:wizard:cantrip', [cantrip.id]));
  }
  return { decisions, prepared };
}
function event(record, level, extra = {}) {
  const { decisions } = spellChoices(record, level);
  return { characterLevel: level, class: record.build.levels[0].class, classLevel: level, rulesetVersion: record.build.referenceVersion,
    hp: { method: 'fixed', amount: 4, source }, choices: level === 2 ? [{ requirementId: 'class:wizard:scholar', selectedIds: ['skill:arcana'], source }] : [],
    decisions, ...(level === 3 ? { subclass: ref('subclass:wizard-evoker') } : {}),
    ...(level === 4 ? { abilityIncreases: [{ ability: 'int', amount: 2 }] } : {}), ...extra };
}
function advance(library, record, level, extra = {}) { return library.advance(record.id, record.revision, event(record, level, extra)); }

test('Wizard 1–5 has verified spellbook, Evoker, ASI, slots, resources and reload', () => {
  const { library, local, record: first } = wizard();
  const initial = deriveSupportedCharacter(first.build, catalog, first.runtime);
  assert.equal(initial.validation.valid, true);
  let current = first;
  for (let level = 2; level <= 5; level++) {
    current = advance(library, current, level);
    const snapshot = deriveSupportedCharacter(current.build, catalog, current.runtime);
    assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
    assert.equal(snapshot.spellcasting.value.preparedSpellIds.length, [0, 0, 5, 6, 7, 9][level]);
    assert.deepEqual(snapshot.spellcasting.value.slots, catalog.classes['class:wizard'].wizardLevels[level - 1].slots);
    assert.equal(snapshot.spellcasting.value.spellbookIds.length, 6 + 2 * (level - 1) + (level >= 3 ? 3 : 0) + (level >= 5 ? 1 : 0));
    assert.equal(snapshot.featureResources.value.find((entry) => entry.id === 'arcane-recovery').maximum, 1);
    if (level === 3) assert.ok(snapshot.classFeatures.value.some((entry) => entry.id.includes('evoker')));
    if (level === 5) assert.equal(snapshot.proficiencyBonus.value, 3);
  }
  const final = deriveSupportedCharacter(current.build, catalog, current.runtime);
  assert.equal(final.hpMaximum.value, initial.hpMaximum.value + 4 * (4 + initial.abilityModifiers.value.con));
  assert.deepEqual(createCharacterLibrary(local, catalog).load(current.id), current);
  assert.equal(final.spellcasting.value.spellbookIds.length, 18);
});

test('Wizard invalid choices, subclass timing, spells and Dwarf progression fail closed', () => {
  const { library, record: first } = wizard();
  assert.equal(previewNextLevel(first.build, event(first, 2, { subclass: ref('subclass:wizard-evoker') }), catalog, first.runtime).status, 'unsupported');
  assert.equal(previewNextLevel(first.build, event(first, 2, { choices: [] }), catalog, first.runtime).status, 'unsupported');
  const badSpell = event(first, 2);
  badSpell.decisions[0].selected[0] = ref('spell:fireball');
  assert.equal(previewNextLevel(first.build, badSpell, catalog, first.runtime).status, 'unsupported');
  const second = advance(library, first, 2);
  assert.equal(previewNextLevel(second.build, event(second, 3, { subclass: ref('subclass:wizard-abjurer') }), catalog, second.runtime).status, 'unsupported');
  const dwarf = wizard('species:dwarf');
  assert.equal(advance(dwarf.library, dwarf.record, 2).build.levels.length, 2);
});

test('Arcane Recovery and Memorize Spell respect spent slots and short-rest limits', () => {
  const { library, record: first } = wizard();
  let current = first;
  for (let level = 2; level <= 5; level++) current = advance(library, current, level);
  const snapshot = deriveSupportedCharacter(current.build, catalog, current.runtime);
  const spent = { ...current.runtime, spentSpellSlots: { '1': 1, '2': 1, '3': 1 }, spentSpellSlotIndices: { '1': [0], '2': [0], '3': [0] } };
  const recovered = recoverArcaneSlots(spent, snapshot, [{ level: '1', index: 0 }, { level: '2', index: 0 }]);
  assert.deepEqual(recovered.spentSpellSlots, { '1': 0, '2': 0, '3': 1 });
  assert.equal(recovered.resources.find((entry) => entry.id === 'arcane-recovery').current, 0);
  assert.throws(() => recoverArcaneSlots(recovered, snapshot, [{ level: '3', index: 0 }]));
  assert.throws(() => recoverArcaneSlots(spent, snapshot, [{ level: '1', index: 0 }, { level: '3', index: 0 }]));
  const book = snapshot.spellcasting.value.spellbookIds;
  const replacement = book.find((id) => !spent.preparedSpellIds.includes(id));
  assert.ok(replacement);
  const prepared = [...spent.preparedSpellIds.slice(1), replacement];
  const memorized = memorizeAfterShortRest(spent, snapshot, current.build, prepared);
  assert.deepEqual(memorized.preparedSpellIds, prepared);
  assert.deepEqual(memorized.spentSpellSlots, spent.spentSpellSlots);
});

test('Magic Initiate remains separate from Wizard spellbook and slots', () => {
  const fixture = assembleCombination(environment, 'class:wizard', 'species:human', 'background:sage');
  assert.deepEqual(fixture.gaps, []);
  const originalBook = fixture.build.spells.filter((entry) => catalog.spells[entry.spell.id]?.level === 1).map((entry) => entry.spell.id);
  const independent = Object.values(catalog.spells).filter((spell) => spell.classes.includes('wizard') && spell.level === 1 && !originalBook.includes(spell.id)).at(-1);
  assert.ok(independent);
  const build = { ...fixture.build, background: { ...fixture.build.background,
    originFeatSpellIds: [...fixture.build.background.originFeatSpellIds.slice(0, 2), independent.id] } };
  const library = createCharacterLibrary(storage(), catalog, () => 'wizard-magic-initiate');
  const first = library.create(build, fixture.runtime);
  const initial = deriveSupportedCharacter(first.build, catalog, first.runtime);
  assert.equal(initial.validation.valid, true, JSON.stringify(initial.validation.issues));
  assert.ok(initial.featSpellcasting.value.some((grant) => grant.alwaysPreparedSpellId === independent.id));
  assert.equal(initial.spellcasting.value.spellbookIds.includes(independent.id), false);
  const scholar = first.build.choices.find((choice) => choice.requirementId === 'class:wizard:skills').selectedIds.find((id) =>
    ['skill:arcana', 'skill:history', 'skill:investigation', 'skill:medicine', 'skill:nature', 'skill:religion'].includes(id));
  assert.ok(scholar);
  const second = advance(library, first, 2, { choices: [{ requirementId: 'class:wizard:scholar', selectedIds: [scholar], source }] });
  const snapshot = deriveSupportedCharacter(second.build, catalog, second.runtime);
  assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
  assert.equal(snapshot.spellcasting.value.spellbookIds.includes(independent.id), false);
  assert.ok(snapshot.featSpellcasting.value.some((grant) => grant.alwaysPreparedSpellId === independent.id));
  assert.equal(second.runtime.resources.find((entry) => entry.id.includes('magic-initiate'))?.maximum, first.runtime.resources.find((entry) => entry.id.includes('magic-initiate'))?.maximum);
});
