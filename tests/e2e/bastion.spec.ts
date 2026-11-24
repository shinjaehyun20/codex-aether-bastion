import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

type Phase = 'idle' | 'wave' | 'boss' | 'victory' | 'defeat';
type TowerKind = 'vulcan' | 'frost' | 'sunburst' | 'arc' | 'rail';
type Mode = 'campaign' | 'endless';
type Difficulty = 'easy' | 'normal' | 'hell';
type Quality = 'auto' | 'high' | 'low';
type Snapshot = {
  phase: Phase;
  wave: number;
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
  enemies: { kind: string; hp: number }[];
  towers: { padId: string; kind: TowerKind; level: number; branch?: 'power' | 'control' }[];
};

type TestWindow = Window & {
  __BASTION_TEST__?: {
    samplePixels(): { distinct: number; nonBlack: number };
    snapshot(): Snapshot;
    advance(seconds: number): void;
    sampleFrameTimes(samples: number[]): void;
    projectPad(id: string): { x: number; y: number; visible: boolean } | null;
  };
};

const screenshots = join(process.cwd(), 'docs', 'screenshots');

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  return errors;
}

async function getState(page: Page): Promise<Snapshot> {
  return page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.snapshot());
}

async function advance(page: Page, seconds: number): Promise<Snapshot> {
  return page.evaluate((duration) => {
    const game = (window as TestWindow).__BASTION_TEST__!;
    game.advance(duration);
    return game.snapshot();
  }, seconds);
}

async function capture(page: Page, name: string): Promise<void> {
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: join(screenshots, `${name}.png`), animations: 'disabled', caret: 'hide' });
}

async function loadGame(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page).toHaveTitle(/Aether Bastion/i);
  await expect(page.getByTestId('game-canvas')).toBeVisible();
  await expect(page.getByTestId('title-overlay')).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof (window as TestWindow).__BASTION_TEST__?.samplePixels)).toBe('function');
}

async function setQuality(page: Page, preference: Quality): Promise<void> {
  const quality = page.getByTestId('quality');
  for (let attempt = 0; attempt < 3 && await quality.getAttribute('data-quality') !== preference; attempt++) {
    await quality.click();
  }
  await expect(quality).toHaveAttribute('data-quality', preference);
}

