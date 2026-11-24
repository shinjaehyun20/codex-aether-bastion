import { expect, test } from '@playwright/test';

test('production service worker serves the game shell and assets offline', async ({ page, context, request }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('./');
  await expect(page).toHaveTitle(/Aether Bastion/i);
  await expect(page.getByTestId('title-overlay')).toBeVisible();
  expect(await page.evaluate(() => '__BASTION_TEST__' in window)).toBe(false);
  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute('href', /manifest/);
  const manifestHref = await manifestLink.getAttribute('href');
  const response = await request.get(new URL(manifestHref!, page.url()).href);
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest.name).toMatch(/Aether Bastion/i);
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ src: expect.any(String), sizes: '192x192' }),
    expect.objectContaining({ src: expect.any(String), sizes: '512x512' }),
  ]));

  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state))
    .toBe('activated');
  if (!await page.evaluate(() => !!navigator.serviceWorker.controller)) await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  const cached = await page.reload({ waitUntil: 'load' });
  expect(cached?.ok()).toBe(true);
  expect(cached?.fromServiceWorker()).toBe(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expect(page.getByTestId('title-overlay')).toBeVisible();
  const canvas = page.getByTestId('game-canvas');
  expect(await canvas.evaluate((element: HTMLCanvasElement) => element.getContext('webgl2')?.drawingBufferWidth ?? 0))
    .toBeGreaterThan(100);
  await page.getByTestId('enter-game').click();
  const gold = page.getByTestId('gold');
  const before = Number(await gold.textContent());
  await page.getByTestId('build-vulcan').click();
  await page.getByTestId('pad-p01').click();
  await expect.poll(async () => Number(await gold.textContent())).toBeLessThan(before);
  await page.getByTestId('start-wave').click();
  await expect(page.getByTestId('wave')).toHaveText('1');
  expect(errors).toEqual([]);
});
