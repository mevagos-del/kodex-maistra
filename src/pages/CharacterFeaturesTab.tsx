import { useState } from 'react';
import { activeForms, DRUID_FORMS, DRUID_LANDS, HUNTER_PREY, landSpells } from '@/features/characters/references';
import { eligiblePreparationSpells, type RestSelection } from '@/features/characters/characterSpells';
import type { ContentId, CharacterBuild, CharacterRuntimeState, CharacterSnapshot } from '@/features/characters/domain';
import { characterFeatures, FEATURE_GROUPS, filterCharacterFeatures, resourceName, type FeatureGroup } from '@/features/characters/characterFeatures';
import { sorceryRecoveryLimit, previewRest, type RestKind } from '@/features/characters/characterResources';

type Props = {
  build: CharacterBuild; runtime: CharacterRuntimeState; snapshot: CharacterSnapshot;
  onResource: (id: string, next: number) => void; onRest: (kind: RestKind, points: number, picks: RestSelection) => void; onFiendBlessing: () => void; busy: boolean;
};

export function CharacterFeaturesTab({ build, runtime, snapshot, onResource, onRest, onFiendBlessing, busy }: Props) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<FeatureGroup | 'all'>('all');
  const [restKind, setRestKind] = useState<RestKind | null>(null);
  const features = filterCharacterFeatures(characterFeatures(build, snapshot, runtime), query, group);
  const definitions = snapshot.featureResources?.status === 'resolved' ? snapshot.featureResources.value : [];
  const [requested, setRequested] = useState(0);
  const limit = restKind ? sorceryRecoveryLimit(runtime, snapshot, restKind) : 0;
  const points = Math.min(requested, limit);
  const [picks, setPicks] = useState<RestSelection>({});
  const hunter = build.levels[2]?.subclass?.id === 'subclass:ranger-hunter';
  const druid = restKind === 'long' && snapshot.level >= 2 && build.levels[0]?.class.id === 'class:druid';
  const forms = activeForms(build,runtime);
  const previous = (key: string) => build.levels[2]?.choices.find(c => c.requirementId === key)?.selectedIds[0];
  const prey = runtime.restChoices?.prey ?? previous('class:ranger:prey');
  const land = runtime.restChoices?.land ?? previous('class:druid:land');
  const granted = landSpells(picks.land,snapshot.level);
  const conflicts = runtime.preparedSpellIds.filter(id => granted.includes(id)).length;
  const incomplete = Boolean(picks.remove && !picks.add) || conflicts !== (picks.replacements?.length ?? 0);
  const select = (key: 'land'|'prey'|'remove'|'add', title: string, options: readonly { id: ContentId; nameUk: string }[]) =>
    <label>{title}<select value={picks[key] ?? ''} onChange={event => setPicks({ ...picks, [key]: event.target.value || undefined,
      ...(key === 'land' ? { replacements: [] } : {}), ...(key === 'remove' ? { add: undefined } : {}) })}>
      <option value="">{key === 'add' ? 'Оберіть подобу' : 'Без змін'}</option>
      {options.map(option => <option key={option.id} value={option.id}>{option.nameUk}</option>)}
    </select></label>;
  const preview = restKind ? previewRest(runtime, snapshot, restKind, points) : null;
  const fiend = snapshot.classFeatures?.status === 'resolved' && snapshot.classFeatures.value.some((entry) => entry.id === 'feature:warlock-fiend-dark-one-s-blessing');
  const fiendAmount = snapshot.abilityModifiers.status === 'resolved' ? Math.max(1, snapshot.abilityModifiers.value.cha + snapshot.level) : null;
  return <div className="character-features-tab">
    <div className="character-feature-toolbar"><label>Пошук особливостей<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label>Джерело<select value={group} onChange={(event) => setGroup(event.target.value as FeatureGroup | 'all')}><option value="all">Усі</option>{FEATURE_GROUPS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label></div>
    {features.length ? FEATURE_GROUPS.map((entry) => { const rows = features.filter((feature) => feature.group === entry.id); return rows.length ? <section key={entry.id}><h2>{entry.label}</h2><div className="character-feature-list">{rows.map((feature) => <details key={feature.id}><summary><strong>{feature.title}</strong><span>{feature.source}{feature.resourceId ? ' · ресурс' : ''}</span></summary><div className="character-feature-description">{feature.description.split(/\n\n+/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div></details>)}</div></section> : null; }) : <p role="status">Особливостей за цим пошуком немає.</p>}
    {fiend && fiendAmount !== null && <section className="character-preparation"><h2>Благословення Темного</h2><p>Коли умова риси справді виконана, отримай {fiendAmount} тимчасових хітів. Поточні: {runtime.temporaryHp}. Тимчасові хіти не додаються один до одного.</p><button type="button" disabled={busy || runtime.temporaryHp >= fiendAmount} onClick={onFiendBlessing}>Застосувати після виконання умови</button></section>}
    <section className="character-resource-section"><h2>Ресурси</h2>{definitions.length ? <ul>{definitions.map((definition) => { const current = runtime.resources.find((entry) => entry.id === definition.id)?.current; return <li key={definition.id}><div><strong>{resourceName(definition.id)}</strong><small>{current ?? '—'} / {definition.maximum} залишилось · витрачено {current === undefined ? '—' : definition.maximum - current}</small></div><div className="character-resource-actions">{definition.id !== 'magical-cunning' && definition.id !== 'sorcerous-restoration' && <><button type="button" disabled={busy || current === undefined || current <= 0} aria-label={`Витратити: ${resourceName(definition.id)}`} onClick={() => onResource(definition.id, current! - 1)}>−</button><button type="button" disabled={busy || current === undefined || current >= definition.maximum} aria-label={`Відновити: ${resourceName(definition.id)}`} onClick={() => onResource(definition.id, current! + 1)}>+</button></>}</div></li>; })}</ul> : <p>Перевірених ресурсів немає.</p>}
      <div className="character-rest-actions"><button type="button" disabled={busy} onClick={() => { setPicks({}); setRequested(0); setRestKind('short'); }}>Короткий відпочинок</button><button type="button" disabled={busy} onClick={() => { setPicks({}); setRestKind('long'); }}>Тривалий відпочинок</button></div>
      {preview && <div className="character-rest-preview" role="group" aria-label="Підтвердження відпочинку"><h3>{restKind === 'short' ? 'Короткий' : 'Тривалий'} відпочинок</h3>
        {limit > 0 && <label>Чаклунське відновлення<select value={points} onChange={e => setRequested(Number(e.target.value))}><option value={0}>Не витрачати</option>{Array.from({length: limit}, (_, i) => <option key={i} value={i+1}>Відновити {i+1} очк.</option>)}</select></label>}
        {hunter && select('prey','Змінити здобич',HUNTER_PREY.filter(p => p.id !== prey))}
        {druid && <div className="character-preparation-choices">
          {land && select('land','Змінити землю',DRUID_LANDS.filter(l => l.id !== land))}
          {conflicts > 0 && <fieldset><legend>Нова земля надає підготовлені закляття. Оберіть заміни: {conflicts}</legend>
            {eligiblePreparationSpells(build,snapshot).map(spell => {
              const id: ContentId = `spell:${spell.slug}`;
              if (granted.includes(id) || runtime.preparedSpellIds.includes(id)) return null;
              const chosen = picks.replacements ?? [];
              return <label key={id}><input type="checkbox" checked={chosen.includes(id)} disabled={chosen.length >= conflicts && !chosen.includes(id)}
                onChange={e => setPicks({...picks,replacements:e.target.checked ? [...chosen,id] : chosen.filter(k=>k!==id)})}/>{spell.nameUk}</label>;
            })}</fieldset>}
          {select('remove','Замінити подобу',DRUID_FORMS.filter(f => forms.includes(f.id)))}
          {picks.remove && select('add','Нова подоба',DRUID_FORMS.filter(f => !forms.includes(f.id) && f.minimum <= snapshot.level))}
        </div>}
        {preview.resources.length || preview.slotsRestored || picks.prey || picks.land || picks.remove ? <><ul>{preview.resources.map((entry) => <li key={entry.id}>{resourceName(entry.id)}: {entry.before} → {entry.after}</li>)}{preview.slotsRestored > 0 && <li>Відновиться комірок заклять: {preview.slotsRestored}</li>}</ul><p>Хіти не змінюються: витрачання кісток хітів тут не реалізовано.</p><button type="button" disabled={busy || incomplete} onClick={() => { onRest(restKind!, points, picks); setRestKind(null); }}>Підтвердити відпочинок</button></> : <p>Немає підтверджених ресурсів для відновлення. Хіти не змінюються.</p>}<button type="button" onClick={() => setRestKind(null)}>Скасувати</button></div>}
    </section>
  </div>;
}
