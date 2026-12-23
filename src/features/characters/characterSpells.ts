import { officialSpells, type SpellEntry } from '@/data/rules/spells';
import { officialFeats } from '@/data/rules/feats';
import { activeForms, DRUID_FORMS, HUNTER_PREY, landSpells, WARLOCK_PROGRESSION_INVOCATIONS } from './references';
import type { CharacterBuild, CharacterRuntimeState, CharacterSnapshot, ContentId, LevelOneSpellcasting } from './domain';
import { applyRest, previewRest } from './characterResources';

export type CharacterSpellRow = { key: string; id: ContentId; spell: SpellEntry; source: string; ability?: string; status: 'замовляння' | 'підготовлено' | 'завжди підготовлено' | 'у книзі' | 'надано' };
const catalog = new Map(officialSpells.map((spell) => [`spell:${spell.slug}`, spell]));
const classNames: Record<string, string> = { wizard: 'Чарівник', cleric: 'Жрець', druid: 'Друїд', bard: 'Бард', sorcerer: 'Чаклун', paladin: 'Паладин', ranger: 'Слідопит', warlock: 'Чорнокнижник' };
export const spellcasting = (snapshot: CharacterSnapshot): LevelOneSpellcasting | null => snapshot.spellcasting.status === 'resolved' && snapshot.spellcasting.value.mode !== 'none' ? snapshot.spellcasting.value : null;
export const characterClassSlug = (build: CharacterBuild) => build.levels[0]?.class.id.replace(/^class:/, '') ?? '';

export function characterSpells(build: CharacterBuild, snapshot: CharacterSnapshot): CharacterSpellRow[] {
  const rows: CharacterSpellRow[] = [];
  const caster = spellcasting(snapshot);
  const add = (id: ContentId, source: string, status: CharacterSpellRow['status'], ability?: string) => {
    const spell = catalog.get(id);
    if (spell) rows.push({ key: `${source}:${id}`, id, spell, source, status, ability });
  };
  const classSlug = characterClassSlug(build);
  if (caster) {
    const source = classNames[classSlug] ?? classSlug;
    caster.cantripIds.forEach((id) => add(id, source, 'замовляння', caster.ability));
    caster.preparedSpellIds.forEach((id) => add(id, source, 'підготовлено', caster.ability));
    caster.spellbookIds.filter((id) => !caster.preparedSpellIds.includes(id)).forEach((id) => add(id, source, 'у книзі', caster.ability));
    caster.alwaysPreparedSpellIds.forEach((id) => add(id, source, 'завжди підготовлено', caster.ability));
  }
  if (snapshot.featSpellcasting?.status === 'resolved') snapshot.featSpellcasting.value.forEach((grant) => {
    const source = `${officialFeats.find((feat) => `feat:${feat.slug}` === grant.feat.id)?.nameUk ?? 'Риса походження'} · ${grant.origin === 'human' ? 'людина' : 'передісторія'}`;
    grant.cantripIds.forEach((id) => add(id, source, 'замовляння', grant.ability));
    add(grant.alwaysPreparedSpellId, source, 'завжди підготовлено', grant.ability);
  });
  if (snapshot.speciesSpells?.status === 'resolved') snapshot.speciesSpells.value.forEach((grant) => add(grant.spell.id, 'Вид', grant.kind === 'cantrip' ? 'замовляння' : 'завжди підготовлено', grant.ability));
  if (snapshot.invocationSpells?.status === 'resolved') snapshot.invocationSpells.value.forEach((grant) => add(grant.spell.id, `Інвокація · ${WARLOCK_PROGRESSION_INVOCATIONS.find((entry) => entry.id === grant.invocationId)?.nameUk ?? 'Чорнокнижник'}`, 'надано'));
  return rows.sort((a, b) => a.spell.level - b.spell.level || a.spell.nameUk.localeCompare(b.spell.nameUk, 'uk') || a.source.localeCompare(b.source, 'uk'));
}

