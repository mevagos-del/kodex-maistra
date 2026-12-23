import { useMemo, useState } from 'react';
import type { CharacterRuntimeState, CharacterSnapshot, ContentId, InventoryEntry } from '@/features/characters/domain';
import { catalogInventoryItem, catalogInventoryItems, inventoryWeight, parseWeightPounds, type Denomination } from '@/features/characters/characterInventory';
import { createCatalogCharacterReferences } from '@/features/characters/catalogReferences';

const catalog = catalogInventoryItems(createCatalogCharacterReferences());
const denominations: { id: Denomination; label: string }[] = [
  { id: 'pp', label: 'Платина' }, { id: 'gp', label: 'Золото' }, { id: 'ep', label: 'Електрум' },
  { id: 'sp', label: 'Срібло' }, { id: 'cp', label: 'Мідь' },
];

type Props = {
  runtime: CharacterRuntimeState; snapshot: CharacterSnapshot; busy: boolean;
  onAdd: (id: ContentId, quantity: number) => void;
  onAddCustom: (name: string, detail: string, quantity: number) => void;
  onQuantity: (id: string, quantity: number) => void;
  onEditCustom: (id: string, name: string, detail: string, quantity: number) => void;
  onRemove: (id: string) => void;
  onEquip: (id: string, equipped: boolean) => void;
  onCurrency: (unit: Denomination, amount: number) => void;
  equipmentError?: { entryId: string; message: string } | null;
};

function itemTitle(entry: InventoryEntry): string { return entry.customName ?? (entry.item && catalogInventoryItem(entry.item.id)?.nameUk) ?? 'Предмет'; }
function itemCategory(entry: InventoryEntry): string { return entry.item ? catalogInventoryItem(entry.item.id)?.category ?? 'Каталог' : 'Власне'; }
function itemWeight(entry: InventoryEntry): number | null { return entry.item ? parseWeightPounds(catalogInventoryItem(entry.item.id)?.weight ?? '') : null; }
function canEquip(entry: InventoryEntry): boolean { const item = entry.item && catalogInventoryItem(entry.item.id); return Boolean(item && (item.weaponCategory || item.armorCategory) && entry.quantity === 1); }

function InventoryRow({ entry, busy, onQuantity, onEditCustom, onRemove, onEquip, equipmentError }: Pick<Props, 'busy' | 'onQuantity' | 'onEditCustom' | 'onRemove' | 'onEquip' | 'equipmentError'> & { entry: InventoryEntry }) {
  const [quantity, setQuantity] = useState(String(entry.quantity));
  const [name, setName] = useState(entry.customName ?? '');
  const [detail, setDetail] = useState(entry.detail ?? '');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const item = entry.item && catalogInventoryItem(entry.item.id);
  const weight = itemWeight(entry);
  return <li className="character-inventory-row">
    <details><summary><strong>{itemTitle(entry)}</strong><span>{itemCategory(entry)} · {entry.equipped ? 'Екіпіровано' : 'При собі'} · {weight === null ? 'Вага не визначена' : `${weight} фнт. × ${entry.quantity} = ${weight * entry.quantity} фнт.`}</span></summary>
      {item?.fullDescription || item?.shortDescription ? <p>{item.fullDescription || item.shortDescription}</p> : entry.customName ? <p>{entry.detail || 'Опис не додано.'}</p> : <p>Опису в каталозі немає.</p>}
      {item?.weaponProperties?.length ? <p>Властивості: {item.weaponProperties.join(', ')}</p> : null}
      {item?.properties?.length ? <p>{item.properties.map((property) => property.nameUk).join(', ')}</p> : null}
    </details>
    <div className="character-inventory-row-actions">
      {entry.customName && !entry.item ? <div className="character-inventory-custom-edit"><label>Назва<input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} /></label><label>Опис<input value={detail} onChange={(event) => setDetail(event.target.value)} maxLength={1000} /></label></div> : null}
      <label>Кількість<input type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
      <button type="button" disabled={busy || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1} onClick={() => entry.customName && !entry.item ? onEditCustom(entry.id, name, detail, Number(quantity)) : onQuantity(entry.id, Number(quantity))}>Зберегти</button>
      {canEquip(entry) && <button type="button" disabled={busy} aria-pressed={entry.equipped} aria-describedby={equipmentError?.entryId === entry.id ? `equipment-error-${entry.id}` : undefined} onClick={() => onEquip(entry.id, !entry.equipped)}>{entry.equipped ? 'Зняти' : 'Екіпірувати'}</button>}
      {!confirmRemove ? <button type="button" disabled={busy} onClick={() => setConfirmRemove(true)}>Вилучити</button> : <span className="character-inventory-confirm"><span>Вилучити «{itemTitle(entry)}»?</span><button type="button" disabled={busy} onClick={() => onRemove(entry.id)}>Так, вилучити</button><button type="button" onClick={() => setConfirmRemove(false)}>Скасувати</button></span>}
    </div>
    {equipmentError?.entryId === entry.id && <p id={`equipment-error-${entry.id}`} className="character-inventory-row-error" role="alert">{equipmentError.message}</p>}
  </li>;
}

