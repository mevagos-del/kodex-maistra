import type { AbilityScores, CharacterBuild, CharacterRuntimeState, ContentId, ContentRef, FeatureResourceDefinition, InvocationSpellGrant, RuleResult, ValidationIssue, WeaponAttack } from './domain';
import { SRD_RULE_SOURCE, WARLOCK_LEVEL_ONE_INVOCATIONS, type CharacterReferences, type ClassRule } from './references';

const resolved = <T>(value: T): RuleResult<T> => ({ status: 'resolved', value, source: SRD_RULE_SOURCE });
const unresolved = <T>(reason: string): RuleResult<T> => ({ status: 'unresolved', reason, requiredData: ['fighter-choices', 'equipped-items'] });
const issue = (code: string, path: string, kind: ValidationIssue['kind']): ValidationIssue => ({ code, path, kind, severity: 'error', message: code });

export type FighterResult = {
  issues: ValidationIssue[];
  completeFeatures: boolean;
  armorClass: RuleResult<number>;
  weaponAttacks: RuleResult<readonly WeaponAttack[]>;
  resources: RuleResult<readonly FeatureResourceDefinition[]>;
  speedPenalty: number;
  style?: ContentId;
  invocationSpells: RuleResult<readonly InvocationSpellGrant[]>;
};

function choice(build: CharacterBuild, requirementId: string): readonly ContentId[] | null {
  const matches = build.choices.filter((entry) => entry.requirementId === requirementId);
  if (matches.length !== 1 || matches[0].source.ruleset !== 'srd-5.2.1' || !matches[0].source.verified || matches[0].source.sourceId !== SRD_RULE_SOURCE.sourceId) return null;
  return matches[0].selectedIds;
}

