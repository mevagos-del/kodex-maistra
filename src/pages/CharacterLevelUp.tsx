import { deriveSupportedCharacter } from '@/features/characters/fighterProgression';
import { STANDARD_LANGUAGES, RARE_LANGUAGES } from '@/features/characters/languages';
import { SKILL_ABILITY } from '@/features/characters/levelOne';
import { useState } from 'react';
import { officialClasses } from '@/data/rules/classes';
import { officialSpells } from '@/data/rules/spells';
import { ABILITIES, type AbilityId, type ContentId, type LevelEvent } from '@/features/characters/domain';
import type { SavedCharacter } from '@/features/characters/characterLibrary';
import { METAMAGIC, DRUID_FORMS, DRUID_LANDS, landSpells, HUNTER_PREY, type CharacterReferences } from '@/features/characters/references';
import { draftNextLevel, previewNextLevel } from '@/features/characters/progression';
import { ABILITY_NAMES, SKILL_NAMES, itemName } from '@/features/characters/characterDisplay';
import { CharacterWizardLevelUp } from './CharacterWizardLevelUp';
import { CharacterWarlockLevelUp } from './CharacterWarlockLevelUp';

type Props = { record: SavedCharacter; references: CharacterReferences; busy: boolean; onConfirm: (event: LevelEvent) => void; onCancel: () => void };

export function CharacterLevelUp({ record, references, busy, onConfirm, onCancel }: Props) {
  if (record.build.levels[0]?.class.id === 'class:wizard') return <CharacterWizardLevelUp record={record} references={references} busy={busy} onConfirm={onConfirm} onCancel={onCancel} />;
  if (record.build.levels[0]?.class.id === 'class:warlock') return <CharacterWarlockLevelUp record={record} references={references} busy={busy} onConfirm={onConfirm} onCancel={onCancel} />;
  if (['class:rogue', 'class:monk', 'class:barbarian'].includes(record.build.levels[0]?.class.id)) return <MartialLevelUp record={record} references={references} busy={busy} onConfirm={onConfirm} onCancel={onCancel} />;
  if (references.classes[record.build.levels[0].class.id]?.preparedLevels) return <PreparedLevelUp record={record} references={references} busy={busy} onConfirm={onConfirm} onCancel={onCancel} />;
  return <FighterLevelUp record={record} references={references} busy={busy} onConfirm={onConfirm} onCancel={onCancel} />;
}

