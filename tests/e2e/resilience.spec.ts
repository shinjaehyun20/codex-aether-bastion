import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { advance, getState, loadGame, setQuality, watchErrors } from './game-support';
import type { TestWindow } from './game-support';

async function startDefendedWave(page: Page, quality: 'high' | 'low' = 'low', url = '/') {
  await loadGame(page, url);
  await page.getByTestId('enter-game').click();
  await setQuality(page, quality);
  await page.getByTestId('build-vulcan').click();
  await page.getByTestId('pad-p01').click();
  const inspector = page.getByTestId('upgrade-panel');
  if (await inspector.isVisible()) await inspector.getByRole('button', { name: '강화 패널 닫기' }).click();
  const built = await getState(page);
  expect(built.towers).toEqual([expect.objectContaining({ padId: 'p01', kind: 'vulcan', level: 1 })]);
  await page.getByTestId('start-wave').click();
  const started = await advance(page, 1);
  expect(started.phase).toBe('wave');
  return started;
}

async function framebuffer(page: Page) {
  return page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.samplePixels());
}

const canvasDimensions = (page: Page) => page.getByTestId('game-canvas').evaluate((canvas: HTMLCanvasElement) => {
  const css = canvas.getBoundingClientRect();
  return { cssWidth: css.width, cssHeight: css.height, bufferWidth: canvas.width, bufferHeight: canvas.height };
});

test('resizes the WebGL drawing buffer and pad projections during a live wave', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1140, height: 760 });
  const started = await startDefendedWave(page);
  const before = await canvasDimensions(page);
  const originalPad = await page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.projectPad('p01'));

  await page.setViewportSize({ width: 920, height: 610 });
  await expect.poll(async () => {
    const frame = await canvasDimensions(page);
    return [frame.cssWidth, frame.cssHeight, frame.bufferWidth < before.bufferWidth, frame.bufferHeight < before.bufferHeight];
  }).toEqual([920, 610, true, true]);
  const resized = await canvasDimensions(page);
  expect(resized.bufferWidth / resized.cssWidth).toBeCloseTo(before.bufferWidth / before.cssWidth, 2);
  const movedPad = await page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.projectPad('p01'));
  expect(originalPad?.visible).toBe(true);
  expect(movedPad?.visible).toBe(true);
  expect(Math.hypot(originalPad!.x - movedPad!.x, originalPad!.y - movedPad!.y)).toBeGreaterThan(40);
  const pixels = await framebuffer(page);
  expect(pixels.distinct).toBeGreaterThan(16);
  expect(pixels.nonBlack).toBeGreaterThan(16);
  await page.getByTestId('pad-p01').click();
  await expect(page.getByTestId('upgrade-panel')).toBeVisible();
  const after = await getState(page);
  expect(after.phase).toBe('wave');
  expect(after.wave).toBe(started.wave);
  expect(after.towers).toEqual(started.towers);
  console.info(`Resize: ${before.bufferWidth}×${before.bufferHeight} → ${resized.bufferWidth}×${resized.bufferHeight}, ${pixels.distinct} distinct colors`);
  expect(errors).toEqual([]);
});

