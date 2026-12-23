import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());
const { createIndexedCharacterLibrary } = await server.ssrLoadModule('/src/features/characters/characterIndexedStore.ts');
const { createCharacterJournal, searchJournalNotes } = await server.ssrLoadModule('/src/features/characters/characterJournal.ts');
const { createCharacterLibrary, CHARACTER_LIBRARY_KEY } = await server.ssrLoadModule('/src/features/characters/characterLibrary.ts');
const { deriveSupportedCharacter } = await server.ssrLoadModule('/src/features/characters/fighterProgression.ts');
const environment = await coverageEnvironment();

function memoryStorage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); }, removeItem: (key) => { values.delete(key); } };
}

// Transaction-scoped copies model IndexedDB's all-or-nothing commit and asynchronous requests.
function databaseFactory() {
  const data = new Map();
  let failOnPut = 0;
  let putCount = 0;
  let failOnDelete = 0;
  let deleteCount = 0;
  const database = {
    objectStoreNames: { contains: (name) => data.has(name) },
    createObjectStore: (name) => { data.set(name, new Map()); },
    close: () => {},
    transaction(names) {
      const staged = new Map(names.map((name) => [name, new Map(data.get(name))]));
      let aborted = false;
      let pending = 0;
      let finishScheduled = false;
      const tx = {
        oncomplete: null, onabort: null, onerror: null,
        abort() { if (aborted) return; aborted = true; queueMicrotask(() => tx.onabort?.()); },
        objectStore(name) {
          const store = staged.get(name);
          const request = (operation) => {
            const result = { result: undefined, onsuccess: null };
            pending++;
            queueMicrotask(() => {
              if (!aborted) { result.result = operation(); result.onsuccess?.(); }
              pending--;
              scheduleFinish();
            });
            return result;
          };
          return {
            get: (key) => request(() => store.get(key)),
            getAll: () => request(() => [...store.values()].map((value) => structuredClone(value))),
            put(value, key) { putCount++; if (failOnPut && putCount === failOnPut) queueMicrotask(() => tx.abort()); return request(() => store.set(key ?? value.id ?? value.characterId, structuredClone(value))); },
            delete: (key) => { deleteCount++; if (failOnDelete && deleteCount === failOnDelete) queueMicrotask(() => tx.abort()); return request(() => store.delete(key)); },
          };
        },
      };
      function scheduleFinish() {
        if (pending || finishScheduled || aborted) return;
        finishScheduled = true;
        setTimeout(() => {
          finishScheduled = false;
          if (pending || aborted) return;
          for (const [name, values] of staged) data.set(name, values);
          tx.oncomplete?.();
        }, 0);
      }
      return tx;
    },
  };
  return { data, setFailOnPut: (number) => { failOnPut = number; putCount = 0; }, setFailOnDelete: (number) => { failOnDelete = number; deleteCount = 0; }, open: () => {
    const request = { result: database, onupgradeneeded: null, onsuccess: null };
    queueMicrotask(() => { if (!data.has('characters') || !data.has('journalNotes') || !data.has('journalQuick')) request.onupgradeneeded?.(); request.onsuccess?.(); });
    return request;
  } };
}

test('Druid: rest choices survive level-up, equipment changes and preparation without rewriting past choices', async () => {
  const { readFile } = await import('node:fs/promises');
  const { catalog, source } = environment;
  const { restWithChoices, prepareAfterLongRest, eligiblePreparationSpells } = await server.ssrLoadModule('/src/features/characters/characterSpells.ts');
  const { addCatalogItem, setItemEquipped } = await server.ssrLoadModule('/src/features/characters/characterInventory.ts');
  const events = JSON.parse(await readFile(new URL('./character-progression-fixtures.json',import.meta.url),'utf8'),
    (_,value) => value === '@srd' ? source : value).druid;
  const factory = databaseFactory();
  const storage = memoryStorage();
  const open = () => createIndexedCharacterLibrary(factory,storage,catalog);
  const { build, runtime } = assembleCombination(environment,'class:druid','species:elf','background:soldier');
  let saved = await open().create(build,runtime);
  const change = fn => open().updateRuntime(saved.id,saved.revision,fn);
  const rest = (kind, picks) => change((state,snapshot) => restWithChoices(saved.build,state,snapshot,kind,0,picks));
  const derive = () => deriveSupportedCharacter(saved.build,catalog,saved.runtime);
  for (const event of events) {
    saved = await open().advance(saved.id,saved.revision,event);
    if (event.classLevel === 3) {
      const picks = {land:'option:temperate',remove:'option:form-rat',add:'option:form-frog'};
      await assert.rejects(() => rest('short',picks));
      await assert.rejects(() => rest('long',{...picks,add:'option:form-ape'}));
      await assert.rejects(() => rest('long',{land:'option:polar'}));
      assert.deepEqual(await open().load(saved.id),saved);
      saved = await rest('long',picks);
      assert.deepEqual(saved.build.levels[2],event);
    }
    assert.deepEqual(await open().load(saved.id),saved);
  }
  assert.equal(saved.runtime.restChoices.forms.length,6);
  assert.ok(saved.runtime.restChoices.forms.includes('option:form-frog'));
  assert.ok(derive().spellcasting.value.alwaysPreparedSpellIds.includes('spell:lightning-bolt'));
  const ac = derive().armorClass.value;
  saved = await change(state => addCatalogItem(state,catalog,'item:shield',1));
  const shield = saved.runtime.inventory.at(-1).id;
  const equip = value => change(state => setItemEquipped(state,catalog,shield,value));
  if (saved.runtime.inventory.some(entry => entry.equipped && entry.item?.id === 'item:shield')) {
    await assert.rejects(() => equip(true));
    assert.deepEqual(await open().load(saved.id),saved);
  } else {
    saved = await equip(true);
    assert.equal(derive().armorClass.value,ac+2);
    saved = await equip(false);
    assert.equal(derive().armorClass.value,ac);
  }
  const prepared = saved.runtime.preparedSpellIds;
  const next = eligiblePreparationSpells(saved.build,derive()).map(s=>'spell:'+s.slug).find(id=>!prepared.includes(id));
  saved = await change((state,snapshot) => prepareAfterLongRest(state,snapshot,saved.build,[next,...prepared.slice(1)]));
  assert.deepEqual(await open().load(saved.id),saved);
  assert.ok(derive().spellcasting.value.preparedSpellIds.includes(next));
});

