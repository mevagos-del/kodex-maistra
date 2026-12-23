import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assembleCombination, classifyCoverage, coverageEnvironment, generateCoverage } from './character-coverage.mjs';

test('all 432 exposed level-one triples have reproducible constructed fixtures', async () => {
  const environment = await coverageEnvironment();
  const first = await generateCoverage(environment);
  const second = await generateCoverage(environment);
  assert.deepEqual(first, second);
  const evidence = JSON.parse(await readFile(new URL('../docs/character-coverage/level-one-matrix.json', import.meta.url), 'utf8'));
  assert.deepEqual(evidence, first);
  assert.equal(first.rows.length, 432);
  assert.equal(new Set(first.rows.map((row) => `${row.classId}/${row.speciesId}/${row.backgroundId}`)).size, 432);
  assert.deepEqual(first.counts, { valid: 432, missing: 0, unsupported: 0, violation: 0 });
  assert.deepEqual(first.excludedFromBuilder, []);
  assert.equal(first.variants.length, 35);
  assert.ok(first.variants.every((variant) => variant.status === 'valid'), JSON.stringify(first.variants.filter((variant) => variant.status !== 'valid')));
  assert.equal(new Set(first.rows.map((row) => row.classId)).size, 12);
  for (const row of first.rows) {
    assert.equal(row.provenance, 'srd-5-2-1');
    assert.deepEqual(row.constructionGaps, []);
    assert.deepEqual(row.issues, []);
    const { build, runtime } = assembleCombination(environment, row.classId, row.speciesId, row.backgroundId);
    const snapshot = environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, runtime);
    assert.equal(snapshot.validation.valid, true, JSON.stringify(row));
    assert.equal(snapshot.initialInventory.status, 'resolved');
    assert.equal(snapshot.armorClass.status, 'resolved');
    assert.equal(snapshot.featureResources.status, 'resolved');
    for (let step = 0; step < 7; step += 1) {
      assert.equal(environment.builder.readyForStep({ build, runtime, step }, step, environment.catalog), true, `${row.classId}/${row.speciesId}/${row.backgroundId}: step ${step + 1}`);
    }
    assert.deepEqual(snapshot, environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, runtime));
    assert.deepEqual(JSON.parse(JSON.stringify({ build, runtime })), { build, runtime });
    const noSkills = { ...build, choices: build.choices.filter((choice) => choice.requirementId !== `${row.classId}:skills`) };
    assert.equal(environment.levelOne.deriveLevelOneCharacter(noSkills, environment.catalog, runtime).validation.valid, false);
    if (runtime.resources.length) assert.equal(environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, { ...runtime, resources: [] }).validation.valid, false);
  }
});

test('coverage harness distinguishes missing construction from unsupported and violations', async () => {
  assert.equal(classifyCoverage(['spell-selection'], [{ kind: 'unsupported' }], false), 'missing');
  assert.equal(classifyCoverage([], [{ kind: 'unsupported' }], false), 'unsupported');
  assert.equal(classifyCoverage([], [{ kind: 'violation' }], false), 'violation');
  assert.equal(classifyCoverage([], [{ kind: 'missing' }], false), 'missing');
  assert.equal(classifyCoverage([], [], true), 'valid');
  const environment = await coverageEnvironment();
  const row = assembleCombination(environment, 'class:fighter', 'species:human', 'background:soldier');
  assert.deepEqual(row.gaps, []);
  assert.equal(environment.levelOne.deriveLevelOneCharacter(row.build, environment.catalog, row.runtime).validation.valid, true);
  assert.equal(environment.levelOne.deriveLevelOneCharacter({ ...row.build, startingEquipmentChoiceIds: [] }, environment.catalog, row.runtime).validation.valid, false);
  assert.equal(environment.levelOne.deriveLevelOneCharacter(row.build, environment.catalog, { ...row.runtime, resources: [{ id: 'invented', maximum: 1, current: 1, recovery: 'long-rest' }] }).validation.issues.some((issue) => issue.code === 'resource-mismatch'), true);
});
