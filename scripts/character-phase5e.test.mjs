import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const species = ['halfling', 'human', 'dwarf', 'orc', 'elf', 'gnome', 'tiefling', 'dragonborn', 'goliath'];

test('Rogue and Criminal resolve Thieves Tools once for every SRD species', async () => {
  const environment = await coverageEnvironment();
  for (const slug of species) {
    const { build, runtime, gaps } = assembleCombination(environment, 'class:rogue', `species:${slug}`, 'background:criminal');
    const snapshot = environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, runtime);
    assert.deepEqual(gaps, []);
    assert.equal(snapshot.validation.valid, true, `${slug}: ${JSON.stringify(snapshot.validation.issues)}`);
    assert.equal(snapshot.baseProficiencies.status, 'resolved');
    assert.equal(snapshot.proficiencyGrants.status, 'resolved');
    assert.equal(snapshot.baseProficiencies.value.tools.filter((id) => id === 'tool:thieves-tools').length, 1);
    const thievesTools = snapshot.proficiencyGrants.value.find((grant) => grant.id === 'tool:thieves-tools');
    assert.deepEqual(thievesTools.sources.map((source) => source.id), ['class:rogue', 'background:criminal']);
    assert.ok(thievesTools.sources.every((source) => source.source.sourceId === 'srd-5-2-1'));
    assert.equal(build.choices.some((choice) => choice.requirementId.includes('replacement')), false);
    for (let step = 0; step < 7; step += 1) {
      assert.equal(environment.builder.readyForStep({ build, runtime, step }, step, environment.catalog), true, `${slug}: step ${step + 1}`);
    }
  }
});

test('duplicate skill sources do not stack proficiency or Expertise', async () => {
  const environment = await coverageEnvironment();
  const fixture = assembleCombination(environment, 'class:rogue', 'species:human', 'background:criminal');
  let build = environment.builder.setChoice(fixture.build, 'species:human:skill', ['skill:stealth']);
  const classSkills = build.choices.find((choice) => choice.requirementId === 'class:rogue:skills').selectedIds;
  build = environment.builder.setChoice(build, 'class:rogue:skills', ['skill:stealth', ...classSkills.slice(1)]);
  build = environment.builder.setChoice(build, 'class:rogue:expertise', ['skill:stealth', classSkills[1]]);
  const runtime = environment.builder.reconcileRuntime(build, fixture.runtime, environment.catalog);
  const snapshot = environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, runtime);
  assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
  assert.deepEqual(snapshot.proficiencyGrants.value.find((grant) => grant.id === 'skill:stealth').sources.map((source) => source.id),
    ['background:criminal', 'class:rogue', 'species:human']);
  assert.equal(snapshot.baseProficiencies.value.skills.filter((id) => id === 'skill:stealth').length, 1);
  const dexModifier = Math.floor((snapshot.abilities.value.dex - 10) / 2);
  assert.equal(snapshot.skills.value['skill:stealth'], dexModifier + 4);
  assert.equal(environment.levelOne.deriveLevelOneCharacter(environment.builder.setChoice(build, 'class:rogue:skills', ['skill:stealth', 'skill:stealth']), environment.catalog, runtime).validation.valid, false);
  assert.equal(environment.levelOne.deriveLevelOneCharacter({ ...build, background: { ...build.background, toolIds: [] } }, environment.catalog, runtime).validation.valid, false);
  assert.equal(environment.levelOne.deriveLevelOneCharacter(environment.builder.setChoice(build, 'class:rogue:expertise', ['skill:stealth', 'skill:stealth']), environment.catalog, runtime).validation.valid, false);
});

test('Rogue Criminal draft retains canonical resources and valid choices after restoration', async () => {
  const environment = await coverageEnvironment();
  const fixture = assembleCombination(environment, 'class:rogue', 'species:human', 'background:criminal');
  const runtime = { ...fixture.runtime, resources: fixture.runtime.resources.map((entry) => ({ ...entry, current: 0 })) };
  const draft = { build: fixture.build, runtime, step: 6, updatedAt: new Date().toISOString() };
  let json = '';
  environment.builder.writeBuilderDraft({ setItem: (_, value) => { json = value; } }, draft);
  const restored = environment.builder.readBuilderDraft({ getItem: () => json }, environment.catalog);
  assert.equal(restored.status, 'restored');
  assert.equal(environment.levelOne.deriveLevelOneCharacter(restored.draft.build, environment.catalog, restored.draft.runtime).validation.valid, true);
  assert.deepEqual(restored.draft.runtime.resources, runtime.resources);
  assert.equal(environment.builder.readBuilderDraft({ getItem: () => '{broken' }, environment.catalog).status, 'invalid');
});
