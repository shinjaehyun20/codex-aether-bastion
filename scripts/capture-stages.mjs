// Render the selection cards from the actual game scene. Run from the project root.
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
try {
  await server.listen()
  const systemChromium = '/usr/bin/chromium'
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
    (!existsSync(chromium.executablePath()) && existsSync(systemChromium) ? systemChromium : undefined)
  browser = await chromium.launch({
    executablePath,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  })
  const page = await browser.newPage({ viewport: { width: 1000, height: 620 }, deviceScaleFactor: 1 })
  await page.route('**/stage-capture', route => route.fulfill({
    contentType: 'text/html',
    body: '<style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>',
  }))
  await page.goto(new URL('stage-capture', server.resolvedUrls.local[0]).href)
  const scene = await page.evaluateHandle(async () => {
    const { BastionScene } = await import('/src/render/scene.ts')
    return new BastionScene(document.querySelector('canvas'), () => {})
  })
  for (const [stage, picture] of [['bastion', null], ['canyon', 'canyon-crossfire'], ['multiring', 'multiring-core']]) {
    const sample = await scene.evaluate(async (arena, id) => {
      const { createGame } = await import('/src/game/simulation.ts')
      arena.setStage(id)
      arena.render(createGame({ stage: id }), 0, null)
      return arena.samplePixels()
    }, stage)
    if (sample.distinct < 40) throw new Error(`WebGL returned a blank frame for ${stage}`)
    const screenshot = await page.locator('canvas').screenshot()
    await sharp(screenshot).resize(480, 298).webp({ quality: 83 }).toFile(`src/ui/art/stage-${stage}.webp`)
    if (picture) await sharp(screenshot).webp({ quality: 86 }).toFile(`docs/screenshots/${picture}.webp`)
    console.log(`${stage}: ${sample.distinct} distinct colors in ${sample.sampled} samples`)
  }
  await scene.evaluate(arena => arena.dispose())
} finally {
  await browser?.close()
  await server.close()
}
