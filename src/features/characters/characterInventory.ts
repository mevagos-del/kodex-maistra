import { officialItems } from '@/data/rules/items';
import type { OfficialItemEntry } from '@/data/rules/types';
import type { CharacterRuntimeState, CharacterSnapshot, ContentId, InventoryEntry } from './domain';
import { SRD_RULE_SOURCE, type CharacterReferences } from './references';

const canonical = new Map<string, OfficialItemEntry>();
for (const item of officialItems) {
  const id = `item:${item.slug}`;
  if (!canonical.has(id)) canonical.set(id, item);
}
const customSource = { ruleset: 'homebrew', edition: 'custom', sourceId: 'character-inventory', verified: false } as const;
const denominations = ['pp', 'gp', 'ep', 'sp', 'cp'] as const;
export type Denomination = (typeof denominations)[number];

export function catalogInventoryItems(references: CharacterReferences): OfficialItemEntry[] {
  return [...canonical.values()].filter((item) => Boolean(references.items?.[`item:${item.slug}`]) && !item.magical);
}

export function catalogInventoryItem(id: ContentId): OfficialItemEntry | undefined { return canonical.get(id); }

function append(runtime: CharacterRuntimeState, description: string): CharacterRuntimeState {
  return { ...runtime, inventoryInitialized: true, inventoryHistory: [...(runtime.inventoryHistory ?? []), { id: crypto.randomUUID(), at: new Date().toISOString(), description }].slice(-100) };
}

function name(entry: InventoryEntry): string { return entry.customName ?? (entry.item && canonical.get(entry.item.id)?.nameUk) ?? entry.item?.id ?? 'Предмет'; }

export function addCatalogItem(runtime: CharacterRuntimeState, references: CharacterReferences, id: ContentId, quantity: number): CharacterRuntimeState {
  const item = canonical.get(id);
  if (!item || !references.items?.[id] || item.magical || !Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Недоступний предмет або кількість.');
  return append({ ...runtime, inventory: [...runtime.inventory, { id: crypto.randomUUID(), item: { id, source: SRD_RULE_SOURCE }, quantity, equipped: false, source: SRD_RULE_SOURCE }] }, `Додано ${item.nameUk} × ${quantity}`);
}

export function addCustomItem(runtime: CharacterRuntimeState, itemName: string, detail: string, quantity: number): CharacterRuntimeState {
  const clean = itemName.trim();
  if (!clean || clean.length > 120 || detail.length > 1000 || !Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Перевірте назву, опис і кількість.');
  return append({ ...runtime, inventory: [...runtime.inventory, { id: crypto.randomUUID(), customName: clean, detail: detail.trim(), quantity, equipped: false, source: customSource }] }, `Додано власний предмет «${clean}» × ${quantity}`);
}

function changeEntry(runtime: CharacterRuntimeState, id: string, change: (entry: InventoryEntry) => InventoryEntry, description: (before: InventoryEntry, after: InventoryEntry) => string): CharacterRuntimeState {
  const before = runtime.inventory.find((entry) => entry.id === id);
  if (!before) throw new Error('Предмет не знайдено.');
  const after = change(before);
  return append({ ...runtime, inventory: runtime.inventory.map((entry) => entry.id === id ? after : entry) }, description(before, after));
}

export function setItemQuantity(runtime: CharacterRuntimeState, id: string, quantity: number): CharacterRuntimeState {
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Кількість має бути додатним цілим числом.');
  return changeEntry(runtime, id, (entry) => ({ ...entry, quantity }), (before) => `${name(before)}: кількість ${before.quantity} → ${quantity}`);
}

export function editCustomItem(runtime: CharacterRuntimeState, id: string, itemName: string, detail: string, quantity: number): CharacterRuntimeState {
  const clean = itemName.trim();
  if (!clean || clean.length > 120 || detail.length > 1000 || !Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Перевірте назву, опис і кількість.');
  return changeEntry(runtime, id, (entry) => {
    if (entry.item) throw new Error('Канонічний предмет не можна редагувати як власний.');
    return { ...entry, customName: clean, detail: detail.trim(), quantity };
  }, (before) => `Змінено власний предмет «${name(before)}»`);
}

export function removeInventoryItem(runtime: CharacterRuntimeState, id: string): CharacterRuntimeState {
  const entry = runtime.inventory.find((item) => item.id === id);
  if (!entry) throw new Error('Предмет не знайдено.');
  return append({ ...runtime, inventory: runtime.inventory.filter((item) => item.id !== id) }, `Вилучено ${name(entry)} × ${entry.quantity}`);
}

export function setItemEquipped(runtime: CharacterRuntimeState, references: CharacterReferences, id: string, equipped: boolean): CharacterRuntimeState {
  return changeEntry(runtime, id, (entry) => {
    const rule = entry.item && references.items?.[entry.item.id];
    if (!rule || !((rule.armorCategory || rule.weaponCategory) && entry.quantity === 1)) throw new Error('Цей предмет не має перевіреної дії екіпірування.');
    return { ...entry, equipped };
  }, (before) => `${equipped ? 'Екіпіровано' : 'Знято'} ${name(before)}`);
}

export function setCurrency(runtime: CharacterRuntimeState, unit: Denomination, amount: number): CharacterRuntimeState {
  if (!denominations.includes(unit) || !Number.isSafeInteger(amount) || amount < 0) throw new Error('Баланс має бути невід’ємним цілим числом.');
  return append({ ...runtime, currencies: { ...runtime.currencies, [unit]: amount } }, `${unit.toUpperCase()}: ${runtime.currencies[unit]} → ${amount}`);
}

export function parseWeightPounds(weight: string): number | null {
  const match = /^(\d+(?:[.,]\d+)?|\d+\/\d+)\s*фунт/i.exec(weight.trim());
  if (!match) return null;
  const value = match[1].includes('/') ? match[1].split('/').map(Number).reduce((a, b) => a / b) : Number(match[1].replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function inventoryWeight(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot): { total: number | null; capacity: number | null; remaining: number | null; unknown: string[] } {
  let total = denominations.reduce((sum, unit) => sum + runtime.currencies[unit], 0) / 50;
  const unknown: string[] = [];
  for (const entry of runtime.inventory) {
    const weight = entry.item && canonical.get(entry.item.id) ? parseWeightPounds(canonical.get(entry.item.id)!.weight) : null;
    if (weight === null) unknown.push(name(entry)); else total += weight * entry.quantity;
  }
  const strength = snapshot.abilities.status === 'resolved' ? snapshot.abilities.value.str : null;
  const size = snapshot.size?.status === 'resolved' ? snapshot.size.value : null;
  const powerfulBuild = snapshot.speciesTraits?.status === 'resolved' && snapshot.speciesTraits.value.some((trait) => trait.id === 'feature:goliath-powerful-build');
  const capacity = strength !== null && (size === 'small' || size === 'medium') ? strength * 15 * (powerfulBuild ? 2 : 1) : null;
  return { total: unknown.length ? null : total, capacity, remaining: unknown.length || capacity === null ? null : capacity - total, unknown };
}
