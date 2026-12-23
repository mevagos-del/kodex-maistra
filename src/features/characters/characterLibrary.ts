import type { CharacterBuild, CharacterRuntimeState, CharacterSnapshot, LevelEvent } from './domain';
import { CHARACTER_SCHEMA_VERSION } from './domain';
import { deriveLevelOneCharacter } from './levelOne';
import { deriveSupportedCharacter } from './fighterProgression';
import { commitNextLevel, previewNextLevel } from './progression';
import type { CharacterReferences } from './references';

export const CHARACTER_LIBRARY_KEY = 'kodex-characters-v1';
const STORAGE_VERSION = 1;

export type SavedCharacter = {
  id: string;
  originDraftId: string;
  build: CharacterBuild;
  runtime: CharacterRuntimeState;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

type LibraryEnvelope = { format: 'kodex-character-library'; storageVersion: number; progressionVersion?: 1; records: SavedCharacter[] };
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

export class CharacterLibraryError extends Error {
  constructor(public readonly code: 'corrupt' | 'invalid' | 'conflict' | 'storage', message: string) { super(message); }
}

const equipmentMessages: Record<string, string> = {
  'two-handed-with-shield': 'Щит несумісний з екіпірованою дворучною зброєю. Спершу зніміть її.',
  'invalid-armor-loadout': 'Не можна одночасно екіпірувати кілька обладунків або щитів.',
  'untrained-armor': 'Клас персонажа не володіє цим типом обладунку.',
  'untrained-shield': 'Клас персонажа не володіє щитами.',
  'unsupported-armor-values': 'Для цього обладунку бракує перевірених значень КЗ.',
  'invalid-equipped-item': 'Екіпірований предмет не має підтверджених правил.',
};

export function validateRecord(record: SavedCharacter, references: CharacterReferences): void {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id.trim() ||
    typeof record.originDraftId !== 'string' || !record.originDraftId.trim() ||
    !record.build || record.build.id !== record.id || record.build.schemaVersion !== CHARACTER_SCHEMA_VERSION ||
    record.build.progressionVersion !== undefined && record.build.progressionVersion !== 1 ||
    record.build.ruleset !== 'srd-5.2.1' || record.build.referenceVersion !== 'srd-5.2.1' ||
    !record.runtime || record.runtime.progressionVersion !== undefined && record.runtime.progressionVersion !== 1 ||
    !Number.isSafeInteger(record.revision) || record.revision < 0 ||
    !Number.isFinite(Date.parse(record.createdAt)) || !Number.isFinite(Date.parse(record.updatedAt))) {
    throw new CharacterLibraryError('corrupt', 'Запис персонажа має невідому або пошкоджену структуру.');
  }
  try {
    const snapshot = deriveSupportedCharacter(record.build, references, record.runtime);
    const currentHp = record.runtime.currentHp;
    const favorites = record.runtime.favoriteSpellIds;
    const caster = snapshot.spellcasting.status === 'resolved' && snapshot.spellcasting.value.mode !== 'none' ? snapshot.spellcasting.value : null;
    if (!caster && record.runtime.spentSpellSlotIndices && Object.values(record.runtime.spentSpellSlotIndices).some((indices) => !Array.isArray(indices) || indices.length > 0)) {
      throw new CharacterLibraryError('invalid', 'Комірки заклять не відповідають класу персонажа.');
    }
    const available = new Set([...(caster?.cantripIds ?? []), ...(caster?.preparedSpellIds ?? []), ...(caster?.spellbookIds ?? []), ...(caster?.alwaysPreparedSpellIds ?? []),
      ...(snapshot.featSpellcasting?.status === 'resolved' ? snapshot.featSpellcasting.value.flatMap((grant) => [...grant.cantripIds, grant.alwaysPreparedSpellId]) : []),
      ...(snapshot.speciesSpells?.status === 'resolved' ? snapshot.speciesSpells.value.map((grant) => grant.spell.id) : []),
      ...(snapshot.invocationSpells?.status === 'resolved' ? snapshot.invocationSpells.value.map((grant) => grant.spell.id) : [])]);
    if (favorites !== undefined && (!Array.isArray(favorites) || favorites.some((id) => typeof id !== 'string') || new Set(favorites).size !== favorites.length || favorites.some((id) => !available.has(id)))) {
      throw new CharacterLibraryError('invalid', 'Обрані закляття не відповідають закляттям персонажа.');
    }
    const equipmentIssue = snapshot.validation.issues.find((issue) => equipmentMessages[issue.code]);
    if (equipmentIssue) throw new CharacterLibraryError('invalid', equipmentMessages[equipmentIssue.code]);
    if (!snapshot.validation.valid || snapshot.hpMaximum.status !== 'resolved' ||
      typeof currentHp !== 'number' || !Number.isInteger(currentHp) || currentHp < 0 || currentHp > snapshot.hpMaximum.value ||
      snapshot.level < 1 || snapshot.level > 5 || record.build.levels.length !== snapshot.level) {
      throw new CharacterLibraryError('invalid', 'Збережений персонаж не проходить перевірку правил або хітів.');
    }
  } catch (error) {
    if (error instanceof CharacterLibraryError) throw error;
    throw new CharacterLibraryError('corrupt', 'Не вдалося перевірити збереженого персонажа.');
  }
}

