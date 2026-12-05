/* Visual walkthrough + console/resource health check.
 * Runs on three viewports (phone portrait, phone landscape, desktop).
 * Screenshots are written to screenshots/<project>/ and uploaded as CI
 * artifacts. Fails on any uncaught page error, console error, or failed
 * local resource. */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

test('visual walkthrough: title → scenario → intro → match → result → versus → exercise',
  async ({ page }, testInfo) => {
    const shotDir = path.join('screenshots', testInfo.project.name);
    mkdirSync(shotDir, { recursive: true });

    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });
    page.on('requestfailed', (r) => {
      errors.push(`requestfailed: ${r.url()} (${r.failure()?.errorText})`);
    });

    const shot = async (name) => {
      await page.waitForTimeout(250); // let animations settle
      await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
    };

    /* --- title --- */
    await page.goto('/');
    await expect(page.locator('#screen-title')).toBeVisible();
    await expect(page.locator('#game-canvas')).toBeAttached();
    await expect(page.locator('#btn-start')).toBeVisible();
    await shot('01-title');

    /* --- menu --- */
    await page.click('#btn-start');
    await expect(page.locator('#screen-menu')).toBeVisible();
    await shot('02-menu');

    /* --- scenario select with portrait thumbnails --- */
    await page.click('#nav-scenario');
    const stages = page.locator('#stage-list .stage-btn');
    await expect(stages).toHaveCount(13);
    await expect(stages.first().locator('svg.portrait')).toBeVisible();
    await shot('03-scenario-select');

    /* --- opponent intro --- */
    await stages.first().click();
    await expect(page.locator('#overlay-intro')).toBeVisible();
    await expect(page.locator('#intro-portrait svg.portrait')).toBeVisible();
    await expect(page.locator('#intro-name')).toHaveText('Cranky Cog');
    await shot('04-intro');

    /* --- the fight --- */
    await page.click('#btn-intro-fight');
    await expect(page.locator('#screen-game')).toBeVisible();
    await page.waitForFunction(() => (window.beanGame?.match?.tick ?? 0) > 40, null, { timeout: 15_000 });
    await expect(page.locator('#foe-portrait svg.portrait')).toBeVisible();
    await shot('05-match');

    /* --- pause / resume --- */
    await page.click('#btn-pause');
    await expect(page.locator('#overlay-pause')).toBeVisible();
    await shot('06-pause');
    await page.click('#btn-resume');
    await expect(page.locator('#overlay-pause')).not.toBeVisible();

    /* --- force a victory: result screen with opponent portrait --- */
    await page.evaluate(() => {
      const g = window.beanGame;
      const foe = g.match.boards[1];
      for (let r = 1; r <= 12; r++) foe.set(2, r, 6);
      foe.phase = 'over';
      g.match.finished = true;
      g.match.winner = 0;
    });
    await page.waitForFunction(() => window.beanGame?.resultShown === true, null, { timeout: 5000 });
    await expect(page.locator('#overlay-result')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#result-title')).toHaveText('VICTORY!');
    await expect(page.locator('#result-portrait svg.portrait')).toBeVisible();
    await shot('07-result-victory');
    await page.click('#btn-result-menu');
    await expect(page.locator('#screen-menu')).toBeVisible();

    /* --- versus CPU select + match --- */
    await page.click('#nav-versus');
    await expect(page.locator('#cpu-list .cpu-btn')).toHaveCount(5);
    await shot('08-versus-select');
    await page.locator('#cpu-list .cpu-btn').first().click();
    await page.waitForFunction(() => (window.beanGame?.match?.tick ?? 0) > 40, null, { timeout: 15_000 });
    await shot('09-versus-match');

    /* --- exercise --- */
    await page.click('#btn-pause');
    await page.click('#btn-quit');
    await expect(page.locator('#screen-menu')).toBeVisible();
    await page.click('#nav-exercise');
    await page.waitForFunction(() => (window.beanGame?.match?.tick ?? 0) > 40, null, { timeout: 15_000 });
    await shot('10-exercise');

    /* --- health: no console errors, no failed resources --- */
    expect(errors, errors.join('\n')).toEqual([]);
  });
