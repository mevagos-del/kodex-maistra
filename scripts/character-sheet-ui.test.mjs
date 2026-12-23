import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../src/', import.meta.url);
const builder = await readFile(new URL('pages/CharacterBuilderPage.tsx', root), 'utf8');
const sheet = await readFile(new URL('pages/CharacterSheetPage.tsx', root), 'utf8');
const list = await readFile(new URL('pages/MyCharactersPage.tsx', root), 'utf8');
const routes = await readFile(new URL('app/App.tsx', root), 'utf8');
const css = await readFile(new URL('pages/character-sheet.css', root), 'utf8');

test('Rogue level-up stops at level five and confirmation uses the domain preview', async () => {
  const levelUp = await readFile(new URL('pages/CharacterLevelUp.tsx', root), 'utf8');
  const rogue = levelUp.slice(levelUp.indexOf('function MartialLevelUp'), levelUp.indexOf('function FighterLevelUp'));
  assert.match(sheet, /class\.id === 'class:rogue' && snapshot\.level < 5/);
  assert.ok(levelUp.includes("['class:rogue', 'class:monk', 'class:barbarian'].includes(record.build.levels[0]?.class.id)) return <MartialLevelUp"));
  assert.match(rogue, /previewNextLevel\(record\.build, event, references, record\.runtime\)/);
  assert.match(rogue, /disabled=\{!ready \|\| busy\} onClick=\{\(\) => onConfirm\(event\)\}/);
  assert.match(rogue, /min="1" max=\{die\} step="1"/);
});

test('Builder completion persists a validated character before navigation and blocks repeat clicks', () => {
  assert.match(builder, /snapshot\.validation\.valid/);
  assert.match(builder, /completionPending\.current/);
  assert.match(builder, /createIndexedCharacterLibrary\(window\.indexedDB, window\.localStorage, references\)\.createWithOutcome/);
  assert.match(builder, /navigate\(`\/characters\/\$\{outcome\.record\.id\}`\)/);
  assert.ok(builder.indexOf('createIndexedCharacterLibrary(window.indexedDB, window.localStorage, references).createWithOutcome') < builder.indexOf('navigate(`/characters/${outcome.record.id}`)'));
});

test('Character routes, five tabs and derived snapshot remain connected', () => {
  assert.match(routes, /MyCharactersPage/);
  assert.match(routes, /CharacterSheetPage/);
  assert.match(sheet, /\['Персонаж', 'Особливості', 'Заклинання', 'Інвентар', 'Журнал'\]/);
  assert.match(sheet, /deriveSupportedCharacter\(record\.build, references, record\.runtime\)/);
  assert.match(sheet, /<CharacterLevelUp key=/);
  assert.match(sheet, /library\(\)\.advance\(current\.id, current\.revision, event\)/);
  assert.match(sheet, /tab === 'journal' \? <CharacterJournalTab key=\{record\.id\} characterId=\{record\.id\}/);
  assert.doesNotMatch(sheet, /aria-disabled="true"/);
  assert.match(sheet, /snapshot\.weaponAttacks/);
  assert.match(sheet, /key=\{`\$\{attack\.itemId\}:\$\{index\}`\}/);
});