test('Sorcerer 2–5: Draconic Resilience, metamagic, preparation and optional restoration', async () => {
  const { catalog, source } = environment;
  const { applyRest, previewRest } = await server.ssrLoadModule('/src/features/characters/characterResources.ts');
  const lib = createIndexedCharacterLibrary(databaseFactory(), memoryStorage(), catalog);
  const draft = fixture('Драконяча магія', 'class:sorcerer');
  let saved = await lib.create(draft.build, draft.runtime);
  const derive = () => deriveSupportedCharacter(saved.build, catalog, saved.runtime);
  const base = derive();
  const spells = Object.values(catalog.spells).filter(s => s.classes.includes('sorcerer'));
  const cantrips = [...base.spellcasting.value.cantripIds];
  const decision = (key, ids) => ({ kind: key === 'prepared' ? 'spell-prepared' : 'spell-known',
    requirementId: 'class:sorcerer:' + key, selected: ids.map(id => ({ id, source: catalog.spells[id].source })), source });
  for (const level of [2,3,4,5]) {
    const always = level < 3 ? [] : ['spell:alter-self','spell:chromatic-orb','spell:command','spell:dragons-breath',
      ...(level === 5 ? ['spell:fear','spell:fly'] : [])];
    const slots = [[3],[4,2],[4,3],[4,3,2]][level-2];
    const prepared = saved.runtime.preparedSpellIds.filter(id => !always.includes(id));
    const count = [4,6,7,9][level-2];
    prepared.push(...spells.filter(s => s.level > 0 && s.level <= slots.length && !prepared.includes(s.id) && !always.includes(s.id))
      .slice(0,count-prepared.length).map(s => s.id));
    if (level === 4) cantrips.push(spells.find(s => !s.level && !cantrips.includes(s.id)).id);
    const meta = ids => [{ requirementId:'class:sorcerer:metamagic', selectedIds:ids, source }];
    const event = { characterLevel:level, classLevel:level, class:saved.build.levels[0].class,
      rulesetVersion:saved.build.referenceVersion, hp:{method:'fixed',amount:4,source},
      choices:meta(['option:careful-spell',level === 2 ? 'option:distant-spell' : 'option:subtle-spell']),
      decisions:[decision('prepared',prepared),decision('cantrips',cantrips)],
      ...(level === 3 ? {subclass:{id:'subclass:sorcerer-draconic',source}} : {}),
      ...(level === 4 ? {abilityIncreases:[{ability:'cha',amount:2}]} : {}) };
    const advance = next => lib.advance(saved.id,saved.revision,next);
    for (const choices of [[],meta(['option:invalid','option:careful-spell']),meta(['option:subtle-spell','option:subtle-spell'])])
      await assert.rejects(() => advance({...event,choices}));
    if (level > 2) await assert.rejects(() => advance({...event,choices:meta(['option:twinned-spell','option:quickened-spell'])}));
    if (level === 3) await assert.rejects(() => advance({...event,subclass:undefined}));
    await assert.rejects(() => advance({...event,decisions:event.decisions.slice(0,1)}));
    assert.deepEqual(await lib.load(saved.id),saved);
    saved = await advance(event);
    const snapshot = derive();
    assert.equal(snapshot.validation.valid,true);
    const mods = snapshot.abilityModifiers.value;
    assert.equal(snapshot.hpMaximum.value, base.hpMaximum.value + (level-1)*Math.max(1,4+mods.con) + (level >= 3 ? level : 0));
    assert.equal(snapshot.armorClass.value,10+mods.dex+(level >= 3 ? Math.max(0,mods.cha) : 0));
    assert.equal(snapshot.spellcasting.value.saveDc,8+mods.cha+(level === 5 ? 3 : 2));
    assert.deepEqual(snapshot.spellcasting.value.alwaysPreparedSpellIds,always);
    assert.deepEqual(Object.values(snapshot.spellcasting.value.slots),slots);
    assert.equal(saved.runtime.resources.find(r => r.id === 'sorcery-points').current,level - Number(level > 2));
    assert.equal(saved.runtime.resources.find(r => r.id === 'innate-sorcery').maximum,2);
    if (level === 2 || level === 5) saved = await lib.updateRuntime(saved.id,saved.revision,state => ({
      ...state, resources:state.resources.map(r => r.id === 'sorcery-points' ? {...r,current:level === 2 ? 1 : 0} : r),
    }));
    assert.deepEqual(await lib.load(saved.id),saved);
  }
  const snapshot = derive();
  const state = saved.runtime;
  assert.deepEqual(previewRest(state,snapshot,'short').resources,[]);
  assert.throws(() => applyRest(state,snapshot,'short',3));
  const rested = applyRest(state,snapshot,'short',2);
  assert.equal(rested.resources.find(r => r.id === 'sorcery-points').current,2);
  assert.throws(() => applyRest(rested,snapshot,'short',1));
  const reset = applyRest(rested,snapshot,'long');
  assert.equal(reset.resources.find(r => r.id === 'sorcery-points').current,5);
  assert.equal(reset.resources.find(r => r.id === 'sorcerous-restoration').current,1);
});

