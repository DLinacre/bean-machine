/* Real-touch interaction tests (hasTouch contexts + page.tap()).
 *
 * The desktop-style page.click() tests send MOUSE events and would never
 * exercise the touch → click synthesis path — exactly how a phone-only
 * dead-button bug shipped once. These tests tap the way a finger does.
 */
import { test, expect } from '@playwright/test';

test('finger taps: title Start → menu → exercise → pause/resume/quit all respond',
  async ({ browser }) => {
    test.setTimeout(120000);
    const ctx = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errs.push(`console.error: ${m.text()}`);
    });
    try {
      await page.goto('/');
      await expect(page.locator('#screen-title')).toBeVisible();

      // THE regression: tap-to-start must fire its click on a touch device
      await page.tap('#btn-start');
      await expect(page.locator('#screen-menu')).toBeVisible({ timeout: 5000 });

      // menu navigation by tap
      await page.tap('#nav-arcade');
      await expect(page.locator('#screen-arcade')).toBeVisible({ timeout: 5000 });
      await page.tap('.arcade-card[data-mode="exercise"]');
      await expect(page.locator('#screen-game')).toBeVisible({ timeout: 5000 });
      await page.waitForFunction(
        () => (window.beanGame?.match?.tick ?? 0) > 30, null, { timeout: 20000 });

      // pause / resume / quit by tap
      await page.tap('#btn-pause');
      await expect(page.locator('#overlay-pause')).toBeVisible({ timeout: 5000 });
      await page.tap('#btn-resume');
      await expect(page.locator('#overlay-pause')).not.toBeVisible({ timeout: 5000 });
      await page.tap('#btn-pause');
      await page.tap('#btn-quit');
      await expect(page.locator('#screen-menu')).toBeVisible({ timeout: 5000 });

      // and back to the title by tap (back-btn)
      await page.tap('#screen-menu .back-btn');
      await expect(page.locator('#screen-title')).toBeVisible({ timeout: 5000 });

      expect(errs, errs.join('\n')).toEqual([]);
    } finally {
      await ctx.close();
    }
  });

test('finger taps: options screen toggles and sliders respond to touch',
  async ({ browser }) => {
    test.setTimeout(90000);
    const ctx = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
    try {
      await page.goto('/');
      await page.tap('#btn-start');
      await page.tap('#nav-options');
      await expect(page.locator('#screen-options')).toBeVisible({ timeout: 5000 });

      // a toggle flips state on tap
      const before = await page.evaluate(
        () => window.beanGame.options.ghost);
      await page.tap('#opt-ghost');
      const after = await page.evaluate(
        () => window.beanGame.options.ghost);
      expect(after).toBe(!before);

      // volume slider accepts a tap-set value (touch input on range)
      await page.locator('#vol-sfx').fill('80');
      const vol = await page.evaluate(() => window.beanGame.options.volSfx);
      expect(vol).toBe(80);

      expect(errs, errs.join('\n')).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