export function filterCharacterSpells(rows: readonly CharacterSpellRow[], query: string, level: number | 'all', preparation: 'all' | 'prepared' | 'unprepared' | 'favorites', favorites: readonly ContentId[] = []): CharacterSpellRow[] {
  const terms = query.trim().toLocaleLowerCase('uk').split(/\s+/).filter(Boolean);
  return rows.filter((row) => (level === 'all' || row.spell.level === level) &&
    (preparation === 'all' || preparation === 'favorites' && favorites.includes(row.id) || preparation === 'prepared' && !['у книзі'].includes(row.status) || preparation === 'unprepared' && row.status === 'у книзі') &&
    terms.every((term) => `${row.spell.nameUk} ${row.spell.nameEn}`.toLocaleLowerCase('uk').includes(term)));
}

export function setFavoriteSpell(runtime: CharacterRuntimeState, rows: readonly CharacterSpellRow[], id: ContentId): CharacterRuntimeState {
  if (!rows.some((row) => row.id === id)) throw new Error('Закляття не належить персонажу.');
  const current = new Set(runtime.favoriteSpellIds ?? []);
  if (current.has(id)) current.delete(id); else current.add(id);
  return { ...runtime, favoriteSpellIds: [...current] };
}

export function setSpentSpellSlots(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, level: string, spent: number): CharacterRuntimeState {
  const caster = spellcasting(snapshot);
  const maximum = caster?.slots[level];
  if (!caster || maximum === undefined || !Number.isInteger(spent) || spent < 0 || spent > maximum) throw new Error('Недопустима кількість витрачених комірок.');
  return { ...runtime, spentSpellSlots: { ...runtime.spentSpellSlots, [level]: spent }, spentSpellSlotIndices: { ...runtime.spentSpellSlotIndices, [level]: Array.from({ length: spent }, (_, offset) => maximum - spent + offset) } };
}

export function spentSlotIndices(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, level: string): readonly number[] {
  const caster = spellcasting(snapshot);
  const maximum = caster?.slots[level];
  if (maximum === undefined) return [];
  const spent = runtime.spentSpellSlots[level] ?? 0;
  return runtime.spentSpellSlotIndices?.[level] ?? Array.from({ length: spent }, (_, offset) => maximum - spent + offset);
}

export function toggleSpellSlot(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, level: string, index: number): CharacterRuntimeState {
  const maximum = spellcasting(snapshot)?.slots[level];
  if (maximum === undefined || !Number.isInteger(index) || index < 0 || index >= maximum) throw new Error('Недопустима комірка закляття.');
  const indices = new Set(spentSlotIndices(runtime, snapshot, level));
  if (indices.has(index)) indices.delete(index); else indices.add(index);
  return { ...runtime, spentSpellSlots: { ...runtime.spentSpellSlots, [level]: indices.size }, spentSpellSlotIndices: { ...runtime.spentSpellSlotIndices, [level]: [...indices].sort((a, b) => a - b) } };
}

export type RestSelection = { prey?: ContentId; land?: ContentId; remove?: ContentId; add?: ContentId; replacements?: readonly ContentId[] };

