import type { AbilityId } from '@/features/characters/domain';
import './ability-icon.css';

const symbols = {
  str: <><path d="M3 8 8 3l6 1 1 5-6 6-5-1Z M12 12l9 9M16 20l4-4"/><path fill="currentColor" d="m3 8 6 7-2 2-6-7ZM8 3l7 6 2-2-7-6Z"/></>,
  dex: <><path d="M2 22 17 7M5 19C3 9 11 4 22 2l-2 8-6 2 4 1-5 5Z"/><path fill="currentColor" stroke="none" d="M6 18 21 3l-2 6-7 3 4 2-4 3Z"/></>,
  con: <><path d="M12 2Q8 5 3 5v5q0 7 9 12 9-5 9-12V5q-5 0-9-3Z"/><path fill="currentColor" stroke="none" d="M12 17 7 12c-2-4 2-6 5-3 3-3 7-1 5 3Z"/></>,
  int: <><path d="M12 7Q8 4 2 5v14q6-1 10 2 4-3 10-2V5q-6-1-10 2v14M5 10l4 1m-4 3 4 1"/><path fill="currentColor" stroke="none" d="m17 7 1 3 2 1-2 1-1 4-1-4-2-1 2-1Z"/></>,
  wis: <><path d="M1.5 13Q12 1 22.5 13 12 25 1.5 13ZM12 2v2M4 4l1.5 2M20 4l-1.5 2M12 21v1"/><path fill="currentColor" d="m12 10 2 3-2 3-2-3Z"/></>,
  cha: <><path d="m3 5 5 4 4-7 4 7 5-4-2 12H5ZM6 21h12"/><path fill="currentColor" stroke="none" d="m12 7 2.5 5-2.5 3-2.5-3Z"/></>,
};

export function AbilityIcon({ id }: { id: AbilityId }) {
  return (
    <svg className="ability-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      {symbols[id]}
    </svg>
  );
}
