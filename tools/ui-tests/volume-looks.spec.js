// The Look option of the Volume widget: every look shows the level, takes a drag and fits its card.
const { test, expect } = require('@playwright/test');

const LOOKS = ['fill', 'line', 'knob', 'glass', 'segments'];
const SIZES = [[2, 2], [2, 3], [4, 2], [3, 6], [6, 3], [1, 3]];
async function show(page, widgets, display = {}, size = { width: 900, height: 412 }) {
  await page.setViewportSize(size);
  await page.goto('/panel/style.css');
  await page.evaluate(([widgets, display]) => {
    localStorage.clear();
    localStorage.setItem('pb-demo-config', JSON.stringify({ night: { enabled: false }, display: { idleReturnSec: 0, ...display }, pages: [{ id: 'a', title: 'A', widgets }, { id: 'b', title: 'B', widgets: [] }] }));
  }, [widgets, display]);
  await page.goto('/panel/');
  await expect(page.locator('.w-volume').first()).toBeVisible();
}
const one = (look, w = 3, h = 6) => [{ id: 'v', type: 'volume', x: 0, y: 0, w, h, options: { look } }];
const setLevel = (page, volume, muted = false) => page.evaluate(async ([volume, muted]) => {
  const m = await import('/panel/main.js');
  m.applyState({ ...m.D.state, ts: Date.now() + 500, audio: { volume, muted, canControl: true } });
}, [volume, muted]);
const value = (page) => page.locator('.vf').getAttribute('aria-valuenow').then(Number);

for (const look of LOOKS) {
  test(`${look}: everything stays inside the card at every size`, async ({ page }) => {
    for (const [w, h] of SIZES) {
      await show(page, one(look, w, h));
      await setLevel(page, 100);
      const out = await page.locator('.w-volume').evaluate((box) => {
        const b = box.getBoundingClientRect(), bad = [];
        const parts = [...box.querySelectorAll('.w-title, .vb-v, .vf, .vf-k, .pomo-btns button')].filter((n) => n.getBoundingClientRect().width > 0);
        for (const n of parts) { const r = n.getBoundingClientRect(); if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) bad.push(n.className); }
        const v = box.querySelector('.vb-v').getBoundingClientRect();
        for (const n of box.querySelectorAll('.pomo-btns button')) { const r = n.getBoundingClientRect(); if (r.width && r.left < v.right - 1 && r.right > v.left + 1 && r.top < v.bottom - 1 && r.bottom > v.top + 1) bad.push('value under a button'); }
        const f = box.querySelector('.vf').getBoundingClientRect();
        if (f.width < 24 || f.height < 24) bad.push(`face ${Math.round(f.width)}x${Math.round(f.height)}`);
        return bad;
      });
      expect(out, `${w}x${h}`).toEqual([]);
    }
  });

  test(`${look}: a drag sets the level, and a value that comes in meanwhile does not move it`, async ({ page }) => {
    await show(page, one(look));
    await setLevel(page, 40);
    await expect.poll(() => value(page)).toBe(40);
    const r = await page.locator('.vf').boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 45, { steps: 4 }); // up from the present level
    const track = look === 'knob' ? 180 : (await page.locator('.vf-t').boundingBox()).height;
    const want = Math.round(40 + 45 / track * 100);
    expect(Math.abs(await value(page) - want)).toBeLessThanOrEqual(1);
    await setLevel(page, 10);
    expect(Math.abs(await value(page) - want)).toBeLessThanOrEqual(1);
    await page.mouse.up();
    await expect(page.locator('.vb-v')).toHaveText(/%$/);
  });

  test(`${look}: the level can be seen in the light and the dark`, async ({ page }) => {
    for (const theme of ['default', 'white', 'tiles']) {
      await show(page, one(look), { theme });
      await setLevel(page, 60);
      const shown = await page.locator('.w-volume').evaluate(async (box) => {
        const { contrast } = await import('/panel/theme-engine.js');
        const hex = (c) => '#' + c.match(/\d+/g).slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('');
        const probe = document.createElement('i'); probe.style.color = 'var(--vf-c)'; box.append(probe);
        const c = getComputedStyle(probe).color; probe.remove();
        return contrast(hex(c), document.body.dataset.theme === 'white' ? '#f7f7f5' : '#14161a');
      });
      expect(shown, theme).toBeGreaterThanOrEqual(3);
    }
  });
}

test('the keys move the level and leave the page alone', async ({ page }) => {
  await show(page, one('line'));
  await setLevel(page, 40);
  await page.locator('.vf').focus();
  await page.keyboard.press('ArrowRight');
  expect(await value(page)).toBe(45);
  await page.keyboard.press('Home');
  expect(await value(page)).toBe(0);
  expect(await page.locator('#dots i').first().getAttribute('class')).toContain('on');
});

for (const look of LOOKS) test(`${look}: a touch does not make the sound jump, and the other way is the page's`, async ({ page }) => {
  await show(page, one(look));
  await setLevel(page, 40);
  await page.locator('.vf').click({ position: { x: 20, y: 60 } });
  expect(await value(page)).toBe(40);
  await expect(page.locator('.vf')).toHaveCSS('touch-action', 'pan-x');
  await show(page, one(look, 6, 2));
  await expect(page.locator('.vf')).toHaveCSS('touch-action', look === 'knob' ? 'pan-x' : 'pan-y');
});

for (const theme of ['default', 'tiles']) test(`the knob keeps its value in the middle and its buttons beside it in a wide card: ${theme}`, async ({ page }) => {
  await show(page, one('knob', 6, 2), { theme });
  const [face, val, mute] = await page.locator('.w-volume').evaluate((b) => ['.vf', '.vb-v', '.pomo-btns button'].map((s) => { const r = b.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width, r.height]; }));
  expect(Math.abs(face[0] - val[0])).toBeLessThan(2);
  expect(Math.abs(face[1] - val[1])).toBeLessThan(2);
  expect(mute[0]).toBeGreaterThan(face[0]);
  expect(Math.abs(mute[2] - mute[3])).toBeLessThan(1);
});

test('without the option, or with one nobody knows, the bar stays as it was', async ({ page }) => {
  for (const look of [undefined, 'bar', 'lava']) {
    await show(page, one(look));
    await expect(page.locator('.w-volume .vb')).toHaveCount(1);
    await expect(page.locator('.vf')).toHaveCount(0);
  }
});

for (const look of ['line', 'glass', 'segments']) test(`${look}: a small level card still has a track to drag`, async ({ page }) => {
  await show(page, one(look, 2, 2), {}, { width: 845, height: 411 });
  const out = await page.locator('.w-volume').evaluate((b) => { const r = (s) => b.querySelector(s).getBoundingClientRect(); return { track: r('.vf-t').width / b.clientWidth, gap: r('.vb-v').left - r('.w-title span').right }; });
  expect(out.track).toBeGreaterThan(0.6);
  expect(out.gap).toBeGreaterThan(2);
});
