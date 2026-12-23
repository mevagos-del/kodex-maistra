import { AbilityIcon } from './AbilityIcon';
import { useState } from 'react';
import { ABILITIES, type CharacterBuild, type AbilityId, type CharacterSnapshot } from '@/features/characters/domain';
import { STANDARD_ARRAY, abilityModifier, applyBackgroundIncreases } from '@/features/characters/rules';
import { setStandardScore } from '@/features/characters/builderDraft';
import type { BackgroundRule } from '@/features/characters/references';
import './builder-abilities.css';

type Props = {
  build: CharacterBuild;
  snapshot: Pick<CharacterSnapshot, 'abilities' | 'abilityModifiers'>;
  background?: BackgroundRule;
  labels: Record<AbilityId, string>;
  update: (change: (build: CharacterBuild) => CharacterBuild) => void;
};

export function BuilderAbilities({ build, snapshot, background, labels, update }: Props) {
  const [picked, pick] = useState<number>();
  const [bonus, editBonus] = useState<1 | 2>();
  const scores = build.abilities?.scores;
  const increases = build.background?.increases ?? [];
  const triple = increases.length === 3;
  const preview = scores && background && applyBackgroundIncreases(scores, background, increases);
  const owner = (value: number) => ABILITIES.find(id => scores?.[id] === value);

  function assign(id: AbilityId) {
    if (!picked) {
      pick(scores?.[id] || undefined);
      return;
    }
    const previous = owner(picked);
    update(current => setStandardScore(previous && previous !== id
      ? setStandardScore(current, previous, scores?.[id] || 0) : current, id, picked));
    pick(undefined);
  }

  function chooseBonus(ability: AbilityId) {
    if (!bonus) return;
    const other = triple ? undefined : increases.find(entry => entry.amount !== bonus);
    const next = [{ ability, amount: bonus }];
    if (other && other.ability !== ability) next.push({ ability: other.ability, amount: bonus === 2 ? 1 : 2 });
    update(current => current.background ? { ...current, background: { ...current.background,
      increases: next.sort((a, b) => b.amount - a.amount) } } : current);
    editBonus(next.length === 1 ? (bonus === 2 ? 1 : 2) : undefined);
  }

  return <div className="ability-picker">
    <div className="ability-pool" data-choice="scores" role="group" aria-label="Стандартний набір">
      {STANDARD_ARRAY.map(value => {
        const used = owner(value);
        return <button key={value} type="button" aria-pressed={picked === value}
          aria-label={used ? `${value}: ${labels[used]}` : String(value)}
          onClick={() => pick(picked === value ? undefined : value)}>
          {value}{used && <small aria-hidden="true">✓</small>}
        </button>;
      })}
      <button type="button" className="ability-reset" onClick={() => {
        pick(undefined);
        update(current => ({ ...current, abilities: undefined }));
      }}>↶ Скинути</button>
    </div>
    <div className="ability-cards" aria-live="polite">
      {ABILITIES.map(id => {
        const base = scores?.[id];
        const score = snapshot.abilities.status === 'resolved' ? snapshot.abilities.value[id]
          : preview?.status === 'resolved' ? preview.value[id] : base;
        const mod = snapshot.abilityModifiers.status === 'resolved' ? snapshot.abilityModifiers.value[id]
          : score ? abilityModifier(score) : undefined;
        return <button key={id} type="button" onClick={() => assign(id)} disabled={!picked && !base}>
          <span>
            <AbilityIcon id={id} />
            {labels[id]}
          </span>
          {base && score && mod !== undefined
            ? <strong>{score}<small>{mod >= 0 ? '+' : ''}{mod}</small></strong>
            : <strong className="ability-empty">--</strong>}
        </button>;
      })}
    </div>
    {background ? <div className="ability-bonuses" data-choice="bonuses">
      <span>Бонуси передісторії · {background.nameUk}</span>
      {([2, 1] as const).map(amount => {
        const applied = !triple && increases.find(entry => entry.amount === amount);
        return <button type="button" key={amount} aria-expanded={bonus === amount}
          onClick={() => editBonus(bonus === amount ? undefined : amount)}>
          +{amount}{applied && ' ' + labels[applied.ability]}
        </button>;
      })}
      <button type="button" aria-pressed={triple} title={background.abilityChoices.map(id => labels[id]).join(', ')}
        onClick={() => {
          editBonus(undefined);
          update(current => current.background ? { ...current, background: { ...current.background,
            increases: background.abilityChoices.map(ability => ({ ability, amount: 1 })) } } : current);
        }}>+1 / +1 / +1</button>
      {bonus && <div role="group" aria-label={`Бонус +${bonus}`}>
        {background.abilityChoices.map(id => <button key={id} type="button" onClick={() => chooseBonus(id)}
          disabled={!triple && increases.some(entry => entry.amount !== bonus && entry.ability === id)}>
          +{bonus} {labels[id]}
        </button>)}
      </div>}
      {triple && <div>{background.abilityChoices.map(id => '+1 ' + labels[id]).join(' · ')}</div>}
    </div> : <p>Оберіть передісторію на третьому кроці, щоб розподілити бонуси.</p>}
  </div>;
}
