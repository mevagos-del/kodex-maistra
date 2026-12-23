import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const environment = await coverageEnvironment();
const { catalog, builder, levelOne } = environment;
const derive = (build, runtime) => levelOne.deriveLevelOneCharacter(build, catalog, runtime);
const codes = (snapshot) => snapshot.validation.issues.map((entry) => entry.code);

test('Acolyte and Sage grant verified Magic Initiate spells and a separate free-use resource', () => {
  for (const backgroundId of ['background:acolyte', 'background:sage']) {
    const { build, runtime } = assembleCombination(environment, 'class:fighter', 'species:halfling', backgroundId);
    const snapshot = derive(build, runtime);
    assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
    assert.equal(snapshot.featSpellcasting.value.length, 1);
    assert.equal(snapshot.featSpellcasting.value[0].list, backgroundId === 'background:sage' ? 'wizard' : 'cleric');
    assert.equal(snapshot.featSpellcasting.value[0].cantripIds.length, 2);
    assert.equal(snapshot.featSpellcasting.value[0].canUseSpellSlots, true);
    assert.equal(snapshot.featureResources.value.find((resource) => resource.id === 'magic-initiate:background').maximum, 1);
    assert.equal(builder.readyForStep({ build, runtime, step: 5 }, 5, catalog), true);
    assert.equal(derive({ ...build, background: { ...build.background, originFeatSpellIds: [] } }, runtime).validation.valid, false);
    assert.equal(derive({ ...build, background: { ...build.background, originFeatSpellIds: [build.background.originFeatSpellIds[0], build.background.originFeatSpellIds[0], build.background.originFeatSpellIds[2]] } }, runtime).validation.valid, false);
    assert.equal(derive(build, { ...runtime, resources: runtime.resources.filter((resource) => resource.id !== 'magic-initiate:background') }).validation.valid, false);
  }
});

test('Human Magic Initiate permits a distinct repeated list and rejects duplicate or ineligible spells', () => {
  const { build: base } = assembleCombination(environment, 'class:fighter', 'species:human', 'background:acolyte');
  let build = builder.setChoice(base, 'species:human:feat', ['feat:magic-initiate']);
  build = builder.setChoice(build, 'species:human:magic-initiate:list', ['option:spell-list-druid']);
  build = builder.setChoice(build, 'species:human:magic-initiate:ability', ['option:ability-wis']);
  const druid = Object.values(catalog.spells).filter((spell) => spell.classes.includes('druid'));
  const cantrips = druid.filter((spell) => spell.level === 0).slice(0, 2).map((spell) => spell.id);
  const first = druid.find((spell) => spell.level === 1).id;
  build = builder.setChoice(build, 'species:human:magic-initiate:cantrips', cantrips);
  build = builder.setChoice(build, 'species:human:magic-initiate:spell', [first]);
  const runtime = builder.reconcileRuntime(build, builder.newBuilderDraft('runtime').runtime, catalog);
  assert.equal(derive(build, runtime).validation.valid, true, JSON.stringify(derive(build, runtime).validation.issues));
  assert.equal(derive(build, runtime).featSpellcasting.value.length, 2);
  assert.equal(derive(build, runtime).featureResources.value.filter((entry) => entry.id.startsWith('magic-initiate:')).length, 2);
  const repeated = builder.setChoice(build, 'species:human:magic-initiate:list', ['option:spell-list-cleric']);
  assert.equal(derive(repeated, runtime).validation.valid, false);
  assert.ok(codes(derive(repeated, runtime)).includes('duplicate-magic-initiate-list'));
  const duplicate = builder.setChoice(build, 'species:human:magic-initiate:cantrips', [cantrips[0], cantrips[0]]);
  assert.equal(derive(duplicate, runtime).validation.valid, false);
  const ineligible = builder.setChoice(build, 'species:human:magic-initiate:spell', ['spell:fireball']);
  assert.ok(codes(derive(ineligible, runtime)).includes('invalid-magic-initiate-spells'));
});

test('Human Skilled grants three distinct choices without stacking existing proficiencies', () => {
  const { build: base } = assembleCombination(environment, 'class:fighter', 'species:human', 'background:soldier');
  let build = builder.setChoice(base, 'species:human:feat', ['feat:skilled']);
  build = builder.setChoice(build, 'species:human:skilled', ['skill:arcana', 'skill:history', 'tool:calligraphers-supplies']);
  const runtime = builder.reconcileRuntime(build, builder.newBuilderDraft('runtime').runtime, catalog);
  const snapshot = derive(build, runtime);
  assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
  assert.ok(snapshot.baseProficiencies.value.skills.includes('skill:arcana'));
  assert.ok(snapshot.baseProficiencies.value.tools.includes('tool:calligraphers-supplies'));
  assert.equal(snapshot.skills.value['skill:arcana'], snapshot.abilityModifiers.value.int + 2);
  assert.equal(derive(builder.setChoice(build, 'species:human:skilled', ['skill:arcana']), runtime).validation.valid, false);
  assert.equal(derive(builder.setChoice(build, 'species:human:skilled', ['skill:arcana', 'skill:arcana', 'tool:calligraphers-supplies']), runtime).validation.valid, false);
  const repeated = derive(builder.setChoice(build, 'species:human:skilled', ['skill:athletics', 'skill:history', 'tool:calligraphers-supplies']), runtime);
  assert.equal(repeated.validation.valid, true, JSON.stringify(repeated.validation.issues));
  assert.equal(repeated.baseProficiencies.value.skills.filter((id) => id === 'skill:athletics').length, 1);
  assert.equal(repeated.skills.value['skill:athletics'], repeated.abilityModifiers.value.str + 2);
  assert.deepEqual(repeated.proficiencyGrants.value.find((grant) => grant.id === 'skill:athletics').sources.map((source) => source.id), ['background:soldier', 'feat:skilled']);
  assert.equal(derive(builder.setChoice(build, 'species:human:skilled', ['skill:invented', 'skill:history', 'tool:calligraphers-supplies']), runtime).validation.valid, false);
});

