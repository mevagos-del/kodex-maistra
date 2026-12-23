import type { BackgroundRule, BackgroundEquipmentItem } from './references';
import { SRD_RULE_SOURCE } from './references';

const item = (slug: string, quantity = 1, detail?: string): BackgroundEquipmentItem => ({ id: `item:${slug}`, quantity, ...(detail ? { detail } : {}) });
const packageFor = (slug: string, items: readonly BackgroundEquipmentItem[], gp: number) => [
  { id: `${slug}:a`, items, gp },
  { id: `${slug}:b`, items: [], gp: 50 },
] as const;

// SRD 5.2.1, Character Origins, p. 83. Item details preserve variants without inventing separate catalog slugs.
export const SRD_BACKGROUNDS: readonly BackgroundRule[] = [
  {
    id: 'background:acolyte', nameUk: 'Служка', source: SRD_RULE_SOURCE,
    abilityChoices: ['int', 'wis', 'cha'], originFeatId: 'feat:magic-initiate', originFeatSpellList: 'cleric',
    skillIds: ['skill:insight', 'skill:religion'], toolId: 'tool:calligraphers-supplies',
    equipmentChoices: ['acolyte:a', 'acolyte:b'],
    equipmentPackages: packageFor('acolyte', [item('calligraphers-supplies'), item('book', 1, 'prayers'), item('holy-symbol'), item('parchment', 10), item('robe')], 8),
  },
  {
    id: 'background:criminal', nameUk: 'Злочинець', source: SRD_RULE_SOURCE,
    abilityChoices: ['dex', 'con', 'int'], originFeatId: 'feat:alert',
    skillIds: ['skill:sleight-of-hand', 'skill:stealth'], toolId: 'tool:thieves-tools',
    equipmentChoices: ['criminal:a', 'criminal:b'],
    equipmentPackages: packageFor('criminal', [item('dagger', 2), item('thieves-tools'), item('crowbar'), item('pouch', 2), item('travelers-clothes')], 16),
  },
  {
    id: 'background:sage', nameUk: 'Мудрець', source: SRD_RULE_SOURCE,
    abilityChoices: ['con', 'int', 'wis'], originFeatId: 'feat:magic-initiate', originFeatSpellList: 'wizard',
    skillIds: ['skill:arcana', 'skill:history'], toolId: 'tool:calligraphers-supplies',
    equipmentChoices: ['sage:a', 'sage:b'],
    equipmentPackages: packageFor('sage', [item('quarterstaff'), item('calligraphers-supplies'), item('book', 1, 'history'), item('parchment', 8), item('robe')], 8),
  },
  {
    id: 'background:soldier', nameUk: 'Солдат', source: SRD_RULE_SOURCE,
    abilityChoices: ['str', 'dex', 'con'], originFeatId: 'feat:savage-attacker',
    skillIds: ['skill:athletics', 'skill:intimidation'], toolId: 'tool:gaming-set', toolKindRequired: true,
    equipmentChoices: ['soldier:a', 'soldier:b'],
    equipmentPackages: packageFor('soldier', [item('spear'), item('shortbow'), item('ammunition', 20, 'arrows'), item('gaming-set', 1, 'same kind as proficiency'), item('healers-kit'), item('quiver'), item('travelers-clothes')], 14),
  },
];
