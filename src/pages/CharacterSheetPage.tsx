import { AbilityIcon } from './AbilityIcon';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ABILITIES, type ContentId, type LevelEvent } from '@/features/characters/domain';
import { createCatalogCharacterReferences } from '@/features/characters/catalogReferences';
import type { SavedCharacter } from '@/features/characters/characterLibrary';
import { createIndexedCharacterLibrary } from '@/features/characters/characterIndexedStore';
import { grantFiendBlessing, setResourceRemaining, type RestKind } from '@/features/characters/characterResources';
import { CharacterFeaturesTab } from './CharacterFeaturesTab';
import { CharacterSpellsTab } from './CharacterSpellsTab';
import { CharacterInventoryTab } from './CharacterInventoryTab';
import { CharacterJournalTab } from './CharacterJournalTab';
import { addCatalogItem, addCustomItem, editCustomItem, removeInventoryItem, setCurrency, setItemEquipped, setItemQuantity, type Denomination } from '@/features/characters/characterInventory';
import { restWithChoices, type RestSelection, prepareAfterLongRest, memorizeAfterShortRest, recoverArcaneSlots, recoverPactSlotsWithCunning, setFavoriteSpell, toggleSpellSlot, characterSpells, type ArcaneRecoverySlot } from '@/features/characters/characterSpells';
import { ABILITY_NAMES, SKILL_NAMES, armorName, characterIdentity, itemName, sheetValue, signed, toolName, weaponTrainingName } from '@/features/characters/characterDisplay';
import { deriveSupportedCharacter } from '@/features/characters/fighterProgression';
import { CharacterLevelUp } from './CharacterLevelUp';
import { appRoutes } from '@/routes/appRoutes';
import './character-sheet.css';

const references = createCatalogCharacterReferences();
const tabs = ['Персонаж', 'Особливості', 'Заклинання', 'Інвентар', 'Журнал'];
const tabValues = ['character', 'features', 'spells', 'inventory', 'journal'] as const;
type SheetTab = (typeof tabValues)[number];
const library = () => createIndexedCharacterLibrary(window.indexedDB, window.localStorage, references);

function visibleTab(value: string | null): SheetTab {
  return tabValues.find((tab) => tab === value) ?? 'character';
}

function positionActiveTab(nav: HTMLElement, tab: SheetTab) {
  const active = nav.querySelector<HTMLElement>(`[data-sheet-tab="${tab}"]`);
  if (!active) return;
  const navBounds = nav.getBoundingClientRect();
  const activeBounds = active.getBoundingClientRect();
  const inset = 8;
  const shift = activeBounds.right > navBounds.right - inset ? activeBounds.right - navBounds.right + inset
    : activeBounds.left < navBounds.left + inset ? activeBounds.left - navBounds.left - inset : 0;
  if (shift) nav.scrollLeft += shift;
}