for (const kind of ['cleric', 'druid']) {
  test(`${kind}: orders, subclass spells, slots and spent resources persist at levels 2–5`, async () => {
    const { catalog, source } = environment;
    const lib = createIndexedCharacterLibrary(databaseFactory(), memoryStorage(), catalog);
    const druid = kind === 'druid';
    const classId = 'class:' + kind;
    const draft = fixture(kind, classId);
    const spells = Object.values(catalog.spells).filter(s => s.classes.includes(kind));
    let saved = await lib.create(draft.build, draft.runtime);
    const snapshot = () => deriveSupportedCharacter(saved.build, catalog, saved.runtime);
    const initial = snapshot();
    const cantrips = [...initial.spellcasting.value.cantripIds];
    const pool = druid ? 'wild-shape' : 'channel-divinity';
    const decision = (key, ids) => ({ kind: key === 'prepared' ? 'spell-prepared' : 'spell-known',
      requirementId: classId + ':' + key, selected: ids.map(id => ({ id, source: catalog.spells[id].source })), source });
    for (const level of [2,3,4,5]) {
      const always = druid ? ['speak-with-animals', ...(level >= 3 ? ['blur','burning-hands','fire-bolt'] : []), ...(level === 5 ? ['fireball'] : [])]
        : [...(level >= 3 ? ['aid','bless','cure-wounds','lesser-restoration'] : []), ...(level === 5 ? ['mass-healing-word','revivify'] : [])];
      const granted = always.map(slug => 'spell:' + slug);
      const prepared = saved.runtime.preparedSpellIds.filter(id => !granted.includes(id));
      const count = [5,6,7,9][level-2];
      const slots = [[3],[4,2],[4,3],[4,3,2]][level-2];
      prepared.push(...spells.filter(s => s.level && s.level <= slots.length && !prepared.includes(s.id) && !granted.includes(s.id)).slice(0,count-prepared.length).map(s => s.id));
      if (level === 4) cantrips.push(spells.find(s => !s.level && !cantrips.includes(s.id)).id);
      const choices = !druid || level === 5 ? [] : [{ source, requirementId: level === 3 ? 'class:druid:land' : 'class:druid:forms',
        selectedIds: level === 3 ? ['option:arid'] : (level === 2 ? ['rat','wolf','riding-horse','spider'] : ['ape','black-bear']).map(slug => 'option:form-' + slug) }];
      const event = { class: saved.build.levels[0].class, characterLevel: level, classLevel: level,
        hp: { method: 'fixed', amount: 5, source }, choices, rulesetVersion: saved.build.referenceVersion,
        decisions: [decision('prepared',prepared),decision('cantrips',cantrips)],
        ...(level === 3 ? { subclass: { id: druid ? 'subclass:druid-land' : 'subclass:cleric-life', source } } : {}),
        ...(level === 4 ? { abilityIncreases: [{ ability:'wis',amount:2 }] } : {}) };
      const advance = next => lib.advance(saved.id,saved.revision,next);
      await assert.rejects(() => advance({ ...event, decisions: event.decisions.slice(0,1) }));
      if (level === 3) await assert.rejects(() => advance({ ...event, subclass: undefined }));
      if (choices.length) {
        await assert.rejects(() => advance({ ...event, choices: [] }));
        const invalid = level === 2 ? 'option:form-ape' : level === 3 ? 'option:invalid' : 'option:form-wolf';
        await assert.rejects(() => advance({ ...event, choices: [{...choices[0],selectedIds:[invalid,...choices[0].selectedIds.slice(1)]}] }));
      }
      assert.deepEqual(await lib.load(saved.id),saved);
      saved = await advance(event);
      const result = snapshot();
      assert.equal(result.validation.valid,true);
      assert.deepEqual(result.spellcasting.value.alwaysPreparedSpellIds,granted);
      assert.deepEqual(Object.values(result.spellcasting.value.slots),slots);
      assert.equal(result.spellcasting.value.saveDc,initial.spellcasting.value.saveDc + Number(level >= 4) + Number(level === 5));
      assert.equal(result.attacksPerAction.value,1);
      assert.equal(saved.runtime.resources.find(r => r.id === pool).current,level === 2 ? 2 : 1);
      if (level === 2) saved = await lib.updateRuntime(saved.id,saved.revision,state => ({
        ...state, resources: state.resources.map(r => r.id === pool ? {...r,current:1} : r),
      }));
      if (druid && level === 5) assert.equal(saved.runtime.resources.find(r => r.id === 'wild-resurgence').maximum,1);
      assert.deepEqual(await lib.load(saved.id),saved);
    }
  });
}

for (const kind of ['ranger', 'bard']) {
  test(`${kind}: levels 2–5 enforce skill, spell and subclass decisions across reloads`, async () => {
    const { catalog, source } = environment;
    const lib = createIndexedCharacterLibrary(databaseFactory(), memoryStorage(), catalog);
    const bard = kind === 'bard';
    const id = 'class:' + kind;
    const draft = fixture(kind, id);
    let saved = await lib.create(draft.build, draft.runtime);
    const derive = () => deriveSupportedCharacter(saved.build, catalog, saved.runtime);
    const base = derive();
    const trained = base.baseProficiencies.value.skills;
    const expertise = trained.slice(0, bard ? 2 : 1);
    const extra = Object.keys(base.skills.value).filter(key => !trained.includes(key)).slice(0, 3);
    const languages = ['draconic','elvish','dwarvish','giant','gnomish','halfling'].map(k => 'option:language-' + k)
      .filter(k => !base.languages.value.includes(k)).slice(0, 2);
    const choice = (key, selectedIds) => ({ requirementId: id + ':' + key, selectedIds, source });
    const spells = Object.values(catalog.spells).filter(spell => spell.classes.includes(kind) && spell.id !== 'spell:hunters-mark');
    const cantrips = [...base.spellcasting.value.cantripIds];
    const prepared = [...saved.runtime.preparedSpellIds];
    const decision = (key, ids) => ({ kind: key === 'prepared' ? 'spell-prepared' : 'spell-known',
      requirementId: id + ':' + key, selected: ids.map(key => ({ id: key, source: catalog.spells[key].source })), source });
    for (const level of [2, 3, 4, 5]) {
      const count = (bard ? [5,6,7,9] : [3,4,5,6])[level-2];
      const slots = (bard ? [[3],[4,2],[4,3],[4,3,2]] : [[2],[3],[3],[4,2]])[level-2];
      prepared.push(...spells.filter(s => s.level > 0 && s.level <= slots.length && !prepared.includes(s.id))
        .sort((a,b) => b.level-a.level).slice(0, count-prepared.length).map(s => s.id));
      if (bard && level === 4) cantrips.push(spells.find(s => !s.level && !cantrips.includes(s.id)).id);
      const event = {
        characterLevel: level, classLevel: level, class: saved.build.levels[0].class,
        hp: { method: 'fixed', amount: bard ? 5 : 6, source }, rulesetVersion: saved.build.referenceVersion,
        decisions: [decision('prepared', prepared), ...(bard ? [decision('cantrips', cantrips)] : [])],
        choices: level === 2 ? [choice('expertise', expertise), ...(bard ? [] : [choice('languages',languages), choice('fighting-style',['feat:defense'])])]
          : level === 3 ? [bard ? choice('lore-skills', extra) : choice('prey',['option:horde-breaker'])] : [],
        ...(level === 3 ? { subclass: { id: bard ? 'subclass:bard-lore' : 'subclass:ranger-hunter', source } } : {}),
        ...(level === 4 ? { abilityIncreases: [{ ability: bard ? 'cha' : 'wis', amount: 2 }] } : {}),
      };
      const advance = next => lib.advance(saved.id, saved.revision, next);
      await assert.rejects(() => advance({ ...event, decisions: [] }));
      if (level <= 3) await assert.rejects(() => advance({ ...event, choices: [] }));
      if (level === 2) await assert.rejects(() => advance({ ...event, choices: [choice('expertise', extra.slice(0, expertise.length)), ...event.choices.slice(1)] }));
      assert.deepEqual(await lib.load(saved.id), saved);
      saved = await advance(event);
      assert.deepEqual(await lib.load(saved.id), saved);
      const result = derive();
      assert.equal(result.validation.valid,true);
      assert.deepEqual(Object.values(result.spellcasting.value.slots), slots);
      assert.deepEqual(result.spellcasting.value.preparedSpellIds, prepared);
      assert.deepEqual(result.spellcasting.value.cantripIds, cantrips);
      assert.equal(result.spellcasting.value.saveDc, base.spellcasting.value.saveDc + Number(level >= 4) + Number(level === 5));
      if (level === 2) {
        assert.equal(result.skills.value[expertise[0]], base.skills.value[expertise[0]] + 2);
        assert.equal(result.skills.value[extra[0]], base.skills.value[extra[0]] + Number(bard));
      }
      if (bard) {
        if (level >= 3) assert.ok(extra.every(k => result.baseProficiencies.value.skills.includes(k)));
        const inspiration = saved.runtime.resources.find(r => r.id === 'bardic-inspiration');
        assert.equal(inspiration.maximum, Math.max(1, result.abilityModifiers.value.cha));
        assert.equal(inspiration.recovery, level === 5 ? 'short-rest' : 'long-rest');
      } else {
        assert.ok(languages.every(k => result.languages.value.includes(k)));
        assert.equal(result.attacksPerAction.value, level === 5 ? 2 : 1);
        assert.equal(saved.runtime.resources.find(r => r.id === 'favored-enemy').maximum, level === 5 ? 3 : 2);
      }
    }
  });
}

