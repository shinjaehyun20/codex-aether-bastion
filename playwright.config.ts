import { existsSync } from 'node:fs';
import { chromium, defineConfig } from '@playwright/test';

const systemChromium = '/usr/bin/chromium';
const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? (
  !existsSync(chromium.executablePath()) && existsSync(systemChromium) ? systemChromium : undefined
);
const baseURL = 'http://127.0.0.1:4173';
const productionURL = 'http://127.0.0.1:4174/aether-bastion/';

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
    { name: 'game', testMatch: ['bastion.spec.ts', 'resilience.spec.ts'] },
    { name: 'pwa', testMatch: 'pwa.spec.ts', use: { baseURL: productionURL, serviceWorkers: 'allow' } },
  ],
  webServer: [
    {
      command: 'npm run build:e2e && npm run preview:e2e -- --host 127.0.0.1 --port 4173 --strictPort',
      url: baseURL,
      timeout: 90_000,
    },
    {
      command: 'npm run build && node tests/e2e/static-preview.mjs 4174 /aether-bastion/',
      url: productionURL,
      timeout: 90_000,
    },
  ],
});