test('Fighter styles preserve base attack damage and expose contextual rules only on eligible weapons', () => {
  const { build: base } = assembleCombination(environment, 'class:fighter', 'species:halfling', 'background:soldier');
  for (const style of ['feat:archery', 'feat:defense', 'feat:great-weapon-fighting', 'feat:two-weapon-fighting']) {
    let build = builder.setChoice(base, 'class:fighter:fighting-style', [style]);
    build = { ...build, startingEquipmentChoiceIds: [style === 'feat:great-weapon-fighting' ? 'class:fighter:a' : 'class:fighter:b'] };
    const fresh = builder.reconcileRuntime(build, builder.newBuilderDraft('runtime').runtime, catalog);
    const runtime = { ...fresh, inventory: fresh.inventory.map((entry) => ({ ...entry, equipped: Boolean(entry.item && ['item:greatsword', 'item:scimitar', 'item:shortsword', 'item:longbow'].includes(entry.item.id)) })) };
    const snapshot = derive(build, runtime);
    assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
    const attacks = snapshot.weaponAttacks.value;
    if (style === 'feat:great-weapon-fighting') assert.ok(attacks.find((attack) => attack.itemId === 'item:greatsword')?.conditionalDamageRule?.includes('стає 3'));
    if (style === 'feat:two-weapon-fighting') {
      assert.ok(attacks.find((attack) => attack.itemId === 'item:scimitar')?.conditionalDamageRule?.includes('додаткової атаки'));
      assert.equal(attacks.find((attack) => attack.itemId === 'item:longbow')?.conditionalDamageRule, undefined);
    }
    if (style === 'feat:archery') assert.ok(attacks.find((attack) => attack.itemId === 'item:longbow').attackModifier > attacks.find((attack) => attack.itemId === 'item:scimitar').attackModifier);
  }
});

test('Warlock invocations grant only canonical at-will spells and leave Pact Magic intact', () => {
  const { build: base, runtime } = assembleCombination(environment, 'class:warlock', 'species:halfling', 'background:soldier');
  for (const [id, spell] of [['option:warlock-armor-of-shadows', 'spell:mage-armor'], ['option:warlock-eldritch-mind', null], ['option:warlock-pact-of-the-blade', null], ['option:warlock-pact-of-the-chain', 'spell:find-familiar']]) {
    const build = builder.setChoice(base, 'class:warlock:invocation', [id]);
    const snapshot = derive(build, runtime);
    assert.equal(snapshot.validation.valid, true, JSON.stringify(snapshot.validation.issues));
    assert.equal(snapshot.invocationSpells.value[0]?.spell.id ?? null, spell);
    assert.equal(snapshot.spellcasting.value.mode, 'pact');
  }
  const unavailable = builder.setChoice(base, 'class:warlock:invocation', ['option:warlock-pact-of-the-tome']);
  assert.equal(derive(unavailable, builder.reconcileRuntime(unavailable, builder.newBuilderDraft('runtime').runtime, catalog)).validation.valid, false);
});

test('Magic Initiate spent use survives draft restoration; changing Human feat clears dependent choices', () => {
  const { build, runtime } = assembleCombination(environment, 'class:fighter', 'species:human', 'background:acolyte');
  const spent = { ...runtime, resources: runtime.resources.map((entry) => entry.id === 'magic-initiate:background' ? { ...entry, current: 0 } : entry) };
  assert.equal(derive(build, spent).validation.valid, true);
  const draft = { build, runtime: spent, step: 6, updatedAt: '2026-01-01T00:00:00.000Z' };
  const data = new Map();
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  builder.writeBuilderDraft(storage, draft);
  const restored = builder.readBuilderDraft(storage, catalog);
  assert.equal(restored.status, 'restored');
  assert.equal(restored.draft.runtime.resources.find((entry) => entry.id === 'magic-initiate:background').current, 0);
  const changed = builder.setChoice(build, 'species:human:feat', ['feat:skilled']);
  assert.equal(changed.choices.some((entry) => entry.requirementId.startsWith('species:human:magic-initiate:')), false);
  assert.equal(builder.reconcileRuntime(changed, spent, catalog).resources.some((entry) => entry.id === 'magic-initiate:human'), false);
});