for (const kind of ['monk', 'barbarian']) { // Martial progression
  test(`${kind}: progression validates choices, resources, movement and attacks`, async () => {
    const { catalog, source } = environment;
    const lib = createIndexedCharacterLibrary(databaseFactory(), memoryStorage(), catalog);
    const draft = fixture(kind, 'class:' + kind);
    let saved = await lib.create(draft.build, draft.runtime);
    const monk = kind === 'monk';
    const rule = catalog.classes['class:' + kind];
    const derive = () => deriveSupportedCharacter(saved.build, catalog, saved.runtime);
    const initial = derive();
    const skill = rule.skillIds.find(id => !initial.baseProficiencies.value.skills.includes(id));
    const owned = saved.build.choices.find(c => c.requirementId === 'class:barbarian:weapon-mastery')?.selectedIds;
    const weapon = Object.values(catalog.items).find(item => item.weaponCategory && item.weaponMode === 'melee' && !owned?.includes(item.id));
    for (const level of [2, 3, 4, 5]) {
      const event = {
        characterLevel: level, classLevel: level, class: saved.build.levels[0].class,
        hp: { method: 'fixed', amount: monk ? 5 : 7, source },
        rulesetVersion: saved.build.referenceVersion, decisions: [],
        choices: !monk && [3, 4].includes(level) ? [{
          requirementId: level === 3 ? 'class:barbarian:primal-knowledge' : 'class:barbarian:weapon-mastery-3',
          selectedIds: [level === 3 ? skill : weapon.id], source,
        }] : [],
        ...(level === 3 ? { subclass: { id: monk ? 'subclass:monk-open-hand' : 'subclass:barbarian-berserker', source } } : {}),
        ...(level === 4 ? { abilityIncreases: [{ ability: 'con', amount: 2 }] } : {}),
      };
      const advance = next => lib.advance(saved.id, saved.revision, next);
      await assert.rejects(() => advance({ ...event, hp: { ...event.hp, amount: 0 } }));
      if (level === 3) await assert.rejects(() => advance({ ...event, subclass: undefined }));
      if (event.choices.length) {
        await assert.rejects(() => advance({ ...event, choices: [] }));
        await assert.rejects(() => advance({ ...event, choices: [{ ...event.choices[0], selectedIds: [level === 3 ? initial.baseProficiencies.value.skills[0] : owned[0]] }] }));
      }
      assert.deepEqual(await lib.load(saved.id), saved);
      saved = await advance(event);
      const snapshot = derive();
      assert.equal(snapshot.validation.valid, true);
      assert.equal(snapshot.speedFeet.value, initial.speedFeet.value + (monk || level === 5 ? 10 : 0));
      const pool = saved.runtime.resources.find(r => r.id === (monk ? 'monk-focus' : 'rage'));
      assert.equal(pool.maximum, monk ? level : level === 2 ? 2 : 3);
      assert.equal(pool.current, pool.maximum - (level > 2 ? 1 : 0));
      if (level === 2) saved = await lib.updateRuntime(saved.id, saved.revision, state => ({
        ...state, resources: state.resources.map(r => r.id === pool.id ? { ...r, current: 1 } : r),
      }));
      if (monk) {
        assert.equal(saved.runtime.resources.find(r => r.id === 'uncanny-metabolism').maximum, 1);
        assert.equal(snapshot.weaponAttacks.value.find(a => a.itemId === 'feature:monk-martial-arts').damage, level === 5 ? '1к8' : '1к6');
      } else if (level >= 3) assert.ok(snapshot.baseProficiencies.value.skills.includes(skill));
    }
  });
}

function fixture(name, classId = 'class:wizard') {
  // Use canonical starting choices for every progression scenario.
  const { build, runtime } = assembleCombination(environment, classId, 'species:halfling', 'background:soldier');
  return { build: { ...build, id: `draft:${name}`, name }, runtime };
}

