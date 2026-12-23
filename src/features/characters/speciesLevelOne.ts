import type { AbilityId, AbilityScores, CharacterBuild, ContentId, FeatureResourceDefinition, SpeciesMechanics, SpeciesSpellGrant, ValidationIssue } from './domain';
import { SRD_RULE_SOURCE, type CharacterReferences, type SpeciesRule } from './references';

const issue = (code: string, message: string, kind: ValidationIssue['kind'] = 'unsupported'): ValidationIssue => ({ code, path: 'species', message, kind, severity: 'error' });
const choice = (build: CharacterBuild, id: string) => {
  const found = build.choices.filter((entry) => entry.requirementId === id && entry.source.sourceId === SRD_RULE_SOURCE.sourceId && entry.source.verified);
  return found.length === 1 && found[0].selectedIds.length === 1 ? found[0].selectedIds[0] : undefined;
};
const abilityFrom = (id: ContentId | undefined): AbilityId | undefined => {
  const value = id?.slice('option:spell-'.length);
  return id?.startsWith('option:spell-') && (value === 'int' || value === 'wis' || value === 'cha') ? value : undefined;
};

export function deriveSpeciesLevelOne(build: CharacterBuild, species: SpeciesRule | undefined, references: CharacterReferences, modifiers: AbilityScores | null, level = 1) {
  const proficiency = level >= 5 ? 3 : 2;
  const issues: ValidationIssue[] = [];
  const resources: FeatureResourceDefinition[] = [];
  const spells: SpeciesSpellGrant[] = [];
  const mechanics: SpeciesMechanics = {};
  if (!species) return { issues, resources, spells, mechanics };
  const id = species.id;
  const source = { id, source: species.source };
  const resource = (name: string, maximum: number, shortRest = false) => resources.push({ id: name, maximum, source, longRestRestore: 'all', ...(shortRest ? { shortRestRestore: maximum } : {}) });
  const grant = (slug: string, ability: AbilityId | undefined, kind: SpeciesSpellGrant['kind'], freeUseResourceId?: string, rank = 1) => {
    const spellId: ContentId = `spell:${slug}`;
    if (!references.spells?.[spellId]) { issues.push(issue('missing-species-spell-record', `Закляття ${slug} не має підтвердженого запису SRD.`)); return; }
    if (!ability || !modifiers) { issues.push(issue('missing-species-spell-ability', 'Потрібні характеристика для магії виду та значення характеристик.', 'missing')); return; }
    if (references.spells[spellId].level !== (kind === 'cantrip' ? 0 : rank)) { issues.push(issue('invalid-species-spell-level', `Рівень закляття ${slug} не відповідає рисі виду.`)); return; }
    spells.push({ spell: { id: spellId, source: SRD_RULE_SOURCE }, ability, attackModifier: modifiers[ability] + proficiency, saveDc: 8 + modifiers[ability] + proficiency,
      kind, ...(freeUseResourceId ? { freeUseResourceId } : {}), canUseSpellSlots: kind === 'always-prepared' });
  };

  if (id === 'species:dwarf') {
    mechanics.darkvisionFeet = 120;
    mechanics.resistance = 'poison';
    resource('stonecunning', proficiency);
  } else if (id === 'species:orc') {
    mechanics.darkvisionFeet = 120;
    resource('adrenaline-rush', proficiency, true);
    resource('relentless-endurance', 1);
  } else if (id === 'species:elf') {
    const lineage = choice(build, 'species:elf:lineage');
    const ability = abilityFrom(choice(build, 'species:elf:spell-ability'));
    mechanics.lineage = lineage;
    mechanics.darkvisionFeet = lineage === 'option:elf-drow' ? 120 : 60;
    const cantrips: Readonly<Record<string, string>> = { 'option:elf-drow': 'dancing-lights', 'option:elf-high': 'prestidigitation', 'option:elf-wood': 'druidcraft' };
    const cantrip = cantrips[lineage ?? ''];
    if (cantrip) grant(cantrip, ability, 'cantrip');
  } else if (id === 'species:gnome') {
    mechanics.darkvisionFeet = 60;
    const lineage = choice(build, 'species:gnome:lineage');
    const ability = abilityFrom(choice(build, 'species:gnome:spell-ability'));
    mechanics.lineage = lineage;
    if (lineage === 'option:gnome-rock') {
      grant('mending', ability, 'cantrip');
      grant('prestidigitation', ability, 'cantrip');
    } else if (lineage === 'option:gnome-forest') {
      grant('minor-illusion', ability, 'cantrip');
      const freeUse = 'forest-gnome-speak-with-animals';
      if (references.spells?.['spell:speak-with-animals']) { grant('speak-with-animals', ability, 'always-prepared', freeUse); resource(freeUse, proficiency); }
      else issues.push(issue('missing-species-spell-record', 'Для лісового гнома відсутній перевірений запис «Розмова з тваринами».'));
    }
  } else if (id === 'species:tiefling') {
    mechanics.darkvisionFeet = 60;
    const legacy = choice(build, 'species:tiefling:legacy');
    const ability = abilityFrom(choice(build, 'species:tiefling:spell-ability'));
    mechanics.lineage = legacy;
    const variants: Record<string, { resistance: string; spell: string }> = {
      'option:tiefling-abyssal': { resistance: 'poison', spell: 'poison-spray' },
      'option:tiefling-chthonic': { resistance: 'necrotic', spell: 'chill-touch' },
      'option:tiefling-infernal': { resistance: 'fire', spell: 'fire-bolt' },
    };
    const variant = variants[legacy ?? ''];
    if (variant) { mechanics.resistance = variant.resistance; grant(variant.spell, ability, 'cantrip'); }
    grant('thaumaturgy', ability, 'cantrip');
  } else if (id === 'species:dragonborn') {
    mechanics.darkvisionFeet = 60;
    const ancestry = choice(build, 'species:dragonborn:ancestry');
    const type = ancestry && species.ancestryDamageTypes?.[ancestry];
    mechanics.lineage = ancestry;
    if (type) { mechanics.resistance = type; mechanics.breathDamageType = type; }
    else issues.push(issue('missing-dragon-ancestry', 'Потрібне підтверджене драконяче походження.', 'missing'));
    if (modifiers) mechanics.breathSaveDc = 8 + proficiency + modifiers.con;
    mechanics.breathDamage = level >= 5 ? '2к10' : '1к10';
    if (level >= 5) resource('draconic-flight', 1);
    resource('breath-weapon', proficiency);
  } else if (id === 'species:goliath') {
    mechanics.lineage = choice(build, 'species:goliath:ancestry');
    resource('giant-ancestry', proficiency);
    if (level >= 5) resource('large-form', 1);
  }

  // SRD 5.2.1, pp. 85–86: each lineage spell has an independent free use.
  if (level >= 3 && (id === 'species:elf' || id === 'species:tiefling')) {
    const tables: Record<string, string[]> = {
      'option:elf-drow': ['faerie-fire', 'darkness'],
      'option:elf-high': ['detect-magic', 'misty-step'],
      'option:elf-wood': ['longstrider', 'pass-without-trace'],
      'option:tiefling-abyssal': ['ray-of-sickness', 'hold-person'],
      'option:tiefling-chthonic': ['false-life', 'ray-of-enfeeblement'],
      'option:tiefling-infernal': ['hellish-rebuke', 'darkness'],
    };
    const lineage = tables[mechanics.lineage ?? ''];
    if (!lineage) issues.push(issue('missing-lineage', 'Не визначено походження виду.'));
    lineage?.slice(0, level >= 5 ? 2 : 1).forEach((slug, index) => {
      const key = 'lineage-' + slug;
      grant(slug, abilityFrom(choice(build, id + ':spell-ability')), 'always-prepared', key, index + 1);
      resource(key, 1);
    });
  }
  return { issues, resources, spells, mechanics };
}