function PreparedLevelUp({ record, references, busy, onConfirm, onCancel }: Props) {
  const [method, setMethod] = useState<'' | 'fixed' | 'rolled'>('');
  const [roll, setRoll] = useState('');
  const level = record.build.levels.length + 1;
  const id = record.build.levels[0].class.id;
  const bard = id === 'class:bard';
  const ranger = id === 'class:ranger';
  const druid = id === 'class:druid';
  const sorcerer = id === 'class:sorcerer';
  const limitedSwap = bard || sorcerer;
  const full = limitedSwap || druid || id === 'class:cleric';
  const rule = references.classes[id];
  const hitDie = rule?.hitDie ?? 0;
  const row = rule?.preparedLevels?.[level - 1];
  const catalog = officialClasses.find(c => c.slug === id.slice(6));
  const current = deriveSupportedCharacter(record.build, references, record.runtime);
  const trained = current.baseProficiencies?.status === 'resolved' ? current.baseProficiencies.value.skills : [];
  const known = current.languages?.status === 'resolved' ? current.languages.value : [];
  const [cantrips, setCantrips] = useState<readonly ContentId[]>(current.spellcasting.status === 'resolved' && current.spellcasting.value.mode === 'slots' ? current.spellcasting.value.cantripIds : []);
  const [selected, setSelected] = useState<Record<string, ContentId[]>>((): Record<string, ContentId[]> => sorcerer ? {
    metamagic: [...(record.build.levels.at(-1)?.choices.find(c => c.requirementId === 'class:sorcerer:metamagic')?.selectedIds ?? [])],
  } : {});
  function options(key: string, title: string, limit: number, entries: readonly {id: ContentId; nameUk: string}[]) {
    const ids = selected[key] ?? [];
    return <fieldset><legend>{title}: {ids.length}/{limit}</legend>{entries.map(entry =>
      <label key={entry.id}><input type="checkbox" checked={ids.includes(entry.id)} disabled={ids.length >= limit && !ids.includes(entry.id)}
        onChange={e => setSelected({ ...selected, [key]: e.target.checked ? [...ids, entry.id] : ids.filter(k => k !== entry.id) })}/>{entry.nameUk}</label>)}</fieldset>;
  }
  const skills = (ids: readonly ContentId[]) => ids.map(key => ({ id: key, nameUk: SKILL_NAMES[key.slice(6)] }));
  const [oath, setOath] = useState(false);
  const [first, setFirst] = useState<AbilityId | ''>('');
  const [second, setSecond] = useState<AbilityId | ''>('');
  const [defense, setDefense] = useState(false);
  const land = selected.land?.[0] ?? record.runtime.restChoices?.land ?? record.build.levels[2]?.choices.find(c => c.requirementId === 'class:druid:land')?.selectedIds[0];
  const always = [...(row?.always ?? []), ...landSpells(land, level)];
  const forms = record.runtime.restChoices?.forms ?? record.build.levels[1]?.choices.find(c => c.requirementId === 'class:druid:forms')?.selectedIds ?? [];
  const [picks, setPrepared] = useState(record.runtime.preparedSpellIds);
  const prepared = picks.filter(key => !always.includes(key));
  const cantripLimit = (row?.cantrips ?? 0) + Number(record.build.choices.some(c =>
    c.selectedIds.includes('option:cleric-thaumaturge') || c.selectedIds.includes('option:druid-magician')));
  const classRef = record.build.levels[0].class;
  const source = classRef.source;
  const limit = row?.preparedSpells ?? 0;
  const spells = officialSpells.filter((spell) => {
    const entry = references.spells?.[`spell:${spell.slug}`];
    return entry && row?.slots[entry.level] && entry.classes.includes(id.slice(6)) && !always.includes(entry.id);
  });
  const event: LevelEvent = { ...draftNextLevel(record.build, classRef),
    ...(method ? { hp: { method, amount: method === 'fixed' ? (hitDie / 2 + 1) : Number(roll), source } } : {}),
    ...(level === 3 && oath && rule?.preparedSubclass ? { subclass: { id: rule.preparedSubclass.id, source } } : {}),
    ...(level === 4 && first ? { abilityIncreases: second ? [{ ability: first, amount: 1 }, { ability: second, amount: 1 }] : [{ ability: first, amount: 2 }] } : {}),
    choices: [...Object.entries(selected).map(([key, selectedIds]) => ({ requirementId: id + ':' + key, selectedIds, source })),
      ...(level === 2 && defense ? [{ requirementId: id + ':fighting-style', selectedIds: ['feat:defense' as ContentId], source }] : [])],
    decisions: [{ kind: 'spell-prepared', requirementId: id + ':prepared',
      selected: prepared.flatMap((id) => references.spells?.[id] ? [{ id, source: references.spells[id].source }] : []), source },
      ...(full ? [{ kind: 'spell-known' as const, requirementId: id + ':cantrips', source,
        selected: cantrips.map(key => ({ id: key, source: references.spells![key].source })) }] : [])],
  };
  const preview = previewNextLevel(record.build, event, references, record.runtime);
  return <section className="character-level-up" aria-labelledby="level-up-heading">
    <div className="character-level-up-head"><h2 id="level-up-heading">Підвищити рівень: {level}</h2><button type="button" onClick={onCancel}>Скасувати</button></div>
    <p>{catalog?.nameUk} {level} · {catalog?.features.filter((feature) => feature.level === level).map((feature) => feature.nameUk).join(', ')}</p>
    {level === 3 && <label><input type="checkbox" checked={oath} onChange={(input) => setOath(input.target.checked)} /> {rule?.preparedSubclass?.name} (SRD 5.2.1)</label>}
    {level === 4 && <fieldset><legend>Підвищення характеристик</legend>
      <label>Перша характеристика<select value={first} onChange={(input) => { setFirst(input.target.value as AbilityId | ''); setSecond(''); }}><option value="">Оберіть</option>{ABILITIES.map((id) => <option key={id} value={id}>{ABILITY_NAMES[id]}</option>)}</select></label>
      <label>Друга характеристика<select disabled={!first} value={second} onChange={(input) => setSecond(input.target.value as AbilityId | '')}><option value="">Не обирати: +2 до першої</option>{ABILITIES.filter((id) => id !== first).map((id) => <option key={id} value={id}>{ABILITY_NAMES[id]}</option>)}</select></label>
    </fieldset>}
    <fieldset><legend>Приріст хітів</legend>
      <label><input type="radio" name="paladin-hp" checked={method === 'fixed'} onChange={() => setMethod('fixed')} /> Фіксовані: {hitDie / 2 + 1} + модифікатор Статури</label>
      <label><input type="radio" name="paladin-hp" checked={method === 'rolled'} onChange={() => setMethod('rolled')} /> Результат к{hitDie} + модифікатор Статури</label>
      {method === 'rolled' && <label>Результат к{hitDie}<input type="number" min="1" max={hitDie} step="1" value={roll} onChange={(input) => setRoll(input.target.value)} /></label>}
    </fieldset>
    {level === 2 && (bard || ranger) && options('expertise', 'Експертиза', bard ? 2 : 1, skills(trained))}
    {level === 2 && ranger && options('languages', 'Додаткові мови', 2, [...STANDARD_LANGUAGES,...RARE_LANGUAGES].filter(l => !known.includes(l.id)))}
    {level === 3 && ranger && options('prey', 'Здобич мисливця', 1, HUNTER_PREY)}
    {level === 3 && bard && options('lore-skills', 'Додаткові навички', 3, skills((Object.keys(SKILL_ABILITY) as ContentId[]).filter(k => !trained.includes(k))))}
    {druid && (level === 2 || level === 4) && options('forms', level === 2 ? 'Дика подоба · до CR 1/4' : 'Додаткові подоби · до CR 1/2',
      level === 2 ? 4 : 2, DRUID_FORMS.filter(f => f.minimum <= level && !forms.includes(f.id)))}
    {druid && level === 3 && options('land', 'Земля кола', 1, DRUID_LANDS)}
    {level === 2 && !full && <fieldset><legend>Бойовий стиль</legend><label><input type="checkbox" checked={defense} onChange={(input) => setDefense(input.target.checked)} /> Захист</label></fieldset>}
    {sorcerer && options('metamagic', 'Метамагія · заміна одного варіанта за рівень', row?.metamagic ?? 0,
      METAMAGIC.map(option => ({ ...option, nameUk: option.nameUk + ' · ' + option.cost + ' очк.' })))}
    {full && <fieldset><legend>Замовляння: {cantrips.length}/{cantripLimit}{bard && ' · Натхнення: ' + row?.inspirationDie}</legend>
      {officialSpells.filter(s => s.level === 0 && s.classes.includes(id.slice(6) as never)).map(s => {
        const key: ContentId = `spell:${s.slug}`;
        return <label key={key}><input type="checkbox" checked={cantrips.includes(key)} disabled={!cantrips.includes(key) && cantrips.length >= cantripLimit}
          onChange={e => setCantrips(e.target.checked ? [...cantrips,key] : cantrips.filter(k => k !== key))}/>{s.nameUk}</label>;
      })}<p>За рівень можна замінити одне замовляння{limitedSwap && ' й одне підготовлене закляття'}.</p></fieldset>}
    {always.length > 0 && <p>Завжди підготовлено понад ліміт: {officialSpells.filter((spell) => always.includes(`spell:${spell.slug}`)).map((spell) => spell.nameUk).join(', ')}.</p>}
    <fieldset><legend>Підготовлені закляття: {prepared.length}/{limit}</legend>
      {spells.map((spell) => {
        const id: ContentId = `spell:${spell.slug}`;
        return <label key={id}><input type="checkbox" checked={prepared.includes(id)} disabled={!limitedSwap && record.runtime.preparedSpellIds.includes(id) || (!prepared.includes(id) && prepared.length >= limit)}
          onChange={(input) => setPrepared(input.target.checked ? [...prepared, id] : prepared.filter((entry) => entry !== id))} /> {spell.nameUk}</label>;
      })}
    </fieldset>
    {preview.status === 'resolved'
      ? <p role="status">Максимум хітів: {preview.snapshot.hpMaximum.status === 'resolved' ? preview.snapshot.hpMaximum.value : '—'} · Поточні хіти: {preview.runtime?.currentHp ?? '—'}</p>
      : <p role="status">{preview.issues[0]?.message}</p>}
    <div className="character-level-up-actions"><button type="button" disabled={preview.status !== 'resolved' || busy} onClick={() => onConfirm(event)}>Підтвердити рівень {level}</button><button type="button" onClick={onCancel}>Назад до листа</button></div>
  </section>;
}

