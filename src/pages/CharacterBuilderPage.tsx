import { AbilityIcon } from './AbilityIcon';
import './builder-backgrounds.css';
import { IllustratedChoices } from './IllustratedChoices';
import { builderArt } from './builderArt';
import { BuilderCarousel } from './BuilderCarousel';
import { builderIssues, type BuilderIssue } from './builderIssues';
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { officialClasses } from '@/data/rules/classes';
import { officialFeats } from '@/data/rules/feats';
import { officialItems } from '@/data/rules/items';
import { officialRaces } from '@/data/rules/races';
import { officialSpells } from '@/data/rules/spells';
import { ABILITIES, type AbilityId, type CharacterBuild, type CharacterDraft, type ContentId, type RuleResult } from '@/features/characters/domain';
import { BUILDER_DRAFT_KEY, BUILDER_RECOVERY_KEY, BUILDER_STEPS, newBuilderDraft, readBuilderDraft, readyForStep, reconcileRuntime, setChoice, setMartialClass, setMartialSpecies, setMartialBackground, writeBuilderDraft } from '@/features/characters/builderDraft';
import { BuilderAbilities } from './BuilderAbilities';
import { createCatalogCharacterReferences } from '@/features/characters/catalogReferences';
import { createIndexedCharacterLibrary } from '@/features/characters/characterIndexedStore';
import { SkillGroup, WeaponGroup } from './BuilderSkillGroups';
import './builder-skills.css';
import './builder-loadout.css';
import './builder-passport.css';
import './builder-shell.css';
import { searchReferences } from '@/features/catalog/utils/referenceSearch';
import { SkillIcon } from './SkillIcon';
import { deriveLevelOneCharacter, SKILL_ABILITY } from '@/features/characters/levelOne';
import { activeStepScrollLeft } from '@/features/characters/stepNavigation';
import { RARE_LANGUAGES, STANDARD_LANGUAGES } from '@/features/characters/languages';
import { MUSICAL_INSTRUMENT_VARIANTS, SRD_RULE_SOURCE, WARLOCK_LEVEL_ONE_INVOCATIONS } from '@/features/characters/references';
import { MAGIC_INITIATE_ABILITIES, MAGIC_INITIATE_LISTS, skilledToolIds } from '@/features/characters/originFeatsLevelOne';
import { appRoutes } from '@/routes/appRoutes';
import './character-builder.css';

const references = createCatalogCharacterReferences();
const defaultSoldier = references.backgrounds['background:soldier'];
const defaultFighter = references.classes['class:fighter'];
const defaultHuman = references.species['species:human'];
const abilityLabels: Record<AbilityId, string> = { str: 'Сила', dex: 'Спритність', con: 'Статура', int: 'Інтелект', wis: 'Мудрість', cha: 'Харизма' };
const signed = (n: number) => n > 0 ? `+${n}` : String(n);
const skillLabels: Record<string, string> = {
  acrobatics: 'Акробатика', 'animal-handling': 'Догляд за тваринами', arcana: 'Арканознавство', athletics: 'Атлетика', deception: 'Обман', history: 'Історія', insight: 'Проникливість', intimidation: 'Залякування', investigation: 'Розслідування', medicine: 'Медицина', nature: 'Природа', perception: 'Сприйняття', performance: 'Виступ', persuasion: 'Переконання', religion: 'Релігія', 'sleight-of-hand': 'Спритність рук', stealth: 'Скритність', survival: 'Виживання',
};
const itemNames = new Map(officialItems.map((entry) => [`item:${entry.slug}`, entry.nameUk]));
const featNames = new Map(officialFeats.map((entry) => [`feat:${entry.slug}`, entry.nameUk]));
const resourceNames: Record<string, string> = { rage: 'Лють', 'second-wind': 'Друге дихання', 'heroic-inspiration': 'Героїчне натхнення', 'arcane-recovery': 'Відновлення магії', 'bardic-inspiration': 'Бардове натхнення (к6)', 'innate-sorcery': 'Вроджене чаклунство', 'lay-on-hands': 'Накладання рук (пункти)', 'favored-enemy': 'Обраний ворог (використання)', 'magic-initiate:background': 'Посвячений у магію (передісторія)', 'magic-initiate:human': 'Посвячений у магію (людина)', stonecunning: 'Чуття каменю', 'adrenaline-rush': 'Приплив адреналіну', 'relentless-endurance': 'Невблаганна витривалість', 'forest-gnome-speak-with-animals': 'Розмова з тваринами', 'breath-weapon': 'Зброя подиху', 'giant-ancestry': 'Дар велетня' };
const instrumentNames: Record<string, string> = { bagpipes: 'Волинка', drum: 'Барабан', dulcimer: 'Цимбали', flute: 'Флейта', horn: 'Ріг', lute: 'Лютня', lyre: 'Ліра', 'pan-flute': 'Флейта Пана', shawm: 'Шалмей', viol: 'Віола' };
const gamingSetNames: Record<string, string> = { dice: 'Кості', dragonchess: 'Драконові шахи', 'playing-cards': 'Гральні карти', 'three-dragon-ante': 'Три дракони' };
const speciesOptions: Record<string, string> = { 'option:elf-drow': 'Дроу', 'option:elf-high': 'Високий ельф', 'option:elf-wood': 'Лісовий ельф', 'option:gnome-forest': 'Лісовий гном', 'option:gnome-rock': 'Скельний гном', 'option:tiefling-abyssal': 'Безодня', 'option:tiefling-chthonic': 'Хтонічна', 'option:tiefling-infernal': 'Інфернальна', 'option:giant-cloud': 'Хмарний велетень', 'option:giant-fire': 'Вогняний велетень', 'option:giant-frost': 'Крижаний велетень', 'option:giant-hill': 'Пагорбовий велетень', 'option:giant-stone': 'Кам’яний велетень', 'option:giant-storm': 'Штормовий велетень', 'option:dragon-black': 'Чорний дракон', 'option:dragon-blue': 'Синій дракон', 'option:dragon-brass': 'Латунний дракон', 'option:dragon-bronze': 'Бронзовий дракон', 'option:dragon-copper': 'Мідний дракон', 'option:dragon-gold': 'Золотий дракон', 'option:dragon-green': 'Зелений дракон', 'option:dragon-red': 'Червоний дракон', 'option:dragon-silver': 'Срібний дракон', 'option:dragon-white': 'Білий дракон' };
const gameNames = ({ dice: 'Кості', dragonchess: 'Драконові шахи', 'playing-cards': 'Гральні карти', 'three-dragon-ante': 'Три дракони' } as Record<string, string>);
const orderNames: Record<string, string> = {
  'option:cleric-protector': 'Захисник', 'option:cleric-thaumaturge': 'Чудотворець',
  'option:druid-magician': 'Маг', 'option:druid-warden': 'Страж',
};
const speciesRequirementNames: Record<string, string> = { size: 'Розмір', lineage: 'Походження', legacy: 'Спадщина', ancestry: 'Походження', 'keen-senses': 'Гострі чуття', 'spell-ability': 'Заклинальна характеристика' };
const resistanceNames: Record<string, string> = { poison: 'отруйна шкода', necrotic: 'некротична шкода', fire: 'вогняна шкода', 'Отрута': 'отруйна шкода', 'Вогонь': 'вогняна шкода', 'Кислота': 'кислотна шкода', 'Блискавка': 'шкода блискавкою', 'Холод': 'холодова шкода' };
const toolLabel = (id: ContentId) => id.startsWith('tool:musical-instrument-') ? instrumentNames[id.slice('tool:musical-instrument-'.length)]
  : id.startsWith('tool:gaming-set-') ? gamingSetNames[id.slice('tool:gaming-set-'.length)]
  : itemNames.get(`item:${id.slice(5)}`) ?? id;
const label = (id: ContentId) => id === 'feature:monk-martial-arts' ? 'Беззбройний удар' : id.startsWith('skill:') ? skillLabels[id.slice(6)] ?? id : id.startsWith('item:') ? itemNames.get(id) ?? id : featNames.get(id) ?? id;
const selected = (build: CharacterBuild, requirementId: string) => build.choices.find((entry) => entry.requirementId === requirementId)?.selectedIds ?? [];
const value = (result: RuleResult<number> | undefined, unit = '') => result?.status === 'resolved' ? `${result.value}${unit}` : '—';
const packageLabel = (items: readonly { id: ContentId; quantity: number }[], gp: number) => items.length ? `${items.map((entry) => `${entry.quantity > 1 ? `${entry.quantity} × ` : ''}${label(entry.id)}`).join(', ')} · ${gp} зм` : `${gp} зм`;

const backgroundArt: Record<string, string> = {
  'background:acolyte': 'acolyte', 'background:sage': 'sage',
  'background:criminal': 'criminal', 'background:soldier': 'soldier',
};

