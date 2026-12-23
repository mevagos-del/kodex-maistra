import type { CharacterRuntimeState, CharacterSnapshot, FeatureResourceDefinition } from './domain';

export type RestKind = 'short' | 'long';
export type RestPreview = { resources: readonly { id: string; before: number; after: number }[]; slotsRestored: number; hpUnchanged: true };

function definitions(snapshot: CharacterSnapshot): readonly FeatureResourceDefinition[] {
  if (snapshot.featureResources?.status !== 'resolved') throw new Error('Ресурси персонажа не підтверджені.');
  return snapshot.featureResources.value;
}

export function setResourceRemaining(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, id: string, requested: number): CharacterRuntimeState {
  const definition = definitions(snapshot).find((entry) => entry.id === id);
  const state = runtime.resources.find((entry) => entry.id === id);
  if (!definition || !state || !Number.isInteger(requested) || requested < 0 || requested > definition.maximum) throw new Error('Недопустима зміна ресурсу.');
  if (id === 'sorcerous-restoration' && requested !== state.current) throw new Error('Використайте Чаклунське відновлення під час короткого відпочинку.');
  if (id === 'magical-cunning' && requested !== state.current) throw new Error('Магічну хитрість застосовують у розділі заклять; використання відновлюється після тривалого відпочинку.');
  return { ...runtime, resources: runtime.resources.map((entry) => entry.id === id ? { ...entry, current: requested } : entry) };
}

export function grantFiendBlessing(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot): CharacterRuntimeState {
  if (snapshot.classLevels['class:warlock'] !== snapshot.level || snapshot.level < 3 ||
    snapshot.classFeatures?.status !== 'resolved' || !snapshot.classFeatures.value.some((entry) => entry.id === 'feature:warlock-fiend-dark-one-s-blessing') ||
    snapshot.abilityModifiers.status !== 'resolved' || !Number.isInteger(runtime.temporaryHp) || runtime.temporaryHp < 0)
    throw new Error('Благословення Темного недоступне.');
  const amount = Math.max(1, snapshot.abilityModifiers.value.cha + snapshot.level);
  return { ...runtime, temporaryHp: Math.max(runtime.temporaryHp, amount) };
}

export function previewRest(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, kind: RestKind, restorePoints = 0): RestPreview {
  if (!Number.isInteger(restorePoints) || restorePoints < 0 || restorePoints > sorceryRecoveryLimit(runtime, snapshot, kind))
    throw new Error('Недоступна кількість очок чаклунства.');
  const expected = definitions(snapshot);
  const resources = expected.flatMap((definition) => {
    const state = runtime.resources.find((entry) => entry.id === definition.id);
    if (!state || state.maximum !== definition.maximum) throw new Error('Стан ресурсів не відповідає правилам.');
    const after = restorePoints && state.id === 'sorcery-points' ? state.current + restorePoints
      : restorePoints && state.id === 'sorcerous-restoration' ? 0
      : kind === 'long' && (definition.longRestRestore === 'all' || definition.timing === 'after-long-rest') ? definition.maximum
      : kind === 'short' && definition.shortRestRestore !== undefined ? Math.min(definition.maximum, state.current + definition.shortRestRestore)
        : state.current;
    return after === state.current ? [] : [{ id: definition.id, before: state.current, after }];
  });
  const spellcasting = snapshot.spellcasting.status === 'resolved' ? snapshot.spellcasting.value : null;
  const restoreSlots = spellcasting?.mode === 'pact' && (kind === 'short' || kind === 'long') || spellcasting?.mode === 'slots' && kind === 'long';
  const slotsRestored = restoreSlots ? Object.values(runtime.spentSpellSlots).reduce((sum, count) => sum + count, 0) : 0;
  return { resources, slotsRestored, hpUnchanged: true };
}

export function sorceryRecoveryLimit(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, kind: RestKind): number {
  if (kind !== 'short' || snapshot.classLevels['class:sorcerer'] !== 5 ||
    !definitions(snapshot).some(r => r.id === 'sorcerous-restoration') ||
    !runtime.resources.some(r => r.id === 'sorcerous-restoration' && r.current === 1)) return 0;
  const pool = runtime.resources.find(r => r.id === 'sorcery-points');
  return pool ? Math.min(Math.floor(snapshot.level / 2), pool.maximum - pool.current) : 0;
}

export function applyRest(runtime: CharacterRuntimeState, snapshot: CharacterSnapshot, kind: RestKind, restorePoints = 0): CharacterRuntimeState {
  const preview = previewRest(runtime, snapshot, kind, restorePoints);
  if (!preview.resources.length && !preview.slotsRestored) throw new Error('Немає підтверджених ресурсів для відновлення.');
  const changes = new Map(preview.resources.map((entry) => [entry.id, entry.after]));
  return { ...runtime, resources: runtime.resources.map((entry) => ({ ...entry, current: changes.get(entry.id) ?? entry.current })),
    spentSpellSlots: preview.slotsRestored ? Object.fromEntries(Object.keys(runtime.spentSpellSlots).map((level) => [level, 0])) : runtime.spentSpellSlots,
    spentSpellSlotIndices: preview.slotsRestored ? Object.fromEntries(Object.keys(runtime.spentSpellSlotIndices ?? {}).map((level) => [level, []])) : runtime.spentSpellSlotIndices };
}
