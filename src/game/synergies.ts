import type { Enemy, Tower, TowerKind, TowerStats, Vec2 } from './model'

export const LINK_RADIUS = 14
export const SYNERGIES = {
  frostRail: { pair: ['frost', 'rail'], damage: 1.35 },
  arcFrost: { pair: ['arc', 'frost'], slowFactor: 0.70, slowDuration: 1.5 },
  sunPrism: { pair: ['sunburst', 'prism'], damage: 1.2 },
} as const satisfies Record<string, { pair: readonly [TowerKind, TowerKind]; damage?: number; slowFactor?: number; slowDuration?: number }>
export type SynergyId = keyof typeof SYNERGIES

export const TOWER_TUNING = {
  refractionWidth: 1.25,
  amplifierGain: 0.14,
  interdictionSlow: 0.12,
  interdictionDuration: 0.9,
}

function squareDistance(a: Vec2, b: Vec2): number {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2
}

export function activeSynergies(tower: Tower, towers: readonly Tower[]): SynergyId[] {
  const active: SynergyId[] = []
  for (const id of Object.keys(SYNERGIES) as SynergyId[]) {
    const [first, second] = SYNERGIES[id].pair
    if (tower.kind !== first && tower.kind !== second) continue
    const partner = tower.kind === first ? second : first
    if (towers.some(other => other.kind === partner && squareDistance(tower, other) <= LINK_RADIUS ** 2)) active.push(id)
  }
  return active
}

/** Equal distances retain build order. A relay never feeds another relay. */
export function wardenTarget(warden: Tower, towers: readonly Tower[]): Tower | undefined {
  if (warden.kind !== 'warden' || warden.jam > 0) return
  let target: Tower | undefined
  let nearest = warden.stats.range ** 2
  for (const tower of towers) {
    if (tower.kind === 'warden') continue
    const distance = squareDistance(warden, tower)
    if (distance > nearest || (target && distance === nearest)) continue
    target = tower
    nearest = distance
  }
  return target
}

export function wardenBoost(tower: Tower, towers: readonly Tower[]): number {
  let boost = 1
  for (const relay of towers) {
    if (relay.kind === 'warden' && wardenTarget(relay, towers) === tower) {
      boost = Math.max(boost, relay.stats.allyMultiplier ?? 1)
    }
  }
  return boost
}

export function linkedStats(tower: Tower, towers: readonly Tower[], base: TowerStats) {
  const active = activeSynergies(tower, towers)
  let multiplier = wardenBoost(tower, towers)
  if (active.includes('sunPrism')) multiplier *= SYNERGIES.sunPrism.damage
  const chilling = tower.kind === 'arc' && active.includes('arcFrost')
  const stats = multiplier === 1 && !chilling ? base : {
    ...base, damage: base.damage * multiplier, dps: base.dps * multiplier,
    slowFactor: chilling ? Math.min(base.slowFactor, SYNERGIES.arcFrost.slowFactor) : base.slowFactor,
    slowDuration: chilling ? Math.max(base.slowDuration, SYNERGIES.arcFrost.slowDuration) : base.slowDuration,
  }
  return { stats, frostRail: tower.kind === 'rail' && active.includes('frostRail') }
}

export function impactDamage(stats: TowerStats, frostRail: boolean, enemy: Enemy): number {
  return stats.damage * (frostRail && enemy.slow > 0 ? SYNERGIES.frostRail.damage : 1)
}
