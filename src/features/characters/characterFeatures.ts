import { officialSpells } from '@/data/rules/spells';
import { officialClasses } from '@/data/rules/classes';
import { officialRaces } from '@/data/rules/races';
import { officialFeats } from '@/data/rules/feats';
import type { CharacterBuild, CharacterRuntimeState, CharacterSnapshot } from './domain';
import { SRD_BACKGROUNDS } from './backgrounds';
import { SKILL_NAMES, toolName } from './characterDisplay';
import { METAMAGIC, DRUID_FORMS, DRUID_LANDS, HUNTER_PREY, WARLOCK_PROGRESSION_INVOCATIONS } from './references';

export type FeatureGroup = 'class' | 'species' | 'background' | 'feats';
export type FeatureView = { id: string; group: FeatureGroup; title: string; original?: string; description: string; source: string; resourceId?: string };

export function characterFeatures(build: CharacterBuild, snapshot: CharacterSnapshot, runtime?: CharacterRuntimeState): FeatureView[] {
  const result: FeatureView[] = [];
  const resourceByFeature = new Map(snapshot.featureResources?.status === 'resolved' ? snapshot.featureResources.value.map((entry) => [entry.source.id, entry.id]) : []);
  if (snapshot.classFeatures?.status === 'resolved') for (const ref of snapshot.classFeatures.value) {
    const classEntry = officialClasses.flatMap((item) => item.features).find((feature) => `feature:${feature.id}` === ref.id);
    const subclassEntry = officialClasses.flatMap((item) => item.subclasses.flatMap((subclass) => subclass.features)).find((feature) => `feature:${feature.id}` === ref.id);
    const entry = classEntry ?? subclassEntry;
    const prey = subclassEntry?.nameOriginal === 'Hunter’s Prey'
      ? HUNTER_PREY.find(option => option.id === (runtime?.restChoices?.prey ?? build.levels[2]?.choices.find(c => c.requirementId === 'class:ranger:prey')?.selectedIds[0])) : undefined;
    const die = entry?.nameOriginal === 'Bardic Inspiration' ? officialClasses.find(c => c.slug === 'bard')?.progression[snapshot.level - 1]?.resources?.bardic_die : undefined;
    const druidChoices = build.levels.flatMap(level => level.choices);
    const forms = runtime?.restChoices?.forms ?? druidChoices.filter(c => c.requirementId === 'class:druid:forms').flatMap(c => c.selectedIds);
    const land = DRUID_LANDS.find(l => runtime?.restChoices?.land ? l.id === runtime.restChoices.land : druidChoices.some(c => c.requirementId === 'class:druid:land' && c.selectedIds.includes(l.id)));
    const metamagic = build.levels.at(-1)?.choices.find(c => c.requirementId === 'class:sorcerer:metamagic')?.selectedIds;
    const detail = ref.id === 'feature:sorcerer-метамагія' && metamagic
      ? ' Вибрано: ' + METAMAGIC.filter(option => metamagic.includes(option.id)).map(option => option.nameUk + ' (' + option.cost + ' очк.)').join(', ') + '.'
      : entry?.nameOriginal === 'Wild Shape' && forms.length ? ' Вивчені подоби: ' + DRUID_FORMS.filter(f => forms.includes(f.id)).map(f => f.nameUk).join(', ') + '.'
      : ref.id === 'feature:druid-land-circle-spells' && land ? ' Поточна земля: ' + land.nameUk + '.'
      : prey ? ` Поточний вибір: ${prey.nameUk}. ${prey.effect}` : die ? ` Поточна кістка: ${die}.` : '';
    if (entry?.sourceText) result.push({ id: ref.id, group: 'class', title: entry.nameUk, original: entry.nameOriginal, description: entry.sourceText + detail, source: subclassEntry ? 'Підклас' : 'Клас', resourceId: resourceByFeature.get(ref.id) });
  }
  const invocations = build.levels.at(-1)?.choices.find((choice) => choice.requirementId === 'class:warlock:invocations')?.selectedIds ?? build.choices.find((choice) => choice.requirementId === 'class:warlock:invocation')?.selectedIds ?? [];
  for (const invocation of invocations) {
    const entry = WARLOCK_PROGRESSION_INVOCATIONS.find((option) => option.id === invocation);
    if (entry) result.push({ id: entry.id, group: 'class', title: entry.nameUk, description: entry.summary, source: 'Клас' });
  }
  if (snapshot.speciesTraits?.status === 'resolved') for (const ref of snapshot.speciesTraits.value) {
    const entry = officialRaces.flatMap((race) => [...race.traits, ...race.variants.flatMap((variant) => variant.traits)]).find((trait) => `feature:${trait.id}` === ref.id);
    if (entry?.sourceText) result.push({ id: ref.id, group: 'species', title: entry.nameUk, original: entry.nameOriginal, description: entry.sourceText, source: 'Вид', resourceId: resourceByFeature.get(ref.id) });
  }
  const background = SRD_BACKGROUNDS.find((entry) => entry.id === build.background?.background.id);
  if (background) result.push({ id: background.id, group: 'background', title: background.nameUk,
    description: `Навички: ${background.skillIds.map((id) => SKILL_NAMES[id.slice(6)] ?? id).join(', ')}. Інструмент: ${toolName(background.toolId)}.`, source: 'Передісторія' });
  if (snapshot.grantedFeats?.status === 'resolved') for (const ref of snapshot.grantedFeats.value) {
    const feat = officialFeats.find((entry) => `feat:${entry.slug}` === ref.id);
    if (!feat) continue;
    const description = feat.effects.map((effect) => `${effect.title}: ${effect.text}`).join('\n\n') || feat.summary;
    result.push({ id: `${ref.id}:${result.length}`, group: 'feats', title: feat.nameUk, original: feat.nameEn, description,
      source: ref.id === build.background?.feat?.id ? 'Риса передісторії' : feat.category === 'fightingStyle' ? 'Бойовий стиль' : ref.id === 'feat:ability-score-improvement' ? 'Риса 4 рівня' : 'Риса виду', resourceId: resourceByFeature.get(ref.id) });
  }
  return result;
}