export function restWithChoices(build: CharacterBuild, runtime: CharacterRuntimeState, snapshot: CharacterSnapshot,
  kind: 'short' | 'long', points: number, picks: RestSelection): CharacterRuntimeState {
  if (!picks.land && !picks.prey && !picks.remove && !picks.add) return applyRest(runtime, snapshot, kind, points);
  const slug = characterClassSlug(build);
  const choices = { ...runtime.restChoices };
  if (picks.prey) {
    if (slug !== 'ranger' || snapshot.level < 3 || !HUNTER_PREY.some(p => p.id === picks.prey))
      throw new Error('Недоступна здобич мисливця.');
    choices.prey = picks.prey;
  }
  let preparedSpellIds = runtime.preparedSpellIds;
  if (picks.land || picks.remove || picks.add) {
    if (kind !== 'long' || slug !== 'druid' || snapshot.level < 2) throw new Error('Потрібен тривалий відпочинок Друїда.');
    if (picks.land) {
      const grants = landSpells(picks.land, snapshot.level);
      const caster = spellcasting(snapshot);
      if (!grants.length || !caster) throw new Error('Недоступна земля.');
      const remaining = preparedSpellIds.filter(id => !grants.includes(id));
      const extra = picks.replacements ?? [];
      if (remaining.length + extra.length !== preparedSpellIds.length || new Set(extra).size !== extra.length ||
        extra.some(id => {
          const spell = catalog.get(id);
          return remaining.includes(id) || grants.includes(id) || id === 'spell:speak-with-animals' ||
            !spell?.classes.includes('druid') || !caster.slots[spell.level];
        })) throw new Error('Оберіть заміну для заклять, які надає земля.');
      preparedSpellIds = [...remaining, ...extra];
      choices.land = picks.land;
    }
    if (picks.remove || picks.add) {
      const forms = activeForms(build,runtime);
      const replacement = picks.add;
      if (!picks.remove || !forms.includes(picks.remove) || !replacement || forms.includes(replacement) ||
        !DRUID_FORMS.some(f => f.id === replacement && f.minimum <= snapshot.level)) throw new Error('Недопустима заміна подоби.');
      choices.forms = forms.map(id => id === picks.remove ? replacement : id);
    }
  }
  const preview = previewRest(runtime,snapshot,kind);
  const rested = preview.resources.length || preview.slotsRestored ? applyRest(runtime,snapshot,kind) : runtime;
  return { ...rested, restChoices: choices, preparedSpellIds };
}

export function preparationLimit(build: CharacterBuild): number { // Limits for ordinary spell preparation
  const slug = characterClassSlug(build);
  return ['cleric', 'druid', 'wizard'].includes(slug) ? Number.POSITIVE_INFINITY : ['paladin', 'ranger'].includes(slug) ? 1 : 0;
}

export function prepareAfterLongRest(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, build: CharacterBuild, selected: readonly ContentId[]): CharacterRuntimeState {
  const caster = spellcasting(snapshot);
  const limit = preparationLimit(build);
  if (!caster || !limit) throw new Error('Зміна підготовки заклять для цього класу доступна лише під час підвищення рівня.');
  const previous = caster.preparedSpellIds;
  const replacements = selected.filter((id) => !previous.includes(id)).length;
  if (selected.length !== previous.length || new Set(selected).size !== selected.length || replacements > limit || !replacements) throw new Error('Недопустима кількість змін підготовлених заклять.');
  const slug = characterClassSlug(build);
  if (selected.some((id) => { const spell = catalog.get(id); return !spell || spell.level < 1 || caster.slots[String(spell.level)] === undefined || !spell.classes.includes(slug as never) || caster.alwaysPreparedSpellIds.includes(id) || slug === 'wizard' && !caster.spellbookIds.includes(id); })) throw new Error('Закляття не належить допустимому списку підготовки.');
  const preview = previewRest(runtime, snapshot, 'long');
  const rested = preview.resources.length || preview.slotsRestored ? applyRest(runtime, snapshot, 'long') : runtime;
  const updatedSnapshot = { ...snapshot, spellcasting: { ...snapshot.spellcasting, status: 'resolved' as const, value: { ...caster, preparedSpellIds: [...selected] } } } as CharacterSnapshot;
  const available = new Set(characterSpells(build, updatedSnapshot).map((row) => row.id));
  return { ...rested, preparedSpellIds: [...selected], ...(runtime.favoriteSpellIds ? { favoriteSpellIds: runtime.favoriteSpellIds.filter(id => available.has(id)) } : {}) };
}

export function eligiblePreparationSpells(build: CharacterBuild, snapshot: CharacterSnapshot): SpellEntry[] {
  const caster = spellcasting(snapshot);
  if (!caster || !preparationLimit(build)) return [];
  const slug = characterClassSlug(build);
  return officialSpells.filter((spell) => spell.level >= 1 && caster.slots[String(spell.level)] !== undefined && spell.classes.includes(slug as never) && !caster.alwaysPreparedSpellIds.includes(`spell:${spell.slug}`) && (slug !== 'wizard' || caster.spellbookIds.includes(`spell:${spell.slug}`))).sort((a, b) => a.level - b.level || a.nameUk.localeCompare(b.nameUk, 'uk'));
}