test('renders a WebGL world, builds and upgrades, earns kill gold, pauses, restarts and reaches defeat', async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await page.addInitScript(() => localStorage.setItem('aether-bastion-quality', 'high'));
  await test.step('Read nonuniform pixels from a real WebGL frame', async () => {
    await loadGame(page);
    const pixels = await page.getByTestId('game-canvas').evaluate((canvas: HTMLCanvasElement) => {
      const gl = canvas.getContext('webgl2');
      if (!gl) throw new Error('The game canvas has no WebGL 2 context');
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) as string;
      return { ...(window as TestWindow).__BASTION_TEST__!.samplePixels(), renderer };
    });
    expect(pixels.nonBlack).toBeGreaterThan(16);
    expect(pixels.distinct).toBeGreaterThan(16);
    await testInfo.attach('WebGL pixel samples', { body: JSON.stringify(pixels), contentType: 'application/json' });
    console.info(`WebGL samples: ${pixels.distinct} distinct, ${pixels.nonBlack} non-black (${pixels.renderer})`);
    await capture(page, '01-title');
  });

  let afterBuilding = 0;
  await test.step('Build a tower through the on-screen construction slot', async () => {
    await page.getByTestId('enter-game').click();
    await expect(page.getByTestId('title-overlay')).toBeHidden();
    const initial = await getState(page);
    expect(initial.phase).toBe('idle');
    expect(initial.towers).toHaveLength(0);
    await page.getByTestId('build-vulcan').click();
    await page.getByTestId('pad-p01').click();
    await expect.poll(async () => (await getState(page)).towers).toEqual([
      expect.objectContaining({ padId: 'p01', kind: 'vulcan', level: 1 }),
    ]);
    afterBuilding = (await getState(page)).gold;
    expect(afterBuilding).toBeLessThan(initial.gold);
    await expect(page.getByTestId('gold')).toContainText(new RegExp(`\\b${afterBuilding}\\b`));
    const inspector = page.getByTestId('upgrade-panel');
    if (await inspector.isVisible()) await inspector.getByRole('button', { name: '강화 패널 닫기' }).click();
  });

  await test.step('Start a wave and earn gold by killing an enemy', async () => {
    await page.getByTestId('start-wave').click();
    await expect.poll(async () => (await getState(page)).phase).toBe('wave');
    const initialWave = await getState(page);
    expect(initialWave.wave).toBe(1);
    expect(initialWave.remaining).toBeGreaterThan(1);
    let combat = initialWave;
    for (let cycle = 0; cycle < 16 && combat.kills === initialWave.kills; cycle++) {
      combat = await advance(page, 2);
    }
    expect(combat.kills).toBeGreaterThan(initialWave.kills);
    expect(combat.remaining).toBeLessThan(initialWave.remaining);
    expect(combat.gold).toBeGreaterThan(afterBuilding);
    await expect.poll(async () => Number(await page.getByTestId('gold').textContent()))
      .toBeGreaterThanOrEqual(combat.gold);
    await expect(page.getByTestId('upgrade-panel')).toBeHidden();
    await capture(page, '02-combat');
  });

  await test.step('Open the tower inspector and buy a level', async () => {
    await page.getByTestId('pad-p01').click();
    await expect(page.getByTestId('upgrade-panel')).toBeVisible();
    await expect(page.getByTestId('upgrade-panel')).toContainText(/공격력.*사거리.*초당 공격/s);
    await expect(page.getByTestId('upgrade')).toBeEnabled();
    await expect(page.getByTestId('branch-alpha')).toBeVisible();
    await expect(page.getByTestId('branch-beta')).toBeVisible();
    await capture(page, '04-branches');
    const before = await getState(page);
    await page.getByTestId('upgrade').click();
    const after = await getState(page);
    expect(after.towers[0]?.level).toBe(2);
    expect(after.gold).toBeLessThan(before.gold);
  });

  await test.step('Freeze the game on pause and resume its clock', async () => {
    await page.getByTestId('pause').click();
    await expect(page.getByTestId('resume')).toBeVisible();
    const paused = await getState(page);
    expect(paused.paused).toBe(true);
    expect((await advance(page, 3)).elapsed).toBe(paused.elapsed);
    await page.getByTestId('resume').click();
    expect((await advance(page, 1)).elapsed).toBeGreaterThan(paused.elapsed);
  });

  await test.step('Restart without towers and lose through normal core damage', async () => {
    await page.getByTestId('restart').first().click();
    // A restart may return to the title or directly to the first planning period.
    if (await page.getByTestId('title-overlay').isVisible()) await page.getByTestId('enter-game').click();
    await expect.poll(async () => (await getState(page)).phase).toBe('idle');
    const reset = await getState(page);
    expect(reset.wave).toBe(0);
    expect(reset.towers).toHaveLength(0);
    expect(reset.kills).toBe(0);
    expect(reset.coreHp).toBe(reset.coreMaxHp);
    await page.getByTestId('start-wave').click();
    let lost = await getState(page);
    for (let cycle = 0; cycle < 12 && lost.phase !== 'defeat'; cycle++) lost = await advance(page, 15);
    expect(lost.phase).toBe('defeat');
    expect(lost.coreHp).toBe(0);
    expect(lost.kills).toBe(0);
    await expect(page.getByTestId('result')).toBeVisible();
    await expect(page.getByTestId('result-title')).toContainText(/방어 실패|패배|붕괴|defeat|lost/i);
  });
  expect(errors).toEqual([]);
});

