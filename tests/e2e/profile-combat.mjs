// Start the E2E preview first. An optional checkpoint selects an already active encounter.
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const [url = 'http://127.0.0.1:4173/', checkpoint] = process.argv.slice(2)
const systemBrowser = process.platform === 'linux' && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
  (existsSync(chromium.executablePath()) ? undefined : systemBrowser)

const browser = await chromium.launch({
  executablePath,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
})
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 1 })
  await page.goto(url)
  const saved = checkpoint ? await readFile(checkpoint, 'utf8') : null
  await page.evaluate(serialized => {
    localStorage.setItem('aether-bastion-quality', 'low')
    localStorage.setItem('aether-bastion-music', 'off')
    localStorage.setItem('aether-bastion-sound', 'off')
    if (serialized) localStorage.setItem('aether-bastion-save-v2', serialized)
  }, saved)
  await page.reload()
  await page.waitForFunction(() => Boolean(window.__BASTION_TEST__))
  if (saved) {
    await page.getByTestId('continue-game').click()
  } else {
    await page.getByTestId('enter-game').click()
    await page.getByTestId('build-frost').click()
    await page.getByTestId('pad-p01').click()
    await page.locator('#close-inspector').click()
    await page.getByTestId('start-wave').click()
    await page.evaluate(() => window.__BASTION_TEST__.advance(9))
  }

  const report = await page.evaluate(() => new Promise(resolve => {
    const rows = []
    let previous
    function sample(now) {
      const state = window.__BASTION_TEST__.snapshot()
      if (previous !== undefined) {
        rows.push({
          dt: now - previous, enemies: state.enemyCount, drawCalls: state.metrics.drawCalls,
          triangles: state.metrics.triangles, passes: state.metrics.passes,
        })
      }
      previous = now
      if (rows.length < 42) {
        requestAnimationFrame(sample)
        return
      }
      const measured = rows.slice(6)
      const ordered = measured.map(row => row.dt).sort((a, b) => a - b)
      const range = key => [Math.min(...measured.map(row => row[key])), Math.max(...measured.map(row => row[key]))]
      const gl = document.querySelector('canvas').getContext('webgl2')
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      resolve({
        renderer: gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
        stage: state.stage ?? 'bastion', wave: state.wave, towers: state.towers.length,
        samples: measured.length, fps: measured.length * 1000 / measured.reduce((sum, row) => sum + row.dt, 0),
        medianLowerMs: ordered[17], p95Ms: ordered[34],
        enemies: range('enemies'), drawCalls: range('drawCalls'), triangles: range('triangles'), passes: range('passes'),
      })
    }
    requestAnimationFrame(sample)
  }))
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
