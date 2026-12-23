import { useEffect, useRef, useState } from 'react';
import { createCatalogCharacterReferences } from '@/features/characters/catalogReferences';
import { createCharacterJournal, searchJournalNotes, type JournalNote, type QuickNote } from '@/features/characters/characterJournal';

const references = createCatalogCharacterReferences();
const journal = () => createCharacterJournal(window.indexedDB, window.localStorage, references);
const SAVE_DELAY = 400;
type Editor = { note: JournalNote; title: string; body: string; pinned: boolean; dirty: boolean; generation: number };
type QuickEditor = { note: QuickNote; body: string; dirty: boolean; generation: number };
type Backup = { id: string; revision: number; title: string; body: string; pinned: boolean };
type QuickBackup = { revision: number; body: string };

function message(error: unknown): string { return error instanceof Error ? error.message : 'Не вдалося зберегти журнал.'; }
function readBackup<T>(key: string): T | null {
  try { const raw = sessionStorage.getItem(key); return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
function writeBackup(key: string, value: unknown): void { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* IndexedDB save remains available. */ } }
function clearBackup(key: string): void { try { sessionStorage.removeItem(key); } catch { /* The next successful save still wins. */ } }

export function CharacterJournalTab({ characterId }: { characterId: string }) {
  const [notes, setNotes] = useState<JournalNote[] | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [quick, setQuick] = useState<QuickEditor | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState('');
  const [recoveryText, setRecoveryText] = useState('');
  const [confirm, setConfirm] = useState<'quick' | 'note' | null>(null);
  const [working, setWorking] = useState(false);
  const editorRef = useRef<Editor | null>(null);
  const quickRef = useRef<QuickEditor | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteFlight = useRef<Promise<boolean> | null>(null);
  const quickFlight = useRef<Promise<boolean> | null>(null);
  const flushRef = useRef({ note: async (): Promise<boolean> => true, quick: async (): Promise<boolean> => true });
  const selectionToken = useRef(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const createRef = useRef<HTMLButtonElement>(null);
  const confirmTrigger = useRef<HTMLButtonElement | null>(null);
  const noteBackupKey = `kodex-journal-pending-note:${characterId}`;
  const quickBackupKey = `kodex-journal-pending-quick:${characterId}`;

  function showEditor(value: Editor | null) { editorRef.current = value; setEditor(value ? { ...value } : null); }
  function showQuick(value: QuickEditor) { quickRef.current = value; setQuick({ ...value }); }
  function scheduleNote() { if (noteTimer.current) clearTimeout(noteTimer.current); noteTimer.current = setTimeout(() => { void flushNote(); }, SAVE_DELAY); }
  function scheduleQuick() { if (quickTimer.current) clearTimeout(quickTimer.current); quickTimer.current = setTimeout(() => { void flushQuick(); }, SAVE_DELAY); }

  async function flushNote(): Promise<boolean> {
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = null;
    if (noteFlight.current) { if (!await noteFlight.current) return false; return flushNote(); }
    const current = editorRef.current;
    if (!current?.dirty) return true;
    const generation = current.generation;
    const payload = { title: current.title, body: current.body, pinned: current.pinned };
    setStatus('Зберігаємо нотатку…');
    const flight = Promise.resolve().then(() => journal().update(characterId, current.note.id, current.note.revision, payload)).then((saved) => {
      setNotes((previous) => previous?.map((note) => note.id === saved.id ? saved : note) ?? null);
      if (editorRef.current?.note.id === saved.id) {
        const latest = { ...editorRef.current, note: saved, dirty: editorRef.current.generation !== generation };
        showEditor(latest);
        if (latest.dirty) { writeBackup(noteBackupKey, { id: saved.id, revision: saved.revision, title: latest.title, body: latest.body, pinned: latest.pinned }); scheduleNote(); }
        else { clearBackup(noteBackupKey); setStatus('Нотатку збережено'); }
      }
      setError('');
      return true;
    }).catch((cause: unknown) => { setStatus(''); setError(message(cause)); return false; });
    noteFlight.current = flight;
    const ok = await flight;
    noteFlight.current = null;
    return ok && (editorRef.current?.dirty ? flushNote() : true);
  }

  async function flushQuick(): Promise<boolean> {
    if (quickTimer.current) clearTimeout(quickTimer.current);
    quickTimer.current = null;
    if (quickFlight.current) { if (!await quickFlight.current) return false; return flushQuick(); }
    const current = quickRef.current;
    if (!current?.dirty) return true;
    const generation = current.generation;
    setStatus('Зберігаємо швидку нотатку…');
    const flight = journal().saveQuick(characterId, current.note.revision, current.body).then((saved) => {
      if (quickRef.current) {
        const latest = { ...quickRef.current, note: saved, dirty: quickRef.current.generation !== generation };
        showQuick(latest);
        if (latest.dirty) { writeBackup(quickBackupKey, { revision: saved.revision, body: latest.body }); scheduleQuick(); }
        else { clearBackup(quickBackupKey); setStatus('Швидку нотатку збережено'); }
      }
      setError('');
      return true;
    }).catch((cause: unknown) => { setStatus(''); setError(message(cause)); return false; });
    quickFlight.current = flight;
    const ok = await flight;
    quickFlight.current = null;
    return ok && (quickRef.current?.dirty ? flushQuick() : true);
  }

  useEffect(() => { flushRef.current = { note: flushNote, quick: flushQuick }; });

  useEffect(() => {
    let active = true;
    Promise.all([journal().list(characterId), journal().getQuick(characterId)]).then(([loaded, quickNote]) => {
      if (!active) return;
      setNotes(loaded);
      const candidate = readBackup<Backup>(`kodex-journal-pending-note:${characterId}`);
      const backup = candidate && typeof candidate.id === 'string' && Number.isSafeInteger(candidate.revision) &&
        typeof candidate.title === 'string' && typeof candidate.body === 'string' && typeof candidate.pinned === 'boolean' ? candidate : null;
      const selected = loaded.find((note) => note.id === backup?.id) ?? loaded[0];
      if (selected) {
        const matching = backup?.id === selected.id && backup.revision === selected.revision;
        showEditor({ note: selected, title: matching ? backup.title : selected.title, body: matching ? backup.body : selected.body,
          pinned: matching ? backup.pinned : selected.pinned, dirty: Boolean(matching), generation: 0 });
        if (matching) noteTimer.current = setTimeout(() => { void flushRef.current.note(); }, SAVE_DELAY);
        else if (backup) { setRecovery(`Незбережена версія нотатки «${backup.title}» має іншу ревізію. Її не перезаписано.`); setRecoveryText(`${backup.title}\n\n${backup.body}`); }
      }
      const candidateQuick = readBackup<QuickBackup>(`kodex-journal-pending-quick:${characterId}`);
      const quickBackup = candidateQuick && Number.isSafeInteger(candidateQuick.revision) && typeof candidateQuick.body === 'string' ? candidateQuick : null;
      const matchingQuick = quickBackup?.revision === quickNote.revision;
      showQuick({ note: quickNote, body: matchingQuick ? quickBackup.body : quickNote.body, dirty: Boolean(matchingQuick), generation: 0 });
      if (matchingQuick) quickTimer.current = setTimeout(() => { void flushRef.current.quick(); }, SAVE_DELAY);
      else if (quickBackup) { setRecovery((previous) => `${previous} Швидка нотатка має новішу ревізію; локальну копію не перезаписано.`.trim()); setRecoveryText((previous) => `${previous}\n\n${quickBackup.body}`.trim()); }
    }).catch((cause: unknown) => { if (active) setError(message(cause)); });
    return () => { active = false; void flushRef.current.note(); void flushRef.current.quick(); };
  }, [characterId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (confirm && dialog && !dialog.open) { dialog.showModal(); cancelRef.current?.focus(); }
    return () => { if (dialog?.open) dialog.close(); };
  }, [confirm]);
  useEffect(() => { if (working && dialogRef.current?.open) dialogRef.current.focus(); }, [working]);

  function openConfirm(kind: 'note' | 'quick', trigger: HTMLButtonElement) { confirmTrigger.current = trigger; setError(''); setConfirm(kind); }
  function closeConfirm() {
    setConfirm(null);
    const trigger = confirmTrigger.current;
    requestAnimationFrame(() => { if (trigger?.isConnected) trigger.focus(); else createRef.current?.focus(); });
  }

  function edit(change: Partial<Pick<Editor, 'title' | 'body' | 'pinned'>>) {
    if (!editorRef.current) return;
    const next = { ...editorRef.current, ...change, dirty: true, generation: editorRef.current.generation + 1 };
    showEditor(next);
    writeBackup(noteBackupKey, { id: next.note.id, revision: next.note.revision, title: next.title, body: next.body, pinned: next.pinned });
    setStatus('Незбережені зміни');
    scheduleNote();
  }
  function editQuick(body: string) {
    if (!quickRef.current) return;
    const next = { ...quickRef.current, body, dirty: true, generation: quickRef.current.generation + 1 };
    showQuick(next);
    writeBackup(quickBackupKey, { revision: next.note.revision, body });
    setStatus('Незбережені зміни');
    scheduleQuick();
  }
  async function selectNote(note: JournalNote) {
    if (editorRef.current?.note.id === note.id) return;
    const token = ++selectionToken.current;
    if (!await flushNote() || token !== selectionToken.current) return;
    showEditor({ note, title: note.title, body: note.body, pinned: note.pinned, dirty: false, generation: 0 });
    setStatus(''); setError('');
  }
  async function createNote() {
    if (!await flushNote()) return;
    setWorking(true);
    try {
      const created = await journal().create(characterId);
      setNotes((previous) => [created, ...(previous ?? [])]);
      showEditor({ note: created, title: created.title, body: '', pinned: false, dirty: false, generation: 0 });
      setQuery(''); setError(''); setStatus('Нотатку створено');
    } catch (cause) { setError(message(cause)); }
    finally { setWorking(false); }
  }
  async function confirmAction() {
    if (!confirm || working) return;
    setWorking(true);
    try {
      if (confirm === 'note' && editorRef.current) {
        if (!await flushNote()) return;
        const selected = editorRef.current;
        await journal().remove(characterId, selected.note.id, selected.note.revision);
        clearBackup(noteBackupKey);
        const remaining = (notes ?? []).filter((note) => note.id !== selected.note.id);
        setNotes(remaining);
        const next = remaining[0];
        showEditor(next ? { note: next, title: next.title, body: next.body, pinned: next.pinned, dirty: false, generation: 0 } : null);
        setStatus('Нотатку видалено');
      } else if (confirm === 'quick' && quickRef.current) {
        if (quickTimer.current) clearTimeout(quickTimer.current);
        if (quickFlight.current && !await quickFlight.current) return;
        const saved = await journal().saveQuick(characterId, quickRef.current.note.revision, '');
        showQuick({ note: saved, body: '', dirty: false, generation: 0 });
        clearBackup(quickBackupKey);
        setStatus('Швидку нотатку очищено');
      }
      closeConfirm(); setError('');
    } catch (cause) { setError(message(cause)); cancelRef.current?.focus(); }
    finally { setWorking(false); }
  }

  const filtered = searchJournalNotes(notes ?? [], query);

  return <section className="character-journal" aria-label="Особистий журнал">
    <header className="character-journal-head"><div><h2>Журнал</h2><p>Особисті нотатки цього персонажа зберігаються лише в цьому браузері.</p></div><button ref={createRef} type="button" disabled={working || notes === null} onClick={() => void createNote()}>Нова нотатка</button></header>
    {error && <p className="character-error" role="alert">{error}</p>}
    {recovery && <p className="character-error" role="alert">{recovery}</p>}
    {recoveryText && <details className="character-journal-recovery"><summary>Показати незбережену локальну копію для відновлення</summary><textarea aria-label="Незбережений текст для копіювання" readOnly value={recoveryText} rows={6} /></details>}
    {status && <p className="character-journal-status" role="status">{status}</p>}
    {notes === null || quick === null ? !error && <p role="status">Завантаження журналу…</p> : <>
      <div className="character-journal-layout"><aside className="character-journal-list"><label>Пошук нотаток<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label><small>Знайдено: {filtered.length}</small>
        {notes.length === 0 ? <p>Нотаток ще немає.</p> : filtered.length === 0 ? <p>За пошуком нічого не знайдено.</p> : <ul>{filtered.map((note) => <li key={note.id}><button type="button" className={editor?.note.id === note.id ? 'is-selected' : ''} aria-pressed={editor?.note.id === note.id} onClick={() => void selectNote(note)}><strong>{note.pinned ? '★ ' : ''}{note.title}</strong><span>{new Date(note.updatedAt).toLocaleString('uk-UA')}</span></button></li>)}</ul>}
      </aside>
      <div className="character-journal-editor">{editor ? <><div className="character-journal-editor-head"><small>Створено: {new Date(editor.note.createdAt).toLocaleString('uk-UA')} · Оновлено: {new Date(editor.note.updatedAt).toLocaleString('uk-UA')}</small><div><button type="button" aria-pressed={editor.pinned} onClick={() => edit({ pinned: !editor.pinned })}>{editor.pinned ? 'Відкріпити' : 'Закріпити'}</button><button type="button" onClick={(event) => openConfirm('note', event.currentTarget)}>Видалити нотатку</button></div></div><label>Назва<input value={editor.title} maxLength={160} onChange={(event) => edit({ title: event.target.value })} /></label><label>Текст<textarea value={editor.body} maxLength={20000} rows={12} onChange={(event) => edit({ body: event.target.value })} /></label></> : <p>Виберіть нотатку або створіть нову.</p>}</div></div>
      <section className="character-journal-quick"><div><h2>Швидка нотатка</h2><button type="button" disabled={!quick.body || working} onClick={(event) => openConfirm('quick', event.currentTarget)}>Очистити</button></div><label>Текст швидкої нотатки<textarea value={quick.body} maxLength={20000} rows={4} onChange={(event) => editQuick(event.target.value)} /></label></section>
    </>}
    {confirm && <dialog ref={dialogRef} tabIndex={-1} className="character-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="journal-confirm-title" aria-describedby="journal-confirm-description" onCancel={(event) => { event.preventDefault(); if (!working) closeConfirm(); }} onKeyDown={(event) => {
      if (event.key !== 'Tab' || working) return;
      const cancel = cancelRef.current;
      const action = dialogRef.current?.querySelector<HTMLButtonElement>('.character-delete-actions button:last-child');
      if (!cancel || !action) return;
      if (event.shiftKey && document.activeElement === cancel) { event.preventDefault(); action.focus(); }
      else if (!event.shiftKey && document.activeElement === action) { event.preventDefault(); cancel.focus(); }
    }}><h2 id="journal-confirm-title">{confirm === 'note' ? 'Видалити нотатку?' : 'Очистити швидку нотатку?'}</h2><p id="journal-confirm-description">{confirm === 'note' ? `«${editor?.title}» буде видалено назавжди.` : 'Текст швидкої нотатки буде видалено назавжди.'}</p>{error && <p className="character-error" role="alert">{error}</p>}<div className="character-delete-actions"><button ref={cancelRef} type="button" disabled={working} onClick={closeConfirm}>Скасувати</button><button type="button" disabled={working} onClick={() => void confirmAction()}>{confirm === 'note' ? 'Видалити нотатку' : 'Очистити нотатку'}</button></div></dialog>}
  </section>;
}
