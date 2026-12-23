import { Link } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { activeStepScrollLeft } from '@/features/characters/stepNavigation';
import { builderArt } from './builderArt';
import './builder-carousel.css';

type Entry = {
  slug: string; nameUk: string; nameOriginal: string;
  primaryAbility?: string;
  traits?: readonly { nameUk: string; nameOriginal?: string | null }[];
};

const playStyles: Record<string, string> = {
  barbarian: 'Вривається в ближній бій і завдяки люті витримує удари ворогів.',
  bard: 'Надихає союзників і допомагає загону закляттями та навичками.',
  cleric: 'Зцілює поранених або спрямовує божественну магію проти ворогів.',
  druid: 'Керує силами природи, щоб стримувати ворогів і підтримувати союзників.',
  fighter: 'Спеціалізується на зброї та обирає власний стиль ближнього чи дальнього бою.',
  monk: 'Поєднує удари без зброї з атаками монашою зброєю та б’ється без обладунків.',
  paladin: 'Захищає союзників у ближньому бою та зцілює їх дотиком.',
  ranger: 'Вистежує здобич і посилює атаки проти позначеної цілі.',
  rogue: 'Покладається на майстерність у навичках і шукає нагоду для прихованої атаки.',
  sorcerer: 'Черпає магію з власної природи й тимчасово підсилює свої закляття.',
  warlock: 'Отримує магію завдяки угоді й відновлює її комірки за короткий відпочинок.',
  wizard: 'Веде книгу заклять і готує з неї набір чарів під конкретне завдання.',
  aasimar: 'Може зцілити дотиком і має стійкість до променистої та некротичної шкоди.',
  dragonborn: 'Видихає руйнівну енергію. Драконяче походження визначає тип шкоди подиху.',
  dwarf: 'Має додаткові хіти й краще протистоїть отруті.',
  elf: 'Медитує замість сну й отримує здібності обраного ельфійського походження.',
  gnome: 'Має перевагу на порятункові кидки Інтелекту, Мудрості й Харизми.',
  goliath: 'Може нести більше вантажу й отримує особливу силу від предків-велетнів.',
  halfling: 'Може проходити крізь простір більших істот і перекидати одиниці на тестах к20.',
  human: 'Обирає додаткову навичку й ще одну рису походження.',
  orc: 'Може прискоритися бонусною дією й отримати тимчасові хіти.',
  tiefling: 'Обирає спадщину, яка дає магію та стійкість до певного типу шкоди.',
};

const highlights: Record<string, string[]> = {
  aasimar: ['Healing Hands', 'Celestial Resistance'],
  dragonborn: ['Breath Weapon', 'Damage Resistance'],
  dwarf: ['Dwarven Resilience', 'Dwarven Toughness'],
  elf: ['Elven Lineage', 'Trance'],
  gnome: ['Gnomish Cunning', 'Gnomish Lineage'],
  goliath: ['Giant Ancestry', 'Powerful Build'],
  halfling: ['Luck', 'Halfling Nimbleness'],
  human: ['Skillful', 'Versatile'],
  orc: ['Adrenaline Rush', 'Relentless Endurance'],
  tiefling: ['Fiendish Legacy', 'Otherworldly Presence'],
};
type Props = {
  entries: readonly Entry[];
  kind: 'class' | 'species';
  classSlug?: string;
  species?: string;
  supported?: (entry: Entry) => boolean;
  onChoose: (slug: string) => void;
};

export function BuilderCarousel({ entries, kind, classSlug, species, supported, onChoose }: Props) {
  const classes = kind === 'class';
  const selected = classes ? classSlug : species;
  const [index, setIndex] = useState(() => Math.max(0, entries.findIndex(e => e.slug === (selected ?? (classes ? 'fighter' : 'human')))));
  const [playing, setPlaying] = useState(() => !selected && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [hover, setHover] = useState(false);
  const entry = entries[index];
  const details = entry.primaryAbility ?? entry.traits
    ?.filter(trait => trait.nameOriginal && highlights[entry.slug]?.includes(trait.nameOriginal))
    .map(trait => trait.nameUk).join(' · ');
  const art = builderArt(classes ? entry.slug : classSlug, classes ? species : entry.slug);
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = strip.current;
    const item = row?.querySelector<HTMLButtonElement>('[aria-current=true]');
    if (!row || !item) return;
    const reveal = () => {
      const left = activeStepScrollLeft(row.scrollLeft, row.clientWidth, row.scrollWidth,
        item.offsetLeft, item.offsetLeft + item.offsetWidth, 3);
      if (left !== row.scrollLeft) row.scrollLeft = left;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    return () => observer.disconnect();
  }, [index]);

  useEffect(() => {
    if (!playing || hover || selected) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => setPlaying(false);
    motion.addEventListener('change', stop);
    const timer = window.setInterval(() => setIndex(i => (i + 1) % entries.length), 5500);
    return () => {
      window.clearInterval(timer);
      motion.removeEventListener('change', stop);
    };
  }, [playing, hover, selected, entries.length]);

  return <section className="builder-carousel" aria-label={classes ? 'Перегляд класів' : 'Перегляд видів'}
    onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
    onFocus={event => { if (!event.target.hasAttribute('data-playback')) setPlaying(false); }}>
    <div className="builder-carousel-stage">
      <div className="builder-carousel-art" key={entry.slug} aria-hidden="true">
        <img src={art.scene} alt=""/><img src={art.portrait} alt=""/>
      </div>
      <div className="builder-carousel-copy" aria-live={playing ? 'off' : 'polite'}>
        <small>{index + 1} / {entries.length}</small>
        <strong>{entry.nameUk}</strong>
        <span>{entry.nameOriginal}</span>
        <div className="builder-carousel-info">
          <p>{playStyles[entry.slug]}</p>
          {details && <div><b>{classes ? 'Основна характеристика' : 'Ключові риси'}</b>{details}</div>}
        </div>
        <Link to={`/${classes ? 'classes' : 'races'}/${entry.slug}`}
          aria-label={`Довідник ${classes ? 'класу' : 'виду'}: ${entry.nameUk}`}>Довідник</Link>
      </div>
      {!selected && <button className="builder-carousel-play" type="button" data-playback=""
        aria-label={playing ? 'Пауза' : 'Автоперегляд'} onClick={() => setPlaying(!playing)}>
        {playing ? 'Ⅱ' : '▶'}
      </button>}
    </div>
    <div ref={strip} className="builder-carousel-options" role="group" aria-label={classes ? 'Класи' : 'Види'}>
      {entries.map((item, i) => {
        const unavailable = supported && !supported(item);
        return <button type="button" key={item.slug} aria-current={index === i}
          aria-pressed={selected === item.slug} aria-disabled={unavailable}
          aria-label={unavailable ? `${item.nameUk} · Поза SRD` :
            classes ? `Обрати клас: ${item.nameUk}` : `Обрати вид: ${item.nameUk}`}
          onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const delta = event.key === 'ArrowLeft' ? -1 : 1;
            const next = (i + delta + entries.length) % entries.length;
            setIndex(next);
            strip.current?.querySelectorAll('button')[next].focus({ preventScroll: true });
          }}
          onClick={() => {
            setPlaying(false);
            setIndex(i);
            if (!unavailable && selected !== item.slug) onChoose(item.slug);
          }}>
          {item.nameUk}{unavailable && <small> · Поза SRD</small>}
        </button>;
      })}
    </div>
  </section>;
}
