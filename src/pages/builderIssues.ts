import type { ValidationIssue } from '@/features/characters/domain';

export type BuilderIssue = { step?: number; target: string; message: string };

const choices: Record<string, string> = {
  skills: 'Оберіть навички класу.',
  skill: 'Оберіть додаткову навичку людини.',
  feat: 'Оберіть рису людини.',
  size: 'Оберіть розмір персонажа.',
  ancestry: 'Оберіть походження виду.',
  lineage: 'Оберіть походження виду.',
  legacy: 'Оберіть спадщину виду.',
  'keen-senses': 'Оберіть навичку для «Гострих чуттів».',
  'spell-ability': 'Оберіть заклинальну характеристику виду.',
  'fighting-style': 'Оберіть бойовий стиль Воїна.',
  'weapon-mastery': 'Оберіть види зброї для майстерності.',
  invocation: 'Оберіть потойбічну інвокацію.',
  skilled: 'Оберіть три різні навички або інструменти для риси «Умілий».',
};

function describe({ path, code, message }: ValidationIssue): BuilderIssue {
  const destination = (step: number, target: string, text = message) => ({ step, target, message: text });
  if (path === 'name') return destination(0, 'name');
  if (code === 'missing-class') return destination(1, 'class', 'Оберіть клас персонажа.');
  if (code === 'missing-species') return destination(2, 'species', 'Оберіть вид персонажа.');
  if (code === 'missing-background') return destination(2, 'background', 'Оберіть передісторію.');
  if (path === 'background.toolKind') return destination(4, 'gaming', 'Оберіть ігровий набір від передісторії.');
  if (path.startsWith('abilities')) return destination(3, 'scores');
  if (path.startsWith('background.increases')) return destination(3, 'bonuses');
  if (path === 'startingEquipmentChoiceIds') return destination(5, 'class-pack');
  if (path === 'background.equipmentChoiceId') return destination(5, 'background-pack');
  if (code === 'missing-bard-starting-instrument') return destination(5, 'instrument');
  if (code.includes('magic-initiate')) {
    const human = path.startsWith('choices.species:human');
    return destination(5, human ? 'magic-human' : 'magic-background',
      (human ? 'Риса людини: ' : 'Передісторія: ') + message);
  }
  if (code === 'invalid-cantrip-selection') return destination(5, 'magic-cantrips');
  if (code === 'invalid-spellbook') return destination(5, 'magic-book');
  if (path === 'runtime.preparedSpellIds') return destination(5, 'magic-prepared');
  if (path.startsWith('choices.')) {
    const key = path.split(':').at(-1) ?? '';
    const generic = code === 'choice-count' || message === code || code === 'missing-skilled-choices' || code === 'incomplete-skilled-grants';
    return destination(4, key, generic ? choices[key] ?? 'Перевірте вибір володінь та особливостей.' : message);
  }
  return { target: path, message: message === code ? 'Цей варіант ще не підтримується конструктором.' : message };
}

export function builderIssues(issues: readonly ValidationIssue[]): BuilderIssue[] {
  const codes = new Set(issues.map(issue => issue.code));
  const results = new Map<string, BuilderIssue>();
  for (const issue of issues) {
    if (issue.code === 'unsupported-level' && codes.has('missing-class')) continue;
    if (issue.code === 'missing-wizard-spellbook' && codes.has('missing-class-equipment-choice')) continue;
    const result = describe(issue);
    results.set(result.target + ':' + result.message, result);
  }
  return [...results.values()].sort((a, b) => (a.step ?? 7) - (b.step ?? 7));
}