export function deriveFighterLevelOne(build: CharacterBuild, classRule: ClassRule, references: CharacterReferences, abilities: AbilityScores | null, strengthScore: number | null, runtime?: CharacterRuntimeState): FighterResult {
  const issues: ValidationIssue[] = [];
  const classId = classRule.id;
  const isFighter = classId === 'class:fighter';
  const isMonk = classId === 'class:monk';
  const isRogue = classId === 'class:rogue';
  const isBarbarian = classId === 'class:barbarian';
  const isWizard = classId === 'class:wizard';
  const isCleric = classId === 'class:cleric';
  const isBard = classId === 'class:bard';
  const isDruid = classId === 'class:druid';
  const isSorcerer = classId === 'class:sorcerer';
  const isPaladin = classId === 'class:paladin';
  const isRanger = classId === 'class:ranger';
  const isWarlock = classId === 'class:warlock';
  const style = isFighter ? choice(build, 'class:fighter:fighting-style') : null;
  const styleId = style?.length === 1 && references.feats?.[style[0]]?.category === 'fightingStyle' && ['feat:defense', 'feat:archery', 'feat:great-weapon-fighting', 'feat:two-weapon-fighting'].includes(style[0]) ? style[0] : undefined;
  if (isFighter && !styleId) issues.push(issue(style?.length ? 'unsupported-fighting-style' : 'missing-fighting-style', 'choices.class:fighter:fighting-style', style?.length ? 'unsupported' : 'missing'));
  const mastery = isMonk || isWizard || isCleric || isBard || isDruid || isSorcerer || isWarlock ? [] : choice(build, `${classId}:weapon-mastery`);
  const masteryValid = isMonk || isWizard || isCleric || isBard || isDruid || isSorcerer || isWarlock || Boolean(mastery && mastery.length === classRule.weaponMasteryCount && new Set(mastery).size === mastery.length && mastery.every((id) => {
    const item = references.items?.[id];
    return Boolean(item?.weaponCategory && (classRule.weaponTrainingIds?.includes(item.weaponCategory) || item.weaponCategory === 'martial' && (classRule.weaponTrainingIds?.includes('martial-finesse-or-light') && (item.finesse || item.light) || classRule.weaponTrainingIds?.includes('martial-light') && item.light)) && (!isBarbarian || item.weaponMode === 'melee'));
  }));
  if (!masteryValid) issues.push(issue('missing-weapon-mastery', `choices.${classId}:weapon-mastery`, 'missing'));
  if (isFighter && (classRule.secondWindUses !== 2 || classRule.weaponMasteryCount !== 3)) issues.push(issue('unsupported-fighter-progression', classId, 'unsupported'));
  if (isBarbarian && (classRule.rageUses !== 2 || classRule.rageDamage !== 2 || classRule.weaponMasteryCount !== 2)) issues.push(issue('unsupported-barbarian-progression', classId, 'unsupported'));
  if (isRogue && (classRule.sneakAttackDie !== '1к6' || classRule.weaponMasteryCount !== 2)) issues.push(issue('unsupported-rogue-progression', classId, 'unsupported'));
  if (isMonk && classRule.martialArtsDie !== 'к6') issues.push(issue('unsupported-monk-progression', classId, 'unsupported'));
  if (isPaladin && (classRule.layOnHandsPool !== 5 || classRule.weaponMasteryCount !== 2)) issues.push(issue('unsupported-paladin-progression', classId, 'unsupported'));
  if (isRanger && (classRule.favoredEnemyUses !== 2 || classRule.weaponMasteryCount !== 2)) issues.push(issue('unsupported-ranger-progression', classId, 'unsupported'));
  const invocation = isWarlock ? choice(build, 'class:warlock:invocation') : null;
  const invocationValid = !isWarlock || Boolean(classRule.invocationCount === 1 && invocation?.length === 1 && WARLOCK_LEVEL_ONE_INVOCATIONS.some((option) => option.id === invocation[0]));
  if (!invocationValid) issues.push(issue('missing-warlock-invocation', 'choices.class:warlock:invocation', invocation?.length ? 'unsupported' : 'missing'));
  const invocationSpellId = invocation?.[0] === 'option:warlock-armor-of-shadows' ? 'spell:mage-armor' : invocation?.[0] === 'option:warlock-pact-of-the-chain' ? 'spell:find-familiar' : undefined;
  if (invocationSpellId && !references.spells?.[invocationSpellId]) issues.push(issue('missing-invocation-spell', 'choices.class:warlock:invocation', 'unsupported'));
  const invocationSpells: RuleResult<readonly InvocationSpellGrant[]> = invocationSpellId && references.spells?.[invocationSpellId]
    ? resolved([{ invocationId: invocation![0], spell: { id: invocationSpellId, source: references.spells[invocationSpellId].source }, usage: 'at-will', ...(invocation?.[0] === 'option:warlock-armor-of-shadows' ? { requiresSelfTarget: true as const } : {}) }])
    : resolved([]);
  const resourceSource: ContentRef = { id: 'feature:fighter-second-wind', source: SRD_RULE_SOURCE };
  const resources = isFighter && classRule.secondWindUses === 2
    ? resolved<readonly FeatureResourceDefinition[]>([{ id: 'second-wind', maximum: 2, source: resourceSource, shortRestRestore: 1, longRestRestore: 'all' }])
    : isBarbarian && classRule.rageUses === 2
      ? resolved<readonly FeatureResourceDefinition[]>([{ id: 'rage', maximum: 2, source: { id: 'feature:barbarian-rage', source: SRD_RULE_SOURCE }, shortRestRestore: 1, longRestRestore: 'all' }])
      : isWizard ? resolved<readonly FeatureResourceDefinition[]>([{ id: 'arcane-recovery', maximum: 1, source: { id: 'feature:wizard-arcane-recovery', source: SRD_RULE_SOURCE }, longRestRestore: 'all' }])
        : isBard && abilities ? resolved<readonly FeatureResourceDefinition[]>([{ id: 'bardic-inspiration', maximum: Math.max(1, abilities.cha), source: { id: 'feature:bard-бардове-натхнення', source: SRD_RULE_SOURCE }, longRestRestore: 'all' }])
        : isSorcerer ? resolved<readonly FeatureResourceDefinition[]>([{ id: 'innate-sorcery', maximum: 2, source: { id: 'feature:sorcerer-вроджене-чаклунство', source: SRD_RULE_SOURCE }, longRestRestore: 'all' }])
        : isPaladin && classRule.layOnHandsPool === 5 ? resolved<readonly FeatureResourceDefinition[]>([{ id: 'lay-on-hands', maximum: classRule.layOnHandsPool, source: { id: 'feature:paladin-накладання-рук', source: SRD_RULE_SOURCE }, longRestRestore: 'all' }])
        : isRanger && classRule.favoredEnemyUses === 2 ? resolved<readonly FeatureResourceDefinition[]>([{ id: 'favored-enemy', maximum: classRule.favoredEnemyUses, source: { id: 'feature:ranger-обраний-ворог', source: SRD_RULE_SOURCE }, longRestRestore: 'all' }])
        : isMonk || isRogue || isCleric || isDruid || isWarlock ? resolved<readonly FeatureResourceDefinition[]>([])
        : unresolved<readonly FeatureResourceDefinition[]>('Не підтверджено ресурси класу.');
  if (!runtime) issues.push(issue('missing-equipment-state', 'runtime.inventory', 'missing'));
  if (!abilities) issues.push(issue('missing-combat-abilities', 'abilities', 'missing'));
  const equipped = runtime?.inventory.filter((entry) => entry.equipped) ?? [];
  if (equipped.some((entry) => !entry.item || entry.item.source.ruleset !== 'srd-5.2.1' || !entry.item.source.verified || entry.item.source.sourceId !== SRD_RULE_SOURCE.sourceId || !references.items?.[entry.item.id])) {
    issues.push(issue('invalid-equipped-item', 'runtime.inventory', 'violation'));
  }
  const armor = equipped.filter((entry) => entry.item && references.items?.[entry.item.id]?.armorCategory !== 'shield' && references.items?.[entry.item.id]?.armorCategory);
  const shields = equipped.filter((entry) => entry.item && references.items?.[entry.item.id]?.armorCategory === 'shield');
  if (armor.length > 1 || shields.length > 1) issues.push(issue('invalid-armor-loadout', 'runtime.inventory', 'violation'));
  const armorRule = armor[0]?.item && references.items?.[armor[0].item.id];
  const shieldRule = shields[0]?.item && references.items?.[shields[0].item.id];
  if (armorRule?.armorCategory && !classRule.armorTrainingIds?.includes(armorRule.armorCategory)) issues.push(issue('untrained-armor', 'runtime.inventory', 'violation'));
  if (shieldRule && !classRule.armorTrainingIds?.includes('shield')) issues.push(issue('untrained-shield', 'runtime.inventory', 'violation'));
  if (armorRule && (armorRule.armorBase === undefined || armorRule.dexterityCap === undefined)) issues.push(issue('unsupported-armor-values', 'runtime.inventory', 'unsupported'));
  const equippedWeapons = equipped.filter((entry) => entry.item && references.items?.[entry.item.id]?.weaponCategory);
  if (shieldRule && equippedWeapons.some((entry) => entry.item && references.items?.[entry.item.id]?.twoHanded)) issues.push(issue('two-handed-with-shield', 'runtime.inventory', 'violation'));
  const speedPenalty = armorRule?.strengthMinimum && strengthScore !== null && strengthScore < armorRule.strengthMinimum ? 10 : 0;
  const unarmoredBase = abilities ? 10 + abilities.dex + (isBarbarian ? abilities.con : isMonk ? abilities.wis : 0) : 10;
  const armorClass = runtime && abilities && !issues.some((entry) => ['invalid-equipped-item', 'invalid-armor-loadout', 'untrained-armor', 'untrained-shield', 'unsupported-armor-values', 'two-handed-with-shield'].includes(entry.code))
    ? resolved(armorRule ? armorRule.armorBase! + (armorRule.dexterityCap === null ? abilities.dex : Math.min(abilities.dex, armorRule.dexterityCap ?? 0)) + (shieldRule?.shieldBonus ?? 0) + (styleId === 'feat:defense' ? 1 : 0) : unarmoredBase + (isMonk ? 0 : shieldRule?.shieldBonus ?? 0))
    : unresolved<number>('Екіпірування або числові правила КЗ не підтверджені.');
  const attacks: WeaponAttack[] = [];
  if (abilities && runtime) {
    for (const entry of equippedWeapons) {
      const item = entry.item && references.items?.[entry.item.id];
      if (!item?.weaponCategory || !item.weaponMode || !entry.item) continue;
      const proficient = Boolean(classRule.weaponTrainingIds?.includes(item.weaponCategory) || item.weaponCategory === 'martial' && (classRule.weaponTrainingIds?.includes('martial-finesse-or-light') && (item.finesse || item.light) || classRule.weaponTrainingIds?.includes('martial-light') && item.light));
      const monkWeapon = isMonk && item.weaponMode === 'melee' && (item.weaponCategory === 'simple' || item.weaponCategory === 'martial' && item.light);
      const options: ('str' | 'dex')[] = item.finesse || monkWeapon ? ['str', 'dex'] : item.weaponMode === 'ranged' && !item.thrown ? ['dex'] : ['str'];
      for (const ability of options) attacks.push({
        itemId: entry.item.id, ability, attackModifier: abilities[ability] + (proficient ? 2 : 0) + (styleId === 'feat:archery' && item.weaponMode === 'ranged' ? 2 : 0),
        damage: item.damage ?? '', damageModifier: abilities[ability], masteryEnabled: Boolean(masteryValid && mastery?.includes(entry.item.id)), source: item.source,
        ...(monkWeapon ? { alternateDamage: '1к6' } : {}),
        ...(isBarbarian && ability === 'str' ? { conditionalExtraDamage: '+2 під час Люті' } : {}),
        ...(isRogue && (item.finesse || item.weaponMode === 'ranged') ? { conditionalExtraDamage: '1к6 Прихованої атаки за умовами правила' } : {}),
        ...(styleId === 'feat:great-weapon-fighting' && (item.twoHanded || item.versatile) && item.weaponMode === 'melee' && !shieldRule ? { conditionalDamageRule: 'Якщо зброю тримають двома руками, кожна 1 або 2 на кості шкоди стає 3.' } : {}),
        ...(styleId === 'feat:two-weapon-fighting' && item.light ? { conditionalDamageRule: 'Для додаткової атаки за властивістю «Легка» додайте модифікатор характеристики до шкоди, якщо його ще не додано.' } : {}),
      });
    }
    if (isMonk && !armorRule && !shieldRule) for (const ability of ['str', 'dex'] as const) attacks.push({ itemId: 'feature:monk-martial-arts', ability, attackModifier: abilities[ability] + 2, damage: '1к6', damageModifier: abilities[ability], masteryEnabled: false, source: SRD_RULE_SOURCE });
  }
  const weaponAttacks = runtime && abilities && !issues.some((entry) => ['invalid-equipped-item', 'two-handed-with-shield'].includes(entry.code))
    ? resolved<readonly WeaponAttack[]>(attacks)
    : unresolved<readonly WeaponAttack[]>('Потрібні підтверджені характеристики й екіпірована зброя.');
  return { issues, completeFeatures: Boolean(masteryValid && invocationValid && (!isFighter || styleId) && !issues.some((entry) => entry.kind === 'unsupported')), armorClass, weaponAttacks, resources, speedPenalty, style: styleId, invocationSpells };
}