test('IndexedDB completion keeps an original and one independent copy without overwriting either', async () => {
  const factory = databaseFactory();
  const library = createIndexedCharacterLibrary(factory, memoryStorage(), environment.catalog);
  const draft = fixture('Незалежна копія');
  const first = await library.createWithOutcome(draft.build, draft.runtime);
  assert.equal(first.created, true);
  const spent = await library.updateHp(first.record.id, first.record.revision, first.record.runtime.currentHp - 1);
  const repeated = await library.createWithOutcome(draft.build, draft.runtime);
  assert.equal(repeated.created, false);
  assert.equal(repeated.record.id, first.record.id);
  const copied = await library.createIndependentCopy({ ...draft.build, name: 'Нова копія' }, draft.runtime);
  assert.equal(copied.created, true);
  assert.notEqual(copied.record.id, first.record.id);
  assert.equal((await library.createIndependentCopy({ ...draft.build, name: 'Нова копія' }, draft.runtime)).record.id, copied.record.id);
  assert.deepEqual(await library.load(first.record.id), spent);
  assert.equal((await library.list()).length, 2);
  factory.setFailOnPut(1);
  const another = fixture('Збій запису');
  await assert.rejects(() => library.createWithOutcome(another.build, another.runtime));
  assert.equal((await library.list()).length, 2);
});

for (const [classId, backgroundId] of [['class:rogue', 'background:criminal'], ['class:paladin', 'background:soldier']]) {
  test(`${classId}: level-one baseline survives reopening and rejected progression`, async () => {
    const factory = databaseFactory();
    const storage = memoryStorage();
    const open = () => createIndexedCharacterLibrary(factory, storage, environment.catalog);
    const { build, runtime, gaps } = assembleCombination(environment, classId, 'species:human', backgroundId);
    assert.deepEqual(gaps, []);
    const record = await open().create(build, runtime);
    assert.deepEqual(await open().load(record.id), record);

    const event = {
      characterLevel: 2, classLevel: 2, class: record.build.levels[0].class,
      choices: [], decisions: [], rulesetVersion: record.build.referenceVersion,
      hp: { method: 'fixed', amount: classId === 'class:rogue' ? 5 : 6, source: environment.source },
    };
    await assert.rejects(() => open().advance(record.id, record.revision, { ...event, hp: { ...event.hp, amount: 0 } }));
    assert.deepEqual(await open().load(record.id), record);
    if (classId === 'class:rogue') {
      const advanced = await open().advance(record.id, record.revision, event);
      assert.equal(advanced.build.levels.length, 2);
      assert.deepEqual(advanced.runtime, { ...record.runtime, revision: record.runtime.revision + 1 });
      assert.deepEqual(await open().load(record.id), advanced);
      const before = deriveSupportedCharacter(record.build, environment.catalog, record.runtime);
      const after = deriveSupportedCharacter(advanced.build, environment.catalog, advanced.runtime);
      assert.equal(after.validation.valid, true);
      assert.equal(after.hpMaximum.value, before.hpMaximum.value + Math.max(1, 5 + before.abilityModifiers.value.con));
      assert.deepEqual(after.classFeatures.value.slice(before.classFeatures.value.length).map((feature) => feature.id),
        environment.catalog.classes[classId].rogueSecondLevel.featureIds);
      const levelEvent = (level, extra = {}) => ({ ...event, characterLevel: level, classLevel: level, ...extra });
      await assert.rejects(() => open().advance(advanced.id, advanced.revision, levelEvent(3)));
      const third = await open().advance(advanced.id, advanced.revision, levelEvent(3, {
        subclass: { id: 'subclass:rogue-thief', source: environment.source },
      }));
      await assert.rejects(() => open().advance(third.id, third.revision, levelEvent(4, {
        abilityIncreases: [{ ability: 'con', amount: 1 }, { ability: 'con', amount: 1 }],
      })));
      assert.deepEqual(await open().load(third.id), third);
      const fourth = await open().advance(third.id, third.revision, levelEvent(4, {
        abilityIncreases: [{ ability: 'con', amount: 2 }],
      }));
      const fifth = await open().advance(fourth.id, fourth.revision, levelEvent(5));
      const final = deriveSupportedCharacter(fifth.build, environment.catalog, fifth.runtime);
      assert.equal(final.validation.valid, true);
      assert.equal(final.proficiencyBonus.value, 3);
      assert.deepEqual(final.climbSpeedFeet, final.speedFeet);
      assert.equal(final.abilities.value.con, before.abilities.value.con + 2);
      assert.equal(final.hpMaximum.value, before.hpMaximum.value + 4 * (5 + before.abilityModifiers.value.con) + 5);
      assert.equal(fifth.runtime.currentHp, record.runtime.currentHp);
      assert.deepEqual(await open().load(fifth.id), fifth);
      await assert.rejects(() => open().advance(fifth.id, fifth.revision, levelEvent(6)));
    } else {
      await assert.rejects(() => open().advance(record.id, record.revision, event));
      const spent = await open().updateRuntime(record.id, record.revision, (state) => ({
        ...state, spentSpellSlots: { '1': 1 }, spentSpellSlotIndices: { '1': [0] },
        resources: state.resources.map((entry) => entry.id === 'lay-on-hands' ? { ...entry, current: 2 } : entry),
      }));
      const previous = spent.runtime.preparedSpellIds.filter((id) => id !== 'spell:divine-smite');
      const eligible = [...previous.map((id) => environment.catalog.spells[id]),
        ...Object.values(environment.catalog.spells).filter((spell) => spell.level === 1 &&
          spell.classes.includes('paladin') && spell.id !== 'spell:divine-smite' && !previous.includes(spell.id))].slice(0, 3);
      const complete = { ...event,
        choices: [{ requirementId: 'class:paladin:fighting-style', selectedIds: ['feat:defense'], source: environment.source }],
        decisions: [{ kind: 'spell-prepared', requirementId: 'class:paladin:prepared',
          selected: eligible.map(({ id, source }) => ({ id, source })), source: environment.source }],
      };
      const advanced = await open().advance(spent.id, spent.revision, complete);
      const snapshot = deriveSupportedCharacter(advanced.build, environment.catalog, advanced.runtime);
      assert.equal(snapshot.validation.valid, true);
      assert.deepEqual(snapshot.spellcasting.value.alwaysPreparedSpellIds, ['spell:divine-smite']);
      assert.deepEqual(advanced.runtime.spentSpellSlotIndices, { '1': [0] });
      assert.equal(advanced.runtime.currentHp, spent.runtime.currentHp);
      assert.equal(advanced.runtime.resources.find((entry) => entry.id === 'lay-on-hands').current, 7);
      assert.equal(advanced.runtime.resources.find((entry) => entry.id === 'paladins-smite').current, 1);
      assert.deepEqual(await open().load(advanced.id), advanced);
      let current = advanced;
      for (const level of [3, 4, 5]) {
        const row = environment.catalog.classes[classId].preparedLevels[level - 1];
        const ids = current.runtime.preparedSpellIds.filter((id) => !row.always.includes(id));
        for (const spell of Object.values(environment.catalog.spells).sort((a, b) => b.level - a.level)) {
          if (ids.length === row.preparedSpells) break;
          if (row.slots[spell.level] && spell.classes.includes('paladin') && !ids.includes(spell.id) && !row.always.includes(spell.id)) ids.push(spell.id);
        }
        const next = { ...event, characterLevel: level, classLevel: level,
          decisions: [{ ...complete.decisions[0], selected: ids.map((id) => ({ id, source: environment.catalog.spells[id].source })) }],
        };
        if (level === 3) {
          await assert.rejects(() => open().advance(current.id, current.revision, next));
          next.subclass = { id: 'subclass:paladin-devotion', source: environment.source };
        }
        if (level === 4) {
          await assert.rejects(() => open().advance(current.id, current.revision, next));
          next.abilityIncreases = [{ ability: 'cha', amount: 2 }];
        }
        current = await open().advance(current.id, current.revision, next);
        assert.deepEqual(await open().load(current.id), current);
        assert.deepEqual(current.runtime.spentSpellSlotIndices, { '1': [0] });
        assert.equal(current.runtime.resources.find((entry) => entry.id === 'lay-on-hands').current, level * 5 - 3);
      }
      const final = deriveSupportedCharacter(current.build, environment.catalog, current.runtime);
      assert.equal(final.validation.valid, true);
      assert.deepEqual(final.spellcasting.value.slots, { 1: 4, 2: 2 });
      assert.equal(final.spellcasting.value.preparedSpellIds.length, 6);
      assert.equal(final.spellcasting.value.alwaysPreparedSpellIds.length, 6);
      assert.equal(final.spellcasting.value.saveDc, snapshot.spellcasting.value.saveDc + 2);
      assert.equal(final.attacksPerAction.value, 2);
      assert.equal(current.runtime.resources.find((entry) => entry.id === 'channel-divinity').maximum, 2);
      assert.equal(current.runtime.resources.find((entry) => entry.id === 'faithful-steed').current, 1);
    }
  });
}