function MartialLevelUp({ record, references, busy, onConfirm, onCancel }: Props) {
  const level = record.build.levels.length + 1;
  const [method, setMethod] = useState<'' | 'fixed' | 'rolled'>('');
  const [roll, setRoll] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [first, setFirst] = useState<AbilityId | ''>('');
  const [second, setSecond] = useState<AbilityId | ''>('');
  const classRef = record.build.levels[0].class;
  const [choice, setChoice] = useState<ContentId | ''>('');
  const rule = references.classes[classRef.id];
  const row = rule?.rogueLevels?.find(entry => entry.level === level);
  const martial = rule?.martialLevels?.find(entry => entry.level === level);
  const catalog = officialClasses.find(entry => entry.slug === classRef.id.slice(6));
  const features = catalog?.features.filter(feature => (row ?? martial)?.featureIds.includes(`feature:${feature.id}`)) ?? [];
  const die = rule?.hitDie ?? 8;
  const barbarian = classRef.id === 'class:barbarian';
  const current = deriveSupportedCharacter(record.build, references, record.runtime);
  const known = current.baseProficiencies?.status === 'resolved' ? current.baseProficiencies.value.skills : [];
  const weapons = record.build.choices.find(c => c.requirementId === 'class:barbarian:weapon-mastery')?.selectedIds ?? [];
  const event: LevelEvent = { ...draftNextLevel(record.build, classRef),
    ...(method ? { hp: { method, amount: method === 'fixed' ? die / 2 + 1 : Number(roll), source: classRef.source } } : {}),
    ...(barbarian && choice ? { choices: [{ requirementId: level === 3 ? 'class:barbarian:primal-knowledge' : 'class:barbarian:weapon-mastery-3', selectedIds: [choice], source: classRef.source }] } : {}),
    ...(level === 3 && confirmed ? { subclass: { id: rule?.martialSubclass?.id ?? 'subclass:rogue-thief', source: classRef.source } } : {}),
    ...(level === 4 && first ? { abilityIncreases: second ? [{ ability: first, amount: 1 }, { ability: second, amount: 1 }] : [{ ability: first, amount: 2 }] } : {}),
  };
  const preview = previewNextLevel(record.build, event, references, record.runtime);
  const ready = preview.status === 'resolved' && preview.snapshot.hpMaximum.status === 'resolved';
  return <section className="character-level-up" aria-labelledby="level-up-heading">
    <div className="character-level-up-head"><h2 id="level-up-heading">Підвищити рівень: {level}</h2><button type="button" onClick={onCancel}>Скасувати</button></div>
    <p>{catalog?.nameUk} {level} · {row ? 'Прихована атака: ' + row.sneakAttack : barbarian ? 'Лють: ' + martial?.pool : 'Фокус: ' + martial?.pool + ' · Бойові мистецтва: ' + martial?.die}</p>
    {barbarian && level === 3 && <label>Первісне знання<select value={choice} onChange={e => setChoice(e.target.value as ContentId)}><option value="">Оберіть навичку</option>{rule?.skillIds.filter(id => !known.includes(id)).map(id => <option key={id} value={id}>{SKILL_NAMES[id.slice(6)]}</option>)}</select></label>}
    {barbarian && level === 4 && <label>Третій вид Майстерності зброї<select value={choice} onChange={e => setChoice(e.target.value as ContentId)}><option value="">Оберіть зброю</option>{Object.values(references.items ?? {}).filter(item => item.weaponCategory && item.weaponMode === 'melee' && !weapons.includes(item.id)).map(item => <option key={item.id} value={item.id}>{itemName(item.id)}</option>)}</select></label>}
    {features.length > 0 && <p>Нові особливості: {features.map((feature) => feature.nameUk).join(', ')}.</p>}
    <fieldset><legend>Приріст хітів</legend>
      <label><input type="radio" name="rogue-hp" checked={method === 'fixed'} onChange={() => setMethod('fixed')} /> Фіксовані: {die / 2 + 1} + модифікатор Статури</label>
      <label><input type="radio" name="rogue-hp" checked={method === 'rolled'} onChange={() => setMethod('rolled')} /> Результат к{die} + модифікатор Статури</label>
      {method === 'rolled' && <label>Результат к{die}<input type="number" min="1" max={die} step="1" value={roll} onChange={(input) => setRoll(input.target.value)} /></label>}
    </fieldset>
    {level === 3 && <label><input type="checkbox" checked={confirmed} onChange={(input) => setConfirmed(input.target.checked)} /> {rule?.martialSubclass?.name ?? 'Злодій'} (SRD 5.2.1)</label>}
    {level === 4 && <fieldset><legend>Підвищення характеристик</legend>
      <label>Перша характеристика<select value={first} onChange={(input) => setFirst(input.target.value as AbilityId | '')}><option value="">Оберіть</option>{ABILITIES.map((id) => <option key={id} value={id}>{ABILITY_NAMES[id]}</option>)}</select></label>
      <label>Друга характеристика<select value={second} onChange={(input) => setSecond(input.target.value as AbilityId | '')}><option value="">Не обирати: +2 до першої</option>{ABILITIES.filter((id) => id !== first).map((id) => <option key={id} value={id}>{ABILITY_NAMES[id]}</option>)}</select></label>
    </fieldset>}
    {preview.status === 'resolved' && preview.snapshot.hpMaximum.status === 'resolved'
      ? <div className="character-level-up-preview" role="status"><h3>Попередній перегляд</h3><p>Максимум хітів: {preview.snapshot.hpMaximum.value} · Поточні хіти: {preview.runtime?.currentHp ?? '—'}</p></div>
      : <p className="character-level-up-note" role="status">{preview.status === 'unsupported' ? preview.issues[0]?.message : 'Не вдалося розрахувати хіти.'}</p>}
    <div className="character-level-up-actions"><button type="button" disabled={!ready || busy} onClick={() => onConfirm(event)}>Підтвердити рівень {level}</button><button type="button" onClick={onCancel}>Назад до листа</button></div>
  </section>;
}