function readEnvelope(storage: StorageAccess, references: CharacterReferences): LibraryEnvelope {
  let raw: string | null;
  try { raw = storage.getItem(CHARACTER_LIBRARY_KEY); }
  catch { throw new CharacterLibraryError('storage', 'Немає доступу до локального сховища.'); }
  if (!raw) return { format: 'kodex-character-library', storageVersion: STORAGE_VERSION, progressionVersion: 1, records: [] };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { throw new CharacterLibraryError('corrupt', 'Бібліотека персонажів пошкоджена; дані не перезаписано.'); }
  if (!parsed || typeof parsed !== 'object') throw new CharacterLibraryError('corrupt', 'Бібліотека персонажів пошкоджена; дані не перезаписано.');
  const envelope = parsed as LibraryEnvelope;
  if (envelope.format !== 'kodex-character-library' || envelope.storageVersion !== STORAGE_VERSION ||
    envelope.progressionVersion !== undefined && envelope.progressionVersion !== 1 || !Array.isArray(envelope.records)) {
    throw new CharacterLibraryError('corrupt', 'Непідтримувана версія бібліотеки; дані не перезаписано.');
  }
  const ids = new Set<string>();
  for (const record of envelope.records) {
    validateRecord(record, references);
    if (ids.has(record.id)) throw new CharacterLibraryError('corrupt', 'Бібліотека містить повторний ID персонажа.');
    ids.add(record.id);
  }
  return envelope;
}

function writeEnvelope(storage: StorageAccess, envelope: LibraryEnvelope): void {
  try { storage.setItem(CHARACTER_LIBRARY_KEY, JSON.stringify({ ...envelope, progressionVersion: 1 })); }
  catch { throw new CharacterLibraryError('storage', 'Не вдалося зберегти персонажа. Перевірте доступне місце та налаштування браузера.'); }
}