test('legacy migration rolls back all records and marker if a write fails', async () => {
  const storage = memoryStorage();
  const legacy = createCharacterLibrary(storage, environment.catalog, () => 'legacy:wizard');
  const original = legacy.create(...Object.values(fixture('Старий')));
  const backup = storage.getItem(CHARACTER_LIBRARY_KEY);
  const factory = databaseFactory();
  factory.setFailOnPut(2);
  const indexed = createIndexedCharacterLibrary(factory, storage, environment.catalog);
  await assert.rejects(() => indexed.list());
  assert.equal(factory.data.get('characters')?.size ?? 0, 0);
  assert.equal(factory.data.get('meta')?.get('legacy-imported-v1'), undefined);
  assert.equal(storage.getItem(CHARACTER_LIBRARY_KEY), backup);
  factory.setFailOnPut(0);
  const restored = await indexed.list();
  assert.equal(restored.length, 1);
  assert.equal(restored[0].id, original.id);
  assert.equal(factory.data.get('meta').get('legacy-imported-v1'), true);
});

test('failed update is atomic; independent records and revisions remain intact', async () => {
  const factory = databaseFactory();
  const indexed = createIndexedCharacterLibrary(factory, memoryStorage(), environment.catalog);
  const first = await indexed.create(...Object.values(fixture('Перший')));
  const second = await indexed.create(...Object.values(fixture('Другий', 'class:warlock')));
  factory.setFailOnPut(1);
  await assert.rejects(() => indexed.updateRuntime(first.id, 0, (runtime) => ({ ...runtime, spentSpellSlots: { '1': 1 } })));
  factory.setFailOnPut(0);
  assert.equal((await indexed.load(first.id)).revision, 0);
  assert.equal((await indexed.load(first.id)).runtime.spentSpellSlots['1'] ?? 0, 0);
  assert.equal((await indexed.load(second.id)).revision, 0);
  const changed = await indexed.updateRuntime(first.id, 0, (runtime) => ({ ...runtime, spentSpellSlots: { '1': 1 } }));
  assert.equal(changed.runtime.spentSpellSlots['1'], 1);
  await assert.rejects(() => indexed.updateRuntime(first.id, 0, (runtime) => runtime), /іншій вкладці/);
  assert.equal((await indexed.load(second.id)).runtime.spentSpellSlots['1'] ?? 0, 0);
});

test('Fighter level-up commits build and runtime atomically and keeps journal stores', async () => {
  const factory = databaseFactory();
  const indexed = createIndexedCharacterLibrary(factory, memoryStorage(), environment.catalog);
  const fighter = await indexed.create(...Object.values(fixture('Воїн', 'class:fighter')));
  factory.data.get('journalQuick').set(fighter.id, { characterId: fighter.id, text: 'Не втрачати', revision: 1 });
  const spent = await indexed.updateRuntime(fighter.id, fighter.revision, (runtime) => ({ ...runtime,
    resources: runtime.resources.map((entry) => entry.id === 'second-wind' ? { ...entry, current: 1 } : entry),
  }));
  const event = { characterLevel: 2, classLevel: 2, class: spent.build.levels[0].class, choices: [], decisions: [], rulesetVersion: spent.build.referenceVersion,
    hp: { method: 'fixed', amount: 6, source: environment.source } };
  factory.setFailOnPut(1);
  await assert.rejects(() => indexed.advance(spent.id, spent.revision, event));
  factory.setFailOnPut(0);
  const unchanged = await indexed.load(spent.id);
  assert.equal(unchanged.revision, spent.revision);
  assert.equal(unchanged.build.levels.length, 1);
  assert.equal(unchanged.runtime.resources.find((entry) => entry.id === 'second-wind').current, 1);
  const advanced = await indexed.advance(spent.id, spent.revision, event);
  assert.equal(advanced.build.levels.length, 2);
  assert.equal(advanced.runtime.resources.find((entry) => entry.id === 'action-surge').current, 1);
  assert.deepEqual(factory.data.get('journalQuick').get(fighter.id), { characterId: fighter.id, text: 'Не втрачати', revision: 1 });
  await assert.rejects(() => indexed.advance(spent.id, spent.revision, event), /іншій вкладці/);
  assert.equal((await indexed.load(fighter.id)).build.levels.length, 2);
});

