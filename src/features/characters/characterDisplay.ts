import { officialClasses } from '@/data/rules/classes';
import { officialRaces } from '@/data/rules/races';
import { officialItems } from '@/data/rules/items';
import type { AbilityId, CharacterBuild, RuleResult } from './domain';
import { SRD_BACKGROUNDS } from './backgrounds';

export const ABILITY_NAMES: Record<AbilityId, string> = { str: 'Сила', dex: 'Спритність', con: 'Статура', int: 'Інтелект', wis: 'Мудрість', cha: 'Харизма' };
export const SKILL_NAMES: Record<string, string> = {
  acrobatics: 'Акробатика', 'animal-handling': 'Догляд за тваринами', arcana: 'Арканознавство', athletics: 'Атлетика', deception: 'Обман', history: 'Історія', insight: 'Проникливість', intimidation: 'Залякування', investigation: 'Розслідування', medicine: 'Медицина', nature: 'Природа', perception: 'Сприйняття', performance: 'Виступ', persuasion: 'Переконання', religion: 'Релігія', 'sleight-of-hand': 'Спритність рук', stealth: 'Скритність', survival: 'Виживання',
};
const itemNames = new Map(officialItems.map((entry) => [`item:${entry.slug}`, entry.nameUk]));
const armorNames: Record<string, string> = { light: 'Легкі', medium: 'Середні', heavy: 'Важкі', shield: 'Щити' };
const weaponNames: Record<string, string> = { simple: 'Проста', martial: 'Військова' };
const instrumentNames: Record<string, string> = { bagpipes: 'Волинка', drum: 'Барабан', dulcimer: 'Цимбали', flute: 'Флейта', horn: 'Ріг', lute: 'Лютня', lyre: 'Ліра', 'pan-flute': 'Флейта Пана', shawm: 'Шалмей', viol: 'Віола' };
const gamingSetNames: Record<string, string> = { dice: 'Кості', dragonchess: 'Драконові шахи', 'playing-cards': 'Гральні карти', 'three-dragon-ante': 'Три дракони' };

export function characterIdentity(build: CharacterBuild) {
  return {
    className: [...new Set(build.levels.map((level) => level.class.id))].map((id) => officialClasses.find((entry) => `class:${entry.slug}` === id)?.nameUk ?? id).join(' / '),
    speciesName: officialRaces.find((entry) => `species:${entry.slug}` === build.species?.id)?.nameUk ?? 'Невідомий вид',
    backgroundName: SRD_BACKGROUNDS.find((entry) => entry.id === build.background?.background.id)?.nameUk ?? 'Невідома передісторія',
  };
}

export function sheetValue(result: RuleResult<number> | undefined, suffix = ''): string {
  return result?.status === 'resolved' ? `${result.value}${suffix}` : 'Не визначено';
}

export function signed(value: number): string { return value >= 0 ? `+${value}` : String(value); }
export function itemName(id: string): string { return id === 'feature:monk-martial-arts' ? 'Беззбройний удар' : itemNames.get(id) ?? id; }
export function armorName(id: string): string { return armorNames[id] ?? id; }
export function weaponTrainingName(id: string): string { return weaponNames[id] ?? id; }
export function toolName(id: string): string {
  if (id.startsWith('tool:musical-instrument-')) return instrumentNames[id.slice('tool:musical-instrument-'.length)] ?? id;
  if (id.startsWith('tool:gaming-set-')) return gamingSetNames[id.slice('tool:gaming-set-'.length)] ?? id;
  return itemNames.get(`item:${id.slice(5)}`) ?? id;
}
