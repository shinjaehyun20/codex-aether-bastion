import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'
import sharp from 'sharp'

const root = new URL('../', import.meta.url)
const file = path => fileURLToPath(new URL(path, root))
const towerOrder = ['vulcan', 'frost', 'sunburst', 'arc', 'rail', 'prism', 'warden']
const enemyOrder = ['runner', 'bruiser', 'wraith', 'boss', 'aegis', 'mender', 'phaser']
const icons = (await readdir(file('art-src/icons'))).filter(name => name.endsWith('.svg')).sort()
const masters = new Map()

function raster(svg, width) {
  const png = Buffer.from(new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: false },
  }).render().asPng())
  if (png.readUInt32BE(16) !== width) throw new Error(`Renderer returned the wrong width for a ${width}px asset`)
  return png
}

async function writePng(path, data) {
  await sharp(data).png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(file(path))
}

for (const destination of ['src/ui/art', 'public/icons', 'docs/screenshots']) {
  await mkdir(file(destination), { recursive: true })
}

for (const [directory, keys] of [['towers', towerOrder], ['enemies', enemyOrder]]) {
  for (const key of keys) {
    const svg = await readFile(file(`art-src/${directory}/${key}.svg`), 'utf8')
    masters.set(key, svg)
    await sharp(raster(svg, 640)).resize(320, 320)
      .webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(file(`src/ui/art/${key}.webp`))
  }
}

for (const name of icons) {
  masters.set(name.slice(0, -4), await readFile(file(`art-src/icons/${name}`), 'utf8'))
}
const app = await readFile(file('art-src/brand/aether-app.svg'), 'utf8')
masters.set('app', app)
await writeFile(file('public/icons/aether-app.svg'), app)
await writeFile(file('public/favicon.svg'), app)
for (const [path, size] of [
  ['aether-192.png', 192], ['aether-512.png', 512], ['apple-touch-180.png', 180],
  ['favicon-32.png', 32], ['favicon-64.png', 64],
]) {
  await writePng(`public/icons/${path}`, raster(app, size))
}
// Inset the complete crest into the maskable icon's central 80% safe circle.
const maskable = app.replace('<g id="insignia">', '<g id="insignia" transform="translate(256 256) scale(.77) translate(-256 -256)">')
await writePng('public/icons/aether-maskable-512.png', raster(maskable, 512))
// Embed local portrait masters so resvg resolves the cover identically from every cwd.
const coverSvg = await readFile(file('art-src/brand/share.svg'), 'utf8')
const cover = coverSvg.replace(/\.\.\/towers\/([a-z]+)\.svg/g, (_, key) => {
  const svg = masters.get(key)
  if (!svg) throw new Error(`Missing portrait in share cover: ${key}`)
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
})
await writePng('public/og-aether.png', raster(cover, 1200))

// Outlined lettering keeps labels identical on systems with different fonts.
const lettering = await readFile(file('art-src/brand/lettering.svg'), 'utf8')
const glyphDefs = lettering.slice(lettering.indexOf('<defs>'), lettering.indexOf('</defs>') + 7)
const svgPage = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${glyphDefs}<rect width="${w}" height="${h}" fill="#172822"/>${body}</svg>`

function text(x, y, content, size, color = '#d8e5d3', anchor = 'start') {
  const scale = size / 12
  const glyphs = []
  let cursor = 0
  for (const letter of content) {
    if (letter !== ' ') {
      const key = letter === '/' ? 'slash' : letter === ',' ? 'comma' : letter
      glyphs.push(`<use x="${cursor}" xlink:href="#letter-${key}"/>`)
    }
    cursor += letter === 'I' || letter === ',' || letter === ' ' ? 4 : 9.5
  }
  const width = cursor * scale * 0.82
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x
  return `<g transform="translate(${left} ${y - scale * 9}) scale(${scale * 0.82} ${scale})" fill="${color}" fill-rule="evenodd">${glyphs.join('')}</g>`
}
const rule = (x, y, w) => `<path d="M${x} ${y}h${w}" stroke="#648071"/>`
const stamp = (key, size, left, top) => ({ input: raster(masters.get(key), size), left, top })
const iconKeys = [...icons.map(name => name.slice(0, -4)), 'app']

async function writeSheet(name, width, height, background, layers) {
  const plate = raster(svgPage(width, height, background.join('\n')), width)
  await sharp(plate).composite(layers).webp({ quality: 88, effort: 6 }).toFile(file(`docs/screenshots/${name}.webp`))
}

async function drawAtlas() {
  const width = 1120
  const layers = []
  const bg = [text(32, 51, 'AETHER BASTION   /   FIELD ART', 37), rule(32, 66, 1056)]
  for (const [keys, heading, top] of [[towerOrder, 'DEFENSES', 98], [enemyOrder, 'HOSTILES', 290]]) {
    bg.push(text(32, top, heading, 20, '#c7ec9e'))
    keys.forEach((key, i) => {
      const x = 38 + i * 151
      bg.push(`<path d="M${x} ${top + 8}h139v148H${x}Z" fill="#20342b"/>`)
      layers.push(stamp(key, 116, x + 12, top + 12))
      bg.push(text(x + 69, top + 149, key.toUpperCase(), 18, '#e1ead5', 'middle'))
    })
  }
  bg.push(text(32, 482, 'INTERFACE', 20, '#c7ec9e'))
  iconKeys.forEach((key, i) => {
    const x = 32 + (i % 12) * 88
    const y = 502 + Math.floor(i / 12) * 78
    layers.push(stamp(key, 36, x + 24, y))
    bg.push(text(x + 42, y + 56, key.toUpperCase(), 16, '#c8d5c5', 'middle'))
  })
  await writeSheet('icon-sheet', width, 659, bg, layers)
}

async function drawLegibility() {
  const keys = [...towerOrder, ...enemyOrder, ...iconKeys]
  const columns = 7
  const width = 1456
  const layers = []
  const bg = [text(18, 42, 'NATIVE PIXEL SIZES', 33), text(1436, 40, '192 PX     /     16, 24, 48 PX', 21, '#c7ec9e', 'end'), rule(18, 55, 1419)]
  keys.forEach((key, i) => {
    const x = 8 + i % columns * 206
    const y = 64 + Math.floor(i / columns) * 278
    bg.push(`<rect x="${x}" y="${y}" width="202" height="270" fill="#20342b"/>`)
    layers.push(stamp(key, 192, x + 5, y + 2))
    for (const [size, center] of [[16, 36], [24, 91], [48, 156]]) {
      layers.push(stamp(key, size, x + center - size / 2, y + 220 - size / 2))
    }
    bg.push(text(x + 101, y + 263, key.toUpperCase(), 18, '#e1ead5', 'middle'))
  })
  await writeSheet('icon-legibility', width, 64 + Math.ceil(keys.length / columns) * 278, bg, layers)
}

await drawAtlas()
await drawLegibility()
console.log(`Built ${towerOrder.length} tower portraits, ${enemyOrder.length} hostile portraits, ${icons.length} HUD glyphs, app icons, share cover and two inspection sheets.`)
