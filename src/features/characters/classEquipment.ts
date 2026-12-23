import type { ContentId } from './domain';
import type { BackgroundEquipmentItem, BackgroundEquipmentPackage } from './references';

export type ClassEquipmentPackage = BackgroundEquipmentPackage & { unlisted?: readonly string[] };
const item = (slug: string, quantity = 1, detail?: string): BackgroundEquipmentItem => ({ id: `item:${slug}` as ContentId, quantity, ...(detail ? { detail } : {}) });
const pack = (slug: string, variant: string, items: BackgroundEquipmentItem[], gp: number, unlisted?: string[]): ClassEquipmentPackage => ({ id: `class:${slug}:${variant}`, items, gp, ...(unlisted?.length ? { unlisted } : {}) });
const coins = (slug: string, gp: number) => pack(slug, 'b', [], gp);

// Explicit SRD 5.2.1 class starting packages. Unlisted entries are source items without an exact catalog identity.
export const SRD_CLASS_EQUIPMENT: Readonly<Record<string, readonly ClassEquipmentPackage[]>> = {
  barbarian: [pack('barbarian', 'a', [item('greataxe'), item('handaxe', 4), item('explorers-pack')], 15), coins('barbarian', 75)],
  bard: [pack('bard', 'a', [item('leather-armor'), item('dagger', 2), item('musical-instrument', 1, 'chosen kind'), item('entertainers-pack')], 19), coins('bard', 90)],
  cleric: [pack('cleric', 'a', [item('chain-shirt'), item('shield'), item('mace'), item('holy-symbol'), item('priests-pack')], 7), coins('cleric', 110)],
  druid: [pack('druid', 'a', [item('leather-armor'), item('shield'), item('sickle'), item('druidic-focus', 1, 'quarterstaff'), item('explorers-pack'), item('herbalism-kit')], 9), coins('druid', 50)],
  fighter: [
    pack('fighter', 'a', [item('chain-mail'), item('greatsword'), item('flail'), item('javelin', 8), item('dungeoneers-pack')], 4),
    pack('fighter', 'b', [item('studded-leather-armor'), item('scimitar'), item('shortsword'), item('longbow'), item('ammunition', 20, 'arrows'), item('quiver'), item('dungeoneers-pack')], 11),
    pack('fighter', 'c', [], 155),
  ],
  monk: [pack('monk', 'a', [item('spear'), item('dagger', 5), item('explorers-pack')], 11, ['chosen Artisan’s Tools or Musical Instrument']), coins('monk', 50)],
  paladin: [pack('paladin', 'a', [item('chain-mail'), item('shield'), item('longsword'), item('javelin', 6), item('holy-symbol'), item('priests-pack')], 9), coins('paladin', 150)],
  ranger: [pack('ranger', 'a', [item('studded-leather-armor'), item('scimitar'), item('shortsword'), item('longbow'), item('ammunition', 20, 'arrows'), item('quiver'), item('druidic-focus'), item('explorers-pack')], 7), coins('ranger', 150)],
  rogue: [pack('rogue', 'a', [item('leather-armor'), item('dagger', 2), item('shortsword'), item('shortbow'), item('ammunition', 20, 'arrows'), item('quiver'), item('thieves-tools'), item('burglars-pack')], 8), coins('rogue', 100)],
  sorcerer: [pack('sorcerer', 'a', [item('spear'), item('dagger', 2), item('arcane-focus', 1, 'crystal'), item('dungeoneers-pack')], 28), coins('sorcerer', 50)],
  warlock: [pack('warlock', 'a', [item('leather-armor'), item('sickle'), item('dagger', 2), item('arcane-focus', 1, 'orb'), item('book', 1, 'occult lore'), item('scholars-pack')], 15), coins('warlock', 100)],
  wizard: [pack('wizard', 'a', [item('dagger', 2), item('arcane-focus', 1, 'quarterstaff'), item('robe'), item('scholars-pack')], 5, ['Spellbook']), coins('wizard', 55)],
};
