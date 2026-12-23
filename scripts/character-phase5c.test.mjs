import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const environment = await coverageEnvironment();
const { catalog, builder, levelOne } = environment;
const derive = (build, runtime) => levelOne.deriveLevelOneCharacter(build, catalog, runtime);
const species = ['dwarf', 'orc', 'elf', 'gnome', 'tiefling', 'dragonborn', 'goliath'];

test('all seven new species have complete level-one Fighter fixtures and source-backed traits', () => {
  for (const slug of species) {
    const { build, runtime, gaps } = assembleCombination(environment, 'class:fighter', `species:${slug}`, 'background:soldier');
    const snapshot = derive(build, runtime);
    assert.deepEqual(gaps, [], slug);
    assert.equal(snapshot.validation.valid, true, `${slug}: ${JSON.stringify(snapshot.validation.issues)}`);
    assert.equal(snapshot.speciesTraits.status, 'resolved');
    assert.ok(snapshot.speciesTraits.value.length);
    assert.ok(snapshot.speciesTraits.value.every((entry) => entry.source.sourceId === 'srd-5-2-1'));
    assert.equal(snapshot.hpMaximum.status, 'resolved');
    assert.equal(snapshot.armorClass.status, 'resolved');
    assert.equal(snapshot.initialInventory.status, 'resolved');
    assert.equal(snapshot.speciesMechanics.status, 'resolved');
    assert.deepEqual(snapshot, derive(build, runtime));
  }
});

test('Dwarf and Orc resources, durability, recovery and spent states use canonical values', () => {
  const dwarf = assembleCombination(environment, 'class:fighter', 'species:dwarf', 'background:soldier');
  const dwarfSnapshot = derive(dwarf.build, dwarf.runtime);
  const halfling = assembleCombination(environment, 'class:fighter', 'species:halfling', 'background:soldier');
  assert.equal(dwarfSnapshot.hpMaximum.value, derive(halfling.build, halfling.runtime).hpMaximum.value + 1);
  assert.equal(dwarfSnapshot.speciesMechanics.value.resistance, 'poison');
  assert.equal(dwarfSnapshot.featureResources.value.find((entry) => entry.id === 'stonecunning').maximum, 2);
  const spent = { ...dwarf.runtime, resources: dwarf.runtime.resources.map((entry) => entry.id === 'stonecunning' ? { ...entry, current: 0 } : entry) };
  assert.equal(derive(dwarf.build, spent).validation.valid, true);
  assert.equal(derive(dwarf.build, { ...spent, resources: spent.resources.filter((entry) => entry.id !== 'stonecunning') }).validation.valid, false);
  const orc = assembleCombination(environment, 'class:fighter', 'species:orc', 'background:soldier');
  const rush = derive(orc.build, orc.runtime).featureResources.value.find((entry) => entry.id === 'adrenaline-rush');
  assert.equal(rush.maximum, 2);
  assert.equal(rush.shortRestRestore, 2);
  assert.equal(derive(orc.build, { ...orc.runtime, resources: orc.runtime.resources.map((entry) => entry.id === 'adrenaline-rush' ? { ...entry, maximum: 3, current: 3 } : entry) }).validation.valid, false);
  assert.equal(derive(orc.build, { ...orc.runtime, resources: orc.runtime.resources.map((entry) => entry.id === 'adrenaline-rush' ? { ...entry, recovery: 'long-rest' } : entry) }).validation.valid, false);
});

