import { officialClasses } from '@/data/rules/classes';
import { officialRaces } from '@/data/rules/races';
import { officialFeats } from '@/data/rules/feats';
import { officialSpells } from '@/data/rules/spells';
import { officialItems } from '@/data/rules/items';
import { SRD_BACKGROUNDS } from './backgrounds';
import { createSrdReferences } from './references';

export function createCatalogCharacterReferences() {
  return createSrdReferences(officialClasses, officialRaces, SRD_BACKGROUNDS, officialSpells, officialFeats, officialItems);
}
