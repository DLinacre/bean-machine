/* Genuine online multiplayer + offline PWA tests.
 *
 * These run TWO SEPARATE BROWSER CONTEXTS (separate sessions — the closest
 * automated equivalent of two devices): one creates a room, the other joins
 * through the shareable ?room= link. We then prove deterministic lockstep by
 * sampling (simTick, state hash) on both pages and requiring every common
 * tick to hash identically — a real convergence check, not a mock.
 *
 * The offline test verifies the service-worker cache keeps single-player
 * playable with the network cut. Online multiplayer is NEVER claimed to
 * work offline — this suite does not test that and the app says so in-app.
 */
import { test, expect } from '@playwright/test';

const hashSampler = () => {
  window.__bmSamples = [];
  setInterval(() => {
    const g = window.beanGame;
    if (g && g.mode === 'online' && g.match) {
      window.__bmSamples.push([g.simTick, g._netHash()]);
    }
  }, 40);
};

test('two sessions: create room → share link join → lockstep verified → leave → opponent wins',
  async ({ browser }) => {
    test.setTimeout(180000);
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    const errs = [];
    for (const [p, name] of [[a, 'host'], [b, 'guest']]) {
      p.on('pageerror', (e) => errs.push(`${name} pageerror: ${e.message}`));
      p.on('console', (m) => {
        if (m.type() === 'error') errs.push(`${name} console.error: ${m.text()}`);
      });
    }

    try {
      /* --- host creates a room --- */
      await a.goto('/');
      await a.click('#btn-start');
      await a.click('#nav-online');
      await a.click('#btn-create');
      await expect(a.locator('#online-status'))
        .toContainText(/room [A-Z2-9]{5}/i, { timeout: 45000 });
      const code = (await a.locator('#online-code').textContent()).trim();
      expect(code).toMatch(/^[A-Z2-9]{5}$/);

      /* --- guest joins via the SHAREABLE LINK (separate session) --- */
      await b.goto(`/?room=${code}`);
      await expect(a.locator('#screen-game')).toBeVisible({ timeout: 60000 });
      await expect(b.locator('#screen-game')).toBeVisible({ timeout: 60000 });

      /* --- both sims run --- */
      await a.waitForFunction(() => (window.beanGame?.simTick ?? 0) > 60, null, { timeout: 45000 });
      await b.waitForFunction(() => (window.beanGame?.simTick ?? 0) > 60, null, { timeout: 45000 });

      /* --- deterministic lockstep proof: same tick ⇒ same state hash --- */
      await a.evaluate(hashSampler);
      await b.evaluate(hashSampler);
      await a.waitForTimeout(4000);
      const samplesA = await a.evaluate(() => window.__bmSamples || []);
      const samplesB = await b.evaluate(() => window.__bmSamples || []);
      expect(samplesA.length).toBeGreaterThan(20);
      expect(samplesB.length).toBeGreaterThan(20);
      const mapB = new Map(samplesB);
      let common = 0;
      let agree = 0;
      for (const [t, h] of samplesA) {
        if (mapB.has(t)) {
          common++;
          if (mapB.get(t) === h) agree++;
        }
      }
      expect(common, 'both sides sampled overlapping ticks').toBeGreaterThan(0);
      expect(agree, `hash agreement at ${common} shared ticks`)
        .toBe(common);

      /* --- divergence stays inside the input-delay hold window --- */
      const tA = await a.evaluate(() => window.beanGame.simTick);
      const tB = await b.evaluate(() => window.beanGame.simTick);
      const delay = await a.evaluate(() => window.beanGame.inputDelay);
      expect(Math.abs(tA - tB)).toBeLessThanOrEqual(delay + 6);

      /* --- host leaves → honest win for the guest --- */
      await a.click('#btn-leave');
      await expect(a.locator('#screen-menu')).toBeVisible({ timeout: 15000 });
      await expect(b.locator('#overlay-result')).toBeVisible({ timeout: 20000 });
      await expect(b.locator('#result-title')).toHaveText('YOU WIN!', { timeout: 10000 });

      expect(errs, errs.join('\n')).toEqual([]);
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

test('offline: service-worker cache keeps single-player playable', async ({ browser }) => {
  test.setTimeout(120000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  try {
    await page.goto('/');
    await page.click('#btn-start');
    // wait until the SW controls the page (shell is cached by then)
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30000 });

    await ctx.setOffline(true);
    await page.reload();
    await expect(page.locator('#screen-title')).toBeVisible({ timeout: 20000 });
    await page.click('#btn-start');
    await expect(page.locator('#screen-menu')).toBeVisible();

    // core single-player works with no network
    await page.click('#nav-exercise');
    await page.waitForFunction(() => (window.beanGame?.match?.tick ?? 0) > 40, null, { timeout: 20000 });

    // online play must honestly report offline (no fake connectivity)
    await page.click('#btn-pause');
    await page.click('#btn-quit');
    await page.click('#nav-online');
    await page.click('#btn-create');
    await expect(page.locator('#online-status')).toContainText(/offline/i, { timeout: 10000 });

    expect(errs, errs.join('\n')).toEqual([]);
  } finally {
    await ctx.close();
  }
});

test('PWA manifest is valid and served offline alongside the shell', async ({ browser }) => {
  test.setTimeout(90000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await page.goto('/');
    const manifest = await page.evaluate(async () => {
      const el = document.querySelector('link[rel="manifest"]');
      if (!el) return null;
      const res = await fetch(el.href);
      if (!res.ok) return { ok: false, status: res.status };
      const j = await res.json();
      return {
        ok: true,
        name: typeof j.name === 'string' && j.name.length > 0,
        start_url: typeof j.start_url === 'string',
        icons: Array.isArray(j.icons) && j.icons.length >= 2,
        display: typeof j.display === 'string',
      };
    });
    expect(manifest).not.toBeNull();
    expect(manifest.ok).toBe(true);
    expect(manifest.name).toBe(true);
    expect(manifest.start_url).toBe(true);
    expect(manifest.icons).toBe(true);
    expect(manifest.display).toBe(true);

    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30000 });
    await ctx.setOffline(true);
    const res = await page.evaluate(async () => {
      const r = await fetch('manifest.webmanifest');
      return r.ok;
    });
    expect(res, 'manifest served from cache while offline').toBe(true);
  } finally {
    await ctx.close();
  }
});