function BackgroundPicker({ selectedId, onSelect }: { selectedId?: ContentId; onSelect: (id: ContentId) => void }) {
  return <IllustratedChoices entries={Object.values(references.backgrounds)} title="передісторію"
    selectedId={selectedId} onSelect={entry => onSelect(entry.id)}
    image={entry => backgroundArt[entry.id] && `/images/builder/backgrounds/${backgroundArt[entry.id]}.webp`}
    describe={background => {
      const list = officialClasses.find(entry => entry.slug === background.originFeatSpellList);
      return <>
        <p>{background.abilityChoices.map(id => abilityLabels[id]).join(' · ')}</p>
        <p>+2 і +1 або тричі +1</p>
        <p>Навички: {background.skillIds.map(label).join(', ')}</p>
        <p>Риса: {label(background.originFeatId)}{list && ` (${list.nameUk})`}</p>
        <p>Інструмент: {toolLabel(background.toolId)}{background.toolKindRequired && ' на вибір'}</p>
        <p>{background.equipmentPackages?.map(pack => `${pack.items.length ? 'Спорядження і ' : ''}${pack.gp} зм`).join(' або ')}</p>
      </>;
    }}/>;
}

function StepHeader({ number, title, description }: { number: number; title: string; description: string }) {
  return <header className="builder-section-head"><span>Крок {number} із 7</span><h2 id="builder-step-title" tabIndex={-1}>{title}</h2><p>{description}</p></header>;
}

const metricPaths = {
  heart: 'M12 21 3 12C-2 5 7 0 12 7c5-7 14-2 9 5Z',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z',
  swords: 'M3 3l5 1 12 16M21 3l-5 1L4 20M3 15l6 6m6 0 6-6',
  wing: 'M3 21Q6 6 21 3q-2 9-13 10m10 0q-3 4-12 4',
  wand: 'M3 21 15 9m-1-6 1 3m3 0 3-3m-3 6 3 1M6 4v6M3 7h6',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 1v6m0 10v6M1 12h6m10 0h6',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
};

function Metric({ icon, title, amount }: { icon: keyof typeof metricPaths; title: string; amount: string | number }) {
  return <div><dt>
    <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d={metricPaths[icon]}/>
    </svg>{title}
  </dt><dd>{amount}</dd></div>;
}

function SpellcastingSummary({ snapshot, passport }: { passport?: boolean; snapshot: ReturnType<typeof deriveLevelOneCharacter> }) {
  if (snapshot.baseSpellcasting?.status !== 'resolved' || snapshot.spellcastingStats?.status !== 'resolved') return null;
  const base = snapshot.baseSpellcasting.value;
  const stats = snapshot.spellcastingStats.value;
  if (passport) return <section>
    <h3>Магія</h3>
    <dl>
      <Metric icon="wand" title="Атака закляттям" amount={signed(stats.attackModifier)}/>
      <Metric icon="target" title="СК ряткидка" amount={stats.saveDc}/>
      <Metric icon="book" title={base.mode === 'pact' ? 'Комірки магії пакту' : 'Комірки 1 рівня'} amount={base.slots}/>
    </dl>
  </section>;
  return <p>Магія: атака {stats.attackModifier >= 0 ? '+' : ''}{stats.attackModifier} · СК {stats.saveDc} · {base.mode === 'pact' ? 'Комірок магії пакту' : 'Комірок 1 рівня'}: {base.slots}</p>;
}

function OriginFeatSummary({ snapshot }: { snapshot: ReturnType<typeof deriveLevelOneCharacter> }) {
  if (snapshot.featSpellcasting?.status !== 'resolved' || !snapshot.featSpellcasting.value.length) return null;
  return <div>{snapshot.featSpellcasting.value.map((grant) => <p key={grant.origin}>Посвячений у магію ({grant.origin === 'human' ? 'людина' : 'передісторія'}): {grant.cantripIds.map((id) => officialSpells.find((spell) => `spell:${spell.slug}` === id)?.nameUk ?? id).join(', ')}; {officialSpells.find((spell) => `spell:${spell.slug}` === grant.alwaysPreparedSpellId)?.nameUk ?? grant.alwaysPreparedSpellId} · атака {grant.attackModifier >= 0 ? '+' : ''}{grant.attackModifier}, СК {grant.saveDc}, одне безкоміркове накладання після тривалого відпочинку.</p>)}</div>;
}

function SpeciesSummary({ snapshot, showResources = true }: { showResources?: boolean; snapshot: ReturnType<typeof deriveLevelOneCharacter> }) {
  const spells = snapshot.speciesSpells?.status === 'resolved' ? snapshot.speciesSpells.value : [];
  const mechanics = snapshot.speciesMechanics?.status === 'resolved' ? snapshot.speciesMechanics.value : null;
  const resources = snapshot.featureResources?.status === 'resolved' ? snapshot.featureResources.value.filter((entry) => entry.source.id.startsWith('species:')) : [];
  return <>{mechanics?.resistance && <p>Стійкість виду: {resistanceNames[mechanics.resistance] ?? mechanics.resistance}.</p>}{mechanics?.darkvisionFeet && <p>Темний зір: {mechanics.darkvisionFeet} фт.</p>}{mechanics?.breathSaveDc && <p>Подих: СК {mechanics.breathSaveDc}; тип шкоди — {mechanics.breathDamageType}.</p>}{spells.length > 0 && <p>Магія виду: {spells.map((grant) => officialSpells.find((spell) => `spell:${spell.slug}` === grant.spell.id)?.nameUk ?? grant.spell.id).join(', ')}. Заклинальна характеристика: {abilityLabels[spells[0].ability]}.</p>}{showResources && resources.length > 0 && <p>Ресурси виду: {resources.map((entry) => `${resourceNames[entry.id] ?? entry.id}: ${entry.maximum}`).join(', ')}.</p>}</>;
}

function describeItem(id: ContentId) {
  const item = officialItems.find(entry => 'item:' + entry.slug === id);
  if (!item) return '';
  const text = item.fullDescription || item.shortDescription || item.sourceText ||
    item.contents?.join(', ') || item.properties.map(property => property.sourceText).join(' ') ||
    [item.category, item.damage, item.damageType, item.weaponProperties?.join(', '), item.armorClass].filter(Boolean).join(' · ');
  return text ? item.nameUk + ': ' + text : '';
}

function PackDescriptions({ items }: { items: readonly { id: ContentId }[] }) {
  const descriptions = items.map(item => describeItem(item.id)).filter(Boolean);
  return descriptions.length ? <details className="pack-info">
    <summary>Опис предметів</summary>
    {descriptions.map(text => <p key={text}>{text}</p>)}
  </details> : null;
}

function PackIcon({ coins }: { coins: boolean }) {
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    {coins ? <><ellipse cx="12" cy="6" rx="9" ry="3"/><path d="M3 6v12c0 4 18 4 18 0V6M3 12c0 4 18 4 18 0"/></> :
      <path d="M4 21V9a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v12ZM9 4V2h6v2M7 21v-8h10v8M9 9h6"/>}
  </svg>;
}

function SpellRows({ spells, ids, maximum, onToggle }: {
  spells: typeof officialSpells; ids: readonly ContentId[]; maximum: number; onToggle: (id: ContentId) => void;
}) {
  const [query, setQuery] = useState('');
  const filtered = searchReferences(spells, query, spell => ({ ...spell, nameOriginal: spell.nameEn }));
  return <>
    {(spells.length > 8 || query) && <input type="search" aria-label="Пошук заклять" placeholder="Пошук заклять" value={query} onChange={event => setQuery(event.target.value)}/>}
    {!filtered.length && <p role="status">{query ? 'Нічого не знайдено' : 'Спочатку додайте закляття до книги.'}</p>}
    <div className="builder-spell-list">{filtered.map((spell) => { const id: ContentId = `spell:${spell.slug}`; return <div key={id} className="builder-spell-row"><label><input type="checkbox" checked={ids.includes(id)} disabled={!ids.includes(id) && ids.length >= maximum} onChange={() => onToggle(id)}/><span>{spell.nameUk}<small>{spell.nameEn}</small></span><small>{spell.castingTime}</small></label><details><summary>Опис</summary><p>{spell.sourceText}</p>{spell.components.length > 0 && <small>Компоненти: {spell.components.join(', ')}{spell.materialComponent ? ` · ${spell.materialComponent}` : ''}</small>}</details></div>; })}</div>
  </>;
}

