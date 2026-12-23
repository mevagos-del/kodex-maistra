import type { CharacterBuild, CharacterRuntimeState, CharacterSnapshot, LevelEvent } from './domain';
import type { CharacterReferences } from './references';
import { CharacterLibraryError, createCharacterLibrary, type SavedCharacter } from './characterLibrary';

const DB_NAME = 'kodex-character-library';
const DB_VERSION = 2;

export function openCharacterDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('characters')) db.createObjectStore('characters', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('journalNotes')) db.createObjectStore('journalNotes', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('journalQuick')) db.createObjectStore('journalQuick', { keyPath: 'characterId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new CharacterLibraryError('storage', 'Не вдалося відкрити локальну базу персонажів.'));
    request.onblocked = () => reject(new CharacterLibraryError('storage', 'Оновлення сховища заблоковано іншою вкладкою.'));
  });
}

export function createIndexedCharacterLibrary(factory: IDBFactory, legacyStorage: Storage, references: CharacterReferences) {
  async function transact<T>(operation: (library: ReturnType<typeof createCharacterLibrary>) => T): Promise<T> {
    let db: IDBDatabase;
    try { db = await openCharacterDatabase(factory); }
    catch (error) { if (error instanceof CharacterLibraryError) throw error; throw new CharacterLibraryError('storage', 'Локальна база персонажів недоступна.'); }
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['characters', 'meta', 'journalNotes', 'journalQuick'], 'readwrite');
      const characters = tx.objectStore('characters');
      const meta = tx.objectStore('meta');
      const journalNotes = tx.objectStore('journalNotes');
      const journalQuick = tx.objectStore('journalQuick');
      let result: T;
      let failure: unknown;
      const abort = (error: unknown) => { failure = error; tx.abort(); };
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(failure ?? new CharacterLibraryError('storage', 'Не вдалося зберегти зміни персонажа.')); };
      tx.onerror = () => { failure ??= new CharacterLibraryError('storage', 'Помилка локальної бази персонажів.'); };
      const marker = meta.get('legacy-imported-v1');
      marker.onsuccess = () => {
        try {
          if (!marker.result) {
            // One transaction imports all valid legacy records and marks the migration complete.
            const legacy = createCharacterLibrary(legacyStorage, references).list();
            for (const record of legacy) characters.put(record);
            meta.put(true, 'legacy-imported-v1');
          }
          const request = characters.getAll();
          request.onsuccess = () => {
            try {
              const before = request.result as SavedCharacter[];
              let raw = JSON.stringify({ format: 'kodex-character-library', storageVersion: 1, records: before });
              const memory = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } };
              const library = createCharacterLibrary(memory, references);
              result = operation(library);
              const after = library.list();
              const previous = new Map(before.map((record) => [record.id, record]));
              const next = new Set(after.map((record) => record.id));
              for (const record of after) if (previous.get(record.id)?.revision !== record.revision) characters.put(record);
              const removed = new Set(before.filter((record) => !next.has(record.id)).map((record) => record.id));
              for (const id of removed) { characters.delete(id); journalQuick.delete(id); }
              if (removed.size) {
                const notes = journalNotes.getAll();
                notes.onsuccess = () => {
                  try {
                    for (const note of notes.result) if (removed.has(note.characterId)) journalNotes.delete(note.id);
                  } catch (error) { abort(error); }
                };
              }
            } catch (error) { abort(error); }
          };
        } catch (error) { abort(error); }
      };
    });
  }
  return {
    list: () => transact((library) => library.list()),
    load: (id: string) => transact((library) => library.load(id)),
    create: (build: CharacterBuild, runtime: CharacterRuntimeState) => transact((library) => library.create(build, runtime)),
    createWithOutcome: (build: CharacterBuild, runtime: CharacterRuntimeState) => transact((library) => library.createWithOutcome(build, runtime)),
    createIndependentCopy: (build: CharacterBuild, runtime: CharacterRuntimeState) => transact((library) => library.createIndependentCopy(build, runtime)),
    updateHp: (id: string, revision: number, hp: number) => transact((library) => library.updateHp(id, revision, hp)),
    updateRuntime: (id: string, revision: number, change: (runtime: CharacterRuntimeState, snapshot: CharacterSnapshot) => CharacterRuntimeState) => transact((library) => library.updateRuntime(id, revision, change)),
    advance: (id: string, revision: number, event: LevelEvent) => transact((library) => library.advance(id, revision, event)),
    remove: (id: string) => transact((library) => library.remove(id)),
  };
}
