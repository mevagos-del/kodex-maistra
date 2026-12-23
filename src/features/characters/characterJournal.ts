import type { CharacterReferences } from './references';
import { CharacterLibraryError } from './characterLibrary';
import { createIndexedCharacterLibrary, openCharacterDatabase } from './characterIndexedStore';

const NOTE_VERSION = 1;
const MAX_TITLE = 160;
const MAX_BODY = 20000;

export type JournalNote = {
  schemaVersion: 1;
  id: string;
  characterId: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  revision: number;
};

export type QuickNote = {
  schemaVersion: 1;
  characterId: string;
  body: string;
  updatedAt: string | null;
  revision: number;
};

function validText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max;
}

function validateNote(value: unknown, characterId: string): JournalNote {
  const note = value as JournalNote;
  if (!note || note.schemaVersion !== NOTE_VERSION || typeof note.id !== 'string' || !note.id || note.characterId !== characterId ||
    !validText(note.title, MAX_TITLE) || !note.title.trim() || !validText(note.body, MAX_BODY) || typeof note.pinned !== 'boolean' ||
    !Number.isSafeInteger(note.revision) || note.revision < 0 || !Number.isFinite(Date.parse(note.createdAt)) || !Number.isFinite(Date.parse(note.updatedAt))) {
    throw new CharacterLibraryError('corrupt', 'Нотатка має пошкоджений або непідтримуваний формат. Дані не перезаписано.');
  }
  return note;
}

function validateQuick(value: unknown, characterId: string): QuickNote {
  const note = value as QuickNote;
  if (!note || note.schemaVersion !== NOTE_VERSION || note.characterId !== characterId || !validText(note.body, MAX_BODY) ||
    !Number.isSafeInteger(note.revision) || note.revision < 0 || (note.updatedAt !== null && !Number.isFinite(Date.parse(note.updatedAt)))) {
    throw new CharacterLibraryError('corrupt', 'Швидка нотатка має пошкоджений або непідтримуваний формат. Дані не перезаписано.');
  }
  return note;
}

function checkFields(title: string, body: string): void {
  if (!validText(title, MAX_TITLE) || !title.trim() || !validText(body, MAX_BODY)) {
    throw new CharacterLibraryError('invalid', 'Назва має містити 1–160 символів, а текст — не більше 20 000.');
  }
}