export function memorizeAfterShortRest(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, build: CharacterBuild, selected: readonly ContentId[]): CharacterRuntimeState {
  const caster = spellcasting(snapshot);
  if (characterClassSlug(build) !== 'wizard' || build.levels.length < 5 || !caster || selected.length !== caster.preparedSpellIds.length ||
    new Set(selected).size !== selected.length || selected.filter((id) => !caster.preparedSpellIds.includes(id)).length !== 1 ||
    selected.some((id) => !caster.spellbookIds.includes(id) || caster.slots[String(catalog.get(id)?.level)] === undefined))
    throw new Error('«Запам’ятовування закляття» дозволяє замінити одне підготовлене закляття з книги після короткого відпочинку.');
  const preview = previewRest(runtime, snapshot, 'short');
  const rested = preview.resources.length || preview.slotsRestored ? applyRest(runtime, snapshot, 'short') : runtime;
  return { ...rested, preparedSpellIds: [...selected] };
}

export type ArcaneRecoverySlot = { level: string; index: number };
export function recoverArcaneSlots(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, selected: readonly ArcaneRecoverySlot[]): CharacterRuntimeState {
  const caster = spellcasting(snapshot);
  const resource = runtime.resources.find((entry) => entry.id === 'arcane-recovery');
  const allowance = Math.ceil(snapshot.level / 2);
  const keys = selected.map((entry) => `${entry.level}:${entry.index}`);
  if (snapshot.classLevels['class:wizard'] !== snapshot.level || !caster || !resource || resource.current < 1 || !selected.length ||
    new Set(keys).size !== keys.length || selected.some((entry) => !Number.isInteger(Number(entry.level)) || Number(entry.level) < 1 || Number(entry.level) >= 6 ||
      !Number.isInteger(entry.index) || !spentSlotIndices(runtime, snapshot, entry.level).includes(entry.index)) ||
    selected.reduce((sum, entry) => sum + Number(entry.level), 0) > allowance)
    throw new Error(`Відновлення магії: оберіть витрачені комірки сумарного рівня не більш ніж ${allowance}.`);
  const removed = new Set(keys);
  const indices = Object.fromEntries(Object.keys(caster.slots).map((level) => [level, spentSlotIndices(runtime, snapshot, level).filter((index) => !removed.has(`${level}:${index}`))]));
  return { ...runtime, resources: runtime.resources.map((entry) => entry.id === 'arcane-recovery' ? { ...entry, current: entry.current - 1 } : entry),
    spentSpellSlotIndices: indices, spentSpellSlots: Object.fromEntries(Object.entries(indices).map(([level, values]) => [level, values.length])) };
}

export function recoverPactSlotsWithCunning(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot): CharacterRuntimeState {
  const caster = spellcasting(snapshot);
  const resource = runtime.resources.find((entry) => entry.id === 'magical-cunning');
  if (snapshot.classLevels['class:warlock'] !== snapshot.level || snapshot.level < 2 || caster?.mode !== 'pact' || !resource || resource.current !== 1 || resource.maximum !== 1)
    throw new Error('Магічна хитрість недоступна.');
  const key = String(caster.pactSlotLevel);
  const indices = spentSlotIndices(runtime, snapshot, key);
  const count = Math.min(indices.length, Math.ceil(caster.slots[key] / 2));
  if (!count) throw new Error('Немає витрачених комірок Магії пакту для відновлення.');
  const remaining = indices.slice(count);
  return { ...runtime, resources: runtime.resources.map((entry) => entry.id === 'magical-cunning' ? { ...entry, current: 0 } : entry),
    spentSpellSlots: { [key]: remaining.length }, spentSpellSlotIndices: { [key]: remaining } };
}
