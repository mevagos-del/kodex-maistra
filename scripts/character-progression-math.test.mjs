import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());
const { progressionAbilities, progressionHp, progressionSkills, progressionSaves } = await server.ssrLoadModule('/src/features/characters/progressionMath.ts');

test('shared level-four ASI and Constitution HP reconciliation match the verified 1–5 arithmetic', () => {
  const firstScores = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  const firstModifiers = { str: 2, dex: 2, con: 1, int: 1, wis: 0, cha: -1 };
  const build = { levels: [
    {}, { hp: { amount: 6 } }, { hp: { amount: 6 } },
    { hp: { amount: 6 }, abilityIncreases: [{ ability: 'con', amount: 2 }] }, { hp: { amount: 6 } },
  ] };
  const abilities = progressionAbilities(build, firstScores, firstModifiers);
  assert.equal(abilities.withinCap, true);
  assert.equal(abilities.scores.con, 15);
  assert.equal(abilities.delta('con'), 1);
  assert.equal(progressionHp(build, 11, 1, abilities.modifiers.con), 44);
  assert.equal(progressionHp({ levels: build.levels.slice(0, 4) }, 11, 1, abilities.modifiers.con), 36);
  assert.equal(progressionAbilities({ levels: [{}, {}, {}, { abilityIncreases: [{ ability: 'str', amount: 2 }] }] }, { ...firstScores, str: 20 }, firstModifiers).withinCap, false);
});

test('shared proficiency projection preserves trained skills and saves at PB +3', () => {
  const delta = (ability) => ability === 'dex' ? 1 : 0;
  const skills = progressionSkills({ 'skill:acrobatics': 4, 'skill:arcana': 1 }, ['skill:acrobatics'], 3, delta);
  assert.deepEqual(skills, { 'skill:acrobatics': 6, 'skill:arcana': 1 });
  const saves = progressionSaves({ str: 2, dex: 2, con: 1, int: 1, wis: 0, cha: -1 }, ['str', 'con'], 3, delta);
  assert.deepEqual(saves, { str: 3, dex: 3, con: 2, int: 1, wis: 0, cha: -1 });
});
