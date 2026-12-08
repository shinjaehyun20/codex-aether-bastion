import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { advance, getState, loadGame, watchErrors, type TestWindow } from './game-support'

async function capture(page: Page, name: string) {
  if (!process.env.AETHER_CAPTURE) return
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const pixels = await page.screenshot({ animations: 'disabled', caret: 'hide' })
  await sharp(pixels).webp({ quality: 84 }).toFile(join('docs', 'screenshots', name + '.webp'))
}

for (const [stage, pads] of [['bastion', 15], ['canyon', 13], ['multiring', 12]] as const) {
  test(`deploys on ${stage} with a valid route, preview and build sites`, async ({ page }) => {
    const errors = watchErrors(page)
    await loadGame(page)
    const card = page.getByTestId('stage-' + stage)
    await card.click()
    expect(await card.locator('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 100)).toBe(true)
    if (stage === 'bastion') await capture(page, 'v2-title')
    await page.getByTestId('enter-game').click()
    expect(await getState(page)).toMatchObject({ stage, routes: 3, pads, wave: 0 })
    await expect(page.getByTestId('wave-preview')).toBeVisible()
    await expect(page.getByTestId('pad-p01')).toBeVisible()
    const pixels = await page.evaluate(() => (window as TestWindow).__BASTION_TEST__!.samplePixels())
    expect(pixels.distinct).toBeGreaterThan(16)
    await page.getByTestId('start-wave').click()
    const active = await advance(page, 4)
    expect(active.enemies.length).toBeGreaterThan(0)
    if (stage !== 'bastion') await capture(page, 'v2-' + stage)
    expect(errors).toEqual([])
  })
}

test('links Prism to Sunburst, records discoveries, freezes the codex and restores 3× combat', async ({ page }) => {
  test.setTimeout(150_000)
  const errors = watchErrors(page)
  await loadGame(page)
  await page.getByTestId('stage-canyon').click()
  await page.getByTestId('enter-game').click()
  for (const [kind, pad] of [['sunburst','p02'], ['prism','p01']]) {
    await page.getByTestId('build-' + kind).click()
    await page.getByTestId('pad-' + pad).click()
    if (kind === 'prism') {
      await expect(page.getByTestId('synergy-active')).toContainText(/광선 융합.*×1\.2/)
      await capture(page, 'v2-synergy')
    }
    await page.locator('#close-inspector').click()
  }
  await page.getByTestId('speed-toggle').click()
  expect((await getState(page)).speed).toBe(2)
  await page.keyboard.press('x')
  expect((await getState(page)).speed).toBe(3)
  await capture(page, 'v2-wave-preview')
  await page.getByTestId('start-wave').click()
  const ratio = await page.evaluate(() => new Promise<number>(resolve => {
    requestAnimationFrame(start => {
      const game = (window as TestWindow).__BASTION_TEST__!
      const initial = game.snapshot().elapsed
      function sample(now: number) {
        if (now - start < 500) requestAnimationFrame(sample)
        else resolve((game.snapshot().elapsed - initial) * 1000 / (now - start))
      }
      requestAnimationFrame(sample)
    })
  }))
  expect(ratio).toBeGreaterThan(2.7)
  expect(ratio).toBeLessThan(3.3)
  await page.keyboard.press('c')
  const codex = page.getByTestId('codex-panel')
  await expect(codex).toBeVisible()
  const frozen = await getState(page)
  await page.getByTestId('codex-entry-prism').click()
  await expect(codex.locator('.entry-stats')).toContainText('사거리')
  await capture(page, 'v2-codex')
  await page.getByTestId('codex-tab-enemies').click()
  await expect(page.getByTestId('codex-entry-phaser')).toBeVisible()
  await page.getByTestId('codex-tab-stages').click()
  expect((await advance(page, 7)).elapsed).toBe(frozen.elapsed)
  await page.keyboard.press('Escape')
  await expect(codex).toBeHidden()
  await page.getByTestId('settings').click()
  await page.getByTestId('save-game').click()
  await page.reload()
  await page.getByTestId('continue-game').click()
  expect(await getState(page)).toMatchObject({ stage: 'canyon', speed: 3, towers: frozen.towers, phase: 'wave' })
  await page.getByTestId('settings').click()
  await page.getByTestId('settings-codex').click()
  await expect(codex).toBeVisible()
  await page.getByTestId('codex-close').click()
  await expect(page.getByTestId('settings-panel')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('pause').click()
  await page.locator('#pause-settings').click()
  await page.getByTestId('save-game').click()
  await page.reload()
  await page.getByTestId('continue-game').click()
  const paused = await getState(page)
  expect(paused).toMatchObject({ speed: 3, paused: true, stage: 'canyon' })
  expect((await advance(page, 2)).elapsed).toBe(paused.elapsed)
  await page.getByTestId('resume').click()
  await page.getByTestId('settings').click()
  await page.getByTestId('settings-restart').click()
  await expect(page.getByTestId('start-wave')).toBeFocused()
  expect(await getState(page)).toMatchObject({ stage: 'canyon', speed: 3, wave: 0, towers: [] })
  expect(errors).toEqual([])
})

test('continues an authentic v1 save during the fifth-wave boss', async ({ page }) => {
  const saved = await readFile('tests/fixtures/v1-bastion-boss.json', 'utf8')
  await page.addInitScript(serialized => localStorage.setItem('aether-bastion-save-v2', serialized), saved)
  await loadGame(page)
  await page.getByTestId('continue-game').click()
  const restored = await getState(page)
  expect(restored).toMatchObject({ stage: 'bastion', speed: 1, phase: 'boss', wave: 5 })
  expect(restored.kills).toBeGreaterThanOrEqual(122)
  expect(restored.towers.length).toBeGreaterThanOrEqual(7)
  expect((await advance(page, 0.5)).elapsed).toBeGreaterThan(restored.elapsed)
})
