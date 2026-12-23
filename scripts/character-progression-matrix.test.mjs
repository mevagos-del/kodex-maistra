import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const env = await coverageEnvironment();
const { catalog, source } = env;
const { deriveSupportedCharacter } = await import(env.moduleUrls.fighterProgression);
const { previewNextLevel } = await import(env.moduleUrls.progression);
// UI events captured before expanding species support. Only repeated source metadata is compressed.
const templates = JSON.parse(await readFile(new URL('./character-progression-fixtures.json', import.meta.url), 'utf8'),
  (_, value) => value === '@srd' ? source : value);
const species = ['human','halfling','dwarf','orc','elf','tiefling','gnome','dragonborn','goliath'];
const origins = ['soldier','sage','criminal','acolyte'];

function replay(kind, race, origin) {
  const classId = 'class:' + kind;
  let { build, runtime, gaps } = assembleCombination(env,classId,'species:'+race,'background:'+origin);
  assert.deepEqual(gaps, []);
  const base = deriveSupportedCharacter(build,catalog,runtime);
  assert.ok(base.validation.valid);
  const trained = base.baseProficiencies.value.skills;
  const events = structuredClone(templates[kind]);
  for (const event of events) {
    for (const choice of event.choices) {
      const key = choice.requirementId;
      if (key.endsWith(':expertise')) choice.selectedIds = trained.slice(0,kind === 'bard' ? 2 : 1);
      if (key.endsWith(':lore-skills')) choice.selectedIds = Object.keys(base.skills.value).filter(k=>!trained.includes(k)).slice(0,3);
      if (key.endsWith(':primal-knowledge')) choice.selectedIds = catalog.classes[classId].skillIds.filter(k=>!trained.includes(k)).slice(0,1);
      if (key.endsWith(':scholar')) choice.selectedIds = trained.filter(k=>['arcana','history','investigation','medicine','nature','religion'].includes(k.slice(6))).slice(0,1);
    }
    const preview = previewNextLevel(build,event,catalog,runtime);
    if (preview.status !== 'resolved') throw Error(event.characterLevel + ':' + preview.issues.map(i=>i.code).join(','));
    ({ build, runtime } = JSON.parse(JSON.stringify({build:{...build,levels:[...build.levels,event]},runtime:preview.runtime})));
    const result = deriveSupportedCharacter(build,catalog,runtime);
    assert.ok(result.validation.valid);
    assert.equal(result.level,event.characterLevel);
    assert.deepEqual(result,preview.snapshot);
    if (race === 'elf' || race === 'tiefling') {
      const granted = result.speciesSpells.value.filter(g=>g.freeUseResourceId);
      assert.equal(granted.length,Number(result.level>=3)+Number(result.level>=5));
      for (const g of granted) {
        assert.equal(g.saveDc,8+result.proficiencyBonus.value+result.abilityModifiers.value[g.ability]);
        assert.equal(runtime.resources.find(r=>r.id===g.freeUseResourceId).maximum,1);
      }
    }
    if (race === 'dragonborn') assert.equal(result.speciesMechanics.value.breathSaveDc,8+result.proficiencyBonus.value+result.abilityModifiers.value.con);
    if (event.characterLevel === 2) runtime = {...runtime,resources:runtime.resources.map(r=>({...r,current:r.current-1}))};
    if (event.characterLevel === 5) {
      const key = {dwarf:'stonecunning',orc:'adrenaline-rush',dragonborn:'breath-weapon',goliath:'giant-ancestry'}[race];
      if (key) assert.equal(runtime.resources.find(r=>r.id===key).current,2);
    }
  }
}

for (const kind of Object.keys(templates)) test(kind + ': 36 species/background paths through level 5', () => {
  const failures = [];
  for (const race of species) for (const origin of origins) {
    try { replay(kind,race,origin); } catch (error) { failures.push([race,origin,error.message.slice(0,120)]); }
  }
  assert.deepEqual(failures,[]);
});