export function CharacterSheetPage() {
  const { id = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = visibleTab(searchParams.get('tab'));
  const [record, setRecord] = useState<SavedCharacter | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [equipmentError, setEquipmentError] = useState<{ entryId: string; message: string } | null>(null);
  const [hpInput, setHpInput] = useState('');
  const [tempHpInput, setTempHpInput] = useState('');
  const [scrollHints, setScrollHints] = useState({ left: false, right: false });
  const tabNavRef = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  const [levelUpOpen, setLevelUpOpen] = useState(false);
  const busyRef = useRef(false);
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  const updateScrollHints = () => {
    const nav = tabNavRef.current;
    if (!nav) return;
    const left = nav.scrollLeft > 1;
    const right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1;
    setScrollHints((current) => current.left === left && current.right === right ? current : { left, right });
  };
  useLayoutEffect(() => {
    const nav = tabNavRef.current;
    if (!nav) return;
    positionActiveTab(nav, tab);
    updateScrollHints();
  }, [tab, record?.id]);
  useEffect(() => {
    const nav = tabNavRef.current;
    if (!nav) return;
    const onResize = () => { positionActiveTab(nav, tab); updateScrollHints(); };
    const observer = new ResizeObserver(onResize);
    observer.observe(nav);
    window.addEventListener('resize', onResize);
    return () => { observer.disconnect(); window.removeEventListener('resize', onResize); };
  }, [tab, record?.id]);
  function selectTab(value: SheetTab) {
    if (tab === value && searchParams.get('tab') === (value === 'character' ? null : value)) return;
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value === 'character') next.delete('tab'); else next.set('tab', value);
      return next;
    }, { preventScrollReset: true });
  }
  useEffect(() => {
    let active = true;
    const refresh = async () => { try { const found = await library().load(id); if (active) { setRecord(found); setHpInput(String(found?.runtime.currentHp ?? '')); setTempHpInput(String(found?.runtime.temporaryHp ?? '')); setError(''); } } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Не вдалося відкрити лист персонажа.'); } };
    refresh();
    window.addEventListener('storage', refresh);
    return () => { active = false; window.removeEventListener('storage', refresh); };
  }, [id]);

  async function mutate(change: (current: SavedCharacter) => Promise<SavedCharacter>, equipmentEntryId?: string) {
    if (!record || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    setEquipmentError(null);
    try { const updated = await change(record); setRecord(updated); setHpInput(String(updated.runtime.currentHp)); setTempHpInput(String(updated.runtime.temporaryHp)); setError(''); }
    catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Не вдалося зберегти зміни персонажа.';
      if (equipmentEntryId) setEquipmentError({ entryId: equipmentEntryId, message }); else setError(message);
    }
    finally { busyRef.current = false; setBusy(false); }
  }
  const setHp = (value: number) => mutate((current) => library().updateHp(current.id, current.revision, value));
  const setTemporaryHp = (value: number) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime) => ({ ...runtime, temporaryHp: value })));
  const setResource = (resourceId: string, next: number) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime, snapshot) => setResourceRemaining(runtime, snapshot, resourceId, next)));
  const useFiendBlessing = () => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime, snapshot) => grantFiendBlessing(runtime, snapshot)));
  const takeRest = (kind: RestKind, restorePoints = 0, picks: RestSelection = {}) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime, snapshot) => restWithChoices(current.build, runtime, snapshot, kind, restorePoints, picks)));
  const spendSlot = (level: string, index: number) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime, snapshot) => toggleSpellSlot(runtime, snapshot, level, index)));
  const favoriteSpell = (spellId: ContentId) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime, snapshot) => setFavoriteSpell(runtime, characterSpells(current.build, snapshot), spellId)));
  const prepareSpells = (selected: readonly ContentId[], rest: 'long' | 'short') => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime, snapshot) => rest === 'long' ? prepareAfterLongRest(runtime, snapshot, current.build, selected) : memorizeAfterShortRest(runtime, snapshot, current.build, selected)));
  const recoverSlots = (selected: readonly ArcaneRecoverySlot[]) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime, snapshot) => recoverArcaneSlots(runtime, snapshot, selected)));
  const useMagicalCunning = () => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime, snapshot) => recoverPactSlotsWithCunning(runtime, snapshot)));
  const addItem = (itemId: ContentId, quantity: number) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime) => addCatalogItem(runtime, references, itemId, quantity)));
  const addCustom = (name: string, detail: string, quantity: number) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime) => addCustomItem(runtime, name, detail, quantity)));
  const changeQuantity = (entryId: string, quantity: number) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime) => setItemQuantity(runtime, entryId, quantity)));
  const editCustom = (entryId: string, name: string, detail: string, quantity: number) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime) => editCustomItem(runtime, entryId, name, detail, quantity)));
  const removeItem = (entryId: string) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime) => removeInventoryItem(runtime, entryId)));
  const equipItem = (entryId: string, equipped: boolean) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime) => setItemEquipped(runtime, references, entryId, equipped)), entryId);
  const changeCurrency = (unit: Denomination, amount: number) => mutate((current) => library().updateRuntime(current.id, current.revision, (runtime) => setCurrency(runtime, unit, amount)));
  const advance = (event: LevelEvent) => mutate(async (current) => {
    const next = await library().advance(current.id, current.revision, event);
    setLevelUpOpen(false);
    return next;
  });

  if (record === undefined || (record && record.id !== id)) return <main className="character-page">{error ? <p className="character-error" role="alert">{error}</p> : <p role="status">Завантаження листа…</p>}</main>;
  if (!record) return <main className="character-page"><Link to={appRoutes.characters}>← Мої персонажі</Link><p className="character-error" role="alert">{error || 'Персонажа не знайдено.'}</p></main>;
  const snapshot = deriveSupportedCharacter(record.build, references, record.runtime);
  const identity = characterIdentity(record.build);
  const base = snapshot.baseProficiencies?.status === 'resolved' ? snapshot.baseProficiencies.value : null;
  const skills = snapshot.skills.status === 'resolved' ? snapshot.skills.value : null;
  const expertise = new Set([...(record.build.choices.find((choice) => choice.requirementId === 'class:rogue:expertise')?.selectedIds ?? []),
    ...(record.build.levels[1]?.choices.find(choice => ['class:ranger:expertise', 'class:bard:expertise'].includes(choice.requirementId))?.selectedIds ?? []),
    ...(record.build.levels[1]?.choices.find((choice) => choice.requirementId === 'class:wizard:scholar')?.selectedIds ?? [])]);

  return <main className="character-page">
    <Link className="character-back" to={appRoutes.characters}>← Мої персонажі</Link>
    <header className="character-page-head"><div><span className="character-eyebrow">Лист персонажа · SRD 5.2.1</span><h1>{record.build.name}</h1><p>{identity.className} · рівень {snapshot.level} · {identity.speciesName} · {identity.backgroundName}</p></div>
      {(['class:fighter', 'class:wizard', 'class:warlock'].includes(record.build.levels[0]?.class.id ?? '') && snapshot.level < 5 ||
        record.build.levels[0]?.class.id === 'class:rogue' && snapshot.level < 5 && !!references.classes['class:rogue']?.rogueLevels ||
        snapshot.level < 5 && !!references.classes[record.build.levels[0].class.id]?.martialLevels ||
        snapshot.level < 5 && !!references.classes[record.build.levels[0].class.id]?.preparedLevels) &&
        !!record.build.species && !!references.species[record.build.species.id]?.choiceRequirements
        ? <button type="button" className="character-action" disabled={busy} onClick={() => setLevelUpOpen(true)}>Підвищити рівень</button>
        : <small className="character-level-up-note">{snapshot.level >= 5 ? 'Наступний рівень поки недоступний.' : 'Підвищення рівня цього класу або виду поки недоступне.'}</small>}
    </header>
    {levelUpOpen && <CharacterLevelUp key={`${record.id}:${snapshot.level}`} record={record} references={references} busy={busy} onConfirm={advance} onCancel={() => setLevelUpOpen(false)} />}
    <div className={`character-tabs-shell${scrollHints.left ? ' can-scroll-left' : ''}${scrollHints.right ? ' can-scroll-right' : ''}`}><nav ref={tabNavRef} className="character-tabs" aria-label="Розділи листа" onScroll={updateScrollHints}>{tabs.map((title, index) => { const value = tabValues[index]; return <button type="button" key={value} data-sheet-tab={value} className={tab === value ? 'is-active' : ''} aria-current={tab === value ? 'page' : undefined} onClick={() => selectTab(value)}>{title}</button>; })}</nav></div>
    {error && <p className="character-error" role="alert">{error}</p>}
    {tab === 'features' ? <CharacterFeaturesTab build={record.build} runtime={record.runtime} snapshot={snapshot} onResource={setResource} onRest={takeRest} onFiendBlessing={useFiendBlessing} busy={busy} /> : tab === 'spells' ? <CharacterSpellsTab build={record.build} runtime={record.runtime} snapshot={snapshot} onSlot={spendSlot} onFavorite={favoriteSpell} onPrepare={prepareSpells} onRecover={recoverSlots} onMagicalCunning={useMagicalCunning} busy={busy} /> : tab === 'inventory' ? <CharacterInventoryTab runtime={record.runtime} snapshot={snapshot} busy={busy} onAdd={addItem} onAddCustom={addCustom} onQuantity={changeQuantity} onEditCustom={editCustom} onRemove={removeItem} onEquip={equipItem} onCurrency={changeCurrency} equipmentError={equipmentError} /> : tab === 'journal' ? <CharacterJournalTab key={record.id} characterId={record.id} /> : <>
    <section className="character-stats" aria-label="Основні показники">
      <div><small>Хіти</small><strong>{record.runtime.currentHp} / {sheetValue(snapshot.hpMaximum)}</strong><div className="character-hp-controls"><button type="button" aria-label="Зменшити поточні хіти на один" onClick={() => setHp((record.runtime.currentHp ?? 0) - 1)}>−</button><label>Поточні хіти<input type="number" min="0" max={snapshot.hpMaximum.status === 'resolved' ? snapshot.hpMaximum.value : undefined} value={hpInput} onChange={(event) => setHpInput(event.target.value)}/></label><button type="button" aria-label="Застосувати поточні хіти" onClick={() => setHp(hpInput.trim() ? Number(hpInput) : Number.NaN)}>Зберегти</button><button type="button" aria-label="Збільшити поточні хіти на один" onClick={() => setHp((record.runtime.currentHp ?? 0) + 1)}>+</button></div>{snapshot.classFeatures?.status === 'resolved' && snapshot.classFeatures.value.some((entry) => entry.id === 'feature:warlock-fiend-dark-one-s-blessing') && <div className="character-hp-controls"><label>Тимчасові хіти<input type="number" min="0" step="1" value={tempHpInput} onChange={(event) => setTempHpInput(event.target.value)} /></label><button type="button" disabled={busy} onClick={() => setTemporaryHp(tempHpInput.trim() ? Number(tempHpInput) : Number.NaN)}>Зберегти тимчасові хіти</button></div>}</div>
      <div><small>Клас захисту</small><strong>{sheetValue(snapshot.armorClass)}</strong></div><div><small>Ініціатива</small><strong>{snapshot.initiative?.status === 'resolved' ? signed(snapshot.initiative.value) : 'Не визначено'}</strong>{snapshot.initiativeAdvantage?.status === 'resolved' && snapshot.initiativeAdvantage.value && <small>Перевага (Чемпіон)</small>}</div><div><small>Швидкість</small><strong>{sheetValue(snapshot.speedFeet, ' фт.')}</strong>{snapshot.climbSpeedFeet?.status === 'resolved' && <small>Лазіння: {snapshot.climbSpeedFeet.value} фт.</small>}</div><div><small>Бонус майстерності</small><strong>{snapshot.proficiencyBonus.status === 'resolved' ? signed(snapshot.proficiencyBonus.value) : 'Не визначено'}</strong></div>
    </section>
    <div className="character-sheet-grid"><section><h2>Характеристики</h2><div className="character-abilities">{ABILITIES.map((ability) => <div key={ability}><span><AbilityIcon id={ability} />{ABILITY_NAMES[ability]}</span><strong>{snapshot.abilities.status === 'resolved' ? snapshot.abilities.value[ability] : '—'}</strong><small>{snapshot.abilityModifiers.status === 'resolved' ? signed(snapshot.abilityModifiers.value[ability]) : 'Не визначено'}</small></div>)}</div><h2>Ряткидки</h2><ul className="character-lines">{ABILITIES.map((ability) => <li key={ability}><span>{ABILITY_NAMES[ability]}{record.build.levels.some((level) => references.classes[level.class.id]?.savingThrowIds?.includes(ability)) ? ' · володіння' : ''}</span><strong>{snapshot.savingThrows?.status === 'resolved' ? signed(snapshot.savingThrows.value[ability]) : 'Не визначено'}</strong></li>)}</ul></section>
      <section><h2>Навички</h2><ul className="character-lines">{Object.entries(SKILL_NAMES).map(([slug, name]) => { const id = `skill:${slug}` as ContentId; const status = expertise.has(id) ? 'Експертиза' : base?.skills.includes(id) ? 'Володіння' : ''; const athlete = slug === 'athletics' && snapshot.athleticsAdvantage?.status === 'resolved' && snapshot.athleticsAdvantage.value; return <li key={slug}><span>{name}{status && <small> · {status}</small>}{athlete && <small> · Перевага (Чемпіон)</small>}</span><strong>{skills ? signed(skills[id]) : 'Не визначено'}</strong></li>; })}</ul><h2>Володіння</h2>{base ? <dl className="character-proficiencies"><dt>Обладунки</dt><dd>{base.armor.map(armorName).join(', ') || 'Немає'}</dd><dt>Зброя</dt><dd>{base.weapons.map(weaponTrainingName).join(', ') || 'Немає'}</dd><dt>Інструменти</dt><dd>{base.tools.map(toolName).join(', ') || 'Немає'}</dd></dl> : <p>Не визначено</p>}</section>
    </div>
    <section className="character-attacks"><h2>Атаки</h2>{snapshot.attacksPerAction?.status === 'resolved' && <p>Атак за дію Атака: {snapshot.attacksPerAction.value}{snapshot.criticalHitMinimum?.status === 'resolved' && snapshot.criticalHitMinimum.value < 20 ? ` · критичне влучання: ${snapshot.criticalHitMinimum.value}–20` : ''}</p>}{snapshot.weaponAttacks?.status === 'resolved' ? snapshot.weaponAttacks.value.length ? <ul className="character-lines">{snapshot.weaponAttacks.value.map((attack, index) => <li key={`${attack.itemId}:${index}`}><span>{itemName(attack.itemId)}<small> · {attack.damage}{attack.alternateDamage ? ` / ${attack.alternateDamage}` : ''}</small></span><strong>{signed(attack.attackModifier)}</strong></li>)}</ul> : <p>Немає перевірених атак для поточного спорядження.</p> : <p>Атаки ще не визначено.</p>}</section></>}
  </main>;
}
