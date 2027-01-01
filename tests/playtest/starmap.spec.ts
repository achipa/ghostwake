import { expect, test } from '@playwright/test';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] }, reducedMotion: 'reduce' });

test('Pixi stays aligned with the SVG through tutorial and play, and falls back on context loss', async ({ page }) => {
  await page.goto('/');
  const map = page.getByRole('group', { name: 'Star map' });
  const proxima = map.getByRole('button', { name: 'Select Proxima b', exact: true });
  const canvas = page.locator('.ge-pixi-map canvas');
  await expect(map).toHaveAttribute('data-pixi', 'true');
  await expect(canvas).toBeVisible();
  await expect(proxima.locator('.ge-svg-art')).toHaveCSS('opacity', '0');
  const expectArtAtProxima = async () => {
    const capture = await page.screenshot({ scale: 'css' });
    const warmth = await proxima.locator('.ge-site-hit').evaluate(async (hit, png) => {
      if (!(hit instanceof SVGCircleElement)) throw new Error('Expected the Proxima b hit circle');
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const center = new DOMPoint().matrixTransform(hit.getScreenCTM()!);
      const { data } = context.getImageData(Math.round(center.x) - 2, Math.round(center.y) - 2, 5, 5);
      let total = 0;
      for (let i = 0; i < data.length; i += 4) total += data[i]! - data[i + 2]!;
      return total / 25;
    }, capture.toString('base64'));
    // Proxima's warm terrain, not the indigo nebula behind it.
    expect(warmth).toBeGreaterThan(20);
  };
  await expectArtAtProxima();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Earth at a glance' })).toBeVisible();
  await expectArtAtProxima();
  await page.getByRole('button', { name: 'Skip tutorial', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Earth at a glance' })).toHaveCount(0);
  await expectArtAtProxima();
  const scan = map.locator('[data-scan-ceiling]');
  await expect(scan).toBeVisible();
  await canvas.evaluate((element) => element.dispatchEvent(new Event('webglcontextlost')));
  await expect(canvas).toHaveCount(0);
  await expect(proxima.locator('.ge-svg-art')).toHaveCSS('opacity', '1');
  await expect(scan).toBeVisible();
});

test('the SVG map stays interactive when WebGL is unavailable at startup', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, canvas, args) {
        return /^webgl/.test(String(args[0])) ? null : Reflect.apply(target, canvas, args);
      },
    });
  });
  const fallback = page.waitForEvent('console', { predicate: (message) => message.text().includes('using SVG') });
  await page.goto('/?mission=first-contact');
  await fallback;
  const map = page.getByRole('group', { name: 'Star map' });
  await expect(map.locator('.ge-planet-body .ge-svg-art').first()).toHaveCSS('opacity', '1');
  await page.locator('.ge-map [data-asset]').first().press('Enter');
  await expect(map.getByRole('button', { pressed: true, name: / at Earth/ })).toHaveCount(1);
});

test('wheel zooms the map, right drag pans it, and wheel advances timeline ticks', async ({ page }) => {
  await page.goto('/?mission=first-contact');
  const map = page.getByRole('group', { name: 'Star map' });
  const initialViewBox = await map.getAttribute('viewBox');
  const chrome = page.locator('.ge-map-chrome .ge-map-code');
  const chromeBox = await chrome.boundingBox();
  const box = (await map.boundingBox())!;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(center.x, center.y);
  await page.mouse.wheel(0, -240);
  await expect(map).not.toHaveAttribute('viewBox', initialViewBox!);
  await expect(chrome).toBeVisible();
  expect(await chrome.boundingBox()).toEqual(chromeBox);
  const zoomedViewBox = await map.getAttribute('viewBox');
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(center.x + 120, center.y + 60, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await expect(map).not.toHaveAttribute('viewBox', zoomedViewBox!);

  const ruler = page.getByRole('slider', { name: 'Timeline position' });
  await expect(ruler).toHaveValue('1');
  await page.locator('.time-scroll').hover();
  await page.mouse.wheel(0, 100);
  await expect(ruler).toHaveValue('2');
});

test('timeline wheel exploration contracts when returning to an uncommanded tick', async ({ page }) => {
  await page.goto('/?mission=first-contact');
  const ruler = page.getByRole('slider', { name: 'Timeline position' });
  const rows = page.locator('.time-row');
  const timeline = page.locator('.time-scroll');
  await timeline.hover();
  await page.mouse.wheel(0, 100);
  await expect(ruler).toHaveValue('2');
  await page.mouse.wheel(0, 100);
  await expect(ruler).toHaveValue('3');
  await expect(rows).toHaveCount(4);
  await page.mouse.wheel(0, -100);
  await expect(ruler).toHaveValue('2');
  await expect(rows).toHaveCount(3);
});

test('Mission 2 outer planets have distinct shared SVG fallbacks', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, canvas, args) {
        return /^webgl/.test(String(args[0])) ? null : Reflect.apply(target, canvas, args);
      },
    });
  });
  await page.goto('/?mission=we-are-not-alone');
  const fallbacks = await Promise.all([
    'Luyten b', 'Teegarden b', 'Wolf 1061 c', 'Gliese 887 b', 'Tau Ceti e', 'Kapteyn b',
  ].map(async (name) => page.getByRole('button', { name: `Select ${name}` }).locator('.ge-svg-art').innerHTML()));
  expect(new Set(fallbacks).size).toBe(6);
});