function FighterLevelUp({ record, references, busy, onConfirm, onCancel }: Props) {
  const level = record.build.levels.length + 1;
  const [hpMethod, setHpMethod] = useState<'' | 'fixed' | 'rolled'>('');
  const [roll, setRoll] = useState('');
  const [subclass, setSubclass] = useState('');
  const [asiMode, setAsiMode] = useState<'single' | 'split'>('single');
  const [first, setFirst] = useState<AbilityId | ''>('');
  const [second, setSecond] = useState<AbilityId | ''>('');
  const [mastery, setMastery] = useState<ContentId | ''>('');
  const source = record.build.levels[0].class.source;
  const initialMastery = record.build.choices.find((choice) => choice.requirementId === 'class:fighter:weapon-mastery')?.selectedIds ?? [];
  const weapons = Object.values(references.items ?? {}).filter((item) => item.weaponCategory && !initialMastery.includes(item.id)).sort((a, b) => itemName(a.id).localeCompare(itemName(b.id), 'uk'));
  const row = references.classes['class:fighter']?.fighterLevels?.find((entry) => entry.level === level);
  const fighter = officialClasses.find((entry) => entry.slug === 'fighter');
  const features = row?.featureIds.map((id) => fighter?.features.find((entry) => `feature:${entry.id}` === id)?.nameUk).filter(Boolean) ?? [];
  const event: LevelEvent = { ...draftNextLevel(record.build, record.build.levels[0].class),
    ...(hpMethod ? { hp: { method: hpMethod, amount: hpMethod === 'fixed' ? 6 : Number(roll), source } } : {}),
    ...(level === 3 && subclass ? { subclass: { id: 'subclass:fighter-champion', source } } : {}),
    ...(level === 4 ? {
      abilityIncreases: first && (asiMode === 'single' || second) ? asiMode === 'single' ? [{ ability: first, amount: 2 }] : [{ ability: first, amount: 1 }, { ability: second as AbilityId, amount: 1 }] : [],
      choices: mastery ? [{ requirementId: 'class:fighter:weapon-mastery-4', selectedIds: [mastery], source }] : [],
    } : {}),
  };
  const preview = previewNextLevel(record.build, event, references, record.runtime);
  const ready = preview.status === 'resolved';
  return <section className="character-level-up" aria-labelledby="level-up-heading">
    <div className="character-level-up-head"><h2 id="level-up-heading">Підвищити рівень: {level}</h2><button type="button" onClick={onCancel}>Скасувати</button></div>
    <p>Воїн {level} · бонус майстерності {row ? `+${row.proficiencyBonus}` : '—'}</p>
    {features.length > 0 && <p>Нові особливості: {features.join(', ')}.</p>}
    <fieldset><legend>Приріст хітів</legend>
      <label><input type="radio" name="fighter-hp" checked={hpMethod === 'fixed'} onChange={() => setHpMethod('fixed')} /> Фіксовані: 6 + модифікатор Статури</label>
      <label><input type="radio" name="fighter-hp" checked={hpMethod === 'rolled'} onChange={() => setHpMethod('rolled')} /> Результат к10 + модифікатор Статури</label>
      {hpMethod === 'rolled' && <label>Результат к10<input type="number" min="1" max="10" step="1" value={roll} onChange={(event) => setRoll(event.target.value)} /></label>}
    </fieldset>
    {level === 3 && <label>Підклас<select value={subclass} onChange={(event) => setSubclass(event.target.value)}><option value="">Оберіть підклас</option><option value="champion">Чемпіон (SRD 5.2.1)</option></select></label>}
    {level === 4 && <>
      <fieldset><legend>Підвищення характеристик</legend><label><input type="radio" name="fighter-asi" checked={asiMode === 'single'} onChange={() => setAsiMode('single')} /> +2 до однієї</label><label><input type="radio" name="fighter-asi" checked={asiMode === 'split'} onChange={() => setAsiMode('split')} /> +1 до двох різних</label>
        <label>Перша характеристика<select value={first} onChange={(event) => setFirst(event.target.value as AbilityId | '')}><option value="">Оберіть</option>{ABILITIES.map((ability) => <option key={ability} value={ability}>{ABILITY_NAMES[ability]}</option>)}</select></label>
        {asiMode === 'split' && <label>Друга характеристика<select value={second} onChange={(event) => setSecond(event.target.value as AbilityId | '')}><option value="">Оберіть</option>{ABILITIES.filter((ability) => ability !== first).map((ability) => <option key={ability} value={ability}>{ABILITY_NAMES[ability]}</option>)}</select></label>}
      </fieldset>
      <label>Четвертий вид Майстерності зброї<select value={mastery} onChange={(event) => setMastery(event.target.value as ContentId | '')}><option value="">Оберіть зброю</option>{weapons.map((item) => <option key={item.id} value={item.id}>{itemName(item.id)}</option>)}</select></label>
      <p className="character-level-up-note">Інші риси четвертого рівня поки недоступні: їхні ефекти та вимоги не повністю інтегровані.</p>
    </>}
    {ready ? <div className="character-level-up-preview" role="status"><h3>Попередній перегляд</h3><p>Максимум HP: {preview.snapshot.hpMaximum.status === 'resolved' ? preview.snapshot.hpMaximum.value : '—'} · Поточні HP: {preview.runtime?.currentHp ?? '—'} · PB: +{preview.snapshot.proficiencyBonus.status === 'resolved' ? preview.snapshot.proficiencyBonus.value : '—'}</p><p>Друге дихання: {preview.runtime?.resources.find((entry) => entry.id === 'second-wind')?.current ?? '—'} / {row?.secondWind} · Сплеск дії: {preview.runtime?.resources.find((entry) => entry.id === 'action-surge')?.current ?? 0} / {row?.actionSurge}</p><p>Атак за дію Атака: {preview.snapshot.attacksPerAction?.status === 'resolved' ? preview.snapshot.attacksPerAction.value : '—'}</p></div>
      : <p className="character-level-up-note" role="status">{preview.issues[0]?.message ?? 'Завершіть обов’язкові рішення рівня.'}</p>}
    <div className="character-level-up-actions"><button type="button" disabled={!ready || busy} onClick={() => onConfirm(event)}>Підтвердити рівень {level}</button><button type="button" onClick={onCancel}>Назад до листа</button></div>
  </section>;
}