export function CharacterInventoryTab({ runtime, snapshot, busy, onAdd, onAddCustom, onQuantity, onEditCustom, onRemove, onEquip, onCurrency, equipmentError }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<'name' | 'category' | 'weight'>('name');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [addQuantity, setAddQuantity] = useState('1');
  const [customName, setCustomName] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [customQuantity, setCustomQuantity] = useState('1');
  const [currencyInputs, setCurrencyInputs] = useState<Record<Denomination, string>>(() => Object.fromEntries(denominations.map(({ id }) => [id, String(runtime.currencies[id])])) as Record<Denomination, string>);
  const categories = [...new Set(runtime.inventory.map(itemCategory))].sort((a, b) => a.localeCompare(b, 'uk'));
  const rows = useMemo(() => runtime.inventory.filter((entry) => (category === 'all' || itemCategory(entry) === category) && `${itemTitle(entry)} ${entry.item ? catalogInventoryItem(entry.item.id)?.nameOriginal ?? '' : ''}`.toLocaleLowerCase('uk').includes(query.trim().toLocaleLowerCase('uk'))).sort((a, b) => sort === 'weight' ? (itemWeight(a) ?? Number.POSITIVE_INFINITY) - (itemWeight(b) ?? Number.POSITIVE_INFINITY) || itemTitle(a).localeCompare(itemTitle(b), 'uk') : sort === 'category' ? itemCategory(a).localeCompare(itemCategory(b), 'uk') || itemTitle(a).localeCompare(itemTitle(b), 'uk') : itemTitle(a).localeCompare(itemTitle(b), 'uk')), [runtime.inventory, category, query, sort]);
  const matches = useMemo(() => catalog.filter((item) => `${item.nameUk} ${item.nameOriginal}`.toLocaleLowerCase('uk').includes(catalogQuery.trim().toLocaleLowerCase('uk'))).slice(0, 60), [catalogQuery]);
  const weight = inventoryWeight(runtime, snapshot);
  const equipped = runtime.inventory.filter((entry) => entry.equipped);
  const attacks = snapshot.weaponAttacks?.status === 'resolved' ? snapshot.weaponAttacks.value : [];

  return <div className="character-inventory">
    <div className="character-inventory-main">
      <section className="character-inventory-summary" aria-label="Вага і вантажопідйомність"><span>Вага: <strong>{weight.total === null ? 'Не визначено' : `${weight.total} фнт.`}</strong></span><span>Місткість: <strong>{weight.capacity === null ? 'Не визначено' : `${weight.capacity} фнт.`}</strong></span><span>Залишок: <strong>{weight.remaining === null ? 'Не визначено' : `${weight.remaining} фнт.`}</strong></span>{weight.unknown.length > 0 && <small>Невідома вага: {weight.unknown.join(', ')}</small>}</section>
      <div className="character-feature-toolbar"><label>Пошук<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label>Категорія<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Усі</option>{categories.map((name) => <option key={name}>{name}</option>)}</select></label><label>Сортування<select value={sort} onChange={(event) => setSort(event.target.value as 'name' | 'category' | 'weight')}><option value="name">Назва</option><option value="category">Категорія</option><option value="weight">Вага</option></select></label></div>
      <h2>Предмети · {rows.length}</h2><ul className="character-inventory-list">{rows.map((entry) => <InventoryRow key={entry.id} entry={entry} busy={busy} onQuantity={onQuantity} onEditCustom={onEditCustom} onRemove={onRemove} onEquip={onEquip} equipmentError={equipmentError} />)}</ul>{rows.length === 0 && <p role="status">Предметів за цими умовами немає.</p>}
      <section className="character-inventory-add"><h2>Додати з каталогу</h2><label>Пошук предмета<input type="search" value={catalogQuery} onChange={(event) => { setCatalogQuery(event.target.value); setSelected(''); }} /></label><label>Предмет<select value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">Оберіть предмет</option>{matches.map((item) => <option key={item.slug} value={`item:${item.slug}`}>{item.nameUk} · {item.category}</option>)}</select></label><label>Кількість<input type="number" min="1" step="1" value={addQuantity} onChange={(event) => setAddQuantity(event.target.value)} /></label><button type="button" disabled={busy || !selected || !Number.isSafeInteger(Number(addQuantity)) || Number(addQuantity) < 1} onClick={() => onAdd(selected as ContentId, Number(addQuantity))}>Додати</button></section>
      <section className="character-inventory-add"><h2>Власний предмет</h2><label>Назва<input value={customName} onChange={(event) => setCustomName(event.target.value)} maxLength={120} /></label><label>Опис<textarea value={customDescription} onChange={(event) => setCustomDescription(event.target.value)} maxLength={1000} /></label><label>Кількість<input type="number" min="1" step="1" value={customQuantity} onChange={(event) => setCustomQuantity(event.target.value)} /></label><button type="button" disabled={busy || !customName.trim() || !Number.isSafeInteger(Number(customQuantity)) || Number(customQuantity) < 1} onClick={() => { onAddCustom(customName, customDescription, Number(customQuantity)); setCustomName(''); setCustomDescription(''); setCustomQuantity('1'); }}>Додати власний</button><p>Власні предмети не надають автоматичних механічних бонусів; їхню вагу не враховано без підтверджених даних.</p></section>
    </div>
    <aside className="character-inventory-aside"><section><h2>Екіпіровано</h2>{equipped.length ? <ul className="character-lines">{equipped.map((entry) => <li key={entry.id}>{itemTitle(entry)}</li>)}</ul> : <p>Нічого не екіпіровано.</p>}<p>КЗ: {snapshot.armorClass.status === 'resolved' ? snapshot.armorClass.value : 'Не визначено'}</p>{attacks.length > 0 && <ul className="character-lines">{attacks.map((attack, index) => <li key={`${attack.itemId}:${index}`}>{catalogInventoryItem(attack.itemId)?.nameUk ?? 'Беззбройна атака'} · {attack.attackModifier >= 0 ? '+' : ''}{attack.attackModifier}</li>)}</ul>}</section>
      <section><h2>Монети</h2>{denominations.map(({ id, label }) => <div className="character-currency-row" key={id}><label>{label}<input type="number" min="0" step="1" value={currencyInputs[id]} onChange={(event) => setCurrencyInputs({ ...currencyInputs, [id]: event.target.value })} /></label><button type="button" disabled={busy || !Number.isSafeInteger(Number(currencyInputs[id])) || Number(currencyInputs[id]) < 0 || Number(currencyInputs[id]) === runtime.currencies[id]} onClick={() => onCurrency(id, Number(currencyInputs[id]))}>Зберегти</button></div>)}<p>Баланс редагується вручну; додавання предмета не списує монети.</p></section>
      <section><h2>Історія інвентарю</h2>{runtime.inventoryHistory?.length ? <ol className="character-inventory-history">{[...runtime.inventoryHistory].reverse().map((event) => <li key={event.id}><time dateTime={event.at}>{new Date(event.at).toLocaleString('uk-UA')}</time><span>{event.description}</span></li>)}</ol> : <p>Змін поки немає.</p>}</section>
    </aside>
  </div>;
}
