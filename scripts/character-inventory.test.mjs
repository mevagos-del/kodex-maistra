import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());
const inventory = await server.ssrLoadModule('/src/features/characters/characterInventory.ts');
const { createCharacterLibrary } = await server.ssrLoadModule('/src/features/characters/characterLibrary.ts');
const environment = await coverageEnvironment();
const storage = () => { let raw = null; return { getItem: () => raw, setItem: (_key, value) => { raw = value; } }; };

test('inventory labels use the same first canonical item identity as character rules', () => {
  const ammunition = inventory.catalogInventoryItem('item:ammunition');
  assert.ok(ammunition);
  assert.equal(ammunition.category, 'Пригодницьке спорядження');
  assert.equal(ammunition.magical, false);
  assert.equal(inventory.catalogInventoryItem('item:dagger').category, 'Зброя');
  assert.equal(inventory.catalogInventoryItem('item:leather-armor').category, 'Обладунки');
  const choices = inventory.catalogInventoryItems(environment.catalog);
  assert.equal(new Set(choices.map((item) => item.slug)).size, choices.length);
  assert.equal(choices.filter((item) => item.slug === 'scimitar').length, 1);
});

function character(classId = 'class:fighter') {
  const { build, runtime } = assembleCombination(environment, classId, 'species:halfling', 'background:soldier');
  const library = createCharacterLibrary(storage(), environment.catalog, () => `qa:${classId}`);
  const record = library.create({ ...build, id: `draft:${classId}`, name: 'QA' }, runtime);
  return { library, record };
}

test('canonical catalog addition, quantity and removal preserve source and character state', () => {
  const { library, record } = character('class:wizard');
  const added = library.updateRuntime(record.id, record.revision, (runtime) => inventory.addCatalogItem(runtime, environment.catalog, 'item:dagger', 2));
  const entry = added.runtime.inventory.find((item) => item.id !== 'feature:wizard-spellbook' && item.item?.id === 'item:dagger' && item.quantity === 2);
  assert.ok(entry);
  assert.equal(entry.item.source.ruleset, 'srd-5.2.1');
  const changed = library.updateRuntime(record.id, added.revision, (runtime) => inventory.setItemQuantity(runtime, entry.id, 3));
  assert.equal(changed.runtime.inventory.find((item) => item.id === entry.id).quantity, 3);
  assert.equal(changed.runtime.currentHp, record.runtime.currentHp);
  assert.deepEqual(changed.runtime.spentSpellSlots, record.runtime.spentSpellSlots);
  assert.deepEqual(changed.runtime.preparedSpellIds, record.runtime.preparedSpellIds);
  const removed = library.updateRuntime(record.id, changed.revision, (runtime) => inventory.removeInventoryItem(runtime, entry.id));
  assert.equal(removed.runtime.inventory.some((item) => item.id === entry.id), false);
  assert.equal(removed.runtime.inventoryHistory.length, 3);
  assert.equal(library.load(record.id).runtime.inventoryHistory.length, 3);
  assert.throws(() => inventory.addCatalogItem(record.runtime, environment.catalog, 'item:not-real', 1));
});

test('custom items remain non-mechanical and unknown weight stays unresolved', () => {
  const { library, record } = character();
  const added = library.updateRuntime(record.id, record.revision, (runtime) => inventory.addCustomItem(runtime, 'Записник', 'Особисті нотатки', 2));
  const custom = added.runtime.inventory.at(-1);
  assert.equal(custom.source.ruleset, 'homebrew');
  assert.equal(custom.equipped, false);
  assert.equal(inventory.inventoryWeight(added.runtime, environment.levelOne.deriveLevelOneCharacter(added.build, environment.catalog, added.runtime)).total, null);
  assert.throws(() => inventory.setItemEquipped(added.runtime, environment.catalog, custom.id, true));
  const edited = library.updateRuntime(record.id, added.revision, (runtime) => inventory.editCustomItem(runtime, custom.id, 'Нотатник', 'Друга версія', 1));
  assert.equal(edited.runtime.inventory.find((entry) => entry.id === custom.id).detail, 'Друга версія');
  assert.throws(() => inventory.editCustomItem(edited.runtime, edited.runtime.inventory.find((entry) => entry.item).id, 'Підміна', '', 1));
});

test('armor and weapons recalculate through the shared rules engine; invalid loadouts fail atomically', () => {
  const { library, record } = character();
  const before = environment.levelOne.deriveLevelOneCharacter(record.build, environment.catalog, record.runtime);
  const withArmor = library.updateRuntime(record.id, record.revision, (runtime) => inventory.addCatalogItem(runtime, environment.catalog, 'item:leather-armor', 1));
  const armor = withArmor.runtime.inventory.find((entry) => entry.item?.id === 'item:leather-armor');
  const equipped = library.updateRuntime(record.id, withArmor.revision, (runtime) => inventory.setItemEquipped(runtime, environment.catalog, armor.id, true));
  const after = environment.levelOne.deriveLevelOneCharacter(equipped.build, environment.catalog, equipped.runtime);
  assert.equal(after.validation.valid, true);
  assert.notEqual(after.armorClass.value, before.armorClass.value);
  const withWeapon = library.updateRuntime(record.id, equipped.revision, (runtime) => inventory.addCatalogItem(runtime, environment.catalog, 'item:dagger', 1));
  const weapon = withWeapon.runtime.inventory.find((entry) => entry.item?.id === 'item:dagger' && entry.quantity === 1);
  const armed = library.updateRuntime(record.id, withWeapon.revision, (runtime) => inventory.setItemEquipped(runtime, environment.catalog, weapon.id, true));
  const combat = environment.levelOne.deriveLevelOneCharacter(armed.build, environment.catalog, armed.runtime);
  assert.ok(combat.weaponAttacks.value.some((attack) => attack.itemId === weapon.item.id));
  const latest = library.load(record.id);
  assert.throws(() => library.updateRuntime(record.id, latest.revision, (runtime) => ({ ...runtime, inventory: [...runtime.inventory, { ...runtime.inventory[0] }] })));
  assert.equal(library.load(record.id).revision, latest.revision);
});

