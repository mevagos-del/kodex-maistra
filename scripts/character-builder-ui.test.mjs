import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const root = new URL('../src/', import.meta.url);
const navigationSource = await readFile(new URL('features/characters/stepNavigation.ts', root), 'utf8');
const navigationUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(navigationSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64')}`;
const { activeStepScrollLeft } = await import(navigationUrl);
const page = await readFile(new URL('pages/CharacterBuilderPage.tsx', root), 'utf8');
const css = await readFile(new URL('pages/character-builder.css', root), 'utf8');
const source = await readFile(new URL('pages/builderIssues.ts', root), 'utf8');
const { builderIssues } = await import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64'));
const problem = (code, path) => ({ code, path, message: code });

test('review groups the same gaming set but keeps different skill requirements', () => {
  const problems = builderIssues([
    problem('missing-tool-kind', 'background.toolKind'), problem('invalid-tool-kind', 'background.toolKind'),
    problem('choice-count', 'choices.class:wizard:skills'), problem('choice-count', 'choices.species:elf:keen-senses'),
    problem('missing-fighting-style', 'choices.class:fighter:fighting-style'),
    problem('missing-weapon-mastery', 'choices.class:fighter:weapon-mastery'),
  ]);
  assert.deepEqual(problems.map(item => item.target), ['gaming', 'skills', 'keen-senses', 'fighting-style', 'weapon-mastery']);
  assert.ok(problems.every(item => item.step === 4 && /[А-ЯІЇЄ]/u.test(item.message)));
});

test('review points to the actual cause and keeps genuine level restrictions', () => {
  const level = problem('unsupported-level', 'levels');
  assert.equal(builderIssues([level]).length, 1);
  const problems = builderIssues([level, problem('missing-class', 'levels'),
    problem('missing-class-equipment-choice', 'startingEquipmentChoiceIds'),
    problem('missing-wizard-spellbook', 'runtime.inventory'), problem('invalid-spellbook', 'spells'),
    problem('invalid-prepared-spells', 'runtime.preparedSpellIds')]);
  assert.deepEqual(problems.map(item => item.target), ['class', 'class-pack', 'magic-book', 'magic-prepared']);
});

test('restored last step becomes visible without moving an already visible step', () => {
  assert.equal(activeStepScrollLeft(0, 296, 970, 850, 970), 674);
  assert.equal(activeStepScrollLeft(674, 296, 970, 850, 970), 674);
  assert.equal(activeStepScrollLeft(674, 296, 970, 0, 120), 0);
  assert.equal(activeStepScrollLeft(0, 752, 700, 500, 600), 0);
});

test('step navigation updates on restore, step changes and resize without page scroll in its visibility effect', () => {
  assert.match(page, /const stepsRef = useRef<HTMLElement>/);
  assert.match(page, /\[step\]\);/);
  assert.match(page, /addEventListener\('resize', syncActiveStep\)/);
  assert.match(page, /prefers-reduced-motion: reduce/);
  assert.match(page, /nav\.scrollTo\(\{ left: target/);
  assert.match(page, /aria-current=\{step === index \? 'step'/);
});

test('ability picker uses shared scores, background rules and accessible buttons', async () => {
  const picker = await readFile(new URL('pages/BuilderAbilities.tsx', root), 'utf8');
  assert.match(page, /<BuilderAbilities build=\{draft.build\}/);
  assert.match(picker, /STANDARD_ARRAY\.map/);
  assert.match(picker, /applyBackgroundIncreases\(scores, background, increases\)/);
  assert.match(picker, /aria-pressed=\{picked === value\}/);
  assert.match(picker, /setStandardScore\(current, previous,/);
  assert.doesNotMatch(picker, /<select/);
});

const choices = await readFile(new URL('pages/IllustratedChoices.tsx', root), 'utf8');
test('illustrated choices guard against drag selection and support larger lists', () => {
  assert.match(choices, /entries.length > 8/);
  assert.match(choices, /drag.current\?\.moved\) return/);
  assert.match(choices, /role="tooltip"/);
  assert.match(choices, /event.key === 'Escape'/);
});

test('background cards use Ukrainian catalog names and never expose ID slices', () => {
  assert.match(page, /Object\.values\(references\.backgrounds\)/);
  assert.match(choices, /<strong>\{entry\.nameUk\}<\/strong>/);
  assert.doesNotMatch(page, /entry\.id\.slice\(/);
});

const carousel = await readFile(new URL('pages/BuilderCarousel.tsx', root), 'utf8');
test('carousel distinguishes preview from confirmed selection', () => {
  assert.match(carousel, /aria-current=\{index === i\}/);
  assert.match(carousel, /aria-pressed=\{selected === item.slug\}/);
  assert.doesNotMatch(carousel, /Попередній образ|Наступний образ|builder-carousel-controls/);
  assert.match(carousel, /if \(!unavailable && selected !== item.slug\) onChoose\(item.slug\)/);
  assert.equal(carousel.match(/onChoose\(/g)?.length, 1);
});

test('native keyboard controls retain names, pressed state, validation announcement and visible focus', () => {
  assert.match(carousel, /Обрати клас: \$\{item\.nameUk\}/);
  assert.match(carousel, /Обрати вид: \$\{item\.nameUk\}/);
  assert.match(page, /title="передісторію"/);
  assert.match(choices, /aria-label=\{`Обрати \$\{title\}: \$\{entry\.nameUk\}`\}/);
  assert.match(page, /aria-pressed=\{/);
  assert.match(page, /role="alert"/);
  assert.match(page, /aria-invalid=\{attempted && !draft\.build\.name\.trim\(\)\}/);
  assert.match(page, /id="builder-step-title" tabIndex=\{-1\}/);
  assert.match(page, /changeStep\(Math\.min\(step \+ 1, 6\), true\)/);
  assert.match(page, /changeStep\(Math\.max\(step - 1, 0\), true\)/);
  assert.match(page, /focus\(\{ preventScroll: true \}\)/);
  assert.match(css, /:focus-visible \{ outline:2px solid var\(--archive-gold-bright\)/);
});

test('Sorcerer uses the shared spell picker and localized resource label', () => {
  assert.match(page, /'bard', 'druid', 'sorcerer', 'paladin', 'ranger', 'warlock'\]\.includes\(entry\.slug\)/);
  assert.match(page, /'innate-sorcery': 'Вроджене чаклунство'/);
  assert.match(page, /classSlug === 'sorcerer' \? 'Оберіть два закляття 1 рівня зі списку Чаклуна/);
  assert.match(page, /'class:druid', 'class:sorcerer', 'class:paladin', 'class:ranger', 'class:warlock'\]\.includes\(currentClass\.id\)/);
  assert.match(page, /function SpellcastingSummary\(/);
  assert.match(page, /snapshot\.spellcastingStats\.value/);
  assert.match(page, /snapshot\.baseSpellcasting\.value/);
  assert.match(page, /<SpellcastingSummary snapshot=\{snapshot\}\/>/);
  assert.match(page, /<SpellcastingSummary snapshot=\{snapshot\} passport\/>/);
  assert.match(page, /currentClass\.id === 'class:sorcerer'.*Вроджене чаклунство:/);
});

test('Paladin, Ranger and Warlock use shared creation, summary and draft paths', () => {
  for (const slug of ['paladin', 'ranger', 'warlock']) {
    assert.match(page, new RegExp(`'class:${slug}'`));
    assert.match(page, new RegExp(`classSlug === '${slug}' \\? 'Оберіть два закляття`));
  }
  assert.match(page, /WARLOCK_LEVEL_ONE_INVOCATIONS\.map/);
  assert.match(page, /class:warlock:invocation/);
  assert.match(page, /rule\.mode === 'pact' \? 'Комірки магії пакту'/);
  assert.match(page, /readBuilderDraft\(window\.localStorage, references\)/);
  assert.match(page, /writeBuilderDraft\(window\.localStorage/);
  assert.match(page, /deriveLevelOneCharacter\(draft\.build, references, draft\.runtime\)/);
});

test('completed drafts require explicit open-or-copy choice and block repeated submission', () => {
  assert.match(page, /createWithOutcome\(draft\.build, draft\.runtime\)/);
  assert.match(page, /if \(!outcome\.created\) \{ setExistingCharacterId\(outcome\.record\.id\); return; \}/);
  assert.match(page, /createIndependentCopy\(draft\.build, draft\.runtime\)/);
  assert.match(page, /completionPending\.current = true/);
  assert.match(page, /З цієї чернетки вже створено персонажа/);
  assert.match(page, /Відкрити персонажа/);
  assert.match(page, /Створити нового на основі чернетки/);
  assert.match(page, /Відкрити копію/);
  assert.match(page, /role="alert"/);
  assert.match(css, /\.builder-completion-options \{ display:flex; flex-wrap:wrap/);
});
