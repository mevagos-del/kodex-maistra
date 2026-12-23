import { useState, type ReactNode } from 'react';
import { searchReferences } from '@/features/catalog/utils/referenceSearch';
import type { ContentId } from '@/features/characters/domain';
import type { OfficialItemEntry } from '@/data/rules/types';

const paths: Record<string, string> = {
  skills: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  'fighting-style': 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z',
  'weapon-mastery': 'M3 3l5 1 12 16M21 3l-5 1L4 20M3 15l6 6m6 0 6-6',
  gaming: 'M2 7 12 2l10 5v10l-10 5-10-5ZM2 7l10 5 10-5m-10 5v10M7 13v1m10-1v1M12 7h.1',
  languages: 'M3 4h18v13H10l-6 5v-5H3ZM7 9h10M7 13h6',
  expertise: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  features: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
};

function SymbolIcon({ id }: { id: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[id] ?? 'M12 2 3 12l9 10 9-10ZM12 8v8M8 12h8'}/>
  </svg>;
}

type GroupProps = {
  id: string;
  title: string;
  count?: number;
  limit?: number;
  choice?: string;
  children: ReactNode;
};

export function SkillGroup({ id, title, count, limit, choice, children }: GroupProps) {
  const complete = limit ? count === limit : Boolean(choice);
  return <details name="builder-proficiencies" data-choice={id} className="skill-group" open={id === 'skills'}>
    <summary>
      <SymbolIcon id={id}/>
      <span>{title}</span>
      <small aria-live="polite">
        {limit ? `${count} / ${limit}` : choice ?? (id === 'features' ? '' : 'Обрати')}
        {complete && <span aria-label="Завершено"> ✓</span>}
      </small>
    </summary>
    <div className="skill-panel">{children}</div>
  </details>;
}

export function WeaponGroup({ weapons, chosen, limit, toggle }: {
  weapons: readonly OfficialItemEntry[]; chosen: readonly ContentId[]; limit: number; toggle: (id: ContentId) => void;
}) {
  const [query, setQuery] = useState('');
  const matches = searchReferences(weapons, query, item => item);
  return <SkillGroup id="weapon-mastery" title="Майстерність зброї" count={chosen.length} limit={limit}>
    <input type="search" aria-label="Пошук зброї" placeholder="Пошук зброї" value={query} onChange={event => setQuery(event.target.value)}/>
    <div className="weapon-picks">{chosen.map(id => {
      const name = weapons.find(item => 'item:' + item.slug === id)?.nameUk ?? 'Недоступна зброя';
      return <button key={id} type="button" aria-label={'Зняти вибір: ' + name} onClick={() => toggle(id)}>{name} ×</button>;
    })}</div>
    {!matches.length && <p role="status">Зброї не знайдено. Змініть запит.</p>}
    <div className="builder-check-grid" key={query}>{matches.map(item => {
      const id: ContentId = `item:${item.slug}`;
      const checked = chosen.includes(id);
      return <label key={id}><SymbolIcon id="weapon-mastery"/>{item.nameUk}
        <input type="checkbox" checked={checked} disabled={!checked && chosen.length >= limit} onChange={() => toggle(id)}/>
      </label>;
    })}</div>
  </SkillGroup>;
}