test('shield and two-handed weapon conflict has a localized reason and leaves the record unchanged', () => {
  const { library, record } = character();
  const withBow = library.updateRuntime(record.id, record.revision, (runtime) => inventory.addCatalogItem(runtime, environment.catalog, 'item:longbow', 1));
  const bow = withBow.runtime.inventory.find((entry) => entry.item?.id === 'item:longbow' && entry.quantity === 1);
  const armed = library.updateRuntime(record.id, withBow.revision, (runtime) => inventory.setItemEquipped(runtime, environment.catalog, bow.id, true));
  const withShield = library.updateRuntime(record.id, armed.revision, (runtime) => inventory.addCatalogItem(runtime, environment.catalog, 'item:shield', 1));
  const shield = withShield.runtime.inventory.find((entry) => entry.item?.id === 'item:shield' && entry.quantity === 1);
  assert.throws(() => library.updateRuntime(record.id, withShield.revision, (runtime) => inventory.setItemEquipped(runtime, environment.catalog, shield.id, true)),
    (error) => error.code === 'invalid' && /Щит несумісний з екіпірованою дворучною зброєю/.test(error.message));
  assert.deepEqual(library.load(record.id), withShield);
  assert.equal(library.load(record.id).runtime.inventory.find((entry) => entry.id === shield.id).equipped, false);
});

test('carrying capacity uses 2024 Small/Medium rule and unresolved item weights', () => {
  const { record } = character();
  const snapshot = environment.levelOne.deriveLevelOneCharacter(record.build, environment.catalog, record.runtime);
  assert.equal(inventory.inventoryWeight(record.runtime, snapshot).capacity, snapshot.abilities.value.str * 15);
  const empty = { ...record.runtime, inventory: [], currencies: { pp: 10, gp: 20, ep: 0, sp: 0, cp: 20 } };
  assert.equal(inventory.inventoryWeight(empty, snapshot).total, 1);
  const powerful = { ...snapshot, speciesTraits: { status: 'resolved', value: [{ id: 'feature:goliath-powerful-build' }] } };
  assert.equal(inventory.inventoryWeight(empty, powerful).capacity, snapshot.abilities.value.str * 30);
  assert.equal(inventory.parseWeightPounds('1/2 фунта'), 0.5);
  assert.equal(inventory.parseWeightPounds('2,5 фунта'), 2.5);
  assert.equal(inventory.parseWeightPounds('—'), null);
});

test('all five currencies are independent, validated, logged and revision protected', () => {
  const { library, record } = character();
  let current = record;
  for (const unit of ['pp', 'gp', 'ep', 'sp', 'cp']) current = library.updateRuntime(record.id, current.revision, (runtime) => inventory.setCurrency(runtime, unit, 7));
  for (const unit of ['pp', 'gp', 'ep', 'sp', 'cp']) assert.equal(current.runtime.currencies[unit], 7);
  assert.equal(current.runtime.inventoryHistory.length, 5);
  assert.throws(() => library.updateRuntime(record.id, record.revision, (runtime) => inventory.setCurrency(runtime, 'gp', 8)));
  assert.throws(() => library.updateRuntime(record.id, current.revision, (runtime) => inventory.setCurrency(runtime, 'gp', -1)));
  assert.equal(library.load(record.id).revision, current.revision);
});

test('inventory changes stay isolated and a legacy record gains the inventory marker without losing state', () => {
  const store = storage();
  let nextId = 0;
  const library = createCharacterLibrary(store, environment.catalog, () => `qa:isolated-${++nextId}`);
  const { build, runtime } = assembleCombination(environment, 'class:fighter', 'species:halfling', 'background:soldier');
  const first = library.create({ ...build, id: 'draft:one', name: 'Один' }, runtime);
  const second = library.create({ ...build, id: 'draft:two', name: 'Два' }, runtime);
  const envelope = JSON.parse(store.getItem());
  delete envelope.records[0].runtime.inventoryInitialized;
  store.setItem('characters', JSON.stringify(envelope));
  const legacy = library.load(first.id);
  assert.equal(legacy.runtime.inventoryInitialized, undefined);
  const changed = library.updateRuntime(first.id, legacy.revision, (current) => inventory.addCustomItem(current, 'QA', '', 1));
  assert.equal(changed.runtime.inventoryInitialized, true);
  assert.equal(changed.runtime.inventoryHistory.length, 1);
  assert.deepEqual(library.load(second.id).runtime, second.runtime);
  assert.equal(library.load(second.id).revision, second.revision);
});
