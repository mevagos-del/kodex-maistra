import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const spells = await server.ssrLoadModule('/src/features/characters/characterSpells.ts');
const resources = await server.ssrLoadModule('/src/features/characters/characterResources.ts');
after(() => server.close());
const environment = await coverageEnvironment();
function character(classId) {
  const { build, runtime } = assembleCombination(environment, classId, 'species:halfling', 'background:soldier');
  const snapshot = environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, runtime);
  assert.equal(snapshot.validation.valid, true);
  return { build, runtime, snapshot };
}

test('spell projection groups known, prepared and granted spells without source deduplication', () => {
  const { build, snapshot } = character('class:wizard');
  const rows = spells.characterSpells(build, snapshot);
  assert.ok(rows.some((row) => row.status === 'замовляння'));
  assert.ok(rows.some((row) => row.status === 'підготовлено'));
  assert.ok(rows.some((row) => row.status === 'у книзі'));
  assert.equal(rows.filter((row) => row.source === 'Чарівник').length, 9);
  assert.ok(spells.filterCharacterSpells(rows, '   MAGIC  ', 'all', 'all').every((row) => row.spell.nameEn.toLowerCase().includes('magic')));
  assert.ok(spells.filterCharacterSpells(rows, '', 0, 'all').every((row) => row.spell.level === 0));
  assert.ok(spells.filterCharacterSpells(rows, '', 'all', 'unprepared').every((row) => row.status === 'у книзі'));
});

test('manual slots obey canonical maxima and rest recovery differs for Pact Magic', () => {
  for (const classId of ['class:wizard', 'class:warlock']) {
    const { runtime, snapshot } = character(classId);
    const maximum = spells.spellcasting(snapshot).slots['1'];
    const spent = spells.setSpentSpellSlots(runtime, snapshot, '1', maximum);
    assert.equal(spent.spentSpellSlots['1'], maximum);
    assert.equal(runtime.spentSpellSlots['1'] ?? 0, 0);
    assert.throws(() => spells.setSpentSpellSlots(runtime, snapshot, '1', maximum + 1));
    assert.throws(() => spells.setSpentSpellSlots(runtime, snapshot, '2', 1));
    const clicked = spells.toggleSpellSlot(runtime, snapshot, '1', 0);
    assert.deepEqual(spells.spentSlotIndices(clicked, snapshot, '1'), [0]);
    assert.equal(clicked.spentSpellSlots['1'], 1);
    assert.deepEqual(spells.spentSlotIndices(spells.toggleSpellSlot(clicked, snapshot, '1', 0), snapshot, '1'), []);
    assert.throws(() => spells.toggleSpellSlot(runtime, snapshot, '1', maximum));
    assert.equal(resources.applyRest(clicked, snapshot, 'long').spentSpellSlotIndices['1'].length, 0);
    const shortPreview = resources.previewRest(spent, snapshot, 'short');
    assert.equal(shortPreview.slotsRestored, classId === 'class:warlock' ? maximum : 0);
    const shortRest = shortPreview.slotsRestored ? resources.applyRest(spent, snapshot, 'short') : spent;
    assert.equal(shortRest.spentSpellSlots['1'], classId === 'class:warlock' ? 0 : maximum);
    assert.equal(resources.applyRest(spent, snapshot, 'long').spentSpellSlots['1'], 0);
  }
});

test('preparation requires a changed legal set and long rest; Wizard limited to spellbook', () => {
  const wizard = character('class:wizard');
  const known = spells.eligiblePreparationSpells(wizard.build, wizard.snapshot);
  assert.equal(known.length, 6);
  const selected = wizard.runtime.preparedSpellIds;
  assert.throws(() => spells.prepareAfterLongRest(wizard.runtime, wizard.snapshot, wizard.build, selected));
  const replacement = `spell:${known.find((entry) => !selected.includes(`spell:${entry.slug}`)).slug}`;
  const changed = spells.prepareAfterLongRest(wizard.runtime, wizard.snapshot, wizard.build, [...selected.slice(1), replacement]);
  assert.ok(changed.preparedSpellIds.includes(replacement));
  assert.deepEqual(wizard.runtime.preparedSpellIds, selected);
  assert.throws(() => spells.prepareAfterLongRest(wizard.runtime, wizard.snapshot, wizard.build, [...selected.slice(1), 'spell:fireball']));
  for (const id of ['class:bard', 'class:sorcerer', 'class:warlock']) {
    const entry = character(id);
    assert.equal(spells.preparationLimit(entry.build), 0);
    assert.throws(() => spells.prepareAfterLongRest(entry.runtime, entry.snapshot, entry.build, entry.runtime.preparedSpellIds));
  }
  for (const id of ['class:cleric', 'class:druid', 'class:paladin', 'class:ranger']) assert.ok(spells.eligiblePreparationSpells(character(id).build, character(id).snapshot).length > 0);
  const cleric = character('class:cleric');
  const extra = spells.eligiblePreparationSpells(cleric.build, cleric.snapshot).find((entry) => !cleric.runtime.preparedSpellIds.includes(`spell:${entry.slug}`));
  assert.ok(extra);
  assert.equal(spells.prepareAfterLongRest(cleric.runtime, cleric.snapshot, cleric.build, [...cleric.runtime.preparedSpellIds.slice(1), `spell:${extra.slug}`]).preparedSpellIds.length, 4);
  for (const classId of ['class:paladin', 'class:ranger']) {
    const entry = character(classId);
    const available = spells.eligiblePreparationSpells(entry.build, entry.snapshot).filter((spell) => !entry.runtime.preparedSpellIds.includes(`spell:${spell.slug}`));
    assert.ok(available.length >= 2);
    assert.throws(() => spells.prepareAfterLongRest(entry.runtime, entry.snapshot, entry.build, available.slice(0, 2).map((spell) => `spell:${spell.slug}`)));
  }
});

test('the same spell can retain independent class and Origin Feat sources', () => {
  const { build, runtime } = assembleCombination(environment, 'class:wizard', 'species:human', 'background:sage');
  const snapshot = environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, runtime);
  assert.equal(snapshot.validation.valid, true);
  const rows = spells.characterSpells(build, snapshot);
  assert.ok(rows.some((row) => row.source.includes('Посвячений у магію')));
  assert.ok(rows.some((row) => row.source === 'Чарівник'));
  assert.equal(new Set(rows.map((row) => row.key)).size, rows.length);
});

test('favorites only accept character spells and preserve runtime', () => {
  const { build, runtime, snapshot } = character('class:warlock');
  const rows = spells.characterSpells(build, snapshot);
  const first = spells.setFavoriteSpell(runtime, rows, rows[0].id);
  assert.deepEqual(first.favoriteSpellIds, [rows[0].id]);
  assert.equal(spells.filterCharacterSpells(rows, '', 'all', 'favorites', first.favoriteSpellIds).length, rows.filter((row) => row.id === rows[0].id).length);
  assert.deepEqual(spells.setFavoriteSpell(first, rows, rows[0].id).favoriteSpellIds, []);
  assert.throws(() => spells.setFavoriteSpell(runtime, rows, 'spell:fireball'));
  assert.deepEqual(first.resources, runtime.resources);
});