function SpellChoices({ classId, build, draft, snapshot, onBuild, onPrepared }: {
  classId: ContentId; build: CharacterBuild; draft: CharacterDraft; snapshot: ReturnType<typeof deriveLevelOneCharacter>;
  onBuild: (change: (build: CharacterBuild) => CharacterBuild) => void; onPrepared: (ids: ContentId[]) => void;
}) {
  const classSlug = classId.slice(6);
  const rule = references.classes[classId]?.spellcasting;
  if (!rule || !['wizard', 'cleric', 'bard', 'druid', 'sorcerer', 'paladin', 'ranger', 'warlock'].includes(classSlug)) return null;
  const order = selected(build, 'class:cleric:divine-order')[0];
  const primalOrder = selected(build, 'class:druid:primal-order')[0];
  const cantripLimit = rule.cantrips + (classSlug === 'cleric' && order === 'option:cleric-thaumaturge' || classSlug === 'druid' && primalOrder === 'option:druid-magician' ? 1 : 0);
  const cantripIds = build.spells.filter((entry) => references.spells?.[entry.spell.id]?.level === 0).map((entry) => entry.spell.id);
  const spellbookIds = build.spells.filter((entry) => references.spells?.[entry.spell.id]?.level === 1).map((entry) => entry.spell.id);
  const cantrips = officialSpells.filter((entry) => entry.level === 0 && references.spells?.[`spell:${entry.slug}`]?.classes.includes(classSlug));
  const firstLevel = officialSpells.filter((entry) => entry.level === 1 && references.spells?.[`spell:${entry.slug}`]?.classes.includes(classSlug));
  const preparedOptions = classSlug === 'wizard' ? firstLevel.filter((entry) => spellbookIds.includes(`spell:${entry.slug}`)) : classSlug === 'druid' ? firstLevel.filter((entry) => entry.slug !== 'speak-with-animals') : classSlug === 'ranger' ? firstLevel.filter((entry) => entry.slug !== 'hunters-mark') : firstLevel;
  function toggleKnown(id: ContentId, maximum: number, current: readonly ContentId[]) {
    onBuild((currentBuild) => ({ ...currentBuild, spells: current.includes(id)
      ? currentBuild.spells.filter((entry) => entry.spell.id !== id)
      : current.length >= maximum ? currentBuild.spells : [...currentBuild.spells, { spell: { id, source: SRD_RULE_SOURCE }, kind: 'known', source: { id: classId, source: SRD_RULE_SOURCE } }] }));
  }
  const rows = (spells: typeof officialSpells, ids: readonly ContentId[], maximum: number, onToggle: (id: ContentId) => void) =>
    <SpellRows spells={spells} ids={ids} maximum={maximum} onToggle={onToggle}/>
  return <div className="builder-spell-choices">
    <div className="builder-note">{rule.mode === 'pact' ? 'Комірки магії пакту' : 'Комірки 1 рівня'}: <strong>{rule.slots}</strong>. {rule.mode === 'pact' && 'Рівень комірки: 1; відновлення після короткого або тривалого відпочинку. '}{snapshot.spellcastingStats?.status === 'resolved' && <>Атака закляттям: <strong>+{snapshot.spellcastingStats.value.attackModifier}</strong>; СК ряткидка: <strong>{snapshot.spellcastingStats.value.saveDc}</strong>.</>} Комірки витрачає гравець; закляття тут не накладаються.</div>
    {cantripLimit > 0 && <details open className="loadout-group" data-choice="magic-cantrips"><summary>Замовляння · {cantripIds.length}/{cantripLimit}</summary>{rows(cantrips, cantripIds, cantripLimit, (id) => toggleKnown(id, cantripLimit, cantripIds))}</details>}
    {classSlug === 'wizard' && <details className="loadout-group" data-choice="magic-book"><summary>Книга заклять · {spellbookIds.length}/6</summary><p className="builder-spell-hint">Книга належить Чарівнику як класове уміння. На 1 рівні оберіть шість заклять зі списку Чарівника.</p>{rows(firstLevel, spellbookIds, 6, (id) => toggleKnown(id, 6, spellbookIds))}</details>}
    <details className="loadout-group" data-choice="magic-prepared"><summary>Підготовлені закляття · {draft.runtime.preparedSpellIds.length}/{rule.preparedSpells}</summary><p className="builder-spell-hint">{classSlug === 'wizard' ? 'Оберіть чотири закляття з власної книги. Після тривалого відпочинку можна змінити підготовку.' : classSlug === 'bard' ? 'Оберіть чотири закляття 1 рівня зі списку Барда. Замінити підготовлене закляття можна при отриманні рівня Барда.' : classSlug === 'druid' ? 'Оберіть чотири закляття 1 рівня зі списку Друїда. Після тривалого відпочинку можна змінити підготовку.' : classSlug === 'sorcerer' ? 'Оберіть два закляття 1 рівня зі списку Чаклуна. Замінити одне підготовлене закляття можна при отриманні рівня Чаклуна.' : classSlug === 'paladin' ? 'Оберіть два закляття 1 рівня зі списку Паладина. Після тривалого відпочинку можна замінити одне.' : classSlug === 'ranger' ? 'Оберіть два закляття 1 рівня зі списку Слідопита. Після тривалого відпочинку можна замінити одне.' : classSlug === 'warlock' ? 'Оберіть два закляття 1 рівня зі списку Чорнокнижника. Замінити одне можна при отриманні рівня Чорнокнижника.' : 'Оберіть чотири закляття 1 рівня зі списку Жерця. Після тривалого відпочинку можна змінити підготовку.'}</p>{classSlug === 'druid' && <p className="builder-spell-hint">Розмова з тваринами завжди підготовлена понад цей ліміт.</p>}{classSlug === 'ranger' && <p className="builder-spell-hint">Мітка мисливця завжди підготовлена понад цей ліміт; два безкоміркові застосування відновлюються після тривалого відпочинку.</p>}{rows(preparedOptions, draft.runtime.preparedSpellIds, rule.preparedSpells, (id) => onPrepared(draft.runtime.preparedSpellIds.includes(id) ? draft.runtime.preparedSpellIds.filter((entry) => entry !== id) : [...draft.runtime.preparedSpellIds, id]))}</details>
    <p className="builder-spell-hint">Для матеріальних компонентів потрібні зазначені матеріали, мішечок компонентів або дозволений фокус; фокус не замінює компонент із ціною чи той, що витрачається. Наявність фокуса: {snapshot.spellcasting.status === 'resolved' && snapshot.spellcasting.value.mode !== 'none' && snapshot.spellcasting.value.focusIds.length ? snapshot.spellcasting.value.focusIds.map((id) => id === 'feature:wizard-spellbook' ? 'книга заклять' : label(id)).join(', ') : 'перевірте спорядження'}.</p>
  </div>;
}

function OriginFeatSpellChoices({ build, onBuild, origin }: { build: CharacterBuild; onBuild: (change: (build: CharacterBuild) => CharacterBuild) => void; origin: 'background' | 'human' }) {
  const backgroundList = references.backgrounds[build.background?.background.id ?? '']?.originFeatSpellList;
  const list = origin === 'background' ? backgroundList : selected(build, 'species:human:magic-initiate:list')[0]?.slice('option:spell-list-'.length);
  const ability = origin === 'background' ? build.background?.originFeatSpellAbility : selected(build, 'species:human:magic-initiate:ability')[0]?.slice('option:ability-'.length);
  const spellIds = origin === 'background' ? build.background?.originFeatSpellIds ?? [] : [...selected(build, 'species:human:magic-initiate:cantrips'), ...selected(build, 'species:human:magic-initiate:spell')];
  const eligible = officialSpells.filter((spell) => references.spells?.[`spell:${spell.slug}`]?.classes.includes(list ?? '') && spell.level <= 1);
  function setSpells(next: ContentId[]) {
    onBuild((current) => origin === 'background' ? current.background ? { ...current, background: { ...current.background, originFeatSpellIds: next } } : current
      : setChoice(setChoice(current, 'species:human:magic-initiate:cantrips', next.slice(0, 2)), 'species:human:magic-initiate:spell', next.slice(2)));
  }
  return <fieldset className="builder-fieldset"><legend>Посвячений у магію · {origin === 'background' ? 'передісторія' : 'людина'}</legend>
    {origin === 'human' && <label className="builder-field">Список заклять<select value={list ? `option:spell-list-${list}` : ''} onChange={(event) => onBuild((current) => setChoice(current, 'species:human:magic-initiate:list', event.target.value ? [event.target.value as ContentId] : []))}><option value="">Обрати</option>{MAGIC_INITIATE_LISTS.map((entry) => <option key={entry} value={`option:spell-list-${entry}`} disabled={entry === backgroundList}>{({ cleric: 'Жрець', druid: 'Друїд', wizard: 'Чарівник' } as const)[entry]}</option>)}</select></label>}
    <label className="builder-field">Заклинальна характеристика<select value={ability ? origin === 'background' ? ability : `option:ability-${ability}` : ''} onChange={(event) => onBuild((current) => origin === 'background' ? current.background ? { ...current, background: { ...current.background, originFeatSpellAbility: event.target.value as AbilityId } } : current : setChoice(current, 'species:human:magic-initiate:ability', event.target.value ? [event.target.value as ContentId] : []))}><option value="">Обрати</option>{MAGIC_INITIATE_ABILITIES.map((entry) => <option key={entry} value={origin === 'background' ? entry : `option:ability-${entry}`}>{abilityLabels[entry]}</option>)}</select></label>
    {([0, 1] as const).map((index) => <label className="builder-field" key={index}>Замовляння {index + 1}<select value={spellIds[index] ?? ''} disabled={!list || index === 1 && !spellIds[0]} onChange={(event) => { const next = [...spellIds]; next[index] = event.target.value as ContentId; setSpells(event.target.value ? next : next.slice(0, index)); }}><option value="">Обрати</option>{eligible.filter((entry) => entry.level === 0).map((entry) => <option key={entry.slug} value={`spell:${entry.slug}`} disabled={spellIds.some((id, position) => position !== index && id === `spell:${entry.slug}`)}>{entry.nameUk}</option>)}</select></label>)}
    <label className="builder-field">Закляття 1 рівня<select value={spellIds[2] ?? ''} disabled={!list || !spellIds[0] || !spellIds[1]} onChange={(event) => setSpells(event.target.value ? [spellIds[0], spellIds[1], event.target.value as ContentId] : spellIds.slice(0, 2))}><option value="">Обрати</option>{eligible.filter((entry) => entry.level === 1).map((entry) => <option key={entry.slug} value={`spell:${entry.slug}`}>{entry.nameUk}</option>)}</select></label>
    <p className="builder-spell-hint">Обране закляття завжди підготовлене. Одне накладання без комірки відновлюється після тривалого відпочинку; за наявності комірок їх теж можна використати.</p>
  </fieldset>;
}