test('Elf, Gnome and Tiefling validate lineage spells and keep them separate from class spells', () => {
  const cases = [
    ['elf', 'species:elf:lineage', ['option:elf-drow', 'option:elf-high', 'option:elf-wood'], ['dancing-lights', 'prestidigitation', 'druidcraft']],
    ['gnome', 'species:gnome:lineage', ['option:gnome-rock'], ['mending']],
    ['tiefling', 'species:tiefling:legacy', ['option:tiefling-abyssal', 'option:tiefling-chthonic', 'option:tiefling-infernal'], ['poison-spray', 'chill-touch', 'fire-bolt']],
  ];
  for (const [slug, requirement, options, expectedSpells] of cases) {
    const fixture = assembleCombination(environment, 'class:wizard', `species:${slug}`, 'background:soldier');
    for (let index = 0; index < options.length; index += 1) {
      const build = builder.setChoice(fixture.build, requirement, [options[index]]);
      const runtime = builder.reconcileRuntime(build, fixture.runtime, catalog);
      const snapshot = derive(build, runtime);
      assert.equal(snapshot.validation.valid, true, `${slug}/${options[index]}: ${JSON.stringify(snapshot.validation.issues)}`);
      assert.ok(snapshot.speciesSpells.value.some((grant) => grant.spell.id === `spell:${expectedSpells[index]}`));
      if (slug === 'elf' && options[index] === 'option:elf-drow') assert.equal(snapshot.speciesMechanics.value.darkvisionFeet, 120);
      if (slug === 'tiefling') assert.ok(snapshot.speciesMechanics.value.resistance);
      assert.equal(snapshot.spellcasting.value.mode, 'slots');
      assert.equal(snapshot.speciesSpells.value.every((grant) => grant.spell.source.sourceId === 'srd-5-2-1'), true);
    }
    const missing = { ...fixture.build, choices: fixture.build.choices.filter((entry) => entry.requirementId !== requirement) };
    assert.equal(derive(missing, fixture.runtime).validation.valid, false);
    const invalid = builder.setChoice(fixture.build, requirement, ['option:invented']);
    assert.equal(derive(invalid, fixture.runtime).validation.valid, false);
  }
  const forest = assembleCombination(environment, 'class:fighter', 'species:gnome', 'background:soldier');
  const forestBuild = builder.setChoice(forest.build, 'species:gnome:lineage', ['option:gnome-forest']);
  const forestRuntime = builder.reconcileRuntime(forestBuild, forest.runtime, catalog);
  const forestSnapshot = derive(forestBuild, forestRuntime);
  assert.equal(forestSnapshot.validation.valid, true);
  assert.ok(forestSnapshot.speciesSpells.value.some((entry) => entry.spell.id === 'spell:speak-with-animals' && entry.kind === 'always-prepared' && entry.canUseSpellSlots));
  assert.equal(forestSnapshot.featureResources.value.find((entry) => entry.id === 'forest-gnome-speak-with-animals').maximum, 2);
});

test('Dragonborn and Goliath ancestry choices yield exact resources and derived effects', () => {
  const dragon = assembleCombination(environment, 'class:fighter', 'species:dragonborn', 'background:soldier');
  for (const [ancestry, type] of [['red', 'Вогонь'], ['black', 'Кислота'], ['blue', 'Блискавка']]) {
    const build = builder.setChoice(dragon.build, 'species:dragonborn:ancestry', [`option:dragon-${ancestry}`]);
    const runtime = builder.reconcileRuntime(build, dragon.runtime, catalog);
    const snapshot = derive(build, runtime);
    assert.equal(snapshot.validation.valid, true);
    assert.equal(snapshot.speciesMechanics.value.breathDamageType, type);
    assert.equal(snapshot.speciesMechanics.value.breathSaveDc, 10 + snapshot.abilityModifiers.value.con);
    assert.equal(snapshot.featureResources.value.find((entry) => entry.id === 'breath-weapon').maximum, 2);
  }
  const goliath = assembleCombination(environment, 'class:fighter', 'species:goliath', 'background:soldier');
  for (const ancestry of ['cloud', 'fire', 'frost', 'hill', 'stone', 'storm']) {
    const build = builder.setChoice(goliath.build, 'species:goliath:ancestry', [`option:giant-${ancestry}`]);
    const snapshot = derive(build, goliath.runtime);
    assert.equal(snapshot.validation.valid, true, ancestry);
    assert.equal(snapshot.speedFeet.value, 35);
    assert.equal(snapshot.featureResources.value.find((entry) => entry.id === 'giant-ancestry').maximum, 2);
    assert.ok(snapshot.speciesTraits.value.length > catalog.species['species:goliath'].traitIds.length);
  }
});

test('species changes remove dependent decisions and preserve independent class/background decisions', () => {
  const elf = assembleCombination(environment, 'class:fighter', 'species:elf', 'background:soldier');
  const changed = builder.setMartialSpecies(elf.build, 'species:orc');
  assert.equal(changed.choices.some((entry) => entry.requirementId.startsWith('species:elf:')), false);
  assert.equal(changed.choices.some((entry) => entry.requirementId === 'class:fighter:fighting-style'), true);
  const runtime = builder.reconcileRuntime(changed, elf.runtime, catalog);
  assert.equal(runtime.resources.some((entry) => entry.id === 'adrenaline-rush'), true);
  assert.equal(runtime.resources.some((entry) => entry.id === 'stonecunning'), false);
  assert.equal(derive(changed, runtime).validation.valid, true);
  const data = new Map();
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  builder.writeBuilderDraft(storage, { build: changed, runtime, step: 6, updatedAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(builder.readBuilderDraft(storage, catalog).status, 'restored');
});

test('Aasimar stays outside the verified SRD character adapter', () => {
  assert.equal(catalog.species['species:aasimar'], undefined);
  const fixture = assembleCombination(environment, 'class:fighter', 'species:halfling', 'background:soldier');
  const build = builder.setMartialSpecies(fixture.build, 'species:aasimar');
  assert.equal(derive(build, builder.reconcileRuntime(build, fixture.runtime, catalog)).validation.valid, false);
});