export function filterCharacterFeatures(features: readonly FeatureView[], query: string, group: FeatureGroup | 'all'): FeatureView[] {
  const words = query.trim().toLocaleLowerCase('uk-UA').split(/\s+/).filter(Boolean);
  return features.filter((feature) => (group === 'all' || feature.group === group) && words.every((word) => `${feature.title} ${feature.original ?? ''}`.toLocaleLowerCase('uk-UA').includes(word)));
}

export const FEATURE_GROUPS: readonly { id: FeatureGroup; label: string }[] = [
  { id: 'class', label: 'Клас і підклас' }, { id: 'species', label: 'Вид' }, { id: 'background', label: 'Передісторія' }, { id: 'feats', label: 'Риси' },
];

export function resourceName(id: string): string {
  if (id === 'sorcery-points') return 'Очки чаклунства';
  if (id === 'sorcerous-restoration') return 'Чаклунське відновлення';
  if (id === 'draconic-flight') return 'Драконячий політ';
  if (id === 'large-form') return 'Велика форма';
  if (id.startsWith('lineage-')) return 'Магія виду: ' + (officialSpells.find(s => s.slug === id.slice(8))?.nameUk ?? 'закляття');
  if (id === 'wild-shape') return 'Дика подоба';
  if (id === 'wild-resurgence') return 'Дике відродження: отримання комірки';
  if (id === 'channel-divinity') return 'Божественний канал';
  if (id === 'faithful-steed') return 'Вірний скакун (без комірки)';
  if (id === 'action-surge') return 'Сплеск дії';
  if (id === 'magical-cunning') return 'Магічна хитрість';
  if (id === 'paladins-smite') return 'Кара паладина (без комірки)';
  const names: Record<string, string> = { rage: 'Лють', 'monk-focus': 'Фокус монаха', 'uncanny-metabolism': 'Надзвичайний метаболізм', 'second-wind': 'Друге дихання', 'heroic-inspiration': 'Героїчне натхнення', 'arcane-recovery': 'Відновлення магії', 'bardic-inspiration': 'Бардове натхнення', 'innate-sorcery': 'Вроджене чаклунство', 'lay-on-hands': 'Накладання рук', 'favored-enemy': 'Обраний ворог', stonecunning: 'Чуття каменю', 'adrenaline-rush': 'Приплив адреналіну', 'relentless-endurance': 'Невблаганна витривалість', 'forest-gnome-speak-with-animals': 'Розмова з тваринами', 'breath-weapon': 'Зброя подиху', 'giant-ancestry': 'Дар велетня' };
  return names[id] ?? (id.startsWith('magic-initiate:') ? 'Посвячений у магію' : id);
}
