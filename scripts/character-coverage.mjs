import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { loadSpells } from './load-spells.mjs';

const root = new URL('../src/features/characters/', import.meta.url);
async function load(name, imports = {}) {
  const source = await readFile(new URL(name, root), 'utf8');
  let output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const [specifier, url] of Object.entries(imports)) output = output.replaceAll(`'${specifier}'`, `'${url}'`);
  return `data:text/javascript;base64,${Buffer.from(output).toString('base64')}`;
}

const loaded = new Map();
function loadLocalRules(path) {
  const filename = [path, `${path}.ts`, resolve(path, 'index.ts')].find((candidate) => existsSync(candidate) && candidate.endsWith('.ts'));
  if (!filename) throw new Error(`Missing static module ${path}`);
  if (loaded.has(filename)) return loaded.get(filename);
  const exports = {};
  loaded.set(filename, exports);
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', compiled)((specifier) => loadLocalRules(specifier === '@/features/catalog/utils/referenceSearch'
    ? resolve('src/features/catalog/utils/referenceSearch.ts') : resolve(dirname(filename), specifier)), exports);
  return exports;
}

export async function coverageEnvironment() {
  const domainUrl = await load('domain.ts');
  const languagesUrl = await load('languages.ts', { './domain': domainUrl });
  const equipmentUrl = await load('classEquipment.ts');
  const referencesUrl = await load('references.ts', { './domain': domainUrl, './classEquipment': equipmentUrl });
  const backgroundsUrl = await load('backgrounds.ts', { './references': referencesUrl });
  const rulesUrl = await load('rules.ts', { './domain': domainUrl, './references': referencesUrl });
  const fighterUrl = await load('fighterLevelOne.ts', { './domain': domainUrl, './references': referencesUrl });
  const spellUrl = await load('spellcastingLevelOne.ts', { './domain': domainUrl, './references': referencesUrl });
  const originFeatsUrl = await load('originFeatsLevelOne.ts', { './domain': domainUrl, './references': referencesUrl });
  const speciesUrl = await load('speciesLevelOne.ts', { './domain': domainUrl, './references': referencesUrl });
  const levelUrl = await load('levelOne.ts', { './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './fighterLevelOne': fighterUrl, './languages': languagesUrl, './spellcastingLevelOne': spellUrl, './originFeatsLevelOne': originFeatsUrl, './speciesLevelOne': speciesUrl });
  const progressionMathUrl = await load('progressionMath.ts', { './domain': domainUrl, './levelOne': levelUrl, './rules': rulesUrl });
  const wizardProgressionUrl = await load('wizardProgression.ts', { './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './fighterLevelOne': fighterUrl, './levelOne': levelUrl, './progressionMath': progressionMathUrl });
  const warlockProgressionUrl = await load('warlockProgression.ts', { './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './fighterLevelOne': fighterUrl, './levelOne': levelUrl, './progressionMath': progressionMathUrl });
  const fighterProgressionUrl = await load('fighterProgression.ts', { './languages': languagesUrl, './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './fighterLevelOne': fighterUrl, './levelOne': levelUrl, './wizardProgression': wizardProgressionUrl, './warlockProgression': warlockProgressionUrl, './progressionMath': progressionMathUrl });
  const progressionUrl = await load('progression.ts', { './domain': domainUrl, './references': referencesUrl, './rules': rulesUrl, './levelOne': levelUrl, './fighterProgression': fighterProgressionUrl });
  const builderUrl = await load('builderDraft.ts', { './domain': domainUrl, './references': referencesUrl, './levelOne': levelUrl, './rules': rulesUrl, './languages': languagesUrl, './originFeatsLevelOne': originFeatsUrl });
  const refs = await import(referencesUrl);
  const backgrounds = await import(backgroundsUrl);
  const levelOne = await import(levelUrl);
  const builder = await import(builderUrl);
  const catalog = refs.createSrdReferences(
    loadLocalRules(resolve('src/data/rules/classes')).officialClasses,
    loadLocalRules(resolve('src/data/rules/races')).officialRaces,
    backgrounds.SRD_BACKGROUNDS,
    (await loadSpells()).officialSpells,
    loadLocalRules(resolve('src/data/rules/feats.ts')).officialFeats,
    loadLocalRules(resolve('src/data/rules/items')).officialItems,
  );
  return { catalog, levelOne, builder, refs, source: refs.SRD_RULE_SOURCE, moduleUrls: { domain: domainUrl, levelOne: levelUrl, references: referencesUrl, fighterProgression: fighterProgressionUrl, progression: progressionUrl } };
}

const ref = (id, source) => ({ id, source });
const standardScores = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
const languageChoices = ['option:language-draconic', 'option:language-dwarvish'];

export function classifyCoverage(constructionGaps, issues, valid) {
  if (constructionGaps.length) return 'missing';
  if (valid) return 'valid';
  if (issues.some((issue) => issue.kind === 'violation')) return 'violation';
  if (issues.some((issue) => issue.kind === 'unsupported')) return 'unsupported';
  return 'missing';
}

export function assembleCombination(environment, classId, speciesId, backgroundId) {
  const { catalog, builder, source } = environment;
  const classRule = catalog.classes[classId];
  const background = catalog.backgrounds[backgroundId];
  const gaps = [];
  let build = builder.newBuilderDraft(`coverage-${classId}-${speciesId}-${backgroundId}`).build;
  build = builder.setMartialClass(build, classId);
  build = builder.setMartialSpecies(build, speciesId);
  build = builder.setMartialBackground(build, catalog, backgroundId);
  const classSkills = classRule.skillIds.filter((id) => !background.skillIds.includes(id)).slice(0, classRule.skillChoiceCount);
  if (classSkills.length !== classRule.skillChoiceCount) gaps.push('class-skills');
  const increases = background.abilityChoices.slice(0, 2).map((ability, index) => ({ ability, amount: index === 0 ? 2 : 1 }));
  build = { ...build, name: 'Матриця покриття', abilities: { method: 'standard-array', scores: standardScores, source },
    background: { ...build.background, increases, equipmentChoiceId: background.equipmentChoices[1], ...(background.toolKindRequired ? { toolKind: 'dice' } : {}) },
    startingEquipmentChoiceIds: [classRule.equipmentChoiceIds?.find((id) => id.endsWith(':b')) ?? ''] };
  if (background.originFeatSpellList) {
    const list = background.originFeatSpellList;
    const candidates = Object.values(catalog.spells).filter((spell) => spell.classes.includes(list));
    const cantrips = candidates.filter((spell) => spell.level === 0).slice(0, 2);
    const first = candidates.find((spell) => spell.level === 1);
    if (cantrips.length !== 2 || !first) gaps.push('background-magic-initiate');
    build = { ...build, background: { ...build.background, originFeatSpellAbility: list === 'wizard' ? 'int' : 'wis',
      originFeatSpellIds: [...cantrips.map((spell) => spell.id), ...(first ? [first.id] : [])] } };
  }
  if (!classRule.equipmentChoiceIds?.includes(build.startingEquipmentChoiceIds[0])) gaps.push('class-equipment');
  build = builder.setChoice(build, `${classId}:skills`, classSkills);
  build = builder.setChoice(build, 'origin:languages', languageChoices);
  if (speciesId === 'species:human') {
    const skill = [
      'skill:perception', 'skill:insight', 'skill:survival', 'skill:investigation', 'skill:history', 'skill:deception',
    ].find((id) => !background.skillIds.includes(id) && !classSkills.includes(id));
    if (!skill) gaps.push('human-skill');
    build = builder.setChoice(build, 'species:human:size', ['size:medium']);
    build = builder.setChoice(build, 'species:human:skill', skill ? [skill] : []);
    build = builder.setChoice(build, 'species:human:feat', [backgroundId === 'background:soldier' ? 'feat:alert' : 'feat:savage-attacker']);
  } else if (speciesId === 'species:elf') {
    build = builder.setChoice(build, 'species:elf:lineage', ['option:elf-wood']);
    const skill = ['skill:perception', 'skill:insight', 'skill:survival'].find((id) => !background.skillIds.includes(id) && !classSkills.includes(id));
    build = builder.setChoice(build, 'species:elf:keen-senses', skill ? [skill] : []);
    build = builder.setChoice(build, 'species:elf:spell-ability', ['option:spell-wis']);
    if (!skill) gaps.push('elf-keen-senses');
  } else if (speciesId === 'species:gnome') {
    build = builder.setChoice(build, 'species:gnome:lineage', ['option:gnome-rock']);
    build = builder.setChoice(build, 'species:gnome:spell-ability', ['option:spell-int']);
  } else if (speciesId === 'species:tiefling') {
    build = builder.setChoice(build, 'species:tiefling:size', ['size:medium']);
    build = builder.setChoice(build, 'species:tiefling:legacy', ['option:tiefling-infernal']);
    build = builder.setChoice(build, 'species:tiefling:spell-ability', ['option:spell-cha']);
  } else if (speciesId === 'species:dragonborn') {
    build = builder.setChoice(build, 'species:dragonborn:ancestry', ['option:dragon-red']);
  } else if (speciesId === 'species:goliath') {
    build = builder.setChoice(build, 'species:goliath:ancestry', ['option:giant-cloud']);
  }
  if (classId === 'class:fighter') build = builder.setChoice(build, 'class:fighter:fighting-style', ['feat:defense']);
  if (classRule.weaponMasteryCount) {
    const weapons = Object.values(catalog.items).filter((item) => item.weaponCategory &&
      (classRule.weaponTrainingIds.includes(item.weaponCategory) || item.weaponCategory === 'martial' &&
        (classRule.weaponTrainingIds.includes('martial-finesse-or-light') && (item.finesse || item.light) || classRule.weaponTrainingIds.includes('martial-light') && item.light)) &&
      (classId !== 'class:barbarian' || item.weaponMode === 'melee')).slice(0, classRule.weaponMasteryCount).map((item) => item.id);
    if (weapons.length !== classRule.weaponMasteryCount) gaps.push('weapon-mastery');
    build = builder.setChoice(build, `${classId}:weapon-mastery`, weapons);
  }
  if (classId === 'class:rogue') {
    build = builder.setChoice(build, 'class:rogue:expertise', classSkills.slice(0, 2));
    build = builder.setChoice(build, 'class:rogue:language', ['option:language-elvish']);
  }
  if (classId === 'class:monk') build = builder.setChoice(build, 'class:monk:tool', ['item:smiths-tools']);
  if (classId === 'class:cleric') build = builder.setChoice(build, 'class:cleric:divine-order', ['option:cleric-protector']);
  if (classId === 'class:druid') build = builder.setChoice(build, 'class:druid:primal-order', ['option:druid-warden']);
  if (classId === 'class:warlock') build = builder.setChoice(build, 'class:warlock:invocation', ['option:warlock-eldritch-mind']);
  if (classId === 'class:bard') build = builder.setChoice(build, 'class:bard:instruments', ['option:instrument-lute', 'option:instrument-flute', 'option:instrument-drum']);

  const spellcasting = classRule.spellcasting;
  let preparedSpellIds = [];
  if (spellcasting) {
    const slug = classId.slice(6);
    const spells = Object.values(catalog.spells).filter((spell) => spell.classes.includes(slug));
    const cantrips = spells.filter((spell) => spell.level === 0).slice(0, spellcasting.cantrips);
    const book = slug === 'wizard' ? spells.filter((spell) => spell.level === 1).slice(0, spellcasting.spellbookSpells) : [];
    const preparedPool = slug === 'wizard' ? book : spells.filter((spell) => spell.level === 1 && spell.id !== 'spell:speak-with-animals' && spell.id !== 'spell:hunters-mark');
    preparedSpellIds = preparedPool.slice(0, spellcasting.preparedSpells).map((spell) => spell.id);
    if (cantrips.length !== spellcasting.cantrips || book.length !== (spellcasting.spellbookSpells ?? 0) || preparedSpellIds.length !== spellcasting.preparedSpells) gaps.push('spell-selection');
    build = { ...build, spells: [...cantrips, ...book].map((spell) => ({ spell: ref(spell.id, source), kind: 'known', source: ref(classId, source) })) };
  }
  const runtime = builder.reconcileRuntime(build, builder.newBuilderDraft('runtime').runtime, catalog);
  return { build, runtime: { ...runtime, preparedSpellIds, spentSpellSlots: spellcasting ? { '1': 0 } : {} }, gaps };
}

export async function generateCoverage(input) {
  const environment = input ?? await coverageEnvironment();
  const rows = [];
  for (const classId of Object.keys(environment.catalog.classes).sort()) {
    for (const speciesId of ['species:halfling', 'species:human', 'species:dwarf', 'species:orc', 'species:elf', 'species:gnome', 'species:tiefling', 'species:dragonborn', 'species:goliath']) {
      for (const backgroundId of ['background:acolyte', 'background:criminal', 'background:sage', 'background:soldier']) {
        const fixture = assembleCombination(environment, classId, speciesId, backgroundId);
        const snapshot = environment.levelOne.deriveLevelOneCharacter(fixture.build, environment.catalog, fixture.runtime);
        const issues = snapshot.validation.issues.map(({ code, kind, path }) => ({ code, kind, path }));
        const status = classifyCoverage(fixture.gaps, issues, snapshot.validation.valid);
        rows.push({ classId, speciesId, backgroundId, status, constructionGaps: fixture.gaps, issues,
          decisions: { classSkillIds: fixture.build.choices.find((choice) => choice.requirementId === `${classId}:skills`)?.selectedIds ?? [],
            classEquipmentId: fixture.build.startingEquipmentChoiceIds[0], backgroundEquipmentId: fixture.build.background.equipmentChoiceId,
            choices: fixture.build.choices.map(({ requirementId, selectedIds }) => ({ requirementId, selectedIds })),
            knownSpellIds: fixture.build.spells.map((entry) => entry.spell.id), preparedSpellIds: fixture.runtime.preparedSpellIds,
            cantripCount: fixture.build.spells.filter((entry) => environment.catalog.spells?.[entry.spell.id]?.level === 0).length,
            preparedSpellCount: fixture.runtime.preparedSpellIds.length },
          provenance: environment.source.sourceId });
      }
    }
  }
  const variants = [];
  function addVariant(id, fixture, build) {
    const runtime = environment.builder.reconcileRuntime(build, fixture.runtime, environment.catalog);
    const snapshot = environment.levelOne.deriveLevelOneCharacter(build, environment.catalog, runtime);
    const issues = snapshot.validation.issues.map(({ code, kind, path }) => ({ code, kind, path }));
    variants.push({ id, classId: build.levels[0].class.id, speciesId: build.species.id, backgroundId: build.background.background.id,
      status: classifyCoverage([], issues, snapshot.validation.valid), issues, provenance: environment.source.sourceId });
  }
  const fighter = assembleCombination(environment, 'class:fighter', 'species:halfling', 'background:soldier');
  for (const style of ['feat:archery', 'feat:defense', 'feat:great-weapon-fighting', 'feat:two-weapon-fighting']) {
    addVariant(style, fighter, environment.builder.setChoice(fighter.build, 'class:fighter:fighting-style', [style]));
  }
  const warlock = assembleCombination(environment, 'class:warlock', 'species:halfling', 'background:soldier');
  for (const option of environment.refs.WARLOCK_LEVEL_ONE_INVOCATIONS) addVariant(option.id, warlock, environment.builder.setChoice(warlock.build, 'class:warlock:invocation', [option.id]));
  const human = assembleCombination(environment, 'class:fighter', 'species:human', 'background:acolyte');
  const skilled = environment.builder.setChoice(environment.builder.setChoice(human.build, 'species:human:feat', ['feat:skilled']), 'species:human:skilled', ['skill:arcana', 'skill:history', 'tool:smiths-tools']);
  addVariant('feat:skilled', human, skilled);
  let magic = environment.builder.setChoice(human.build, 'species:human:feat', ['feat:magic-initiate']);
  magic = environment.builder.setChoice(magic, 'species:human:magic-initiate:list', ['option:spell-list-druid']);
  magic = environment.builder.setChoice(magic, 'species:human:magic-initiate:ability', ['option:ability-wis']);
  const druidSpells = Object.values(environment.catalog.spells).filter((spell) => spell.classes.includes('druid'));
  magic = environment.builder.setChoice(magic, 'species:human:magic-initiate:cantrips', druidSpells.filter((spell) => spell.level === 0).slice(0, 2).map((spell) => spell.id));
  magic = environment.builder.setChoice(magic, 'species:human:magic-initiate:spell', [druidSpells.find((spell) => spell.level === 1).id]);
  addVariant('feat:magic-initiate:human', human, magic);
  for (const [slug, requirement, options] of [
    ['elf', 'lineage', ['drow', 'high', 'wood']],
    ['gnome', 'lineage', ['forest', 'rock']],
    ['tiefling', 'legacy', ['abyssal', 'chthonic', 'infernal']],
    ['dragonborn', 'ancestry', ['black', 'blue', 'brass', 'bronze', 'copper', 'gold', 'green', 'red', 'silver', 'white']],
    ['goliath', 'ancestry', ['cloud', 'fire', 'frost', 'hill', 'stone', 'storm']],
  ]) {
    const fixture = assembleCombination(environment, 'class:fighter', `species:${slug}`, 'background:soldier');
    const prefix = slug === 'dragonborn' ? 'dragon' : slug === 'goliath' ? 'giant' : slug;
    for (const option of options) addVariant(`option:${prefix}-${option}`, fixture,
      environment.builder.setChoice(fixture.build, `species:${slug}:${requirement}`, [`option:${prefix}-${option}`]));
  }
  const tiefling = assembleCombination(environment, 'class:fighter', 'species:tiefling', 'background:soldier');
  addVariant('species:tiefling:size:small', tiefling, environment.builder.setChoice(tiefling.build, 'species:tiefling:size', ['size:small']));
  return { schemaVersion: 3, ruleset: 'srd-5.2.1', methodology: 'One deterministic constructed selection per exposed triple plus targeted choice variants; no claim about every selection.',
    excludedFromBuilder: [], rows,
    variants,
    counts: Object.fromEntries(['valid', 'missing', 'unsupported', 'violation'].map((status) => [status, rows.filter((row) => row.status === status).length])) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await generateCoverage();
  if (process.argv.includes('--write')) {
    const path = resolve('docs/character-coverage/level-one-matrix.json');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  }
  process.stdout.write(`${JSON.stringify({ rows: result.rows.length, counts: result.counts })}\n`);
}