export function searchJournalNotes(notes: readonly JournalNote[], query: string): JournalNote[] {
  const words = query.toLocaleLowerCase('uk-UA').trim().split(/\s+/).filter(Boolean);
  return notes.filter((note) => words.every((word) => `${note.title} ${note.body}`.toLocaleLowerCase('uk-UA').includes(word)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}

export function createCharacterJournal(factory: IDBFactory, legacyStorage: Storage, references: CharacterReferences, createId: () => string = () => crypto.randomUUID()) {
  async function transact<T>(characterId: string, mode: 'readonly' | 'readwrite',
    operation: (notes: IDBObjectStore, quick: IDBObjectStore, finish: (value: T) => void, fail: (error: unknown) => void) => void): Promise<T> {
    // The library performs the existing legacy import before journal ownership is checked again in the same transaction.
    if (!await createIndexedCharacterLibrary(factory, legacyStorage, references).load(characterId)) {
      throw new CharacterLibraryError('invalid', 'Персонажа не знайдено.');
    }
    const db = await openCharacterDatabase(factory);
    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      try { tx = db.transaction(['characters', 'journalNotes', 'journalQuick'], mode); }
      catch { db.close(); reject(new CharacterLibraryError('storage', 'Не вдалося відкрити журнал.')); return; }
      let result: T;
      let failure: unknown;
      const fail = (error: unknown) => { failure = error; tx.abort(); };
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(failure ?? new CharacterLibraryError('storage', 'Не вдалося зберегти журнал.')); };
      tx.onerror = () => { failure ??= new CharacterLibraryError('storage', 'Помилка локального журналу.'); };
      const owner = tx.objectStore('characters').get(characterId);
      owner.onsuccess = () => {
        if (!owner.result) { fail(new CharacterLibraryError('invalid', 'Персонажа не знайдено.')); return; }
        try { operation(tx.objectStore('journalNotes'), tx.objectStore('journalQuick'), (value) => { result = value; }, fail); }
        catch (error) { fail(error); }
      };
    });
  }

  return {
    list(characterId: string): Promise<JournalNote[]> {
      return transact(characterId, 'readonly', (notes, _quick, finish, fail) => {
        const request = notes.getAll();
        request.onsuccess = () => {
          try {
            const entries = (request.result as JournalNote[]).filter((note) => note.characterId === characterId).map((note) => validateNote(note, characterId));
            finish(searchJournalNotes(entries, ''));
          } catch (error) { fail(error); }
        };
      });
    },
    create(characterId: string, title = 'Нова нотатка'): Promise<JournalNote> {
      checkFields(title, '');
      return transact(characterId, 'readwrite', (notes, _quick, finish, fail) => {
        const id = createId();
        if (!id) { fail(new CharacterLibraryError('invalid', 'Не вдалося створити ID нотатки.')); return; }
        const existing = notes.get(id);
        existing.onsuccess = () => {
          if (existing.result) { fail(new CharacterLibraryError('conflict', 'ID нотатки вже існує.')); return; }
          const now = new Date().toISOString();
          const note: JournalNote = { schemaVersion: 1, id, characterId, title: title.trim(), body: '', pinned: false, createdAt: now, updatedAt: now, revision: 0 };
          notes.put(note);
          finish(note);
        };
      });
    },
    update(characterId: string, id: string, expectedRevision: number, change: Pick<JournalNote, 'title' | 'body' | 'pinned'>): Promise<JournalNote> {
      checkFields(change.title, change.body);
      if (typeof change.pinned !== 'boolean') throw new CharacterLibraryError('invalid', 'Невірний стан закріплення.');
      return transact(characterId, 'readwrite', (notes, _quick, finish, fail) => {
        const request = notes.get(id);
        request.onsuccess = () => {
          if (!request.result) { fail(new CharacterLibraryError('invalid', 'Нотатку не знайдено.')); return; }
          try {
            const previous = validateNote(request.result, characterId);
            if (previous.revision !== expectedRevision) { fail(new CharacterLibraryError('conflict', 'Нотатку змінено в іншій вкладці. Збережіть свій текст і оновіть сторінку.')); return; }
            const next: JournalNote = { ...previous, title: change.title.trim(), body: change.body, pinned: change.pinned, revision: previous.revision + 1, updatedAt: new Date().toISOString() };
            notes.put(next);
            finish(next);
          } catch (error) { fail(error); }
        };
      });
    },
    remove(characterId: string, id: string, expectedRevision: number): Promise<void> {
      return transact(characterId, 'readwrite', (notes, _quick, finish, fail) => {
        const request = notes.get(id);
        request.onsuccess = () => {
          if (!request.result) { fail(new CharacterLibraryError('invalid', 'Нотатку не знайдено.')); return; }
          try {
            const previous = validateNote(request.result, characterId);
            if (previous.revision !== expectedRevision) { fail(new CharacterLibraryError('conflict', 'Нотатку змінено в іншій вкладці.')); return; }
            notes.delete(id);
            finish(undefined);
          } catch (error) { fail(error); }
        };
      });
    },
    getQuick(characterId: string): Promise<QuickNote> {
      return transact(characterId, 'readonly', (_notes, quick, finish, fail) => {
        const request = quick.get(characterId);
        request.onsuccess = () => {
          try { finish(request.result ? validateQuick(request.result, characterId) : { schemaVersion: 1, characterId, body: '', updatedAt: null, revision: 0 }); }
          catch (error) { fail(error); }
        };
      });
    },
    saveQuick(characterId: string, expectedRevision: number, body: string): Promise<QuickNote> {
      if (!validText(body, MAX_BODY)) throw new CharacterLibraryError('invalid', 'Швидка нотатка не може перевищувати 20 000 символів.');
      return transact(characterId, 'readwrite', (_notes, quick, finish, fail) => {
        const request = quick.get(characterId);
        request.onsuccess = () => {
          try {
            const previous = request.result ? validateQuick(request.result, characterId) : { schemaVersion: 1 as const, characterId, body: '', updatedAt: null, revision: 0 };
            if (previous.revision !== expectedRevision) { fail(new CharacterLibraryError('conflict', 'Швидку нотатку змінено в іншій вкладці.')); return; }
            const next: QuickNote = { ...previous, body, updatedAt: new Date().toISOString(), revision: previous.revision + 1 };
            quick.put(next);
            finish(next);
          } catch (error) { fail(error); }
        };
      });
    },
  };
}
