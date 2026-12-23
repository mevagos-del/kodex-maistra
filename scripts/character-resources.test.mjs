import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const environment = await coverageEnvironment();
const source = await readFile(new URL('../src/features/characters/characterResources.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { setResourceRemaining, previewRest, applyRest } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

function character(classId = 'class:fighter') {
  const { build, runtime } = assembleCombination(environment, classId, 'species:halfling', 'background:soldier');
  const snapshot = environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, runtime);
  assert.equal(snapshot.validation.valid, true);
  return { runtime, snapshot };
}

test('verified resource can be spent/restored only within canonical bounds', () => {
  const { runtime, snapshot } = character();
  const id = 'second-wind';
  const state = runtime.resources.find((entry) => entry.id === id);
  assert.equal(state.maximum, 2);
  const spent = setResourceRemaining(runtime, snapshot, id, 0);
  assert.equal(spent.resources.find((entry) => entry.id === id).current, 0);
  assert.equal(runtime.resources.find((entry) => entry.id === id).current, 2);
  assert.equal(setResourceRemaining(spent, snapshot, id, 1).resources.find((entry) => entry.id === id).current, 1);
  for (const value of [-1, 3, 1.5]) assert.throws(() => setResourceRemaining(runtime, snapshot, id, value));
  assert.throws(() => setResourceRemaining(runtime, snapshot, 'invented', 1));
});

test('short rest restores only defined amount and long rest restores remaining uses, never HP', () => {
  const { runtime, snapshot } = character();
  const spent = { ...setResourceRemaining(runtime, snapshot, 'second-wind', 0), currentHp: 5 };
  const short = previewRest(spent, snapshot, 'short');
  assert.deepEqual(short.resources, [{ id: 'second-wind', before: 0, after: 1 }]);
  const afterShort = applyRest(spent, snapshot, 'short');
  assert.equal(afterShort.currentHp, 5);
  assert.equal(afterShort.resources.find((entry) => entry.id === 'second-wind').current, 1);
  const afterLong = applyRest(afterShort, snapshot, 'long');
  assert.equal(afterLong.resources.find((entry) => entry.id === 'second-wind').current, 2);
  assert.throws(() => applyRest(afterLong, snapshot, 'long'), /Немає/);
});

test('resources without explicit short-rest recovery remain spent', () => {
  const { runtime, snapshot } = character('class:barbarian');
  const spent = setResourceRemaining(runtime, snapshot, 'rage', 0);
  assert.equal(previewRest(spent, snapshot, 'short').resources[0].after, 1);
  assert.equal(previewRest(spent, snapshot, 'long').resources[0].after, 2);
});

test('long rest honors the explicit after-long-rest grant and leaves HP unchanged', () => {
  const { runtime, snapshot } = character();
  const human = { ...snapshot, featureResources: { ...snapshot.featureResources, value: [...snapshot.featureResources.value, { id: 'heroic-inspiration', maximum: 1, source: { id: 'species:human' }, timing: 'after-long-rest' }] } };
  const state = { ...runtime, currentHp: 3, resources: [...runtime.resources, { id: 'heroic-inspiration', current: 0, maximum: 1, recovery: 'long-rest' }] };
  assert.equal(previewRest(state, human, 'short').resources.length, 0);
  const recovered = applyRest(state, human, 'long');
  assert.equal(recovered.resources.find((entry) => entry.id === 'heroic-inspiration').current, 1);
  assert.equal(recovered.currentHp, 3);
});

test('only verified slot recovery is applied during rests', () => {
  const { runtime, snapshot } = character('class:warlock');
  const spent = { ...runtime, spentSpellSlots: { '1': 1 } };
  assert.equal(previewRest(spent, snapshot, 'short').slotsRestored, 1);
  assert.equal(applyRest(spent, snapshot, 'short').spentSpellSlots['1'], 0);
  assert.equal(spent.spentSpellSlots['1'], 1);
});