export function CharacterBuilderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fresh = searchParams.get('fresh') === '1';
  const [initial] = useState(() => {
    if (typeof window === 'undefined') return { draft: null, status: 'empty' as const, recoverySafe: true };
    const result = readBuilderDraft(window.localStorage, references);
    if (result.status !== 'invalid') return { ...result, recoverySafe: true };
    try {
      const original = window.localStorage.getItem(BUILDER_DRAFT_KEY);
      if (original) window.localStorage.setItem(window.localStorage.getItem(BUILDER_RECOVERY_KEY) ? `${BUILDER_RECOVERY_KEY}-${Date.now()}` : BUILDER_RECOVERY_KEY, original);
      return { ...result, recoverySafe: true };
    } catch { return { ...result, recoverySafe: false }; }
  });
  const [draft, setDraft] = useState<CharacterDraft>(() => fresh ? newBuilderDraft(crypto.randomUUID()) : initial.draft ?? newBuilderDraft(crypto.randomUUID()));
  const [saveStatus, setSaveStatus] = useState<'new' | 'restored' | 'invalid' | 'saving' | 'saved' | 'error'>(fresh ? 'new' : initial.status === 'restored' ? 'restored' : initial.status === 'invalid' ? 'invalid' : 'new');
  const [recoveryNotice] = useState(initial.status === 'invalid');
  const [attempted, setAttempted] = useState(false);
  const [completionError, setCompletionError] = useState('');
  const [existingCharacterId, setExistingCharacterId] = useState<string | null>(null);
  const [existingCopyId, setExistingCopyId] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const completionPending = useRef(false);
  const previewRef = useRef<HTMLDialogElement>(null);
  const stepsRef = useRef<HTMLElement>(null);
  const initialStepRef = useRef(draft.step);
  const pendingFocus = useRef<string | null>(null);
  const snapshot = useMemo(() => deriveLevelOneCharacter(draft.build, references, draft.runtime), [draft]);
  const issues = builderIssues(snapshot.validation.issues);
  const step = draft.step;
  const [magicTab, setMagicTab] = useState(false);
  function switchMagic(next: boolean) {
    if (magicTab === next) return;
    setMagicTab(next);
    pendingFocus.current = 'heading';
    setAttempted(false);
  }
  const [showOrigin, setShowOrigin] = useState(Boolean(draft.build.background));
  const originArt = builderArt(draft.build.levels[0]?.class.id.slice(6), draft.build.species?.id.slice(8));

  useEffect(() => {
    const nav = stepsRef.current;
    if (!nav) return;
    const syncActiveStep = () => {
      const active = nav.querySelector<HTMLElement>('[aria-current="step"]');
      if (!active) return;
      const navRect = nav.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const activeLeft = nav.scrollLeft + activeRect.left - navRect.left;
      const target = activeStepScrollLeft(nav.scrollLeft, nav.clientWidth, nav.scrollWidth, activeLeft, activeLeft + activeRect.width);
      if (Math.abs(target - nav.scrollLeft) < 1) return;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      nav.scrollTo({ left: target, behavior: reducedMotion || initialStepRef.current === step ? 'instant' : 'smooth' });
    };
    syncActiveStep();
    window.addEventListener('resize', syncActiveStep);
    return () => window.removeEventListener('resize', syncActiveStep);
  }, [step]);

  useEffect(() => { initialStepRef.current = -1; }, []);

  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const heading = document.getElementById('builder-step-title');
    const workspace = heading?.closest<HTMLElement>('.builder-workspace');
    if (!workspace || !heading) return;
    const group = workspace.querySelector<HTMLElement>('[data-choice="' + CSS.escape(target) + '"]');
    if (group instanceof HTMLDetailsElement) group.open = true;
    const control = group?.querySelector<HTMLElement>('select:enabled, input:enabled, button:enabled') ?? group?.querySelector('summary');
    const focus = control ?? heading;
    focus.focus({ preventScroll: true });
    const anchor = group ? focus : stepsRef.current ?? workspace;
    const top = anchor.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: Math.max(0, top - (group ? 128 : 80)), behavior: 'instant' });
  });

  useEffect(() => {
    if (!initial.recoverySafe) { setSaveStatus('error'); return; }
    const timer = window.setTimeout(() => {
      try { writeBuilderDraft(window.localStorage, draft); setSaveStatus('saved'); }
      catch { setSaveStatus('error'); }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft, initial.recoverySafe]);

  function updateBuild(change: (build: CharacterBuild) => CharacterBuild) {
    setDraft((current) => {
      const build = change(current.build);
      const classChanged = current.build.levels[0]?.class.id !== build.levels[0]?.class.id;
      const runtime = classChanged ? { ...current.runtime, preparedSpellIds: [], spentSpellSlots: {} } : current.runtime;
      return { ...current, build, runtime: reconcileRuntime(build, runtime, references), completedAt: undefined, updatedAt: new Date().toISOString() };
    });
    setSaveStatus('saving'); setAttempted(false);
  }
  useEffect(() => {
    if (step !== 6 || !snapshot.validation.valid) return;
    let active = true;
    createIndexedCharacterLibrary(window.indexedDB, window.localStorage, references).list().then((records) => {
      if (!active) return;
      setExistingCharacterId(records.find((record) => record.originDraftId === draft.build.id)?.id ?? null);
      setExistingCopyId(records.find((record) => record.originDraftId === `copy:${draft.build.id}`)?.id ?? null);
    }).catch((error) => { if (active) setCompletionError(error instanceof Error ? error.message : 'Не вдалося перевірити збережених персонажів.'); });
    return () => { active = false; };
  }, [step, draft.build.id, snapshot.validation.valid]);
  function changeStep(next: number, focusWorkspace = false) {
    if (focusWorkspace || next !== step) pendingFocus.current = 'heading';
    setDraft((current) => ({ ...current, step: next, updatedAt: new Date().toISOString() }));
    setAttempted(false);
  }
  function switchOrigin(background: boolean) {
    if (background === showOrigin) return;
    pendingFocus.current = 'heading';
    setShowOrigin(background);
    setAttempted(false);
  }
  function correct(issue: BuilderIssue) {
    if (issue.step === undefined) return;
    changeStep(issue.step, true);
    if (issue.step === 2) setShowOrigin(issue.target === 'background');
    if (issue.step === 5) setMagicTab(issue.target.startsWith('magic-'));
    pendingFocus.current = issue.target;
  }
  function nextStep() {
    if (step === 2 && !showOrigin && draft.build.species) {
      switchOrigin(true);
      return;
    }
    if (readyForStep(draft, step, references)) changeStep(Math.min(step + 1, 6), true);
    else setAttempted(true);
  }
  async function completeCharacter() {
    if (completionPending.current || !snapshot.validation.valid) return;
    completionPending.current = true;
    setCompleting(true);
    setCompletionError('');
    try {
      const outcome = await createIndexedCharacterLibrary(window.indexedDB, window.localStorage, references).createWithOutcome(draft.build, draft.runtime);
      if (!outcome.created) { setExistingCharacterId(outcome.record.id); return; }
      const completed = { ...draft, completedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      try { writeBuilderDraft(window.localStorage, completed); } catch { /* Character is already persisted; its record remains authoritative. */ }
      navigate(`/characters/${outcome.record.id}`);
    } catch (cause) {
      setCompletionError(cause instanceof Error ? cause.message : 'Не вдалося зберегти персонажа.');
    } finally {
      completionPending.current = false;
      setCompleting(false);
    }
  }
  async function createIndependentCopy() {
    if (completionPending.current || !snapshot.validation.valid || !existingCharacterId) return;
    completionPending.current = true;
    setCompleting(true);
    setCompletionError('');
    try {
      const outcome = await createIndexedCharacterLibrary(window.indexedDB, window.localStorage, references).createIndependentCopy(draft.build, draft.runtime);
      setExistingCopyId(outcome.record.id);
      navigate(`/characters/${outcome.record.id}`);
    } catch (cause) {
      setCompletionError(cause instanceof Error ? cause.message : 'Не вдалося створити незалежну копію.');
    } finally {
      completionPending.current = false;
      setCompleting(false);
    }
  }
  function changeSingle(requirementId: string, id: ContentId | '') { updateBuild((build) => setChoice(build, requirementId, id ? [id] : [])); }
  function toggleChoice(requirementId: string, id: ContentId, maximum: number) {
    updateBuild((build) => {
      const current = selected(build, requirementId);
      return setChoice(build, requirementId, current.includes(id) ? current.filter((item) => item !== id) : current.length < maximum ? [...current, id] : current);
    });
  }
  function updatePrepared(ids: ContentId[]) {
    setDraft((current) => ({ ...current, runtime: { ...current.runtime, preparedSpellIds: ids }, completedAt: undefined, updatedAt: new Date().toISOString() }));
    setSaveStatus('saving'); setAttempted(false);
  }

  const currentClass = references.classes[draft.build.levels[0]?.class.id ?? ''] ?? defaultFighter;
  const casterClass = ['class:wizard', 'class:cleric', 'class:bard', 'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'].includes(currentClass.id);
  const currentBackground = references.backgrounds[draft.build.background?.background.id ?? ''] ?? defaultSoldier;
  const currentSpecies = references.species[draft.build.species?.id ?? ''] ?? defaultHuman;
  const monkTool = selected(draft.build, 'class:monk:tool')[0];
  const fighter = currentClass.id === 'class:monk' && references.items?.[monkTool]?.toolType === 'ремісничі'
    ? { ...currentClass, equipmentPackages: currentClass.equipmentPackages?.map((pack) => pack.id === 'class:monk:a'
      ? { ...pack, items: [...pack.items, { id: monkTool, quantity: 1 }], unlisted: [] } : pack) }
    : currentClass;
  const soldier = currentBackground;
  const human = currentSpecies;
  const size = selected(draft.build, 'species:human:size')[0];
  const expertise = selected(draft.build, 'class:rogue:expertise');
  const classSkills = selected(draft.build, `${currentClass.id}:skills`);
  const humanSkill = selected(draft.build, 'species:human:skill')[0];
  const feat = selected(draft.build, 'species:human:feat')[0];
  const style = selected(draft.build, 'class:fighter:fighting-style')[0];
  const mastery = selected(draft.build, `${currentClass.id}:weapon-mastery`);
  const availableWeapons = officialItems.filter((item) => { const weapon = references.items?.[`item:${item.slug}`]; return weapon?.weaponCategory && (currentClass.weaponTrainingIds?.includes(weapon.weaponCategory) || weapon.weaponCategory === 'martial' && (currentClass.weaponTrainingIds?.includes('martial-finesse-or-light') && (weapon.finesse || weapon.light) || currentClass.weaponTrainingIds?.includes('martial-light') && weapon.light)) && (currentClass.id !== 'class:barbarian' || weapon.weaponMode === 'melee'); });
  const inventory = snapshot.initialInventory?.status === 'resolved' ? snapshot.initialInventory.value.items : [];
  const wearable = inventory.filter(entry => entry.item && (references.items?.[entry.item.id]?.armorCategory || references.items?.[entry.item.id]?.weaponCategory));
  const hasMagic = casterClass || soldier.originFeatId === 'feat:magic-initiate' || (human.id === 'species:human' && feat === 'feat:magic-initiate');
  const showMagic = hasMagic && magicTab;
  const stepIssues = issues.filter(issue => issue.step === step);
  const firstIssue = stepIssues[0] ?? issues.find(issue => issue.step !== undefined && issue.step < step);
  const toMagic = step === 5 && hasMagic && !magicTab;
  const className = officialClasses.find((entry) => `class:${entry.slug}` === draft.build.levels[0]?.class.id)?.nameUk ?? 'Клас не обрано';
  const speciesName = officialRaces.find((entry) => `species:${entry.slug}` === draft.build.species?.id)?.nameUk ?? 'Вид не обрано';
  const backgroundName = references.backgrounds[draft.build.background?.background.id ?? '']?.nameUk ?? 'Передісторію не обрано';
  const saveLabels = { new: 'Нова чернетка', restored: 'Чернетку відновлено', invalid: 'Збереження пошкоджене або застаріле; створено нову чернетку', saving: 'Зберігаємо…', saved: 'Чернетку збережено на цьому пристрої', error: 'Не вдалося зберегти чернетку' };

  return <div className="builder-page">
    <header className="builder-page-head">
      <h1>Конструктор персонажа</h1>
      <span className="builder-save" role="status" aria-live="polite">{saveLabels[saveStatus]}</span>
      <Link to={appRoutes.characters}>Мої персонажі</Link>
    </header>
    {recoveryNotice && <p className="builder-note" role="alert">Попередню локальну чернетку не вдалося відновити. {initial.recoverySafe ? 'Її дані збережено окремо для відновлення; відкрито нову чернетку.' : 'Дані не перезаписано, але браузер не дозволив створити резервну копію; автозбереження вимкнено.'}</p>}
    <div className="builder-layout builder-origin-layout">
      <div className="builder-toolbar">
      <nav ref={stepsRef} className="builder-steps" aria-label="Кроки створення персонажа"><ol>{BUILDER_STEPS.map((title, index) => <li key={title}><button type="button" className={step === index ? 'is-active' : ''} aria-current={step === index ? 'step' : undefined} onClick={() => changeStep(index)}><span>{String(index + 1).padStart(2, '0')}</span>{title}<small aria-hidden="true">{index < step && readyForStep(draft, index, references) ? '✓' : ''}</small></button></li>)}</ol></nav>
        {step !== 6 && <button type="button" className="builder-preview-open" aria-haspopup="dialog"
          aria-label="Перегляд персонажа" title="Перегляд персонажа" onClick={() => previewRef.current?.showModal()}>
          <SkillIcon id="skill:insight"/><span>Перегляд</span>
        </button>}
      </div>
      <section className={step === 6 ? "builder-workspace origin-stage passport-stage" : "builder-workspace"} aria-labelledby="builder-step-title">
        {step === 0 && <div className="origin-stage identity-stage">
          <div className="origin-art" aria-hidden="true">
            <img src={originArt.scene} alt=""/>
            {draft.build.species && <img src={originArt.portrait} alt=""/>}
          </div>
          <StepHeader number={1} title="Основне" description="Стартовий рівень 1 · SRD 5.2.1"/>
          <div className="identity-fields">
            <label className="builder-field" data-choice="name">Ім’я персонажа<input value={draft.build.name} onChange={(event) => updateBuild((build) => ({ ...build, name: event.target.value }))} maxLength={80} autoComplete="off" required aria-invalid={attempted && !draft.build.name.trim()}/></label><label className="builder-field">Ім’я гравця (необов’язково)<input value={draft.build.playerName ?? ''} onChange={(event) => updateBuild((build) => ({ ...build, playerName: event.target.value }))} maxLength={80}/></label>
            <details>
              <summary>Доступні варіанти</summary>
              <p>12 класів і 9 видів SRD. Аасімар, окремі інвокації Чорнокнижника, вищі стартові рівні й мультиклас поки недоступні.</p>
            </details>
          </div>
        </div>}
        {step === 1 && <><StepHeader number={2} title="Клас" description="Оберіть клас. Підклас на першому рівні ще не потрібен."/><BuilderCarousel entries={officialClasses} kind="class" supported={entry => ['fighter', 'barbarian', 'rogue', 'monk', 'wizard', 'cleric', 'bard', 'druid', 'sorcerer', 'paladin', 'ranger', 'warlock'].includes(entry.slug)} classSlug={draft.build.levels[0]?.class.id.slice(6)} species={draft.build.species?.id.slice(8)} onChoose={slug => updateBuild(build => setMartialClass(build, `class:${slug}`))}/></>}
        {step === 2 && <>
          <div className="origin-switch">
            <button type="button" aria-pressed={!showOrigin} onClick={() => switchOrigin(false)}>Вид{draft.build.species && `: ${speciesName}`}</button>
            <button type="button" aria-pressed={showOrigin} onClick={() => switchOrigin(true)}>Передісторія</button>
          </div>
          {!showOrigin ? <>
            <StepHeader number={3} title="Вид" description="Оберіть вид персонажа."/>
            <BuilderCarousel entries={officialRaces} kind="species" classSlug={draft.build.levels[0]?.class.id.slice(6)} species={draft.build.species?.id.slice(8)} supported={({ slug }) => Boolean(references.species[`species:${slug}`])} onChoose={slug => updateBuild(build => setMartialSpecies(build, `species:${slug}`))}/>
          </> : <div className="origin-stage">
            <div className="origin-art" aria-hidden="true">
              <img src={originArt.scene} alt=""/>
              {draft.build.species && <img src={originArt.portrait} alt=""/>}
            </div>
            <StepHeader number={3} title="Передісторія" description={`Оберіть минуле персонажа до початку пригод.`}/>
            <BackgroundPicker selectedId={draft.build.background?.background.id}
            onSelect={id => updateBuild(build => setMartialBackground(build, references, id))}/>
          </div>}
        </>}
          {step === 2 && fighter.id === 'class:rogue' && soldier.id === 'background:criminal' && <p className="builder-note">Пройдисвіт і Злочинець обидва дають володіння злодійськими інструментами. Бонус володіння застосовується один раз; додаткове володіння не надається.</p>}
        {step === 3 && <div className="origin-stage ability-stage">
          <div className="origin-art" aria-hidden="true">
            <img src={originArt.scene} alt=""/>
            {draft.build.species && <img src={originArt.portrait} alt=""/>}
          </div>
          <StepHeader number={4} title="Характеристики" description="Виберіть число, а потім характеристику."/>
          <BuilderAbilities build={draft.build} snapshot={snapshot} labels={abilityLabels} update={updateBuild}
            background={references.backgrounds[draft.build.background?.background.id ?? '']}/>
        </div>}
        {step === 4 && <>
          <div className="origin-stage ability-stage skill-stage">
            <div className="origin-art" aria-hidden="true">
              <img src={originArt.scene} alt=""/>
              {draft.build.species && <img src={originArt.portrait} alt=""/>}
            </div>
            <StepHeader number={5} title="Володіння та особливості" description={[speciesName, className, backgroundName].join(' · ')}/>
            <div className="skill-ledger">
              {draft.build.background && <div className="skill-grants">Від передісторії:
                {soldier.skillIds.map(id => <span key={id}><SkillIcon id={id}/>{label(id)}
                  {snapshot.skills.status === 'resolved' && signed(snapshot.skills.value[id])}</span>)}
              </div>}
              <SkillGroup id="skills" title="Навички класу" count={classSkills.length} limit={fighter.skillChoiceCount}>
                {snapshot.skills.status !== 'resolved' && <p>{snapshot.abilityModifiers.status === 'resolved'
                  ? 'Поки вибір не завершено, показано базові модифікатори характеристик.'
                  : 'Щоб побачити модифікатори, розподіліть характеристики.'}</p>}
                {fighter.skillIds.filter(id => !soldier.skillIds.includes(id) || classSkills.includes(id)).map(id => {
                  const ability = SKILL_ABILITY[id];
                  const modifier = snapshot.skills.status === 'resolved' ? snapshot.skills.value[id]
                    : snapshot.abilityModifiers.status === 'resolved' ? snapshot.abilityModifiers.value[ability] : undefined;
                  return <label key={id}>
                    <SkillIcon id={id}/>
                    <span>{label(id)}</span>
                    <small>{abilityLabels[ability]}</small>
                    <b>{modifier === undefined ? '—' : signed(modifier)}</b>
                    <input aria-label={label(id)} type="checkbox" checked={classSkills.includes(id)} disabled={!classSkills.includes(id) && (classSkills.length >= fighter.skillChoiceCount || soldier.skillIds.includes(id) || humanSkill === id || selected(draft.build, 'species:elf:keen-senses')[0] === id)} onChange={() => toggleChoice(`${fighter.id}:skills`, id, fighter.skillChoiceCount)}/>
                  </label>;
                })}
              </SkillGroup>
            {human.id === 'species:human' && <>
              <SkillGroup id="size" title="Розмір" choice={size ? size === 'size:small' ? 'Малий' : 'Середній' : undefined}>
              <label className="builder-field">Розмір<select value={selected(draft.build, 'species:human:size')[0] ?? ''} onChange={(event) => changeSingle('species:human:size', event.target.value as ContentId)}><option value="">Обрати</option><option value="size:small">Малий</option><option value="size:medium">Середній</option></select></label>
            </SkillGroup>
              <SkillGroup id="skill" title="Навичка людини" choice={humanSkill && label(humanSkill)}>
              <label className="builder-field">Навичка людини<select value={humanSkill ?? ''} onChange={(event) => changeSingle('species:human:skill', event.target.value as ContentId)}><option value="">Обрати</option>{human.choiceRequirements?.find((entry) => entry.id === 'species:human:skill')?.allowedIds.map((id) => <option key={id} value={id} disabled={soldier.skillIds.includes(id) || classSkills.includes(id)}>{label(id)}</option>)}</select></label>
            </SkillGroup>
              <SkillGroup id="feat" title="Додаткова риса людини" choice={feat && featNames.get(feat)}>
              <label className="builder-field">Додаткова риса людини<select value={feat ?? ''} onChange={(event) => changeSingle('species:human:feat', event.target.value as ContentId)}><option value="">Обрати</option>{['feat:alert', 'feat:magic-initiate', 'feat:savage-attacker', 'feat:skilled'].map((id) => <option key={id} value={id} disabled={id === soldier.originFeatId && !references.feats?.[id]?.repeatable}>{featNames.get(id)}</option>)}</select></label>
            </SkillGroup>
            </>}
            {human.id !== 'species:human' && human.choiceRequirements?.map(requirement => {
              const key = requirement.id.split(':').at(-1) ?? requirement.id;
              const title = speciesRequirementNames[key] ?? 'Вибір виду';
              const current = selected(draft.build, requirement.id)[0];
              const optionName = (id: ContentId) => id.startsWith('size:') ? id === 'size:small' ? 'Малий' : 'Середній' : id.startsWith('option:spell-') ? abilityLabels[id.slice('option:spell-'.length) as AbilityId] : speciesOptions[id] ?? label(id);
              return <SkillGroup key={requirement.id} id={key} title={title} choice={current && optionName(current)}>
                <label className="builder-field">{title}<select value={selected(draft.build, requirement.id)[0] ?? ''} onChange={(event) => changeSingle(requirement.id, event.target.value as ContentId)}><option value="">Обрати</option>{requirement.allowedIds.map((id) => <option key={id} value={id} disabled={requirement.id === 'species:elf:keen-senses' && [...soldier.skillIds, ...classSkills].includes(id)}>{optionName(id)}</option>)}</select></label>
              </SkillGroup>;
            })}
          {human.id === 'species:human' && feat === 'feat:skilled' && <SkillGroup id="skilled" title="Умілий" count={selected(draft.build, 'species:human:skilled').length} limit={3}>
            <div className="builder-check-grid">{[...human.choiceRequirements?.find((entry) => entry.id === 'species:human:skill')?.allowedIds ?? [], ...skilledToolIds(references)].map((id) => { const chosen = selected(draft.build, 'species:human:skilled'); return <label key={id}><input type="checkbox" checked={chosen.includes(id)} disabled={!chosen.includes(id) && chosen.length >= 3} onChange={() => toggleChoice('species:human:skilled', id, 3)}/>{id.startsWith('tool:') ? toolLabel(id) : label(id)}</label>; })}</div>
          </SkillGroup>}
            {fighter.id === 'class:fighter' && <SkillGroup id="fighting-style" title="Бойовий стиль" choice={style && label(style)}>
              <label className="builder-field">Бойовий стиль<select value={style ?? ''} onChange={(event) => changeSingle('class:fighter:fighting-style', event.target.value as ContentId)}><option value="">Обрати</option>{Object.values(references.feats ?? {}).filter((entry) => entry.category === 'fightingStyle').map((entry) => <option key={entry.id} value={entry.id} disabled={!['feat:defense', 'feat:archery', 'feat:great-weapon-fighting', 'feat:two-weapon-fighting'].includes(entry.id)}>{label(entry.id)}{['feat:defense', 'feat:archery', 'feat:great-weapon-fighting', 'feat:two-weapon-fighting'].includes(entry.id) ? '' : ' · ще не підтримується'}</option>)}</select></label>
            </SkillGroup>}
            {fighter.id === 'class:cleric' && <SkillGroup id="divine-order" title="Божественний порядок" choice={orderNames[selected(draft.build, 'class:cleric:divine-order')[0]]}>
              <label className="builder-field">Божественний порядок<select value={selected(draft.build, 'class:cleric:divine-order')[0] ?? ''} onChange={(event) => changeSingle('class:cleric:divine-order', event.target.value as ContentId)}><option value="">Обрати</option><option value="option:cleric-protector">Захисник · важкі обладунки й військова зброя</option><option value="option:cleric-thaumaturge">Чудотворець · додаткове замовляння й бонус до Арканознавства/Релігії</option></select></label>
            </SkillGroup>}
            {fighter.id === 'class:druid' && <SkillGroup id="primal-order" title="Первісний порядок" choice={orderNames[selected(draft.build, 'class:druid:primal-order')[0]]}>
              <label className="builder-field">Первісний порядок<select value={selected(draft.build, 'class:druid:primal-order')[0] ?? ''} onChange={(event) => changeSingle('class:druid:primal-order', event.target.value as ContentId)}><option value="">Обрати</option><option value="option:druid-magician">Маг · додаткове замовляння й бонус до Арканознавства/Природи</option><option value="option:druid-warden">Страж · середні обладунки й військова зброя</option></select></label>
            </SkillGroup>}
            {fighter.id === 'class:warlock' && <SkillGroup id="invocation" title="Потойбічна інвокація" choice={WARLOCK_LEVEL_ONE_INVOCATIONS.find(option => option.id === selected(draft.build, 'class:warlock:invocation')[0])?.nameUk}>
              <label className="builder-field">Потойбічна інвокація<select value={selected(draft.build, 'class:warlock:invocation')[0] ?? ''} onChange={(event) => changeSingle('class:warlock:invocation', event.target.value as ContentId)}><option value="">Обрати</option>{WARLOCK_LEVEL_ONE_INVOCATIONS.map((option) => <option key={option.id} value={option.id}>{option.nameUk}</option>)}</select>{WARLOCK_LEVEL_ONE_INVOCATIONS.find((option) => option.id === selected(draft.build, 'class:warlock:invocation')[0])?.summary}</label>
            </SkillGroup>}
            {fighter.id === 'class:monk' && <SkillGroup id="tool" title="Інструмент монаха" choice={monkTool && label(monkTool)}>
              <label className="builder-field">Інструмент монаха<select value={selected(draft.build, 'class:monk:tool')[0] ?? ''} onChange={(event) => changeSingle('class:monk:tool', event.target.value as ContentId)}><option value="">Обрати</option>{officialItems.filter((entry) => entry.toolType === 'ремісничі' && references.items?.[`item:${entry.slug}`]).map((entry) => <option key={entry.slug} value={`item:${entry.slug}`}>{entry.nameUk}</option>)}</select></label>
            </SkillGroup>}
          {fighter.id === 'class:bard' && <SkillGroup id="instruments" title="Музичні інструменти" count={selected(draft.build, 'class:bard:instruments').length} limit={3}>
            <div className="builder-check-grid">{MUSICAL_INSTRUMENT_VARIANTS.map((variant) => { const id: ContentId = `option:instrument-${variant}`; const current = selected(draft.build, 'class:bard:instruments'); return <label key={variant}><input type="checkbox" checked={current.includes(id)} disabled={!current.includes(id) && current.length >= 3} onChange={() => updateBuild((build) => { const next = selected(build, 'class:bard:instruments'); const instruments = next.includes(id) ? next.filter((entry) => entry !== id) : [...next, id]; const previousStarting = selected(build, 'class:bard:starting-instrument')[0]; return setChoice(setChoice(build, 'class:bard:instruments', instruments), 'class:bard:starting-instrument', previousStarting && instruments.includes(previousStarting) ? [previousStarting] : []); })}/>{instrumentNames[variant]}</label>; })}</div>
          </SkillGroup>}
              {fighter.id === 'class:rogue' && <SkillGroup id="expertise" title="Експертиза" count={expertise.length} limit={2}>
                <p>Оберіть дві навички з наявних володінь.</p>
                {[...new Set([...soldier.skillIds, ...classSkills, ...(humanSkill ? [humanSkill] : [])])].map(id =>
                  <label key={id}>
                    <SkillIcon id={id}/><span>{label(id)}</span>
                    <small>{soldier.skillIds.includes(id) ? 'Передісторія' : classSkills.includes(id) ? 'Клас' : 'Вид'}</small>
                    <input type="checkbox" aria-label={label(id)} checked={expertise.includes(id)}
                      disabled={!expertise.includes(id) && expertise.length >= 2}
                      onChange={() => toggleChoice('class:rogue:expertise', id, 2)}/>
                  </label>)}
              </SkillGroup>}
              {Boolean(fighter.weaponMasteryCount) && <WeaponGroup weapons={availableWeapons} chosen={mastery}
                limit={fighter.weaponMasteryCount!} toggle={id => toggleChoice(`${fighter.id}:weapon-mastery`, id, fighter.weaponMasteryCount!)}/>}
            {soldier.toolKindRequired && <SkillGroup id="gaming" title="Ігровий набір" choice={gameNames[draft.build.background?.toolKind ?? '']}>
              <label className="builder-field">Ігровий набір<select value={draft.build.background?.toolKind ?? ''} onChange={(event) => updateBuild((build) => build.background ? { ...build, background: { ...build.background, toolKind: event.target.value } } : build)}><option value="">Обрати</option>{references.items?.['item:gaming-set']?.toolVariants?.map((variant) => <option key={variant} value={variant}>{gameNames[variant] ?? variant}</option>)}</select></label>
            </SkillGroup>}
          <SkillGroup id="languages" title="Мови походження" count={selected(draft.build, 'origin:languages').length} limit={2}>
            <div className="builder-check-grid">{STANDARD_LANGUAGES.map((entry) => { const selectedLanguages = selected(draft.build, 'origin:languages'); return <label key={entry.id}><input type="checkbox" checked={selectedLanguages.includes(entry.id)} disabled={!selectedLanguages.includes(entry.id) && (selectedLanguages.length >= 2 || selected(draft.build, 'class:rogue:language')[0] === entry.id)} onChange={() => toggleChoice('origin:languages', entry.id, 2)}/>{entry.nameUk}</label>; })}</div>
          </SkillGroup>
            {fighter.id === 'class:rogue' && <SkillGroup id="language" title="Додаткова мова" choice={[...STANDARD_LANGUAGES, ...RARE_LANGUAGES].find(entry => entry.id === selected(draft.build, 'class:rogue:language')[0])?.nameUk}>
              <label className="builder-field">Додаткова мова<select value={selected(draft.build, 'class:rogue:language')[0] ?? ''} onChange={(event) => changeSingle('class:rogue:language', event.target.value as ContentId)}><option value="">Обрати</option>{[...STANDARD_LANGUAGES, ...RARE_LANGUAGES].map((entry) => <option key={entry.id} value={entry.id} disabled={selected(draft.build, 'origin:languages').includes(entry.id)}>{entry.nameUk}</option>)}</select></label>
            </SkillGroup>}
              <SkillGroup id="features" title="Особливості класу та виду">
          <div className="builder-feature-list">{officialClasses.find((entry) => `class:${entry.slug}` === fighter.id)?.features?.filter((feature) => feature.level === 1).map((feature) => <details key={feature.id}><summary>{feature.nameUk}</summary><p>{feature.sourceText}</p></details>)}</div>
          <div className="builder-note">Надано: {featNames.get(soldier.originFeatId)}.</div>
          <div className="builder-feature-list">{[soldier.originFeatId, ...(human.id === 'species:human' && feat ? [feat] : []), ...(fighter.id === 'class:fighter' && style ? [style] : [])].map((id, index) => { const entry = officialFeats.find((candidate) => `feat:${candidate.slug}` === id); return entry ? <details key={`${id}-${index}`}><summary>{entry.nameUk}</summary><p>{entry.summary}</p>{entry.effects.map((effect) => <p key={effect.title}><strong>{effect.title}.</strong> {effect.text}</p>)}</details> : null; })}</div>
          <div className="builder-feature-list">{officialRaces.find((entry) => `species:${entry.slug}` === human.id)?.traits.filter((trait) => typeof trait.scanLine?.level !== 'number' || trait.scanLine.level <= 1).map((trait) => <details key={trait.id}><summary>{trait.nameUk}</summary><p>{trait.sourceText}</p></details>)}</div>
          <div className="builder-feature-list">{officialRaces.find((entry) => `species:${entry.slug}` === human.id)?.variants.flatMap((variant) => variant.traits).filter((trait) => snapshot.speciesTraits?.status === 'resolved' && snapshot.speciesTraits.value.some((ref) => ref.id === `feature:${trait.id}`)).map((trait) => <details key={trait.id}><summary>{trait.nameUk}</summary><p>{trait.sourceText}</p></details>)}</div>
              </SkillGroup>
            </div>
          </div>
        </>}
        {step === 5 && <div className="origin-stage ability-stage loadout-stage">
          <div className="origin-art" aria-hidden="true">
            <img src={originArt.scene} alt=""/>
            {draft.build.species && <img src={originArt.portrait} alt=""/>}
          </div>
          <StepHeader number={6} title={hasMagic ? 'Спорядження та закляття' : 'Спорядження'} description={[speciesName, className, backgroundName].join(' · ')}/>
          <div className="loadout">
            {hasMagic && <div className="origin-switch">
              <button type="button" aria-pressed={!magicTab} onClick={() => switchMagic(false)}>Спорядження</button>
              <button type="button" aria-pressed={magicTab} onClick={() => switchMagic(true)}>Закляття</button>
            </div>}
            <div hidden={showMagic}>

          <fieldset className="builder-fieldset" data-choice="class-pack"><legend>Від класу · {className}</legend><div className="builder-package-list">{fighter.equipmentPackages?.map((pack) => <div key={pack.id}><label><PackIcon coins={!pack.items.length}/><input type="radio" name="class-pack" checked={draft.build.startingEquipmentChoiceIds[0] === pack.id} onChange={() => updateBuild((build) => ({ ...build, startingEquipmentChoiceIds: [pack.id] }))}/><span><strong>{pack.items.length ? 'Набір ' + pack.id.split(':').at(-1)?.toUpperCase() : pack.gp + ' зм'}</strong>{pack.items.length > 0 && <small title={pack.items.map(item => describeItem(item.id)).filter(Boolean).join('\n')}>{packageLabel(pack.items, pack.gp)}{pack.id === 'class:wizard:a' ? ' · Книга заклять від класового уміння' : pack.unlisted?.length ? ' · Потрібен точний вибір інструмента; цей пакет поки недоступний' : ''}</small>}</span></label><PackDescriptions items={pack.items}/></div>)}</div></fieldset>
          {fighter.id === 'class:bard' && draft.build.startingEquipmentChoiceIds[0] === 'class:bard:a' && <label className="builder-field" data-choice="instrument">Стартовий музичний інструмент<select value={selected(draft.build, 'class:bard:starting-instrument')[0] ?? ''} onChange={(event) => changeSingle('class:bard:starting-instrument', event.target.value as ContentId)}><option value="">Обрати</option>{selected(draft.build, 'class:bard:instruments').map((id) => <option key={id} value={id}>{instrumentNames[id.slice('option:instrument-'.length)]}</option>)}</select></label>}
          <fieldset className="builder-fieldset" data-choice="background-pack"><legend>Від передісторії · {backgroundName}</legend><div className="builder-package-list">{soldier.equipmentPackages?.map((pack) => <div key={pack.id}><label><PackIcon coins={!pack.items.length}/><input type="radio" name="background-pack" checked={draft.build.background?.equipmentChoiceId === pack.id} onChange={() => updateBuild((build) => build.background ? { ...build, background: { ...build.background, equipmentChoiceId: pack.id } } : build)}/><span><strong>{pack.items.length ? 'Набір ' + pack.id.split(':').at(-1)?.toUpperCase() : pack.gp + ' зм'}</strong>{pack.items.length > 0 && <small title={pack.items.map(item => describeItem(item.id)).filter(Boolean).join('\n')}>{packageLabel(pack.items, pack.gp)}</small>}</span></label><PackDescriptions items={pack.items}/></div>)}</div></fieldset>
          {wearable.length > 0 && <details className="loadout-group"><summary>Екіпірування</summary><div className="builder-check-grid">{wearable.map((entry) => <label key={entry.id}><input type="checkbox" checked={Boolean(draft.runtime.inventory.find((item) => item.id === entry.id)?.equipped)} onChange={() => setDraft((current) => ({ ...current, completedAt: undefined, runtime: { ...current.runtime, inventory: current.runtime.inventory.map((item) => item.id === entry.id ? { ...item, equipped: !item.equipped } : item) }, updatedAt: new Date().toISOString() }))}/>{entry.item ? label(entry.item.id) : ''}</label>)}</div></details>}
            </div>
            {hasMagic && <div hidden={!showMagic}>
          {casterClass && <SpellChoices classId={fighter.id} build={draft.build} draft={draft} snapshot={snapshot} onBuild={updateBuild} onPrepared={updatePrepared}/>}
          {soldier.originFeatId === 'feat:magic-initiate' && <details className="loadout-group" data-choice="magic-background"><summary>Закляття передісторії</summary><OriginFeatSpellChoices build={draft.build} onBuild={updateBuild} origin="background"/></details>}
          {human.id === 'species:human' && feat === 'feat:magic-initiate' && <details className="loadout-group" data-choice="magic-human"><summary>Закляття від риси людини</summary><OriginFeatSpellChoices build={draft.build} onBuild={updateBuild} origin="human"/></details>}
            </div>}
          </div>
        </div>}
        {step === 6 && <>
          <div className="origin-art" aria-hidden="true">
            <img src={originArt.scene} alt=""/>
            {draft.build.species && <img src={originArt.portrait} alt=""/>}
          </div>
          <div className="builder-passport">
            <header>
              <span className="builder-eyebrow">Крок 7 із 7 · Підсумок</span>
              <h2 id="builder-step-title" tabIndex={-1}>{draft.build.name || 'Без імені'}</h2>
              <p>{speciesName} · {className}{draft.build.levels.length > 0 && ' 1 рівня'} · {backgroundName}</p>
            </header>
            <dl className="passport-scores">
              {ABILITIES.map(id => <div key={id}><dt>{abilityLabels[id]}</dt>
                <dd>{snapshot.abilities.status === 'resolved' ? snapshot.abilities.value[id] : '—'}</dd></div>)}
            </dl>
            <div className="passport-columns">
              <section>
                <h3>Бойові показники</h3>
                <dl>
                  <Metric icon="heart" title="Хіти" amount={value(snapshot.hpMaximum)}/>
                  <Metric icon="shield" title="КЗ" amount={value(snapshot.armorClass)}/>
                  <Metric icon="swords" title="Ініціатива" amount={snapshot.initiative?.status === 'resolved' ? signed(snapshot.initiative.value) : '—'}/>
                  <Metric icon="wing" title="Швидкість" amount={value(snapshot.speedFeet, ' фт')}/>
                </dl>
              </section>
              <SpellcastingSummary snapshot={snapshot} passport/>
            </div>
            <div className="passport-facts">
              <OriginFeatSummary snapshot={snapshot}/><SpeciesSummary snapshot={snapshot} showResources={false}/>{snapshot.grantedFeats?.status === 'resolved' && <p>Риси: {snapshot.grantedFeats.value.map((entry) => label(entry.id)).join(', ')}</p>}{snapshot.languages?.status === 'resolved' && <p>Мови: {snapshot.languages.value.map((id) => id === 'option:language-common' ? 'Спільна' : id === 'option:language-thieves-cant' ? 'Злодійський жаргон' : [...STANDARD_LANGUAGES, ...RARE_LANGUAGES].find((entry) => entry.id === id)?.nameUk ?? id).join(', ')}</p>}{snapshot.featureResources?.status === 'resolved' && snapshot.featureResources.value.length > 0 && <p>Ресурси: {snapshot.featureResources.value.map((entry) => `${resourceNames[entry.id] ?? entry.id}: ${entry.maximum}`).join(', ')}</p>}{snapshot.weaponAttacks?.status === 'resolved' && snapshot.weaponAttacks.value.length > 0 && <p>Атаки: {snapshot.weaponAttacks.value.map((entry) => `${label(entry.itemId)} +${entry.attackModifier}${entry.conditionalExtraDamage ? ` (${entry.conditionalExtraDamage})` : ''}${entry.conditionalDamageRule ? ` (${entry.conditionalDamageRule})` : ''}`).join(', ')}</p>}{snapshot.invocationSpells?.status === 'resolved' && snapshot.invocationSpells.value.length > 0 && <p>Інвокація: {snapshot.invocationSpells.value.map((grant) => officialSpells.find((spell) => `spell:${spell.slug}` === grant.spell.id)?.nameUk ?? grant.spell.id).join(', ')} · без комірки.</p>}
            </div>
          </div>
          {snapshot.validation.valid ? <div className="builder-success" role="status">{draft.completedAt ? 'Персонажа створено й збережено локально. Його лист доступний у бібліотеці персонажів.' : 'Правила перевірено. Створіть персонажа, щоб зафіксувати завершену чернетку.'}</div> : <div className="builder-issues" role="status"><h3>Потрібно завершити</h3><ul>{issues.map(entry => <li key={entry.target + entry.message}>
            {entry.message} {entry.step !== undefined && <button className="builder-fix" type="button" onClick={() => correct(entry)}>Виправити · крок {entry.step + 1}</button>}
          </li>)}</ul></div>}
        </>}
        {attempted && !readyForStep(draft, step, references) && <p className="builder-error" role="alert">{firstIssue?.message ?? 'Перевірте обов’язкові вибори цього кроку.'}
          {firstIssue?.step !== undefined && <button type="button" className="builder-fix" onClick={() => correct(firstIssue)}>Виправити · крок {firstIssue.step + 1}</button>}</p>}
        {step === 6 && existingCharacterId && <div className="builder-note" role="alert">З цієї чернетки вже створено персонажа. Відкрийте його або створіть незалежну копію з поточними рішеннями. Початковий персонаж не зміниться.</div>}
        {step === 6 && existingCopyId && <p className="builder-note" role="status">Незалежну копію вже створено. Повторне натискання не створить дубліката.</p>}
        {completionError && <p className="builder-error" role="alert">{completionError}</p>}
        <div className="builder-actions"><button type="button" onClick={() => step === 5 && showMagic ? switchMagic(false) : step === 2 && showOrigin ? switchOrigin(false) : changeStep(Math.max(step - 1, 0), true)} disabled={step === 0}>Назад</button>{step < 6 ? <button type="button" className="builder-primary" onClick={toMagic ? () => switchMagic(true) : nextStep}>{toMagic ? 'До заклять' : 'Продовжити'}</button> : existingCharacterId ? <div className="builder-completion-options"><button type="button" onClick={() => navigate(`/characters/${existingCharacterId}`)} disabled={completing}>Відкрити персонажа</button>{existingCopyId ? <button type="button" className="builder-primary" onClick={() => navigate(`/characters/${existingCopyId}`)} disabled={completing}>Відкрити копію</button> : <button type="button" className="builder-primary" onClick={createIndependentCopy} disabled={completing || !snapshot.validation.valid}>Створити нового на основі чернетки</button>}</div> : <button type="button" className="builder-primary" disabled={completing || !snapshot.validation.valid} onClick={completeCharacter}>Створити персонажа</button>}</div>
      </section>
      {step !== 6 && <dialog ref={previewRef} className="builder-preview" aria-labelledby="preview-title">
        <div className="builder-preview-bar">
          <span id="preview-title" className="builder-eyebrow">Живий перегляд</span>
          <button type="button" aria-label="Закрити перегляд" onClick={() => previewRef.current?.close()}>×</button>
        </div>
        <h2>{draft.build.name || 'Новий персонаж'}</h2><p>{className}{draft.build.levels.length ? ' 1' : ''} · {speciesName} · {backgroundName}</p><div className="builder-preview-stats"><div><small>КЗ</small><strong>{value(snapshot.armorClass)}</strong></div><div><small>Хіти</small><strong>{value(snapshot.hpMaximum)}</strong></div><div><small>Швидкість</small><strong>{value(snapshot.speedFeet)}</strong></div><div><small>Ініціатива</small><strong>{snapshot.initiative?.status === 'resolved' ? signed(snapshot.initiative.value) : '—'}</strong></div></div><h3>Характеристики</h3><div className="builder-preview-abilities">{ABILITIES.map((ability) => <div key={ability}><span><AbilityIcon id={ability} />{abilityLabels[ability]}</span><strong>{snapshot.abilities.status === 'resolved' ? snapshot.abilities.value[ability] : '—'}</strong></div>)}</div><SpellcastingSummary snapshot={snapshot}/><OriginFeatSummary snapshot={snapshot}/><SpeciesSummary snapshot={snapshot}/>{currentClass.id === 'class:sorcerer' && snapshot.featureResources?.status === 'resolved' && snapshot.featureResources.value.some((entry) => entry.id === 'innate-sorcery') && <p>Вроджене чаклунство: {snapshot.featureResources.value.find((entry) => entry.id === 'innate-sorcery')!.maximum}</p>}<p className={snapshot.validation.valid ? 'builder-preview-valid' : 'builder-preview-pending'}>{snapshot.validation.valid ? 'Перевірено правилами SRD' : `${issues.length} ${issues.length === 1 ? 'пункт потребує' : issues.length < 5 ? 'пункти потребують' : 'пунктів потребують'} уваги`}</p></dialog>}
    </div>
  </div>;
}