test('orbits and zooms the battlefield, then casts both keyboard skills', async ({ page }) => {
  const errors = watchErrors(page);
  await loadGame(page);
  await page.getByTestId('enter-game').click();

  const project = () => page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.projectPad('p01'));
  const dragStart = await page.getByTestId('game-canvas').evaluate((canvas) => {
    const rect = canvas.getBoundingClientRect();
    for (const [xRatio, yRatio] of [[0.60, 0.40], [0.62, 0.50], [0.48, 0.38], [0.73, 0.58]]) {
      const x = rect.left + rect.width * xRatio;
      const y = rect.top + rect.height * yRatio;
      if (document.elementFromPoint(x, y) === canvas) return { x, y };
    }
    throw new Error('No unobstructed point on the world canvas');
  });

  const start = (await project())!;
  expect(start.visible).toBe(true);
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(dragStart.x + 105, dragStart.y + 24, { steps: 9 });
  await page.mouse.up({ button: 'right' });
  await expect.poll(async () => {
    const point = (await project())!;
    return Math.hypot(start.x - point.x, start.y - point.y);
  }).toBeGreaterThan(5);

  let previous = (await project())!;
  await expect.poll(async () => {
    const next = (await project())!;
    const distance = Math.hypot(previous.x - next.x, previous.y - next.y);
    previous = next;
    return distance;
  }, { intervals: [150, 250, 350] }).toBeLessThan(0.5);
  const orbited = previous;
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.wheel(0, -510);
  await expect.poll(async () => {
    const point = (await project())!;
    return Math.hypot(orbited.x - point.x, orbited.y - point.y);
  }).toBeGreaterThan(5);

  await page.keyboard.press('Space');
  await expect.poll(async () => (await getState(page)).phase).toBe('wave');
  const strikeCooldown = page.getByTestId('cooldown-strike');
  await page.keyboard.press('q');
  await expect(strikeCooldown).toHaveText('조준 중');
  const beforeStrike = await advance(page, 3.5);
  const strikePoint = await page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.projectPad('p07'));
  expect(strikePoint?.visible).toBe(true);
  await page.mouse.click(strikePoint!.x, strikePoint!.y);
  await expect(strikeCooldown).toHaveText(/^\d+초$/);
  const afterStrike = await getState(page);
  expect(afterStrike.kills).toBeGreaterThan(beforeStrike.kills);
  expect(afterStrike.gold).toBeGreaterThan(beforeStrike.gold);

  await page.keyboard.press('e');
  await expect(page.getByTestId('cooldown-stasis')).toHaveText(/^\d+초$/);
  expect(errors).toEqual([]);
});

async function advanceTo(page: Page, label: string, checkpoint: (state: Snapshot) => boolean): Promise<Snapshot> {
  let state = await getState(page);
  for (let cycle = 0; cycle < 25 && !checkpoint(state) && state.phase !== 'defeat'; cycle++) {
    state = await advance(page, 6);
  }
  expect(checkpoint(state), label).toBe(true);
  return state;
}

async function defendInitialWaves(page: Page): Promise<void> {
  const inspector = page.getByTestId('upgrade-panel');
  const closeInspector = async () => {
    if (await inspector.isVisible()) await inspector.getByRole('button', { name: '강화 패널 닫기' }).click();
  };
  const build = async (padId: string, kind: TowerKind) => {
    await closeInspector();
    await page.getByTestId(`build-${kind}`).click();
    await page.getByTestId(`pad-${padId}`).click();
    await expect.poll(async () => (await getState(page)).towers.find((tower) => tower.padId === padId))
      .toMatchObject({ kind, level: 1 });
  };
  const upgrade = async (padId: string, level: number) => {
    await closeInspector();
    await page.getByTestId(`pad-${padId}`).click();
    await page.getByTestId('upgrade').click();
    await expect.poll(async () => (await getState(page)).towers.find((tower) => tower.padId === padId)?.level).toBe(level);
  };
  await test.step('Build the opening formation and start the first wave', async () => {
    await build('p02', 'vulcan');
    await build('p03', 'frost');
    await build('p04', 'sunburst');
    await closeInspector();
    await page.getByTestId('start-wave').click();
  });

  const reinforcements: [padId: string, towerKindOrLevel: TowerKind | number][][] = [
    [['p02', 2], ['p04', 2], ['p03', 2], ['p09', 'vulcan']],
    [['p04', 3], ['p02', 3], ['p03', 3], ['p09', 2]],
    [['p09', 3], ['p12', 'sunburst'], ['p01', 'vulcan'], ['p01', 2]],
    [['p12', 2], ['p01', 3], ['p12', 3], ['p13', 'vulcan'], ['p13', 2], ['p08', 'sunburst']],
  ];

  for (let index = 0; index < reinforcements.length; index++) {
    const wave = index + 1;
    await test.step(`Clear wave ${wave} and reinforce the next line of defense`, async () => {
      // Every wave's scripted spawns span at least 51 seconds.
      await advance(page, 34);
      await advanceTo(page, `wave ${wave} completed`, (state) => state.wave > wave || (state.wave === wave && state.phase === 'idle'));
      for (const [padId, purchase] of reinforcements[index]) {
        if (typeof purchase === 'number') await upgrade(padId, purchase);
        else await build(padId, purchase);
      }
      await closeInspector();
    });
  }
}

