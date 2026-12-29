// The Tiles theme: every colour comes from one accent. Contrast is measured on what the engine gives, for many accents.
const { test, expect } = require('@playwright/test');

async function show(page, display = {}) {
  await page.goto('/panel/style.css');
  await page.evaluate((display) => {
    localStorage.clear();
    localStorage.setItem('pb-demo-config', JSON.stringify({ night: { enabled: false },
      display: { idleReturnSec: 0, theme: 'tiles', ...display },
      pages: [{ id: 'a', title: 'A', widgets: [
        { id: 'gauge', type: 'gauge', x: 0, y: 0, w: 4, h: 3, options: { metric: 'cpu' } },
        { id: 'volume', type: 'volume', x: 4, y: 0, w: 4, h: 3, options: {} },
        { id: 'mixer', type: 'audio-mixer', x: 8, y: 0, w: 4, h: 3, options: {} },
      ] }] }));
  }, display);
  await page.goto('/panel/');
  await expect(page.locator('.w-gauge')).toBeVisible();
}
const root = (page, name) => page.evaluate((name) => document.documentElement.style.getPropertyValue(name), name);

test('text stays readable whatever the accent', async ({ page }) => {
  await page.goto('/panel/style.css');
  const low = await page.evaluate(async () => {
    const { tilesPalette, contrast } = await import('/panel/theme-engine.js');
    const steps = ['00', '40', '80', 'c0', 'ff'], bad = [];
    for (const r of steps) for (const g of steps) for (const b of steps) {
      const p = tilesPalette('#' + r + g + b);
      const need = [['text', 'tile', 7], ['text', 'raise', 7], ['muted', 'tile', 4.5], ['muted', 'raise', 4.5], ['dim', 'tile', 4.5],
        ['accentHi', 'tile', 4.5], ['accentHi', 'raise', 4.5], ['onAccent', 'accent', 4.5], ['text', 'fill', 4.5], ['level', 'tile', 3]];
      for (const [a, on, least] of need) if (contrast(p[a], p[on]) < least) bad.push(`#${r}${g}${b} ${a} on ${on}: ${contrast(p[a], p[on]).toFixed(2)}`);
    }
    return bad;
  });
  expect(low).toEqual([]);
});

test('a gauge and the page take the picked accent from the first drawing', async ({ page }) => {
  await show(page, { accent: '#2563eb' });
  const accent = await root(page, '--accent');
  const [r, , b] = accent.match(/\d+/g).map(Number);
  expect(b).toBeGreaterThan(r);
  expect(await page.locator('.w-gauge').evaluate((el) => el.style.getPropertyValue('--q'))).toBe(accent);
});

test('the volume fills its whole tile, and the mute button still answers', async ({ page }) => {
  await show(page);
  const tile = await page.locator('.w-volume').boundingBox(), bar = await page.locator('.w-volume .vb').boundingBox();
  expect(Math.round(bar.width)).toBe(Math.round(tile.width));
  expect(Math.round(bar.height)).toBe(Math.round(tile.height));
  await page.mouse.click(tile.x + tile.width * 0.9, tile.y + tile.height * 0.3);
  await expect(page.locator('.w-volume .vb-v')).toHaveText(/^(89|90|91)%$/);
  await page.locator('.w-volume .pomo-btns button').first().click({ trial: true });
});

test('another theme gets its own colours back', async ({ page }) => {
  await show(page);
  expect(await root(page, '--bg')).toMatch(/^#/);
  await show(page, { theme: 'graphite' });
  for (const name of ['--bg', '--card-rgb', '--text', '--tl-accent']) expect(await root(page, name)).toBe('');
});
