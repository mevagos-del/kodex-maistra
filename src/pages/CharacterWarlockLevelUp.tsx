import { useState } from 'react';
import { officialSpells } from '@/data/rules/spells';
import { ABILITIES, type AbilityId, type ContentId, type ContentRef, type LevelDecision, type LevelEvent } from '@/features/characters/domain';
import type { SavedCharacter } from '@/features/characters/characterLibrary';
import { ABILITY_NAMES } from '@/features/characters/characterDisplay';
import { deriveSupportedCharacter } from '@/features/characters/fighterProgression';
import { previewNextLevel, draftNextLevel } from '@/features/characters/progression';
import { WARLOCK_PROGRESSION_INVOCATIONS, type CharacterReferences } from '@/features/characters/references';

type Props = { record: SavedCharacter; references: CharacterReferences; busy: boolean; onConfirm: (event: LevelEvent) => void; onCancel: () => void };

export function CharacterWarlockLevelUp({ record, references, busy, onConfirm, onCancel }: Props) {
  const level = record.build.levels.length + 1;
  const source = record.build.levels[0].class.source;
  const row = references.classes['class:warlock']?.warlockLevels?.[level - 1];
  const current = deriveSupportedCharacter(record.build, references, record.runtime);
  const caster = current.spellcasting.status === 'resolved' && current.spellcasting.value.mode === 'pact' ? current.spellcasting.value : null;
  const oldInvocations = record.build.levels.at(-1)?.choices.find((choice) => choice.requirementId === 'class:warlock:invocations')?.selectedIds ?? record.build.choices.find((choice) => choice.requirementId === 'class:warlock:invocation')?.selectedIds ?? [];
  const [hpMethod, setHpMethod] = useState<'' | 'fixed' | 'rolled'>('');
  const [roll, setRoll] = useState('');
  const [subclass, setSubclass] = useState('');
  const [invocations, setInvocations] = useState<ContentId[]>([...oldInvocations]);
  const [cantrips, setCantrips] = useState<ContentId[]>([...(caster?.cantripIds ?? [])]);
  const [prepared, setPrepared] = useState<ContentId[]>([...(caster?.preparedSpellIds ?? [])]);
  const [asiMode, setAsiMode] = useState<'single' | 'split'>('single');
  const [first, setFirst] = useState<AbilityId | ''>('');
  const [second, setSecond] = useState<AbilityId | ''>('');
  const toggle = (ids: ContentId[], update: (ids: ContentId[]) => void, id: ContentId, maximum: number) => update(ids.includes(id) ? ids.filter((entry) => entry !== id) : ids.length < maximum ? [...ids, id] : ids);
  const spellRef = (id: ContentId): ContentRef => ({ id, source: references.spells?.[id]?.source ?? source });
  const decision = (kind: LevelDecision['kind'], requirementId: string, ids: readonly ContentId[]): LevelDecision => ({ kind, requirementId, selected: ids.map(spellRef), source });
  const event: LevelEvent = { ...draftNextLevel(record.build, record.build.levels[0].class),
    ...(hpMethod ? { hp: { method: hpMethod, amount: hpMethod === 'fixed' ? 5 : Number(roll), source } } : {}),
    ...(level === 3 && subclass ? { subclass: { id: 'subclass:warlock-fiend' as ContentId, source } } : {}),
    choices: [{ requirementId: 'class:warlock:invocations', selectedIds: invocations, source }],
    decisions: [decision('spell-known', 'class:warlock:cantrips', cantrips), decision('spell-prepared', 'class:warlock:prepared', prepared)],
    ...(level === 4 ? { abilityIncreases: first && (asiMode === 'single' || second) ? asiMode === 'single' ? [{ ability: first, amount: 2 }] : [{ ability: first, amount: 1 }, { ability: second as AbilityId, amount: 1 }] : [] } : {}),
  };
  const preview = previewNextLevel(record.build, event, references, record.runtime);
  const ready = preview.status === 'resolved';
  const eligible = officialSpells.filter((spell) => spell.classes.includes('warlock') && spell.level <= (row?.pactSlotLevel ?? 0) && references.spells?.[`spell:${spell.slug}`]);
  return <section className="character-level-up" aria-labelledby="level-up-heading">
    <div className="character-level-up-head"><h2 id="level-up-heading">Підвищити рівень: {level}</h2><button type="button" onClick={onCancel}>Скасувати</button></div>
    <p>Чорнокнижник {level} · бонус майстерності {row ? `+${row.proficiencyBonus}` : '—'}</p>
    <p>Інвокації: {row?.invocations} · замовляння: {row?.cantrips} · підготовлені: {row?.preparedSpells} · комірки: {row?.pactSlots} ({row?.pactSlotLevel} рівень).</p>
    {level === 2 && <p>Магічна хитрість відновлює до половини комірок Магії пакту (округлення вгору) за 1 хвилину; один раз до тривалого відпочинку.</p>}
    <fieldset><legend>Приріст хітів</legend><label><input type="radio" name="warlock-hp" checked={hpMethod === 'fixed'} onChange={() => setHpMethod('fixed')} /> Фіксовані: 5 + модифікатор Статури</label><label><input type="radio" name="warlock-hp" checked={hpMethod === 'rolled'} onChange={() => setHpMethod('rolled')} /> Результат к8 + модифікатор Статури</label>{hpMethod === 'rolled' && <label>Результат к8<input type="number" min="1" max="8" step="1" value={roll} onChange={(event) => setRoll(event.target.value)} /></label>}</fieldset>
    {level === 3 && <label>Покровитель<select value={subclass} onChange={(event) => setSubclass(event.target.value)}><option value="">Оберіть підклас</option><option value="fiend">Нечистий (SRD 5.2.1)</option></select><small>Інші покровителі поки не підтримуються.</small></label>}
    <fieldset><legend>Потойбічні інвокації · {invocations.length} / {row?.invocations}</legend><p>На цьому рівні можна замінити не більше однієї попередньої інвокації.</p><div className="character-wizard-prepared">{WARLOCK_PROGRESSION_INVOCATIONS.filter((entry) => entry.minimumLevel <= level).map((entry) => <label key={entry.id}><input type="checkbox" checked={invocations.includes(entry.id)} disabled={!invocations.includes(entry.id) && invocations.length >= (row?.invocations ?? 0)} onChange={() => toggle(invocations, setInvocations, entry.id, row?.invocations ?? 0)} />{entry.nameUk} · {entry.summary}</label>)}</div></fieldset>
    <fieldset><legend>Замовляння · {cantrips.length} / {row?.cantrips}</legend><div className="character-wizard-prepared">{eligible.filter((spell) => spell.level === 0).map((spell) => { const id = `spell:${spell.slug}` as ContentId; return <label key={id}><input type="checkbox" checked={cantrips.includes(id)} disabled={!cantrips.includes(id) && cantrips.length >= (row?.cantrips ?? 0)} onChange={() => toggle(cantrips, setCantrips, id, row?.cantrips ?? 0)} />{spell.nameUk}</label>; })}</div></fieldset>
    <fieldset><legend>Підготовлені закляття · {prepared.length} / {row?.preparedSpells}</legend><p>На новому рівні можна замінити одне попереднє закляття та додати одне нове.</p><div className="character-wizard-prepared">{eligible.filter((spell) => spell.level > 0).map((spell) => { const id = `spell:${spell.slug}` as ContentId; return <label key={id}><input type="checkbox" checked={prepared.includes(id)} disabled={!prepared.includes(id) && prepared.length >= (row?.preparedSpells ?? 0)} onChange={() => toggle(prepared, setPrepared, id, row?.preparedSpells ?? 0)} />{spell.nameUk} · {spell.level} рівень</label>; })}</div></fieldset>
    {level === 4 && <fieldset><legend>Підвищення характеристик</legend><label><input type="radio" name="warlock-asi" checked={asiMode === 'single'} onChange={() => setAsiMode('single')} /> +2 до однієї</label><label><input type="radio" name="warlock-asi" checked={asiMode === 'split'} onChange={() => setAsiMode('split')} /> +1 до двох різних</label><label>Перша характеристика<select value={first} onChange={(event) => setFirst(event.target.value as AbilityId | '')}><option value="">Оберіть</option>{ABILITIES.map((ability) => <option key={ability} value={ability}>{ABILITY_NAMES[ability]}</option>)}</select></label>{asiMode === 'split' && <label>Друга характеристика<select value={second} onChange={(event) => setSecond(event.target.value as AbilityId | '')}><option value="">Оберіть</option>{ABILITIES.filter((ability) => ability !== first).map((ability) => <option key={ability} value={ability}>{ABILITY_NAMES[ability]}</option>)}</select></label>}<p className="character-level-up-note">Інші риси четвертого рівня поки не підтримуються.</p></fieldset>}
    {ready ? <div className="character-level-up-preview" role="status"><h3>Попередній перегляд</h3><p>HP: {preview.snapshot.hpMaximum.status === 'resolved' ? preview.snapshot.hpMaximum.value : '—'} · поточні: {preview.runtime?.currentHp ?? '—'} · PB: +{row?.proficiencyBonus}</p><p>Комірки Магії пакту: {row?.pactSlots} × {row?.pactSlotLevel} рівень · витрачено: {preview.runtime?.spentSpellSlots[String(row?.pactSlotLevel)] ?? 0}</p></div> : <p className="character-level-up-note" role="status">{preview.issues[0]?.message ?? 'Завершіть обов’язкові рішення рівня.'}</p>}
    <div className="character-level-up-actions"><button type="button" disabled={!ready || busy} onClick={() => onConfirm(event)}>Підтвердити рівень {level}</button><button type="button" onClick={onCancel}>Назад до листа</button></div>
  </section>;
}
