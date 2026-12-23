import type { CharacterBuild, CharacterRuntimeState, CharacterSnapshot, ContentRef, LevelEvent, ValidationIssue, ValidationResult } from './domain';
import type { CharacterReferences } from './references';
import { deriveLevelOneCharacter } from './levelOne';
import { deriveSupportedCharacter } from './fighterProgression';
import { validateLevelOrder } from './rules';

export type ProgressionReadout = Readonly<{
  level: number;
  startingClass: string | null;
  classLevels: Readonly<Record<string, number>>;
  classOrder: readonly string[];
  subclassOwners: Readonly<Record<string, string>>;
  multiclassRules: 'unsupported';
  combinedSpellSlots: 'unresolved';
}>;

export function validateProgressionHistory(build: Pick<CharacterBuild, 'levels' | 'ruleset' | 'referenceVersion'>, references: CharacterReferences): ValidationResult {
  const base = validateLevelOrder(build.levels, references, build.ruleset, build.referenceVersion);
  if (build.levels.length > 1 && (build.levels.every((event) => event?.class?.id === 'class:fighter') || build.levels.every((event) => event?.class?.id === 'class:wizard') || build.levels.every((event) => event?.class?.id === 'class:warlock'))) {
    const wizard = build.levels[0]?.class.id === 'class:wizard';
    const warlock = build.levels[0]?.class.id === 'class:warlock';
    const rows = wizard ? references.classes['class:wizard']?.wizardLevels : warlock ? references.classes['class:warlock']?.warlockLevels : references.classes['class:fighter']?.fighterLevels;
    if (!rows || build.levels.some((event, index) => !rows.some((row) => row.level === index + 1))) {
      const missing = { code: 'unsupported-class-progression', path: 'levels', message: 'Таблиця прогресії класу не підтверджена.', severity: 'error' as const, kind: 'unsupported' as const };
      return { valid: false, issues: [...base.issues, missing] };
    }
  }
  return base;
}

export function inspectProgressionHistory(build: Pick<CharacterBuild, 'levels' | 'ruleset' | 'referenceVersion'>, references: CharacterReferences) {
  const validation = validateProgressionHistory(build, references);
  const structuralIssues = validation.issues.filter((entry) => entry.kind !== 'unsupported' || entry.code === 'unsupported-class');
  return { structurallyValid: structuralIssues.length === 0, supported: validation.valid,
    structuralIssues, unsupportedIssues: validation.issues.filter((entry) => entry.kind === 'unsupported') };
}

export function readProgression(build: CharacterBuild): ProgressionReadout {
  const classLevels: Record<string, number> = {};
  const subclassOwners: Record<string, string> = {};
  for (const event of build.levels) {
    classLevels[event.class.id] = (classLevels[event.class.id] ?? 0) + 1;
    if (event.subclass) subclassOwners[event.subclass.id] = event.class.id;
  }
  return { level: build.levels.length, startingClass: build.levels[0]?.class.id ?? null,
    classLevels: Object.freeze(classLevels), classOrder: Object.freeze(build.levels.map((event) => event.class.id)),
    subclassOwners: Object.freeze(subclassOwners), multiclassRules: 'unsupported', combinedSpellSlots: 'unresolved' };
}

export function draftNextLevel(build: CharacterBuild, classRef: ContentRef): LevelEvent {
  return { characterLevel: build.levels.length + 1, class: classRef,
    classLevel: 1 + build.levels.filter((event) => event.class.id === classRef.id).length,
    choices: [], decisions: [], rulesetVersion: build.referenceVersion };
}

