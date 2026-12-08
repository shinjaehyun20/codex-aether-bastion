import { expect, type Page } from '@playwright/test';

type Phase = 'idle' | 'wave' | 'boss' | 'victory' | 'defeat';
export type TowerKind = 'vulcan' | 'frost' | 'sunburst' | 'arc' | 'rail' | 'prism' | 'warden';
type Mode = 'campaign' | 'endless';
type Difficulty = 'easy' | 'normal' | 'hell';
type Quality = 'auto' | 'high' | 'low';
export type Snapshot = {
  phase: Phase;
  wave: number;
  stage: 'bastion' | 'canyon' | 'multiring';
  speed: 1 | 2 | 3;
  routes: number;
  pads: number;
  paused: boolean;
  elapsed: number;
  gold: number;
  coreHp: number;
  coreMaxHp: number;
  kills: number;
  remaining: number;
  mode: Mode;
  difficulty: Difficulty;
  score: { total: number };
  best: { score: number; wave: number };
  waveElapsed: number;
  contextLost: boolean;
  visibility: DocumentVisibilityState;
  lifecycleSuspended: boolean;
  metrics: {
    drawCalls: number;
    triangles: number;
    pixelRatio: number;
    postprocessing: boolean;
    passes: number;
    canvasPixels: number;
    renderPixels: number;
    shaderTextureReadsUpperBound: number;
    cpuSubmitMs: number;
    gpuMs: number | null;
    contextRestorations: number;
  };
  enemies: { kind: string; hp: number }[];
  towers: { padId: string; kind: TowerKind; level: number; branch?: 'power' | 'control' }[];
};

export type TestWindow = Window & {
  __BASTION_TEST__?: {
    samplePixels(): { distinct: number; nonBlack: number };
    snapshot(): Snapshot;
    advance(seconds: number): void;
    loseContext(): boolean;
    restoreContext(): boolean;
    sampleFrameTimes(samples: number[]): void;
    projectPad(id: string): { x: number; y: number; visible: boolean } | null;
  };
};

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  return errors;
}

export async function getState(page: Page): Promise<Snapshot> {
  return page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.snapshot());
}

export async function advance(page: Page, seconds: number): Promise<Snapshot> {
  return page.evaluate((duration) => {
    const game = (window as TestWindow).__BASTION_TEST__!;
    game.advance(duration);
    return game.snapshot();
  }, seconds);
}

export async function loadGame(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await expect(page).toHaveTitle(/Aether Bastion/i);
  await expect(page.getByTestId('game-canvas')).toBeVisible();
  await expect(page.getByTestId('title-overlay')).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof (window as TestWindow).__BASTION_TEST__?.samplePixels)).toBe('function');
}

export async function setQuality(page: Page, preference: Quality): Promise<void> {
  const quality = page.getByTestId('quality');
  for (let attempt = 0; attempt < 3 && await quality.getAttribute('data-quality') !== preference; attempt++) {
    await quality.click();
  }
  await expect(quality).toHaveAttribute('data-quality', preference);
}
