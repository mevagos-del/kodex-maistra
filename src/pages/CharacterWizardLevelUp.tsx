import { useState } from 'react';
import { officialClasses } from '@/data/rules/classes';
import { officialSpells } from '@/data/rules/spells';
import { ABILITIES, type AbilityId, type ContentId, type ContentRef, type LevelDecision, type LevelEvent } from '@/features/characters/domain';
import type { SavedCharacter } from '@/features/characters/characterLibrary';
import type { CharacterReferences } from '@/features/characters/references';
import { deriveSupportedCharacter } from '@/features/characters/fighterProgression';
import { draftNextLevel, previewNextLevel } from '@/features/characters/progression';
import { ABILITY_NAMES, SKILL_NAMES } from '@/features/characters/characterDisplay';

type Props = { record: SavedCharacter; references: CharacterReferences; busy: boolean; onConfirm: (event: LevelEvent) => void; onCancel: () => void };
const scholarIds: ContentId[] = ['skill:arcana', 'skill:history', 'skill:investigation', 'skill:medicine', 'skill:nature', 'skill:religion'];

export function CharacterWizardLevelUp({ record, references, busy, onConfirm, onCancel }: Props) {
  const level = record.build.levels.length + 1;
  const source = record.build.levels[0].class.source;
  const row = references.classes['class:wizard']?.wizardLevels?.find((entry) => entry.level === level);
  const existing = new Set<ContentId>([...record.build.spells.map((entry) => entry.spell.id), ...record.build.levels.flatMap((event) => event.decisions?.filter((decision) => decision.kind === 'spell-known').flatMap((decision) => decision.selected.map((ref) => ref.id)) ?? [])]);
  const maxSpellLevel = Math.max(0, ...Object.keys(row?.slots ?? {}).map(Number));
  const eligible = officialSpells.filter((spell) => spell.level >= 1 && spell.level <= maxSpellLevel && spell.classes.includes('wizard') && references.spells?.[`spell:${spell.slug}`] && !existing.has(`spell:${spell.slug}` as ContentId)).sort((a, b) => a.level - b.level || a.nameUk.localeCompare(b.nameUk, 'uk'));
  const evocations = eligible.filter((spell) => spell.school === 'Евокація');
  const cantrips = officialSpells.filter((spell) => spell.level === 0 && spell.classes.includes('wizard') && references.spells?.[`spell:${spell.slug}`] && !existing.has(`spell:${spell.slug}` as ContentId)).sort((a, b) => a.nameUk.localeCompare(b.nameUk, 'uk'));
  const current = deriveSupportedCharacter(record.build, references, record.runtime);
  const skills = current.baseProficiencies?.status === 'resolved' ? scholarIds.filter((id) => current.baseProficiencies!.status === 'resolved' && current.baseProficiencies!.value.skills.includes(id)) : [];
  const [hpMethod, setHpMethod] = useState<'' | 'fixed' | 'rolled'>('');
  const [roll, setRoll] = useState('');
  const [scholar, setScholar] = useState<ContentId | ''>('');
  const [subclass, setSubclass] = useState('');
  const [regular, setRegular] = useState<ContentId[]>(['' as ContentId, '' as ContentId]);
  const [extra, setExtra] = useState<ContentId[]>(level === 3 ? ['' as ContentId, '' as ContentId, '' as ContentId] : level === 5 ? ['' as ContentId] : []);
  const [cantrip, setCantrip] = useState<ContentId | ''>('');
  const [prepared, setPrepared] = useState<ContentId[]>([...record.runtime.preparedSpellIds]);
  const [asiMode, setAsiMode] = useState<'single' | 'split'>('single');
  const [first, setFirst] = useState<AbilityId | ''>('');
  const [second, setSecond] = useState<AbilityId | ''>('');
  const spellRef = (id: ContentId): ContentRef => ({ id, source: references.spells?.[id]?.source ?? source });
  const selection = (requirementId: string, kind: LevelDecision['kind'], ids: readonly ContentId[]): LevelDecision => ({ kind, requirementId, selected: ids.filter(Boolean).map(spellRef), source });
  const decisions: LevelDecision[] = [selection('class:wizard:spellbook', 'spell-known', regular), selection('class:wizard:prepared', 'spell-prepared', prepared)];
  if (level === 3) decisions.push(selection('class:wizard:evoker-savant', 'spell-known', extra.slice(0, 2)));
  if (level === 3) decisions.push(selection('class:wizard:evoker-new-slot', 'spell-known', extra.slice(2)));
  if (level === 4) decisions.push(selection('class:wizard:cantrip', 'spell-known', cantrip ? [cantrip] : []));
  if (level === 5) decisions.push(selection('class:wizard:evoker-new-slot', 'spell-known', extra));
  const event: LevelEvent = { ...draftNextLevel(record.build, record.build.levels[0].class),
    ...(hpMethod ? { hp: { method: hpMethod, amount: hpMethod === 'fixed' ? 4 : Number(roll), source } } : {}),
    ...(level === 2 && scholar ? { choices: [{ requirementId: 'class:wizard:scholar', selectedIds: [scholar], source }] } : {}),
    ...(level === 3 && subclass ? { subclass: { id: 'subclass:wizard-evoker' as ContentId, source } } : {}),
    ...(level === 4 ? { abilityIncreases: first && (asiMode === 'single' || second) ? asiMode === 'single' ? [{ ability: first, amount: 2 }] : [{ ability: first, amount: 1 }, { ability: second as AbilityId, amount: 1 }] : [] } : {}),
    decisions,
  };
  const preview = previewNextLevel(record.build, event, references, record.runtime);
  const ready = preview.status === 'resolved';
  const wizard = officialClasses.find((entry) => entry.slug === 'wizard');
  const features = row?.featureIds.map((id) => wizard?.features.find((entry) => `feature:${entry.id}` === id)?.nameUk).filter(Boolean) ?? [];
  const bookIds = [...new Set([...existing, ...regular, ...extra].filter(Boolean))];
  const book = officialSpells.filter((spell) => spell.level > 0 && bookIds.includes(`spell:${spell.slug}` as ContentId) && spell.level <= maxSpellLevel).sort((a, b) => a.level - b.level || a.nameUk.localeCompare(b.nameUk, 'uk'));
  const change = (values: ContentId[], set: (next: ContentId[]) => void, index: number, value: string) => set(values.map((entry, position) => position === index ? value as ContentId : entry));
  const spellSelect = (label: string, value: ContentId, options: typeof eligible, onChange: (value: ContentId) => void) => <label key={label}>{label}<select value={value} onChange={(event) => onChange(event.target.value as ContentId)}><option value="">Оберіть закляття</option>{options.map((spell) => <option key={spell.slug} value={`spell:${spell.slug}`}>{spell.nameUk} · {spell.level} рівень</option>)}</select></label>;
  return <section className="character-level-up" aria-labelledby="level-up-heading">
    <div className="character-level-up-head"><h2 id="level-up-heading">Підвищити рівень: {level}</h2><button type="button" onClick={onCancel}>Скасувати</button></div>
    <p>Чарівник {level} · бонус майстерності {row ? `+${row.proficiencyBonus}` : '—'}</p>
    {features.length > 0 && <p>Нові особливості: {features.join(', ')}.</p>}
    <fieldset><legend>Приріст хітів</legend><label><input type="radio" name="wizard-hp" checked={hpMethod === 'fixed'} onChange={() => setHpMethod('fixed')} /> Фіксовані: 4 + модифікатор Статури</label><label><input type="radio" name="wizard-hp" checked={hpMethod === 'rolled'} onChange={() => setHpMethod('rolled')} /> Результат к6 + модифікатор Статури</label>{hpMethod === 'rolled' && <label>Результат к6<input type="number" min="1" max="6" step="1" value={roll} onChange={(e) => setRoll(e.target.value)} /></label>}</fieldset>
    {level === 2 && <label>Науковець: навичка для Експертизи<select value={scholar} onChange={(e) => setScholar(e.target.value as ContentId)}><option value="">Оберіть навичку, якою володієте</option>{skills.map((id) => <option key={id} value={id}>{SKILL_NAMES[id.slice(6)]}</option>)}</select></label>}
    {level === 3 && <label>Підклас<select value={subclass} onChange={(e) => setSubclass(e.target.value)}><option value="">Оберіть підклас</option><option value="evoker">Евокатор (SRD 5.2.1)</option></select><small>Інші підкласи поки не підтримуються.</small></label>}
    <fieldset><legend>Нові закляття книги · 2</legend><p>Ці закляття залишаються в книзі назавжди; підготовка обирається нижче.</p>{regular.map((id, index) => spellSelect(`Закляття ${index + 1}`, id, eligible, (value) => change(regular, setRegular, index, value)))}</fieldset>
    {extra.length > 0 && <fieldset><legend>{level === 3 ? 'Знавець евокації · 2 закляття та 1 за новий рівень комірок' : 'Новий рівень комірок · 1 закляття Евокації'}</legend>{extra.map((id, index) => spellSelect(`Евокація ${index + 1}`, id, evocations, (value) => change(extra, setExtra, index, value)))}</fieldset>}
    {level === 4 && <>{spellSelect('Нове замовляння', cantrip as ContentId, cantrips, setCantrip)}<fieldset><legend>Підвищення характеристик</legend><label><input type="radio" name="wizard-asi" checked={asiMode === 'single'} onChange={() => setAsiMode('single')} /> +2 до однієї</label><label><input type="radio" name="wizard-asi" checked={asiMode === 'split'} onChange={() => setAsiMode('split')} /> +1 до двох різних</label><label>Перша характеристика<select value={first} onChange={(e) => setFirst(e.target.value as AbilityId | '')}><option value="">Оберіть</option>{ABILITIES.map((ability) => <option key={ability} value={ability}>{ABILITY_NAMES[ability]}</option>)}</select></label>{asiMode === 'split' && <label>Друга характеристика<select value={second} onChange={(e) => setSecond(e.target.value as AbilityId | '')}><option value="">Оберіть</option>{ABILITIES.filter((ability) => ability !== first).map((ability) => <option key={ability} value={ability}>{ABILITY_NAMES[ability]}</option>)}</select></label>}</fieldset><p className="character-level-up-note">Інші риси четвертого рівня поки недоступні.</p></>}
    <fieldset><legend>Підготовка заклять · {prepared.length} / {row?.preparedSpells ?? '—'}</legend><p>Оберіть повний список підготовки на цьому рівні; пізніше його можна змінити за правилами відпочинку.</p><div className="character-wizard-prepared">{book.map((spell) => { const id = `spell:${spell.slug}` as ContentId; return <label key={id}><input type="checkbox" checked={prepared.includes(id)} disabled={!prepared.includes(id) && prepared.length >= (row?.preparedSpells ?? 0)} onChange={() => setPrepared((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id])} />{spell.nameUk} · {spell.level}</label>; })}</div></fieldset>
    {ready ? <div className="character-level-up-preview" role="status"><h3>Попередній перегляд</h3><p>HP: {preview.snapshot.hpMaximum.status === 'resolved' ? preview.snapshot.hpMaximum.value : '—'} · поточні: {preview.runtime?.currentHp ?? '—'} · PB: +{row?.proficiencyBonus}</p><p>Книга: {preview.snapshot.spellcasting.status === 'resolved' && preview.snapshot.spellcasting.value.mode !== 'none' ? preview.snapshot.spellcasting.value.spellbookIds.length : '—'} · підготовлено: {row?.preparedSpells} · замовлянь: {row?.cantrips}</p><p>Комірки: {Object.entries(row?.slots ?? {}).map(([slot, count]) => `${slot} рівень — ${count}`).join('; ')}</p></div> : <p className="character-level-up-note" role="status">{preview.issues[0]?.message ?? 'Завершіть обов’язкові рішення рівня.'}</p>}
    <div className="character-level-up-actions"><button type="button" disabled={!ready || busy} onClick={() => onConfirm(event)}>Підтвердити рівень {level}</button><button type="button" onClick={onCancel}>Назад до листа</button></div>
  </section>;
}
