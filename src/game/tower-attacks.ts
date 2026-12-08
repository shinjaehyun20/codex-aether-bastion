import type { GameState, Tower, TowerKind, TowerStats } from './model'
import { hasLineOfSight } from './stages'

type DealDamage = (state: GameState, index: number, damage: number, penetration: number, kind: TowerKind, stats: TowerStats) => void

export function castBeam(state: GameState, tower: Tower, stats: TowerStats, dealDamage: DealDamage) {
  const dx = Math.sin(tower.heading)
  const dz = Math.cos(tower.heading)
  let reach = 0
  let endKind
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const enemy = state.enemies[i]
    const x = enemy.x - tower.x
    const z = enemy.z - tower.z
    const along = x * dx + z * dz
    const across = Math.abs(x * dz - z * dx)
    if (along < 0 || along > stats.range || across > (stats.beamWidth ?? 0)) continue
    if (!hasLineOfSight(state.stage, tower, enemy)) continue
    if (along >= reach) {
      reach = along
      endKind = enemy.kind
    }
    dealDamage(state, i, stats.damage, stats.penetration, 'prism', stats)
  }
  state.events.push({
    type: 'shot', kind: 'prism', x: tower.x, z: tower.z, targetKind: endKind,
    targetX: tower.x + dx * reach, targetZ: tower.z + dz * reach,
  })
}

export function castField(state: GameState, tower: Tower, stats: TowerStats, dealDamage: DealDamage) {
  state.events.push({ type: 'shot', kind: 'warden', x: tower.x, z: tower.z, value: stats.range })
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const enemy = state.enemies[i]
    if ((enemy.x - tower.x) ** 2 + (enemy.z - tower.z) ** 2 > stats.range ** 2) continue
    if (hasLineOfSight(state.stage, tower, enemy)) dealDamage(state, i, stats.damage, stats.penetration, 'warden', stats)
  }
}