test('Wizard level-up atomically preserves spent slot indices and journal data', async () => {
  const factory = databaseFactory();
  const indexed = createIndexedCharacterLibrary(factory, memoryStorage(), environment.catalog);
  const wizard = await indexed.create(...Object.values(fixture('Чарівник')));
  factory.data.get('journalQuick').set(wizard.id, { characterId: wizard.id, text: 'Книга не змінюється', revision: 1 });
  const spent = await indexed.updateRuntime(wizard.id, wizard.revision, (runtime) => ({ ...runtime,
    spentSpellSlots: { '1': 1 }, spentSpellSlotIndices: { '1': [0] },
  }));
  const source = environment.source;
  const ref = (id) => ({ id, source });
  const classSpells = Object.values(environment.catalog.spells).filter((spell) => spell.classes.includes('wizard') && spell.level === 1);
  const originalBook = spent.build.spells.filter((entry) => environment.catalog.spells[entry.spell.id]?.level === 1).map((entry) => entry.spell.id);
  const added = classSpells.filter((spell) => !originalBook.includes(spell.id)).slice(0, 2).map((spell) => spell.id);
  const scholar = spent.build.choices.find((choice) => choice.requirementId === 'class:wizard:skills')?.selectedIds[0];
  assert.ok(['skill:arcana', 'skill:history', 'skill:investigation', 'skill:medicine', 'skill:nature', 'skill:religion'].includes(scholar));
  const event = { characterLevel: 2, classLevel: 2, class: spent.build.levels[0].class, rulesetVersion: spent.build.referenceVersion,
    hp: { method: 'fixed', amount: 4, source },
    choices: [{ requirementId: 'class:wizard:scholar', selectedIds: [scholar], source }],
    decisions: [
      { kind: 'spell-known', requirementId: 'class:wizard:spellbook', selected: added.map(ref), source },
      { kind: 'spell-prepared', requirementId: 'class:wizard:prepared', selected: [...spent.runtime.preparedSpellIds, added[0]].map(ref), source },
    ] };
  factory.setFailOnPut(1);
  await assert.rejects(() => indexed.advance(spent.id, spent.revision, event));
  factory.setFailOnPut(0);
  assert.equal((await indexed.load(spent.id)).build.levels.length, 1);
  const advanced = await indexed.advance(spent.id, spent.revision, event);
  assert.equal(advanced.build.levels.length, 2);
  assert.deepEqual(advanced.runtime.spentSpellSlotIndices['1'], [0]);
  assert.equal(advanced.runtime.spentSpellSlots['1'], 1);
  assert.deepEqual(factory.data.get('journalQuick').get(wizard.id), { characterId: wizard.id, text: 'Книга не змінюється', revision: 1 });
  await assert.rejects(() => indexed.advance(spent.id, spent.revision, event), /іншій вкладці/);
});

test('individual slot state rejects corrupt indices and preserves valid spent slots', async () => {
  const factory = databaseFactory();
  const indexed = createIndexedCharacterLibrary(factory, memoryStorage(), environment.catalog);
  const wizard = await indexed.create(...Object.values(fixture('Комірки')));
  const spent = await indexed.updateRuntime(wizard.id, wizard.revision, (runtime) => ({
    ...runtime, spentSpellSlots: { '1': 1 }, spentSpellSlotIndices: { '1': [0] },
  }));
  assert.deepEqual((await indexed.load(wizard.id)).runtime.spentSpellSlotIndices['1'], [0]);
  for (const indices of [[0, 0], [99], [-1], ['0'], []]) {
    await assert.rejects(() => indexed.updateRuntime(wizard.id, spent.revision, (runtime) => ({
      ...runtime, spentSpellSlotIndices: { '1': indices },
    })));
  }
  assert.equal((await indexed.load(wizard.id)).revision, spent.revision);
  assert.deepEqual((await indexed.load(wizard.id)).runtime.spentSpellSlotIndices['1'], [0]);
});

test('confirmed removal affects only the selected IndexedDB record', async () => {
  const factory = databaseFactory();
  const indexed = createIndexedCharacterLibrary(factory, memoryStorage(), environment.catalog);
  const first = await indexed.create(...Object.values(fixture('Для видалення')));
  const second = await indexed.create(...Object.values(fixture('Залишається', 'class:warlock')));
  await indexed.remove(first.id);
  assert.equal(await indexed.load(first.id), null);
  assert.equal((await indexed.load(second.id)).id, second.id);
  assert.deepEqual((await indexed.list()).map((record) => record.id), [second.id]);
});

test('corrupt and outdated legacy data never clears the backup', async () => {
  for (const raw of ['{', JSON.stringify({ format: 'kodex-character-library', storageVersion: 99, records: [] })]) {
    const storage = memoryStorage();
    storage.setItem(CHARACTER_LIBRARY_KEY, raw);
    const factory = databaseFactory();
    await assert.rejects(() => createIndexedCharacterLibrary(factory, storage, environment.catalog).list());
    assert.equal(storage.getItem(CHARACTER_LIBRARY_KEY), raw);
    assert.equal(factory.data.get('meta')?.get('legacy-imported-v1'), undefined);
  }
});