test('clears all five waves through player controls and shows the boss bar and victory', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1100, height: 700 });
  await loadGame(page);
  await page.getByTestId('enter-game').click();
  await setQuality(page, 'low');
  await defendInitialWaves(page);
  await test.step('Track the boss on screen and win the campaign', async () => {
    const entry = await advanceTo(page, 'boss wave entered', (state) => state.phase === 'boss');
    const bossBar = page.getByRole('progressbar', { name: '균열의 군주 체력' });
    if (entry.waveElapsed < 30.7) await advance(page, 30.7 - entry.waveElapsed);
    await expect(bossBar).toBeVisible();
    await capture(page, '03-boss');
    const arrivalFaded = await page.evaluate(() => new Promise<boolean>((resolve) => {
      const game = (window as TestWindow).__BASTION_TEST__!;
      let previous = performance.now();
      const deadline = previous + 6500;
      let visualSeconds = 0;
      function frame(now: number) {
        visualSeconds += Math.min(0.05, (now - previous) / 1000);
        previous = now;
        const boss = game.snapshot().enemies.find((enemy) => enemy.kind === 'boss');
        if (!boss || now > deadline) resolve(false);
        else if (visualSeconds >= 1.15) resolve(boss.hp > 250);
        else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }));
    if (arrivalFaded) {
      await setQuality(page, 'high');
      if (await bossBar.isVisible()) await capture(page, '03-boss');
      await setQuality(page, 'low');
    }
    const won = await advanceTo(page, 'campaign won', (state) => state.phase === 'victory');
    await expect(page.getByTestId('result-title')).toHaveText('요새 방어 성공');
    expect(won.coreHp).toBeGreaterThan(0);
    expect(won.kills).toBeGreaterThan(100);
    expect(won.score.total).toBeGreaterThan(0);
    await expect(page.getByTestId('score-breakdown')).toBeVisible();
    expect(Number((await page.getByTestId('score-total').textContent())?.replace(/\D/g, ''))).toBe(won.score.total);
    expect(won.elapsed).toBeGreaterThanOrEqual(300);
    expect(won.elapsed).toBeLessThanOrEqual(600);
    await page.setViewportSize({ width: 1440, height: 900 });
    await capture(page, '05-result');
    console.info(`Campaign won: ${won.elapsed.toFixed(2)} simulation seconds, ${won.kills} kills, ${won.coreHp}/${won.coreMaxHp} core HP`);
  });
  expect(errors).toEqual([]);
});

test('endless mode defeats the fifth-wave boss, proceeds into wave six and retains a best record', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1100, height: 700 });
  await loadGame(page);
  await page.getByTestId('mode-endless').click();
  await page.getByTestId('enter-game').click();
  await expect.poll(async () => (await getState(page)).mode).toBe('endless');
  await setQuality(page, 'low');
  await defendInitialWaves(page);
  await advanceTo(page, 'fifth endless wave entered', (state) => state.wave === 5 && state.phase === 'boss');
  await advance(page, 49);
  const continued = await advanceTo(page, 'sixth endless wave started', (state) => state.wave >= 6);
  expect(continued.phase).not.toBe('victory');
  expect(continued.coreHp).toBeGreaterThan(0);
  expect(continued.score.total).toBeGreaterThan(0);
  await expect.poll(async () => (await getState(page)).best.wave).toBeGreaterThanOrEqual(5);
  const record = (await getState(page)).best;
  expect(record.score).toBeGreaterThanOrEqual(continued.score.total);

  await page.getByTestId('settings').click();
  await page.getByTestId('save-game').click();
  await page.reload();
  await page.getByTestId('mode-endless').click();
  await expect.poll(async () => Number((await page.getByTestId('best-score').textContent())?.replace(/\D/g, '')))
    .toBeGreaterThanOrEqual(record.score);
  await page.getByTestId('continue-game').click();
  const restored = await getState(page);
  expect(restored.mode).toBe('endless');
  expect(restored.wave).toBeGreaterThanOrEqual(6);
  expect(restored.best.score).toBeGreaterThanOrEqual(record.score);
  expect(restored.best.wave).toBeGreaterThanOrEqual(record.wave);
  console.info(`Endless: wave ${restored.wave}, score ${restored.score.total}, best ${restored.best.score}`);
  expect(errors).toEqual([]);
});

