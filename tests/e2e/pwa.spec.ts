import { expect, test } from '@playwright/test';

test('production service worker serves the game shell and assets offline', async ({ page, context, request, baseURL }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.location().url.includes('manifest.webmanifest?network-probe')) {
      errors.push(message.text());
    }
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
  const manifestURL = new URL(manifestHref!, page.url());
  const expectedScope = new URL('./', baseURL).href;
  for (const field of ['scope', 'start_url']) expect(new URL(manifest[field], manifestURL).href).toBe(expectedScope);
  expect(new URL(manifest.id, manifestURL.origin).href).toBe(expectedScope);
  for (const icon of manifest.icons) {
    const url = new URL(icon.src, manifestURL).href;
    expect(url.startsWith(expectedScope)).toBe(true);
    const response = await request.get(url);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toBe('image/png');
    const png = await response.body();
    expect(png.toString('ascii', 12, 16)).toBe('IHDR');
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
  }
  expect(manifest.icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ src: expect.any(String), sizes: '192x192' }),
    expect.objectContaining({ src: expect.any(String), sizes: '512x512', purpose: 'any' }),
    expect.objectContaining({ src: expect.any(String), sizes: '512x512', purpose: 'maskable' }),
  ]));

  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state))
    .toBe('activated');
  if (!await page.evaluate(() => !!navigator.serviceWorker.controller)) await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  const registrationScope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(registrationScope).toBe(expectedScope);
  // Validate Chromium's parsed install identity as well as the JSON manifest.
  const cdp = await context.newCDPSession(page);
  const install = await cdp.send('Page.getInstallabilityErrors');
  // Playwright's isolated context is off the record; Chromium vetoes installation there.
  expect(install.installabilityErrors.filter(error => error.errorId !== 'in-incognito')).toEqual([]);
  expect((await cdp.send('Page.getAppId')).appId).toBe(expectedScope);
  await page.reload({ waitUntil: 'load' });
  await expect(page.getByTestId('enter-game')).toBeVisible();
  await context.setOffline(true);
  const cached = await page.reload({ waitUntil: 'load' });
  expect(cached?.ok()).toBe(true);
  expect(cached?.fromServiceWorker()).toBe(true);
  // An uncached request to an existing file must fail even if the OS reports an active network adapter.
  const networkAvailable = await page.evaluate(async () => {
    try {
      await fetch('manifest.webmanifest?network-probe', { cache: 'no-store' });
      return true;
    } catch {
      return false;
    }
  });
  expect(networkAvailable).toBe(false);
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