test('unknown progression version aborts IndexedDB read without changing records', async () => {
  const factory = databaseFactory();
  const indexed = createIndexedCharacterLibrary(factory, memoryStorage(), environment.catalog);
  const owner = await indexed.create(...Object.values(fixture('Версія')));
  const records = factory.data.get('characters');
  records.set(owner.id, { ...records.get(owner.id), build: { ...owner.build, progressionVersion: 99 } });
  const before = structuredClone(records.get(owner.id));
  await assert.rejects(() => indexed.list());
  assert.deepEqual(records.get(owner.id), before);
  assert.equal(factory.data.get('journalNotes').size, 0);
});

test('journal migrates an existing character store without changing character state', async () => {
  const factory = databaseFactory();
  const storage = memoryStorage();
  const library = createIndexedCharacterLibrary(factory, storage, environment.catalog);
  const owner = await library.create(...Object.values(fixture('Міграція')));
  factory.data.delete('journalNotes');
  factory.data.delete('journalQuick');
  const journal = createCharacterJournal(factory, storage, environment.catalog);
  assert.deepEqual(await journal.list(owner.id), []);
  assert.equal((await journal.getQuick(owner.id)).body, '');
  assert.equal((await library.load(owner.id)).revision, owner.revision);
  assert.ok(factory.data.has('journalNotes'));
  assert.ok(factory.data.has('journalQuick'));
});

test('notes are independent, searchable, pinned first and revision-protected', async () => {
  const factory = databaseFactory();
  const storage = memoryStorage();
  const library = createIndexedCharacterLibrary(factory, storage, environment.catalog);
  const journal = createCharacterJournal(factory, storage, environment.catalog);
  const first = await library.create(...Object.values(fixture('Власник A')));
  const second = await library.create(...Object.values(fixture('Власник B')));
  const sequence = ['note-a', 'note-b', 'note-c'];
  const named = createCharacterJournal(factory, storage, environment.catalog, () => sequence.shift());
  const a = await named.create(first.id, 'Старий запис');
  const b = await named.create(first.id, 'Лісова стежка');
  const c = await named.create(second.id, 'Чужа нотатка');
  const edited = await journal.update(first.id, a.id, 0, { title: 'Старий запис', body: 'лісова мапа', pinned: true });
  assert.equal(edited.revision, 1);
  assert.deepEqual((await journal.list(first.id)).map((note) => note.id), [a.id, b.id]);
  assert.deepEqual(searchJournalNotes(await journal.list(first.id), 'ЛІСОВА').map((note) => note.id), [a.id, b.id]);
  assert.deepEqual(searchJournalNotes(await journal.list(first.id), 'стежка лісова').map((note) => note.id), [b.id]);
  assert.deepEqual((await journal.list(second.id)).map((note) => note.id), [c.id]);
  await assert.rejects(() => journal.update(second.id, a.id, 1, { title: 'Чужа', body: '', pinned: false }));
  await assert.rejects(() => journal.remove(second.id, a.id, 1));
  await assert.rejects(() => journal.update(first.id, a.id, 0, { title: 'Застаріла', body: '', pinned: false }), /іншій вкладці/);
  assert.throws(() => journal.create(first.id, '  '));
  await journal.remove(first.id, b.id, 0);
  assert.deepEqual((await journal.list(first.id)).map((note) => note.id), [a.id]);
});

test('quick note persists independently, clears explicitly and rejects stale writes', async () => {
  const factory = databaseFactory();
  const storage = memoryStorage();
  const library = createIndexedCharacterLibrary(factory, storage, environment.catalog);
  const owner = await library.create(...Object.values(fixture('Швидка')));
  const journal = createCharacterJournal(factory, storage, environment.catalog);
  const first = await journal.saveQuick(owner.id, 0, 'Ключ у дверях');
  assert.equal(first.revision, 1);
  assert.equal((await createCharacterJournal(factory, storage, environment.catalog).getQuick(owner.id)).body, 'Ключ у дверях');
  await assert.rejects(() => journal.saveQuick(owner.id, 0, 'Застарілий текст'), /іншій вкладці/);
  const cleared = await journal.saveQuick(owner.id, 1, '');
  assert.equal(cleared.body, '');
  assert.equal((await journal.getQuick(owner.id)).revision, 2);
});

test('journal rejects corrupted records without overwriting them', async () => {
  const factory = databaseFactory();
  const storage = memoryStorage();
  const library = createIndexedCharacterLibrary(factory, storage, environment.catalog);
  const owner = await library.create(...Object.values(fixture('Пошкоджений')));
  const journal = createCharacterJournal(factory, storage, environment.catalog, () => 'damaged');
  const note = await journal.create(owner.id);
  factory.data.get('journalNotes').set(note.id, { ...note, schemaVersion: 99 });
  await assert.rejects(() => journal.list(owner.id), /пошкоджений/);
  await assert.rejects(() => journal.update(owner.id, note.id, 0, { title: 'Заміна', body: '', pinned: false }));
  assert.equal(factory.data.get('journalNotes').get(note.id).schemaVersion, 99);
  factory.data.get('journalQuick').set(owner.id, { schemaVersion: 99, characterId: owner.id });
  await assert.rejects(() => journal.getQuick(owner.id));
});

test('character deletion atomically removes only owned journal data', async () => {
  const factory = databaseFactory();
  const storage = memoryStorage();
  const library = createIndexedCharacterLibrary(factory, storage, environment.catalog);
  const journal = createCharacterJournal(factory, storage, environment.catalog);
  const a = await library.create(...Object.values(fixture('Видалити')));
  const b = await library.create(...Object.values(fixture('Залишити')));
  const first = await journal.create(a.id);
  const second = await journal.create(b.id);
  await journal.saveQuick(a.id, 0, 'А');
  await journal.saveQuick(b.id, 0, 'Б');
  factory.setFailOnDelete(2);
  await assert.rejects(() => library.remove(a.id));
  assert.ok(await library.load(a.id));
  assert.equal((await journal.list(a.id)).length, 1);
  assert.equal((await journal.getQuick(a.id)).body, 'А');
  factory.setFailOnDelete(0);
  await library.remove(a.id);
  assert.equal(await library.load(a.id), null);
  assert.equal(factory.data.get('journalNotes').has(first.id), false);
  assert.equal(factory.data.get('journalQuick').has(a.id), false);
  assert.equal(factory.data.get('journalNotes').has(second.id), true);
  assert.equal((await journal.getQuick(b.id)).body, 'Б');
  await assert.rejects(() => journal.list(a.id), /Персонажа не знайдено/);
});