test('saves and restores an active difficulty, tower branch and battle, then clears the save', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1100, height: 700 });
  await loadGame(page);
  await page.getByTestId('difficulty-easy').click();
  await page.getByTestId('enter-game').click();
  await setQuality(page, 'low');
  await page.getByTestId('build-arc').click();
  await page.getByTestId('pad-p01').click();
  const before = await getState(page);
  await expect(page.getByTestId('branch-beta')).toBeEnabled();
  await page.getByTestId('branch-beta').click();
  const promoted = await getState(page);
  expect(promoted.towers).toEqual([expect.objectContaining({ padId: 'p01', kind: 'arc', level: 2, branch: 'control' })]);
  expect(promoted.gold).toBeLessThan(before.gold);
  await page.getByTestId('start-wave').click();
  await advance(page, 2);
  await page.getByTestId('settings').click();
  await expect(page.getByTestId('save-game')).toBeEnabled();
  await page.getByTestId('language').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const saved = await getState(page);
  expect(saved.phase).toBe('wave');
  expect(saved.wave).toBe(1);
  expect(saved.difficulty).toBe('easy');
  expect(saved.elapsed).toBeGreaterThanOrEqual(2);
  await page.getByTestId('save-game').click();

  await page.reload();
  await expect(page.getByTestId('title-overlay')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByTestId('continue-game').click();
  await expect(page.getByTestId('title-overlay')).toBeHidden();
  const restored = await getState(page);
  expect(restored).toMatchObject({
    phase: 'wave', wave: 1, difficulty: 'easy', mode: 'campaign', towers: saved.towers,
    gold: saved.gold, coreHp: saved.coreHp, score: saved.score,
  });
  expect(restored.elapsed).toBeGreaterThanOrEqual(saved.elapsed - 0.1);
  expect(restored.elapsed).toBeLessThan(saved.elapsed + 5);
  expect(restored.waveElapsed).toBeGreaterThanOrEqual(saved.waveElapsed - 0.1);

  await page.reload();
  await page.getByTestId('title-settings').click();
  await page.getByTestId('reset-save').click();
  await page.reload();
  const continuation = page.getByTestId('continue-game');
  await expect.poll(async () => await continuation.isVisible() && await continuation.isEnabled()).toBe(false);
  expect(errors).toEqual([]);
});

test.describe('automatic graphics scaling', () => {
  test.use({ viewport: { width: 990, height: 640 }, deviceScaleFactor: 2 });

  test('publishes measured FPS and changes render resolution without overriding a manual selection', async ({ page }) => {
    const errors = watchErrors(page);
    await loadGame(page);
    await page.getByTestId('enter-game').click();
    const quality = page.getByTestId('quality');
    await expect(quality).toHaveAttribute('data-quality', 'auto');
    const fps = page.getByTestId('fps-meter');
    await expect(fps).toBeVisible();
    await expect(fps).toContainText(/[1-9]\d*(?:\.\d+)?/);
    const measured = (await fps.textContent())?.trim();

    const sample = (milliseconds: number) => page.evaluate((frameTime) => {
      (window as TestWindow).__BASTION_TEST__!.sampleFrameTimes(Array<number>(800).fill(frameTime));
    }, milliseconds);
    const renderScale = () => page.getByTestId('game-canvas').evaluate((canvas: HTMLCanvasElement) =>
      canvas.width / canvas.getBoundingClientRect().width);

    await sample(9);
    await expect(quality).toHaveAttribute('data-effective-quality', 'high');
    const high = await renderScale();
    expect(high).toBeLessThan(2);
    await sample(68);
    await expect(quality).toHaveAttribute('data-effective-quality', 'low');
    await expect.poll(renderScale).toBeLessThan(high);
    const low = await renderScale();
    expect(low).toBeGreaterThan(0.75);

    await quality.click();
    await expect(quality).toHaveAttribute('data-quality', 'high');
    await sample(68);
    await expect(quality).toHaveAttribute('data-effective-quality', 'high');
    await quality.click();
    await expect(quality).toHaveAttribute('data-quality', 'low');
    await quality.click();
    await expect(quality).toHaveAttribute('data-quality', 'auto');
    console.info(`Auto quality: live ${measured}; render DPR ${high.toFixed(2)} → ${low.toFixed(2)}`);
    expect(errors).toEqual([]);
  });
});