test('Sheet tab URL, active-item positioning and scoped equipment errors are wired without page scrolling', async () => {
  const inventory = await readFile(new URL('pages/CharacterInventoryTab.tsx', root), 'utf8');
  const library = await readFile(new URL('features/characters/characterLibrary.ts', root), 'utf8');
  assert.match(sheet, /useSearchParams\(\)/);
  assert.match(sheet, /visibleTab\(searchParams\.get\('tab'\)\)/);
  assert.match(sheet, /preventScrollReset: true/);
  assert.match(sheet, /new ResizeObserver\(onResize\)/);
  assert.match(sheet, /nav\.scrollLeft \+= shift/);
  assert.match(sheet, /aria-current=\{tab === value \? 'page'/);
  assert.match(sheet, /equipmentError=\{equipmentError\}/);
  assert.match(inventory, /role="alert">\{equipmentError\.message\}/);
  assert.match(inventory, /aria-describedby=\{equipmentError\?\.entryId/);
  assert.match(library, /'two-handed-with-shield': 'Щит несумісний/);
  assert.match(css, /\.character-tabs-shell \{ position:sticky; top:var\(--archive-topbar-height\)/);
  assert.match(css, /\.character-tabs button \{[^}]*min-height:44px/);
});

test('Spell slots keep compact blue indicators inside 44px targets and localize abilities', async () => {
  const spells = await readFile(new URL('pages/CharacterSpellsTab.tsx', root), 'utf8');
  assert.match(spells, /ABILITY_NAMES\[caster\.ability\]/);
  assert.doesNotMatch(spells, /caster\.ability\.toUpperCase\(\)/);
  assert.match(css, /\.character-slot-squares button \{[^}]*width:44px; height:44px/);
  assert.match(css, /\.character-slot-squares button::before \{ width:24px; height:24px/);
});

test('Journal tab keeps notes local, confirms destructive actions and exposes save status', async () => {
  const journal = await readFile(new URL('pages/CharacterJournalTab.tsx', root), 'utf8');
  assert.match(journal, /createCharacterJournal\(window\.indexedDB, window\.localStorage, references\)/);
  assert.match(journal, /searchJournalNotes\(notes \?\? \[\], query\)/);
  assert.match(journal, /SAVE_DELAY = 400/);
  assert.match(journal, /void flushRef\.current\.note\(\); void flushRef\.current\.quick\(\)/);
  assert.match(journal, /if \(!await flushNote\(\) \|\| token !== selectionToken\.current\) return/);
  assert.match(journal, /writeBackup\(noteBackupKey/);
  assert.match(journal, /writeBackup\(quickBackupKey/);
  assert.match(journal, /readBackup<Backup>/);
  assert.match(journal, /readBackup<QuickBackup>/);
  assert.match(journal, /role="alertdialog" aria-modal="true"/);
  assert.match(journal, /aria-pressed=\{editor\.pinned\}/);
  assert.match(journal, /role="status"/);
  assert.match(journal, /role="alert"/);
  assert.match(journal, /Швидка нотатка/);
  assert.match(css, /\.character-journal-layout/);
});

test('HP exact entry is not reverted on blur; list deletion uses accessible modal confirmation', () => {
  assert.match(sheet, /onChange=\{\(event\) => setHpInput\(event\.target\.value\)\}/);
  assert.doesNotMatch(sheet, /onBlur=\{\(\) => setHpInput/);
  assert.match(sheet, /updateHp\(current\.id, current\.revision, value\)/);
  assert.doesNotMatch(list, /window\.confirm\(/);
  assert.match(list, /dialogRef\.current/);
  assert.match(list, /dialog\.showModal\(\)/);
  assert.match(list, /cancelRef\.current\?\.focus\(\)/);
  assert.match(list, /if \(deleting\) dialogRef\.current\?\.focus\(\)/);
  assert.match(list, /role="alertdialog" aria-modal="true"/);
  assert.match(list, /onCancel=\{\(event\) => \{ event\.preventDefault\(\)/);
  assert.match(list, /event\.key !== 'Tab'/);
  assert.match(list, /confirm\.focus\(\)/);
  assert.match(list, /cancel\.focus\(\)/);
  assert.match(list, /trigger\?\.isConnected/);
  assert.match(list, /Видалити персонажа/);
  assert.match(list, /await library\(\)\.remove\(pendingDelete\.id\)/);
  assert.match(css, /:focus-visible/);
});

test('Features tab exposes verified catalog content and manual resource controls', async () => {
  const features = await readFile(new URL('pages/CharacterFeaturesTab.tsx', root), 'utf8');
  assert.match(sheet, /<CharacterFeaturesTab/);
  assert.match(features, /<details key=\{feature\.id\}>/);
  assert.match(features, /filterCharacterFeatures\(characterFeatures/);
  assert.match(features, /previewRest\(runtime, snapshot, restKind, points\)/);
  assert.match(features, /onRest\(restKind!, points, picks\)/);
  assert.match(features, /Підтвердити відпочинок/);
  assert.match(features, /Хіти не змінюються/);
});

test('Spells tab exposes manual slots, canonical spell details and preparation without a Cast control', async () => {
  const spells = await readFile(new URL('pages/CharacterSpellsTab.tsx', root), 'utf8');
  assert.match(sheet, /<CharacterSpellsTab/);
  assert.match(sheet, /updateRuntime\(current\.id, current\.revision, \(runtime, snapshot\) => toggleSpellSlot/);
  assert.match(sheet, /prepareAfterLongRest\(runtime, snapshot, current\.build, selected\)/);
  assert.match(spells, /row\.spell\.sourceText/);
  assert.match(spells, /row\.source/);
  assert.match(spells, /aria-pressed=\{!available\}/);
  assert.match(spells, /Підтвердити \{restMode === 'short' \? 'короткий' : 'тривалий'\} відпочинок і підготовку/);
  assert.doesNotMatch(spells, />\s*Cast\s*</i);
});

test('Inventory tab uses canonical items, manual controls, and scoped mobile header', async () => {
  const inventory = await readFile(new URL('pages/CharacterInventoryTab.tsx', root), 'utf8');
  assert.match(sheet, /<CharacterInventoryTab/);
  assert.match(inventory, /catalogInventoryItems\(createCatalogCharacterReferences\(\)\)/);
  assert.match(inventory, /Власні предмети не надають автоматичних механічних бонусів/);
  assert.match(inventory, /Історія інвентарю/);
  assert.match(inventory, /aria-pressed=\{entry\.equipped\}/);
  assert.match(inventory, /Так, вилучити/);
  assert.match(inventory, /key=\{`\$\{attack\.itemId\}:\$\{index\}`\}/);
  assert.match(css, /@media\(max-width:360px\) \{ \.character-page-head h1/);
  assert.match(css, /body:has\(\.character-page\) \{ min-width:0; \}/);
});