test('returns from a background tab without fast-forwarding the live wave', async ({ baseURL }, testInfo) => {
  expect(baseURL).toBeTruthy();
  const profile = await mkdtemp(join(tmpdir(), 'aether-tab-test-'));
  const options = testInfo.project.use.launchOptions;
  const chrome = spawn(options?.executablePath ?? chromium.executablePath(), [
    '--headless', '--no-sandbox', '--no-first-run', '--disable-background-networking',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, ...(options?.args ?? []), 'about:blank',
  ], { stdio: 'ignore' });
  const closed = new Promise<void>((resolve) => chrome.once('close', () => resolve()));
  let launchError: Error | undefined;
  chrome.on('error', (error) => { launchError = error; });
  let browser: Browser | undefined;
  try {
    let port = '';
    await expect.poll(async () => {
      if (launchError) throw launchError;
      if (chrome.exitCode !== null) throw new Error(`Chromium exited with code ${chrome.exitCode}`);
      port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8')
        .then((content) => content.split('\n')[0], () => '');
      return port;
    }).toMatch(/^\d+$/);
    // Normal Playwright connections emulate a focused page. This isolated browser retains native tab visibility.
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { noDefaults: true });
    const context = browser.contexts()[0];
    const page = context.pages()[0] ?? await context.newPage();
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1000, height: 670 });
    const started = await startDefendedWave(page, 'low', baseURL);
    const other = await context.newPage();
    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('visible');
    await page.evaluate(() => {
      const events: { state: DocumentVisibilityState; trusted: boolean }[] = [];
      Object.assign(window, { __visibilityEvents: events });
      document.addEventListener('visibilitychange', (event) => events.push({ state: document.visibilityState, trusted: event.isTrusted }));
    });
    await other.bringToFront();
    await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('hidden');
    const parked = await getState(page);
    expect(parked.visibility).toBe('hidden');
    expect(parked.lifecycleSuspended).toBe(true);
    await page.waitForTimeout(1500);
    expect((await getState(page)).elapsed).toBe(parked.elapsed);

    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('visible');
    await expect.poll(async () => (await getState(page)).elapsed).toBeGreaterThan(parked.elapsed);
    const resumed = await getState(page);
    expect(resumed.lifecycleSuspended).toBe(false);
    expect(resumed.elapsed - parked.elapsed).toBeLessThan(1.4);
    expect(resumed.wave).toBe(started.wave);
    expect(resumed.towers).toEqual(started.towers);
    const visibility = await page.evaluate(() => (window as Window & { __visibilityEvents?: unknown }).__visibilityEvents);
    expect(visibility).toEqual([
      { state: 'hidden', trusted: true }, { state: 'visible', trusted: true },
    ]);
    console.info(`Native tabs: trusted hidden→visible, simulation time advanced ${(resumed.elapsed - parked.elapsed).toFixed(2)}s after 1.5s hidden`);
    expect(errors).toEqual([]);
  } finally {
    await browser?.close();
    chrome.kill();
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 2 });
  }
});

test.describe('forced graphics budget', () => {
  test.use({ viewport: { width: 990, height: 640 }, deviceScaleFactor: 2 });

  test('uses one measured pass and a smaller framebuffer in explicit low mode', async ({ page }) => {
    const errors = watchErrors(page);
    await loadGame(page);
    await page.getByTestId('enter-game').click();
    await setQuality(page, 'high');
    await expect.poll(async () => (await getState(page)).metrics.passes).toBeGreaterThan(1);
    const high = (await getState(page)).metrics;
    const large = await canvasDimensions(page);
    expect(high.postprocessing).toBe(true);
    expect(high.shaderTextureReadsUpperBound).toBeGreaterThan(0);
    expect(high.drawCalls).toBeGreaterThan(0);

    await setQuality(page, 'low');
    await expect.poll(async () => (await getState(page)).metrics.passes).toBe(1);
    const low = (await getState(page)).metrics;
    const small = await canvasDimensions(page);
    expect(low.postprocessing).toBe(false);
    expect(low.shaderTextureReadsUpperBound).toBe(0);
    expect(low.pixelRatio).toBeLessThan(high.pixelRatio);
    expect(low.renderPixels).toBe(small.bufferWidth * small.bufferHeight);
    expect(high.canvasPixels).toBe(large.bufferWidth * large.bufferHeight);
    expect(high.renderPixels).toBeGreaterThan(high.canvasPixels);
    expect(low.renderPixels / high.renderPixels).toBeLessThan(0.5);
    expect((await framebuffer(page)).distinct).toBeGreaterThan(16);
    await page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.sampleFrameTimes(Array<number>(800).fill(9)));
    await expect(page.getByTestId('quality')).toHaveAttribute('data-effective-quality', 'low');
    await page.reload();
    await page.getByTestId('enter-game').click();
    await expect(page.getByTestId('quality')).toHaveAttribute('data-quality', 'low');
    console.info(`Forced low: ${high.passes}→${low.passes} passes, ${high.renderPixels}→${low.renderPixels} pixels`);
    expect(errors).toEqual([]);
  });
});

test('discards malformed save data and can subsequently resume a fresh valid save', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1100, height: 700 });
  await loadGame(page);
  await page.evaluate(() => localStorage.setItem('aether-bastion-save-v2', '{"phase":'));
  await page.reload();
  await expect(page.getByTestId('save-recovery')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('aether-bastion-save-v2'))).toBeNull();
  const continuation = page.getByTestId('continue-game');
  await expect.poll(async () => await continuation.isVisible() && await continuation.isEnabled()).toBe(false);
  await page.getByTestId('enter-game').click();
  const empty = await getState(page);
  expect(empty.wave).toBe(0);
  expect(empty.phase).toBe('idle');
  expect(empty.towers).toHaveLength(0);
  await setQuality(page, 'low');
  await page.getByTestId('build-vulcan').click();
  await page.getByTestId('pad-p01').click();
  expect((await getState(page)).gold).toBeLessThan(empty.gold);
  await page.reload();
  await expect(page.getByTestId('save-recovery')).toBeHidden();
  await continuation.click();
  expect((await getState(page)).towers).toEqual([expect.objectContaining({ padId: 'p01', kind: 'vulcan' })]);
  expect(errors).toEqual([]);
});

