import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createCatalogCharacterReferences } from '@/features/characters/catalogReferences';
import type { SavedCharacter } from '@/features/characters/characterLibrary';
import { createIndexedCharacterLibrary } from '@/features/characters/characterIndexedStore';
import { characterIdentity, sheetValue } from '@/features/characters/characterDisplay';
import { deriveSupportedCharacter } from '@/features/characters/fighterProgression';
import { appRoutes } from '@/routes/appRoutes';
import './character-sheet.css';

const references = createCatalogCharacterReferences();
const library = () => createIndexedCharacterLibrary(window.indexedDB, window.localStorage, references);

export function MyCharactersPage() {
  const [records, setRecords] = useState<SavedCharacter[] | null>(null);
  const [error, setError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<SavedCharacter | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const refresh = async () => { try { setRecords(await library().list()); setError(''); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не вдалося відкрити персонажів.'); } };
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (pendingDelete && dialog && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    }
    return () => { if (dialog?.open) dialog.close(); };
  }, [pendingDelete]);

  useEffect(() => {
    if (deleting) dialogRef.current?.focus();
  }, [deleting]);

  function closeDelete() {
    setPendingDelete(null);
    setDeleteError('');
    setDeleting(false);
    const trigger = triggerRef.current;
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus();
      else headingRef.current?.focus();
    });
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await library().remove(pendingDelete.id);
      setRecords((current) => current?.filter((record) => record.id !== pendingDelete.id) ?? null);
      setError('');
      closeDelete();
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : 'Не вдалося видалити персонажа.');
      setDeleting(false);
      cancelRef.current?.focus();
    }
  }

  return <main className="character-page">
    <header className="character-page-head"><div><span className="character-eyebrow">Персонажі · локально на цьому пристрої</span><h1 ref={headingRef} tabIndex={-1}>Мої персонажі</h1></div><Link className="character-action" to={`${appRoutes.characterBuilder}?fresh=1`}>Створити персонажа</Link></header>
    {error && <p className="character-error" role="alert">{error}</p>}
    {records === null && !error && <p role="status">Завантаження персонажів…</p>}
    {records?.length === 0 && <div className="character-empty"><h2>Персонажів ще немає</h2><p>Створені персонажі зберігатимуться в цьому браузері.</p><Link to={`${appRoutes.characterBuilder}?fresh=1`}>Створити першого персонажа</Link></div>}
    {records && records.length > 0 && <ul className="character-list">{records.map((record) => {
      const identity = characterIdentity(record.build);
      const snapshot = deriveSupportedCharacter(record.build, references, record.runtime);
      return <li key={record.id} className="character-list-item"><div><h2><Link to={`/characters/${record.id}`}>{record.build.name}</Link></h2><p>{identity.className} · рівень {snapshot.level} · {identity.speciesName} · {identity.backgroundName}</p><small>Оновлено: {new Date(record.updatedAt).toLocaleString('uk-UA')}</small></div><dl><div><dt>Хіти</dt><dd>{record.runtime.currentHp}/{sheetValue(snapshot.hpMaximum)}</dd></div><div><dt>КЗ</dt><dd>{sheetValue(snapshot.armorClass)}</dd></div><div><dt>Швидкість</dt><dd>{sheetValue(snapshot.speedFeet, ' фт.')}</dd></div></dl><div className="character-list-actions"><Link to={`/characters/${record.id}`}>Відкрити лист</Link><button type="button" onClick={(event) => { triggerRef.current = event.currentTarget; setDeleteError(''); setPendingDelete(record); }}>Видалити</button></div></li>;
    })}</ul>}
    {pendingDelete && <dialog ref={dialogRef} tabIndex={-1} className="character-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="character-delete-title" aria-describedby="character-delete-description" onCancel={(event) => { event.preventDefault(); if (!deleting) closeDelete(); }} onKeyDown={(event) => {
      if (event.key !== 'Tab' || deleting) return;
      const cancel = cancelRef.current;
      const confirm = dialogRef.current?.querySelector<HTMLButtonElement>('.character-delete-actions button:last-child');
      if (!cancel || !confirm) return;
      if (event.shiftKey && document.activeElement === cancel) { event.preventDefault(); confirm.focus(); }
      else if (!event.shiftKey && document.activeElement === confirm) { event.preventDefault(); cancel.focus(); }
    }}>
      <h2 id="character-delete-title">Видалити персонажа?</h2>
      <p id="character-delete-description">«{pendingDelete.build.name}» буде видалено назавжди з цього пристрою. Цю дію не можна скасувати.</p>
      {deleteError && <p className="character-error" role="alert">{deleteError}</p>}
      <div className="character-delete-actions"><button ref={cancelRef} type="button" disabled={deleting} onClick={closeDelete}>Скасувати</button><button type="button" disabled={deleting} onClick={confirmDelete}>Видалити персонажа</button></div>
    </dialog>}
  </main>;
}
