import type { EnemyKind, TowerKind } from '../game/model'

export const unitArt = {
  vulcan: new URL('./art/vulcan.webp', import.meta.url).href,
  frost: new URL('./art/frost.webp', import.meta.url).href,
  sunburst: new URL('./art/sunburst.webp', import.meta.url).href,
  arc: new URL('./art/arc.webp', import.meta.url).href,
  rail: new URL('./art/rail.webp', import.meta.url).href,
  prism: new URL('./art/prism.webp', import.meta.url).href,
  warden: new URL('./art/warden.webp', import.meta.url).href,
  runner: new URL('./art/runner.webp', import.meta.url).href,
  bruiser: new URL('./art/bruiser.webp', import.meta.url).href,
  wraith: new URL('./art/wraith.webp', import.meta.url).href,
  boss: new URL('./art/boss.webp', import.meta.url).href,
  aegis: new URL('./art/aegis.webp', import.meta.url).href,
  mender: new URL('./art/mender.webp', import.meta.url).href,
  phaser: new URL('./art/phaser.webp', import.meta.url).href,
} satisfies Record<TowerKind | EnemyKind, string>