export function createCharacterLibrary(storage: StorageAccess, references: CharacterReferences, createId: () => string = () => crypto.randomUUID()) {
  function createWithOutcome(build: CharacterBuild, runtime: CharacterRuntimeState): { record: SavedCharacter; created: boolean } {
    const envelope = readEnvelope(storage, references);
    const existing = envelope.records.find((entry) => entry.originDraftId === build.id);
    const id = existing?.id ?? createId();
    if (!id || !existing && envelope.records.some((entry) => entry.id === id)) throw new CharacterLibraryError('conflict', 'ID персонажа вже існує.');
    const newBuild = { ...build, id };
    const snapshot = deriveLevelOneCharacter(newBuild, references, { ...runtime, inventoryInitialized: undefined });
    if (!snapshot.validation.valid || snapshot.hpMaximum.status !== 'resolved') throw new CharacterLibraryError('invalid', 'Створення доступне лише для перевіреного персонажа першого рівня.');
    if (snapshot.initialInventory?.status !== 'resolved' || Object.entries(snapshot.initialInventory.value.currencies).some(([unit, amount]) => runtime.currencies[unit as keyof typeof runtime.currencies] !== amount)) throw new CharacterLibraryError('invalid', 'Початкові кошти не відповідають вибраним пакетам.');
    if (existing) return { record: existing, created: false };
    const now = new Date().toISOString();
    const record: SavedCharacter = { id, originDraftId: build.id, build: newBuild, runtime: { ...runtime, inventoryInitialized: true, currentHp: runtime.currentHp ?? snapshot.hpMaximum.value }, revision: 0, createdAt: now, updatedAt: now };
    validateRecord(record, references);
    writeEnvelope(storage, { ...envelope, records: [...envelope.records, record] });
    return { record, created: true };
  }
  return {
    list(): SavedCharacter[] {
      return readEnvelope(storage, references).records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    load(id: string): SavedCharacter | null {
      return readEnvelope(storage, references).records.find((entry) => entry.id === id) ?? null;
    },
    create(build: CharacterBuild, runtime: CharacterRuntimeState): SavedCharacter {
      return createWithOutcome(build, runtime).record;
    },
    createWithOutcome,
    createIndependentCopy(build: CharacterBuild, runtime: CharacterRuntimeState): { record: SavedCharacter; created: boolean } {
      const envelope = readEnvelope(storage, references);
      if (!envelope.records.some((entry) => entry.originDraftId === build.id)) throw new CharacterLibraryError('invalid', 'Спочатку завершіть початкову чернетку.');
      return createWithOutcome({ ...build, id: `copy:${build.id}` }, runtime);
    },
    updateHp(id: string, expectedRevision: number, requestedHp: number): SavedCharacter {
      const envelope = readEnvelope(storage, references);
      const index = envelope.records.findIndex((entry) => entry.id === id);
      if (index < 0) throw new CharacterLibraryError('invalid', 'Персонажа не знайдено.');
      const previous = envelope.records[index];
      if (previous.revision !== expectedRevision) throw new CharacterLibraryError('conflict', 'Персонажа змінено в іншій вкладці. Оновіть сторінку.');
      if (!Number.isInteger(requestedHp)) throw new CharacterLibraryError('invalid', 'Вкажіть ціле значення хітів.');
      const snapshot = deriveSupportedCharacter(previous.build, references, previous.runtime);
      if (snapshot.hpMaximum.status !== 'resolved') throw new CharacterLibraryError('invalid', 'Максимум хітів не визначено.');
      const currentHp = Math.max(0, Math.min(snapshot.hpMaximum.value, requestedHp));
      const next = { ...previous, runtime: { ...previous.runtime, currentHp, revision: previous.runtime.revision + 1 }, revision: previous.revision + 1, updatedAt: new Date().toISOString() };
      validateRecord(next, references);
      writeEnvelope(storage, { ...envelope, records: envelope.records.map((entry, position) => position === index ? next : entry) });
      return next;
    },
    updateRuntime(id: string, expectedRevision: number, change: (runtime: CharacterRuntimeState, snapshot: CharacterSnapshot) => CharacterRuntimeState): SavedCharacter {
      const envelope = readEnvelope(storage, references);
      const index = envelope.records.findIndex((entry) => entry.id === id);
      if (index < 0) throw new CharacterLibraryError('invalid', 'Персонажа не знайдено.');
      const previous = envelope.records[index];
      if (previous.revision !== expectedRevision) throw new CharacterLibraryError('conflict', 'Персонажа змінено в іншій вкладці. Оновіть сторінку.');
      const snapshot = deriveSupportedCharacter(previous.build, references, previous.runtime);
      if (snapshot.featureResources?.status !== 'resolved') throw new CharacterLibraryError('invalid', 'Ресурси персонажа не визначено.');
      const runtime = change(previous.runtime, snapshot);
      const next = { ...previous, runtime: { ...runtime, inventoryInitialized: true as const, revision: previous.runtime.revision + 1 }, revision: previous.revision + 1, updatedAt: new Date().toISOString() };
      validateRecord(next, references);
      writeEnvelope(storage, { ...envelope, records: envelope.records.map((entry, position) => position === index ? next : entry) });
      return next;
    },
    advance(id: string, expectedRevision: number, event: LevelEvent): SavedCharacter {
      const envelope = readEnvelope(storage, references);
      const index = envelope.records.findIndex((entry) => entry.id === id);
      if (index < 0) throw new CharacterLibraryError('invalid', 'Персонажа не знайдено.');
      const previous = envelope.records[index];
      if (previous.revision !== expectedRevision) throw new CharacterLibraryError('conflict', 'Персонажа змінено в іншій вкладці. Оновіть сторінку.');
      const preview = previewNextLevel(previous.build, event, references, previous.runtime);
      if (preview.status !== 'resolved' || !preview.runtime) throw new CharacterLibraryError('invalid', preview.status === 'unsupported' ? preview.issues[0]?.message ?? 'Рівень не підтримується.' : 'Неможливо узгодити ресурси.');
      const build = commitNextLevel(previous.build, event, references, previous.runtime);
      const next: SavedCharacter = { ...previous, build, runtime: { ...preview.runtime, revision: previous.runtime.revision + 1 },
        revision: previous.revision + 1, updatedAt: new Date().toISOString() };
      validateRecord(next, references);
      writeEnvelope(storage, { ...envelope, records: envelope.records.map((entry, position) => position === index ? next : entry) });
      return next;
    },
    remove(id: string): void {
      const envelope = readEnvelope(storage, references);
      if (!envelope.records.some((entry) => entry.id === id)) throw new CharacterLibraryError('invalid', 'Персонажа не знайдено.');
      writeEnvelope(storage, { ...envelope, records: envelope.records.filter((entry) => entry.id !== id) });
    },
  };
}