test('changes live and accessible language, persists through reload, and switches back', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1100, height: 700 });
  await loadGame(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await page.getByTestId('enter-game').click();
  await setQuality(page, 'low');
  await expect(page.getByTestId('start-wave')).toContainText('웨이브 시작');
  await page.getByTestId('settings').click();
  const settings = page.getByTestId('settings-panel');
  await settings.getByTestId('language').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(settings).toHaveAccessibleName('Settings');
  await settings.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByTestId('start-wave')).toContainText('Start wave');
  await expect(page.getByTestId('build-vulcan')).toContainText('Vulcan');
  await page.getByTestId('start-wave').click();
  await expect(page.getByTestId('start-wave')).toContainText('Wave in progress');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('difficulty-easy')).toHaveText('Easy');
  await page.getByTestId('title-settings').click();
  await settings.getByTestId('language').selectOption('ko');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await settings.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(page.getByTestId('difficulty-easy')).toHaveText('쉬움');
  expect(errors).toEqual([]);
});

test('recovers natively from WEBGL_lose_context and redraws the same active game', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1000, height: 670 });
  const started = await startDefendedWave(page, 'high');
  const canvas = page.getByTestId('game-canvas');
  const supportsLoss = await canvas.evaluate((element: HTMLCanvasElement) => {
    const gl = element.getContext('webgl2');
    const events: { type: string; trusted: boolean }[] = [];
    Object.assign(window, { __contextTest: { canvas: element, gl, events } });
    for (const type of ['webglcontextlost', 'webglcontextrestored']) {
      element.addEventListener(type, (event) => events.push({ type, trusted: event.isTrusted }));
    }
    return !!gl?.getExtension('WEBGL_lose_context');
  });
  test.skip(!supportsLoss, 'Chromium driver does not expose WEBGL_lose_context');
  const initial = await framebuffer(page);
  expect(initial.distinct).toBeGreaterThan(16);
  const recovery = page.getByTestId('graphics-recovery');
  expect(await page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.loseContext())).toBe(true);
  await expect(recovery).toBeVisible();
  const lost = await getState(page);
  expect(lost.contextLost).toBe(true);
  expect(await canvas.evaluate((element: HTMLCanvasElement) => element.getContext('webgl2')?.isContextLost())).toBe(true);
  await mkdir('work', { recursive: true });
  await page.screenshot({ path: 'work/07-context-recovery.png', animations: 'disabled' });
  await page.setViewportSize({ width: 920, height: 610 });
  await page.waitForTimeout(1100);
  expect((await getState(page)).elapsed).toBe(lost.elapsed);

  expect(await page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.restoreContext())).toBe(true);
  await expect(recovery).toBeHidden();
  await expect.poll(async () => (await getState(page)).elapsed).toBeGreaterThan(lost.elapsed);
  const recovered = await getState(page);
  expect(recovered.contextLost).toBe(false);
  expect(recovered.phase).toBe(started.phase);
  expect(recovered.wave).toBe(started.wave);
  expect(recovered.towers).toEqual(started.towers);
  expect(recovered.score).toEqual(lost.score);
  expect(recovered.gold).toBe(lost.gold);
  const native = await canvas.evaluate((element: HTMLCanvasElement) => {
    const current = element.getContext('webgl2');
    const record = (window as Window & { __contextTest?: { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; events: unknown[] } }).__contextTest;
    return { sameCanvas: record?.canvas === element, sameContext: record?.gl === current, isLost: current?.isContextLost(), events: record?.events };
  });
  expect(native).toEqual({
    sameCanvas: true, sameContext: true, isLost: false,
    events: [{ type: 'webglcontextlost', trusted: true }, { type: 'webglcontextrestored', trusted: true }],
  });
  const restored = await framebuffer(page);
  expect(restored.distinct).toBeGreaterThan(16);
  expect(restored.nonBlack).toBeGreaterThan(16);
  const restoredFrame = await canvasDimensions(page);
  expect(restoredFrame).toEqual({ cssWidth: 920, cssHeight: 610, bufferWidth: 920, bufferHeight: 610 });
  const metrics = (await getState(page)).metrics;
  expect(metrics.postprocessing).toBe(true);
  expect(metrics.contextRestorations).toBeGreaterThan(started.metrics.contextRestorations);
  console.info(`Native WebGL restoration: ${initial.distinct}→${restored.distinct} distinct colors`);
  expect(errors).toEqual([]);
});
