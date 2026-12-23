const outfits: Record<string, string> = {
  fighter: 'knight', paladin: 'knight',
  ranger: 'adventurer', rogue: 'adventurer',
  wizard: 'arcane', sorcerer: 'arcane', warlock: 'arcane',
  barbarian: 'primal', druid: 'primal',
  monk: 'spiritual', cleric: 'spiritual', bard: 'bard',
};

export function builderArt(classSlug = 'fighter', species = 'human') {
  const root = '/images/builder';
  return {
    scene: `${root}/scenes/${classSlug}.webp`,
    portrait: `${root}/${species}/${outfits[classSlug]}.webp`,
  };
}