test.describe('touch-sized viewport', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

  test('fits the battlefield, builds by tap and zooms with a two-finger pinch', async ({ page, context }) => {
    const errors = watchErrors(page);
    await loadGame(page);
    await page.getByTestId('enter-game').tap();
    const metrics = await page.evaluate(() => ({
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      height: window.innerHeight,
      canvasHeight: document.querySelector('canvas')?.getBoundingClientRect().height,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width);
    expect(metrics.canvasHeight).toBeGreaterThan(metrics.height / 2);
    await expect(page.getByTestId('core-hp')).toBeVisible();
    await expect(page.getByTestId('build-frost')).toBeVisible();
    for (const testId of ['sound', 'music']) {
      const toggle = page.getByTestId(testId);
      const original = await toggle.getAttribute('aria-pressed');
      expect(['true', 'false']).toContain(original);
      await toggle.tap();
      await expect(toggle).toHaveAttribute('aria-pressed', original === 'true' ? 'false' : 'true');
      await toggle.tap();
      await expect(toggle).toHaveAttribute('aria-pressed', original!);
    }
    await expect(page.getByTestId('quality')).toHaveAttribute('aria-label', /\S/);
    await page.getByTestId('build-frost').tap();
    await page.getByTestId('pad-p01').tap();
    await expect.poll(async () => (await getState(page)).towers).toEqual([
      expect.objectContaining({ padId: 'p01', kind: 'frost', level: 1 }),
    ]);
    const inspector = page.getByTestId('upgrade-panel');
    if (await inspector.isVisible()) await inspector.getByRole('button', { name: '강화 패널 닫기' }).tap();

    const projectionWidth = () => page.evaluate(() => {
      const game = (window as TestWindow).__BASTION_TEST__!;
      const left = game.projectPad('p02')!;
      const right = game.projectPad('p04')!;
      return Math.hypot(left.x - right.x, left.y - right.y);
    });
    const beforePinch = await projectionWidth();
    const fingers = await page.getByTestId('game-canvas').evaluate((canvas) => {
      const area = canvas.getBoundingClientRect();
      const x = [0.32, 0.68].map((fraction) => Math.round(area.left + area.width * fraction));
      for (const fraction of [0.48, 0.56, 0.42, 0.64]) {
        const y = Math.round(area.top + area.height * fraction);
        if (x.every((point) => document.elementFromPoint(point, y) === canvas)) {
          return x.map((point, index) => ({ x: point, y, id: index + 1 }));
        }
      }
      throw new Error('No unobstructed area for both touches on the world canvas');
    });
    const touch = await context.newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers });
    try {
      for (let move = 1; move <= 5; move++) {
        const spread = fingers.map(({ x, y, id }, index) => ({ x: x + move * 9 * (index === 0 ? -1 : 1), y, id }));
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: spread });
      }
    } finally {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    }
    await expect.poll(projectionWidth).toBeGreaterThan(beforePinch * 1.08);
    await page.getByTestId('start-wave').tap();
    await expect.poll(async () => (await getState(page)).phase).toBe('wave');
    await capture(page, '06-mobile');
    expect(errors).toEqual([]);
  });
});