export function previewNextLevel(build: CharacterBuild, event: LevelEvent, references: CharacterReferences,
  runtime?: CharacterRuntimeState): { status: 'resolved'; snapshot: CharacterSnapshot; runtime?: CharacterRuntimeState } | { status: 'unsupported'; issues: readonly ValidationIssue[] } {
  const candidate = { ...build, levels: [...build.levels, withRestContext(event, runtime)] };
  const validation = validateProgressionHistory(candidate, references);
  if (!validation.valid) return { status: 'unsupported', issues: validation.issues };
  if (candidate.levels.length === 1) return { status: 'resolved', snapshot: deriveLevelOneCharacter(candidate, references, runtime), runtime };
  if (!runtime) return { status: 'unsupported', issues: [{ code: 'missing-runtime', path: 'runtime', message: 'Для підвищення рівня потрібен поточний стан персонажа.', severity: 'error', kind: 'missing' }] };
  const before = deriveSupportedCharacter(build, references, runtime);
  if (!before.validation.valid || before.featureResources?.status !== 'resolved') return { status: 'unsupported', issues: before.validation.issues };
  const proposed = deriveSupportedCharacter(candidate, references, runtime);
  if (proposed.featureResources?.status !== 'resolved') return { status: 'unsupported', issues: proposed.validation.issues };
  let nextRuntime = reconcileProgressionRuntime(runtime, before.featureResources.value, proposed.featureResources.value);
  if (references.classes[event.class.id]?.preparedLevels) {
    const prepared = event.decisions?.find((decision) => decision.kind === 'spell-prepared' && decision.requirementId === `${event.class.id}:prepared`);
    if (prepared) {
      const selected = prepared.selected.map((ref) => ref.id);
      const limit = ['class:bard', 'class:sorcerer'].includes(event.class.id) ? 1 : 0;
      const always = proposed.spellcasting.status === 'resolved' && proposed.spellcasting.value.mode === 'slots' ? proposed.spellcasting.value.alwaysPreparedSpellIds : [];
      const removed = runtime.preparedSpellIds.filter(id => !always.includes(id) && !selected.includes(id));
      if (limit && removed.length > limit)
        return { status: 'unsupported', issues: [{ code: 'bard-replacements', path: 'levels', message: 'Можна замінити лише одне закляття.', severity: 'error', kind: 'violation' }] };
      if (!limit && removed.length)
        return { status: 'unsupported', issues: [{ code: 'paladin-prepared-replacement', path: 'levels.1.decisions', message: 'Під час підвищення додайте закляття. Заміну наявного закляття виконайте після тривалого відпочинку.', severity: 'error', kind: 'violation' }] };
      nextRuntime = { ...nextRuntime, preparedSpellIds: selected };
    }
  }
  if (event.class.id === 'class:wizard') {
    const row = references.classes['class:wizard']?.wizardLevels?.find((entry) => entry.level === candidate.levels.length);
    const prepared = event.decisions?.find((decision) => decision.requirementId === 'class:wizard:prepared')?.selected.map((ref) => ref.id);
    if (!row || !prepared) return { status: 'unsupported', issues: [{ code: 'missing-wizard-runtime', path: 'levels', message: 'Не завершено підготовку Чарівника.', severity: 'error', kind: 'missing' }] };
    nextRuntime = { ...nextRuntime, preparedSpellIds: prepared,
      spentSpellSlots: Object.fromEntries(Object.keys(row.slots).map((key) => [key, runtime.spentSpellSlots[key] ?? 0])),
      spentSpellSlotIndices: Object.fromEntries(Object.keys(row.slots).map((key) => [key, runtime.spentSpellSlotIndices?.[key] ?? []])) };
  }
  if (event.class.id === 'class:warlock') {
    const row = references.classes['class:warlock']?.warlockLevels?.find((entry) => entry.level === candidate.levels.length);
    const prepared = event.decisions?.find((decision) => decision.requirementId === 'class:warlock:prepared')?.selected.map((ref) => ref.id);
    if (!row || !prepared) return { status: 'unsupported', issues: [{ code: 'missing-warlock-runtime', path: 'levels', message: 'Не завершено підготовку Чорнокнижника.', severity: 'error', kind: 'missing' }] };
    const beforeKey = before.spellcasting.status === 'resolved' && before.spellcasting.value.mode === 'pact' ? String(before.spellcasting.value.pactSlotLevel) : '1';
    const nextKey = String(row.pactSlotLevel);
    const spent = runtime.spentSpellSlots[beforeKey] ?? 0;
    const indices = runtime.spentSpellSlotIndices?.[beforeKey] ?? Array.from({ length: spent }, (_, index) => index);
    nextRuntime = { ...nextRuntime, preparedSpellIds: prepared, spentSpellSlots: { [nextKey]: spent }, spentSpellSlotIndices: { [nextKey]: indices } };
  }
  if (event.class.id === 'class:druid' && runtime.restChoices?.forms && event.classLevel === 4) {
    const added = event.choices.find(c => c.requirementId === 'class:druid:forms')?.selectedIds ?? [];
    nextRuntime = { ...nextRuntime, restChoices: { ...runtime.restChoices, forms: [...runtime.restChoices.forms, ...added] } };
  }
  const snapshot = deriveSupportedCharacter(candidate, references, nextRuntime);
  return snapshot.validation.valid ? { status: 'resolved', snapshot, runtime: nextRuntime } : { status: 'unsupported', issues: snapshot.validation.issues };
}

export function reconcileProgressionRuntime(runtime: CharacterRuntimeState,
  before: readonly { id: string; maximum: number }[], after: readonly { id: string; maximum: number; shortRestRestore?: number }[]): CharacterRuntimeState {
  const previous = new Map(runtime.resources.map((entry) => [entry.id, entry]));
  if (before.length !== previous.size || before.some((entry) => previous.get(entry.id)?.maximum !== entry.maximum)) throw new Error('Непідтверджений поточний стан ресурсів.');
  return { ...runtime, resources: after.map((definition) => {
    const old = previous.get(definition.id);
    if (old && definition.maximum < old.maximum) throw new Error('Зменшення максимуму ресурсу не підтримується.');
    return { id: definition.id, maximum: definition.maximum,
      current: old ? definition.maximum - (old.maximum - old.current) : definition.maximum,
      recovery: definition.shortRestRestore ? 'short-rest' as const : 'long-rest' as const };
  }) };
}

function withRestContext(event: LevelEvent, runtime?: CharacterRuntimeState): LevelEvent {
  if (event.class.id !== 'class:druid' || event.classLevel < 3 || !runtime?.restChoices) return event;
  const { land, forms } = runtime.restChoices;
  return { ...event, druidAtEntry: { land, forms } };
}

export function commitNextLevel(build: CharacterBuild, event: LevelEvent, references: CharacterReferences,
  runtime?: CharacterRuntimeState): CharacterBuild {
  const preview = previewNextLevel(build, event, references, runtime);
  if (preview.status !== 'resolved' || !preview.snapshot.validation.valid) throw new Error('Progression event is invalid or not yet supported');
  const freeze = (value: unknown): void => {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
    for (const nested of Object.values(value)) freeze(nested);
    Object.freeze(value);
  };
  const committed = structuredClone(withRestContext(event, runtime));
  freeze(committed);
  return { ...build, levels: [...build.levels, committed] };
}
