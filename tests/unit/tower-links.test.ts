import { describe, expect, it } from 'vitest'
import { TOWERS, type Enemy, type GameState, type TowerKind } from '../../src/game/model'
import { createGame, dispatch, step, towerStats } from '../../src/game/simulation'
import { activeSynergies, LINK_RADIUS, SYNERGIES, wardenBoost, wardenTarget } from '../../src/game/synergies'

function battle(...kinds: TowerKind[]) {
  const state = createGame()
  state.gold = 2_000
  kinds.forEach((kind, index) => {
    dispatch(state, { type: 'build', kind, padId: 'p0' + (index + 1) })
    Object.assign(state.towers[index], { x: index * 4, z: 0, reload: 1 })
  })
  dispatch(state, { type: 'start' })
  step(state, 0.05)
  state.towers[0].reload = 0
  return state
}

// Stationary armored targets separate accuracy, rate of fire and link effects.
function targets(state: GameState, positions: [number, number][]): Enemy[] {
  const runner = state.enemies[0]
  return state.enemies = positions.map(([x, z], index) => ({
    ...runner, id: state.nextEntityId++, x, z, progress: 9 - index,
    speed: 0, armor: 0, hp: 1000, maxHp: 1000,
  }))
}

describe('prism beam and Warden relay', () => {
  it('hits collinear targets immediately and skips targets beside or behind the emitter', () => {
    const state = battle('prism')
    const group = targets(state, [[0, 7], [0.5, 17], [3, 11], [0, -7], [0, 31]])
    step(state, 0.05)
    expect(group.map(enemy => 1000 - enemy.hp)).toEqual([76, 76, 0, 0, 0])
    expect(state.projectiles).toHaveLength(0)
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'shot', kind: 'prism', targetZ: 17 }))
  })

  it('refracts over a wider swath while focus increases each actual hit', () => {
    for (const branch of ['power', 'control'] as const) {
      const state = battle('prism')
      dispatch(state, { type: 'upgrade', padId: 'p01', branch })
      const group = targets(state, [[0, 9], [2, 10]])
      step(state, 0.05)
      const damage = towerStats('prism', 2, branch).damage
      expect(group[0].hp).toBe(1000 - damage)
      expect(group[1].hp).toBe(branch === 'control' ? 1000 - damage : 1000)
    }
  })

  it('pulses through nearby enemies only, with a stronger debuff on the control branch', () => {
    const state = battle('warden')
    dispatch(state, { type: 'upgrade', padId: 'p01', branch: 'control' })
    const group = targets(state, [[0, 7], [-7, -2], [21, 2]])
    step(state, 0.05)
    expect(group.slice(0, 2).every(enemy => enemy.hp < 1000 && enemy.slowFactor < TOWERS.warden.slowFactor)).toBe(true)
    expect(group[2].hp).toBe(1000)
    expect(group[2].slow).toBe(0)
  })

  it('amplifies its nearest ally only and overlapping relays use the strongest signal', () => {
    const state = battle('prism', 'warden', 'warden', 'vulcan')
    const [prism, first, second, vulcan] = state.towers
    second.x = 5
    dispatch(state, { type: 'upgrade', padId: first.padId, branch: 'power' })
    expect(wardenTarget(first, state.towers)).toBe(prism)
    expect(wardenTarget(second, state.towers)).toBe(prism)
    expect(wardenBoost(vulcan, state.towers)).toBe(1)
    const [target] = targets(state, [[0, 10]])
    step(state, 0.05)
    expect(1000 - target.hp).toBeCloseTo(TOWERS.prism.damage * first.stats.allyMultiplier!)
    first.jam = 1
    expect(wardenBoost(prism, state.towers)).toBe(TOWERS.warden.allyMultiplier)
  })
})

describe('tower links in combat', () => {
  it('applies rail amplification only to a slowed target with an adjacent Frost tower', () => {
    for (const [distance, chilled] of [[LINK_RADIUS, true], [LINK_RADIUS + 0.1, true], [4, false]] as const) {
      const state = battle('rail', 'frost')
      state.towers[1].x = distance
      const [target] = targets(state, [[0, 7]])
      if (chilled) Object.assign(target, { slow: 2, slowFactor: 0.6 })
      step(state, 0.2)
      const linked = distance <= LINK_RADIUS
      expect(activeSynergies(state.towers[0], state.towers)).toEqual(linked ? ['frostRail'] : [])
      expect(1000 - target.hp).toBeCloseTo(TOWERS.rail.damage * (linked && chilled ? SYNERGIES.frostRail.damage : 1))
    }
  })

  it('propagates the Arc–Frost slow through all chain jumps', () => {
    const state = battle('arc', 'frost')
    const group = targets(state, [[0, 6], [1, 8], [1, 10]])
    step(state, 0.25)
    expect(state.events.filter(event => event.type === 'chain')).toHaveLength(2)
    expect(group.map(enemy => enemy.slowFactor)).toEqual(Array(3).fill(SYNERGIES.arcFrost.slowFactor))
  })

  it.each(['prism', 'sunburst'] as const)('amplifies %s hits when paired with the other light emitter', kind => {
    const state = battle(kind, kind === 'prism' ? 'sunburst' : 'prism')
    const group = targets(state, [[0, 6], [0, 7]])
    step(state, 0.35)
    for (const target of group) expect(1000 - target.hp).toBeCloseTo(TOWERS[kind].damage * SYNERGIES.sunPrism.damage)
  })
})
