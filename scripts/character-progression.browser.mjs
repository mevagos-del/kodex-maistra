import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { assembleCombination, coverageEnvironment } from './character-coverage.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const env = await coverageEnvironment();
const server = await createServer({ server: { host: '127.0.0.1', port: 4193, strictPort: true, open: false } });
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE || undefined });
  const errors = [];
  const races = { cleric:'dwarf', druid:'elf', ranger:'orc', bard:'tiefling', monk:'gnome', fighter:'dragonborn', warlock:'goliath', wizard:'halfling' };
  for (const [kind, width] of [['sorcerer', 320], ['cleric', 320], ['druid', 390], ['ranger', 320], ['bard', 390], ['barbarian', 390], ['monk', 320], ['rogue', 320], ['paladin', 390], ['fighter', 768], ['warlock', 1440], ['wizard', 320]]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base);
    const { build, runtime, gaps } = assembleCombination(env, 'class:' + kind, 'species:' + (races[kind] ?? 'human'),
      kind === 'rogue' ? 'background:criminal' : 'background:soldier');
    assert.deepEqual(gaps, []);
    const initial = await page.evaluate(async ({ build, runtime, kind }) => {
      const { createIndexedCharacterLibrary } = await import('/src/features/characters/characterIndexedStore.ts');
      const { createCatalogCharacterReferences } = await import('/src/features/characters/catalogReferences.ts');
      const { createCharacterJournal } = await import('/src/features/characters/characterJournal.ts');
      const refs = createCatalogCharacterReferences();
      const open = () => createIndexedCharacterLibrary(indexedDB, localStorage, refs);
      build.name = 'QA ' + kind;
      const results = await Promise.all([open(), open()].map(lib => lib.createWithOutcome(build, runtime)));
      if (results.filter(r => r.created).length !== 1 || results[0].record.id !== results[1].record.id) throw Error('Повторне створення');
      const { id, revision } = results[0].record;
      await createCharacterJournal(indexedDB, localStorage, refs).saveQuick(id, 0, build.name);
      return open().updateRuntime(id, revision, state => ({
        ...state, currentHp: state.currentHp - 1,
        resources: state.resources.map(r => ({ ...r, current: r.current - 1 })),
        ...(['wizard', 'warlock', 'paladin', 'ranger', 'bard', 'cleric', 'druid', 'sorcerer'].includes(kind)
          ? { spentSpellSlots: { 1: 1 }, spentSpellSlotIndices: { 1: [0] } } : {}),
      }));
    }, { build, runtime, kind });
    await page.goto(base + 'characters/' + initial.id);
    const form = page.locator('.character-level-up');
    for (let level = 2; level <= 5; level++) {
      const start = page.getByRole('button', { name: 'Підвищити рівень', exact: true });
      await start.focus();
      await start.press('Enter');
      const submit = form.getByText('Підтвердити рівень ' + level);
      await submit.waitFor();
      assert.equal(await submit.isDisabled(),true,kind + level);
      const layout = await form.evaluate(element => ({
        width: innerWidth, overflow: document.documentElement.scrollWidth - innerWidth,
        height: Math.round(element.getBoundingClientRect().height),
        focus: document.activeElement?.tagName, controls: element.querySelectorAll('button,input,select').length,
      }));
      console.log('FORM',kind,level,layout.width,layout.overflow,layout.height,layout.focus,layout.controls);
      assert.equal(layout.overflow,0,kind + level);
      if (level === 2) {
        await form.getByText('Скасувати',{exact:true}).press('Enter');
        await form.waitFor({state:'hidden'});
        await start.press('Enter');
        await submit.waitFor();
      }
      await form.locator('input[name$="-hp"]').first().check();
      if (await form.locator('input[name$="-asi"]').count()) await form.locator('input[name$="-asi"]').first().check();
      const used = new Set();
      for (const select of await form.locator('select').all()) {
        const values = await select.locator('option').evaluateAll(options => options.map(o => o.value));
        if (values[0] || values.includes('con') && used.has('con')) continue;
        const value = values.includes('con') ? 'con' : values.find(v => v && !used.has(v));
        assert.ok(value, kind + level);
        await select.selectOption(value);
        used.add(value);
      }
      const choices = form.locator('input[type=checkbox]:enabled:not(:checked)');
      for (let i = 0; i < 15 && await choices.count(); i++) await choices.first().check();
      if (!await submit.isEnabled()) throw Error(kind + level + (await form.innerText()).slice(-350));
      await submit.press('Enter');
      await form.waitFor({ state: 'hidden' });
      await page.reload();
      await page.getByText('QA ' + kind, { exact: true }).first().waitFor();
      const result = await page.evaluate(async id => {
        const { createIndexedCharacterLibrary } = await import('/src/features/characters/characterIndexedStore.ts');
        const { createCatalogCharacterReferences } = await import('/src/features/characters/catalogReferences.ts');
        const { createCharacterJournal } = await import('/src/features/characters/characterJournal.ts');
        const { deriveSupportedCharacter } = await import('/src/features/characters/fighterProgression.ts');
        const args = [indexedDB, localStorage, createCatalogCharacterReferences()];
        const record = await createIndexedCharacterLibrary(...args).load(id);
        return { level: record.build.levels.length, state: record.runtime,
          valid: deriveSupportedCharacter(record.build, args[2], record.runtime).validation.valid,
          note: (await createCharacterJournal(...args).getQuick(id)).body,
          width: innerWidth, overflow: document.documentElement.scrollWidth - innerWidth };
      }, initial.id);
      assert.equal(result.level, level);
      assert.equal(result.valid, true);
      assert.equal(result.width, width);
      assert.equal(result.overflow, 0);
      assert.equal(result.note, initial.build.name);
      assert.equal(result.state.currentHp, initial.runtime.currentHp);
      assert.deepEqual(result.state.inventory, initial.runtime.inventory);
      assert.deepEqual(result.state.currencies, initial.runtime.currencies);
      for (const r of initial.runtime.resources) {
        const current = result.state.resources.find(entry => entry.id === r.id);
        assert.equal(current.maximum - current.current, r.maximum - r.current);
      }
      const spent = state => Object.values(state.spentSpellSlots).reduce((a,b) => a+b, 0);
      assert.equal(spent(result.state), spent(initial.runtime));
      console.log(kind, width, level, 'OK');
    }
    if (kind === 'druid' || kind === 'ranger') {
      const druid = kind === 'druid';
      await page.getByText('Особливості', {exact:true}).first().click();
      const rest = page.getByRole('button',{name:druid ? 'Тривалий відпочинок' : 'Короткий відпочинок'});
      await rest.click();
      const select = page.getByLabel(druid ? 'Змінити землю' : 'Змінити здобич');
      const next = (await select.selectOption({index:1}))[0];
      if (druid) {
        await page.getByLabel('Замінити подобу').selectOption({index:1});
        await page.getByLabel('Нова подоба').selectOption({index:1});
        const swaps = page.locator('.character-rest-preview input[type=checkbox]:enabled:not(:checked)');
        while (await swaps.count()) await swaps.first().check();
      }
      await page.getByRole('button',{name:'Підтвердити відпочинок'}).click();
      await rest.waitFor();
      await page.waitForFunction(() => !document.querySelector('.character-rest-actions button:disabled'));
      await page.reload();
      await rest.click();
      assert.ok(!(await select.locator('option').evaluateAll(opts => opts.map(o=>o.value))).includes(next));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),0);
      console.log(kind,'rest change persisted');
    }
    if (kind === 'sorcerer') {
      await page.getByText('Особливості', {exact:true}).first().click();
      const pool = page.locator('.character-resource-section li').filter({hasText:'Очки чаклунства'}).first();
      const spend = page.getByRole('button',{name:'Витратити: Очки чаклунства'});
      for (const left of [4,3,2]) {
        await spend.click();
        await pool.getByText(new RegExp(left + ' / 5')).waitFor();
      }
      const short = page.getByRole('button',{name:'Короткий відпочинок'});
      await short.click();
      const recovery = page.getByLabel('Чаклунське відновлення');
      await recovery.selectOption('2');
      await page.getByRole('button',{name:'Підтвердити відпочинок'}).click();
      await pool.getByText(/4 \/ 5/).waitFor();
      await page.reload();
      await pool.getByText(/4 \/ 5/).waitFor();
      await short.click();
      assert.equal(await recovery.count(),0);
      await page.getByRole('button',{name:'Скасувати',exact:true}).click();
      await page.getByRole('button',{name:'Тривалий відпочинок'}).click();
      await page.getByRole('button',{name:'Підтвердити відпочинок'}).click();
      await pool.getByText(/5 \/ 5/).waitFor();
      console.log('Sorcerer: 5 → 2 → 4 → reload → 5 OK');
    }
    await page.context().close(); // Isolated browser storage per class.
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
