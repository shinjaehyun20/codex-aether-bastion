// Build: npx vite build --mode e2e --outDir work/cycle3-profile/dist
// Run: node tests/e2e/profile-render.mjs --require-transitions
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    dist: { type: 'string', default: 'work/cycle3-profile/dist' },
    out: { type: 'string', default: 'work/cycle3-profile/profile.json' },
    'history-screenshot': { type: 'string' },
    'require-transitions': { type: 'boolean', default: false },
  },
});

async function serve(directory) {
  const root = resolve(directory);
  assert.ok(existsSync(resolve(root, 'index.html')), 'Build the e2e bundle first or pass --url.');
  const types = {
    '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
    '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
  };
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    const file = resolve(root, '.' + pathname.replace(/\/$/, '/index.html'));
    if (!file.startsWith(root + sep)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const content = await readFile(file);
      response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(content);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((ready, reject) => server.once('error', reject).listen(0, '127.0.0.1', ready));
  return server;
}

function timing(values) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  return {
    count: values.length,
    min: values[0],
    median: Number(((values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2).toFixed(2)),
    max: values.at(-1),
  };
}

function summarize(rows, frozen) {
  // A timer query may become available after switching tiers. Associate it only with
  // the recorded frame that submitted it, and never count repeated samples twice.
  const gpuByFrame = new Map();
  for (const { metrics } of rows) {
    if (metrics.gpuFrame !== null && metrics.gpuMs !== null) gpuByFrame.set(metrics.gpuFrame, metrics.gpuMs);
  }
  const frozenRows = rows.filter(row => row.paused && row.elapsed === frozen.elapsed);
  return ['high', 'medium', 'low'].map(tier => {
    const sampled = frozenRows.filter(row => row.tier === tier);
    const steady = sampled.slice(1).filter(row => !row.metrics.shadowRefresh);
    const representative = (steady.at(-1) ?? sampled.at(-1))?.metrics ?? null;
    const gpuQueries = sampled.filter(row => gpuByFrame.has(row.metrics.frame))
      .map(row => ({ frame: row.metrics.frame, milliseconds: gpuByFrame.get(row.metrics.frame) }));
    const budget = representative && Object.fromEntries([
      'drawCalls', 'triangles', 'passes', 'renderPixels', 'worldPixels', 'canvasPixels', 'postPixels',
      'shaderTextureReadsLowerBound', 'shaderTextureReadsUpperBound', 'pixelRatio',
    ].map(metric => [metric, representative[metric]]));
    return {
      tier, frames: sampled.length, steadyFrames: steady.length, budget,
      firstFrameCpuMs: sampled[0]?.metrics.cpuFrameMs ?? null,
      firstFrameSubmitMs: sampled[0]?.metrics.cpuSubmitMs ?? null,
      cpuFrameMs: timing(steady.map(row => row.metrics.cpuFrameMs)),
      cpuSubmitMs: timing(steady.map(row => row.metrics.cpuSubmitMs)),
      gpuMs: timing(gpuQueries.map(query => query.milliseconds)), gpuQueries,
    };
  });
}

const server = values.url ? null : await serve(values.dist);
const url = values.url ?? `http://127.0.0.1:${server.address().port}/`;
const systemChromium = process.platform === 'linux' && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
  (!existsSync(chromium.executablePath()) ? systemChromium : undefined);
let browser;

try {
  browser = await chromium.launch({
    executablePath,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    localStorage.setItem('aether-bastion-quality', 'high');
    localStorage.setItem('aether-bastion-sound', 'off');
    localStorage.setItem('aether-bastion-music', 'off');
  });
  await page.goto(url);
  await page.waitForFunction(() => !!window.__BASTION_TEST__);
  const renderer = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      driver: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      timerExtension: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
      devicePixelRatio: window.devicePixelRatio,
    };
  });
  await page.getByTestId('difficulty-easy').click();
  await page.getByTestId('enter-game').click();
  for (const id of ['p01', 'p02', 'p03', 'p04', 'p05']) {
    await page.getByTestId('build-frost').click();
    await page.getByTestId('pad-' + id).click();
    await page.locator('#close-inspector').click();
  }
  const snapshot = () => page.evaluate(() => window.__BASTION_TEST__.snapshot());
  await page.evaluate(() => {
    window.renderProfile = [];
    let previous = null;
    function collect() {
      const state = window.__BASTION_TEST__.snapshot();
      if (state.metrics.frame !== previous) {
        window.renderProfile.push({
          at: performance.now(), paused: state.paused, elapsed: state.elapsed, tier: state.effectiveQuality,
          fps: state.fps, enemyCount: state.enemyCount, metrics: state.metrics,
        });
        previous = state.metrics.frame;
      }
      if (window.renderProfile.length < 1200) requestAnimationFrame(collect);
    }
    requestAnimationFrame(collect);
  });
  await page.getByTestId('start-wave').click();
  await page.waitForFunction(() => window.__BASTION_TEST__.snapshot().enemyCount >= 3, {}, { timeout: 30_000 });
  await page.getByTestId('pause').click();
  await page.locator('#pause-settings').click();
  const frozen = await snapshot();
  assert.equal(frozen.phase, 'wave');
  assert.equal(frozen.towers.length, 5);
  assert.equal(frozen.paused, true);
  await page.waitForFunction(() => window.renderProfile.filter(row => row.paused && row.tier === 'high').length >= 18,
    {}, { timeout: 30_000 });
  await page.getByTestId('quality-select').selectOption('auto');
  await page.waitForFunction(
    () => window.__BASTION_TEST__.snapshot().qualityLog.some(entry => entry.from === 'medium' && entry.to === 'low' && entry.source === 'observed'),
    {}, { timeout: 15_000 },
  ).catch(() => {});
  if (values['history-screenshot']) {
    await page.locator('details.quality-history summary').click();
    await page.screenshot({ path: values['history-screenshot'] });
  }
  if ((await snapshot()).effectiveQuality !== 'low') {
    await page.getByTestId('quality-select').selectOption('low');
  }
  await page.waitForFunction(() => window.renderProfile.filter(row => row.paused && row.tier === 'low').length >= 24,
    {}, { timeout: 30_000 });
  const final = await snapshot();
  const rows = await page.evaluate(() => window.renderProfile);
  assert.equal(final.elapsed, frozen.elapsed);
  assert.deepEqual(final.towers, frozen.towers);
  assert.deepEqual(final.enemies, frozen.enemies);
  const observations = final.qualityLog.filter(entry => entry.source === 'observed');
  const summary = {
    browser: browser.version(), viewport: [1440, 900], renderer,
    mode: 'Forced SwiftShader. Observed frame times are software- and sandbox-specific.',
    scenario: { wave: frozen.wave, difficulty: frozen.difficulty, paused: true,
      elapsed: frozen.elapsed, towers: frozen.towers, enemyCount: frozen.enemyCount },
    observations, tiers: summarize(rows, frozen), errors,
  };
  await mkdir(dirname(values.out), { recursive: true });
  await writeFile(values.out, JSON.stringify({ ...summary, frames: rows }, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  if (values['require-transitions']) {
    assert.ok(observations.some(entry => entry.from === 'high' && entry.to === 'medium'));
    assert.ok(observations.some(entry => entry.from === 'medium' && entry.to === 'low'));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server) await new Promise(done => server.close(done));
}
