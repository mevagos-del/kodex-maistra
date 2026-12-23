import { ABILITIES, type AbilityId, type AbilityScores, type CharacterBuild, type ContentId } from './domain';
import { SKILL_ABILITY } from './levelOne';
import { abilityModifier } from './rules';

export function progressionAbilities(build: CharacterBuild, firstScores: AbilityScores, firstModifiers: AbilityScores) {
  const scores: AbilityScores = { ...firstScores };
  for (const increase of build.levels[3]?.abilityIncreases ?? []) {
    if (ABILITIES.includes(increase.ability) && Number.isInteger(increase.amount)) scores[increase.ability] += increase.amount;
  }
  const withinCap = ABILITIES.every((ability) => Number.isInteger(scores[ability]) && scores[ability] <= 20);
  const modifiers = Object.fromEntries(ABILITIES.map((ability) => [ability, abilityModifier(scores[ability])])) as AbilityScores;
  const delta = (ability: AbilityId) => modifiers[ability] - firstModifiers[ability];
  return { scores, modifiers, delta, withinCap };
}

export function progressionHp(build: CharacterBuild, firstMaximum: number, firstConModifier: number, currentConModifier: number): number {
  let maximum = firstMaximum + (build.species?.id === 'species:dwarf' ? build.levels.length - 1 : 0);
  for (let index = 1; index < build.levels.length; index++) {
    const hp = build.levels[index].hp;
    if (hp) maximum += Math.max(1, hp.amount + (index >= 4 ? currentConModifier : firstConModifier));
    if (index === 3) maximum += 4 * (currentConModifier - firstConModifier);
  }
  return maximum;
}

export function progressionSkills(base: Readonly<Record<string, number>>, trained: readonly ContentId[], proficiency: number,
  delta: (ability: AbilityId) => number): Record<string, number> {
  return Object.fromEntries(Object.entries(base).map(([id, value]) => [id,
    value + (SKILL_ABILITY[id] ? delta(SKILL_ABILITY[id]) : 0) + (trained.includes(id as ContentId) ? proficiency - 2 : 0)]));
}

export function progressionSaves(base: Readonly<Record<AbilityId, number>>, trained: readonly AbilityId[], proficiency: number,
  delta: (ability: AbilityId) => number): Record<AbilityId, number> {
  return Object.fromEntries(ABILITIES.map((ability) => [ability,
    base[ability] + delta(ability) + (trained.includes(ability) ? proficiency - 2 : 0)])) as Record<AbilityId, number>;
}
