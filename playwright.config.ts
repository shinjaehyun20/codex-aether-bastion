import { existsSync } from 'node:fs';
import { chromium, defineConfig } from '@playwright/test';

const systemChromium = '/usr/bin/chromium';
const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (
  !existsSync(chromium.executablePath()) && existsSync(systemChromium) ? systemChromium : undefined
);
const baseURL = 'http://127.0.0.1:4173';
const productionURL = 'http://127.0.0.1:4174/codex-aether-bastion/';
const localURL = 'http://127.0.0.1:8787/';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    trace: { mode: 'retain-on-failure', screenshots: false },
    launchOptions: {
      executablePath: chromiumExecutable,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
    },
  },
  projects: [
    { name: 'game', testIgnore: 'pwa.spec.ts' },
    { name: 'pwa-local', testMatch: 'pwa.spec.ts', use: { baseURL: localURL, serviceWorkers: 'allow' } },
    { name: 'pwa', testMatch: 'pwa.spec.ts', use: { baseURL: productionURL, serviceWorkers: 'allow' } },
  ],
  webServer: [
    {
      command: 'npm run build:e2e && npm run preview:e2e -- --host 127.0.0.1 --port 4173 --strictPort',
      url: baseURL,
      timeout: 90_000,
    },
    {
      command: 'npm run build -- --mode pages --outDir work/dist-pages && node tests/e2e/static-preview.mjs 4174 /codex-aether-bastion/ work/dist-pages',
      url: productionURL,
      timeout: 90_000,
    },
    {
      command: 'npm run build && node tests/e2e/static-preview.mjs 8787 /',
      url: localURL,
      timeout: 90_000,
    },
  ],
});
