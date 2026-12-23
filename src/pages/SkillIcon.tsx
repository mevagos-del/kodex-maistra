const symbols: Record<string, string> = {
  insight: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  perception: 'M2 12Q12-2 22 12 12 26 2 12ZM12 8v8',
  investigation: 'M16 9A7 7 0 1 1 2 9a7 7 0 1 1 14 0Zm-2 5 8 8',
  medicine: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7Z',
  religion: 'M12 2l2 7 6 1-6 2-2 10-2-10-6-2 6-1Z',
  history: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  arcana: 'M10 3q1 8 8 9-7 1-8 10-1-9-8-10 7-1 8-9Zm9-1v6m-3-3h6m-3 11v5m-2-2h4',
  athletics: 'M3 18 6 5l5-2 2 4-4 2 2 5c5-10 15 0 9 5-5 4-13 2-17-1Z',
  acrobatics: 'M14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M3 7l9 3 9-3m-9 3v5l-6 6m6-6 6 6',
  nature: 'M5 19C-2 6 13 7 21 2c0 15-6 21-16 17Zm-3 3 13-13',
  survival: 'M2 20 10 4l5 10 3-5 5 11ZM7 11l3 2 2-2',
  stealth: 'M2 13Q12-1 22 13 12 25 2 13ZM3 21 21 3',
  performance: 'M9 17V5l12-3v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 14a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  persuasion: 'M3 4h18v13H10l-6 5v-5H3ZM7 9h10M7 13h6',
  deception: 'M3 4q9 5 18 0 0 15-9 17Q3 19 3 4Zm4 6 2 1m8-1-2 1m-6 4q3 3 6 0',
  intimidation: 'M13 2 4 14h7l-1 8 10-13h-8Z',
  'animal-handling': 'M6 17Q12 4 18 17c3 8-5 2-6 3-3 0-8 4-6-3ZM4 9v2m5-7v3m6-3v3m5 2v2',
  'sleight-of-hand': 'M7 13V6a2 2 0 0 1 4 0v5-7a2 2 0 0 1 4 0v7-5a2 2 0 0 1 4 0v10c0 7-10 8-13 2l-4-6q1-3 5 1Z',
};

export function SkillIcon({ id }: { id: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={symbols[id.slice(6)]}/>
  </svg>;
}
