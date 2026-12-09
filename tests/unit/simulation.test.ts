import { describe, expect, it } from 'vitest'
import { ARMOR, CORE_HP, INTERMISSION, PATHS, PADS, SKILLS, START_GOLD, TOWERS, WAVES } from '../../src/game/model'
import type { Action, GameState } from '../../src/game/model'
import { createGame, damageAfterArmor, dispatch, step, towerStats, upgradeCost } from '../../src/game/simulation'

const started = () => dispatch(createGame(), { type: 'start' })

describe('mission state', () => {
  it('starts idle with a healthy core and the starting budget', () => {
    expect(createGame()).toMatchObject({ phase: 'idle', paused: false, wave: 0, gold: START_GOLD, coreHp: CORE_HP })
  })

  it('starts the first wave from the title', () => {
    expect(started()).toMatchObject({ phase: 'wave', wave: 1, remaining: WAVES[0].total })
  })

  it('does not start a new wave while the current wave is active', () => {
    expect(dispatch(started(), { type: 'start' }).wave).toBe(1)
  })

  it('freezes all clocks while paused and resumes the same wave', () => {
    const state = started()
    dispatch(state, { type: 'togglePause' })
    step(state, 5)
    expect(state).toMatchObject({ paused: true, wave: 1, elapsed: 0 })
    dispatch(state, { type: 'togglePause' })
    expect(step(state, 1).elapsed).toBeCloseTo(1)
  })

  it('restarts with the original resources and an empty field', () => {
    const state = started()
    dispatch(state, { type: 'build', padId: PADS[0].id, kind: 'vulcan' })
    step(state, 1)
    dispatch(state, { type: 'restart' })
    expect(state).toMatchObject({ phase: 'idle', wave: 0, gold: START_GOLD, enemies: [], towers: [], projectiles: [] })
  })

  it('enters intermission when all enemies and queued spawns are cleared', () => {
    const state = started()
    state.enemies.length = 0
    state.spawnRemaining = 0
    step(state, 0.05)
    expect(state.phase).toBe('idle')
    expect(state.countdown).toBeGreaterThan(0)
  })

  it('advances automatically once the intermission expires', () => {
    const state = started()
    state.spawnRemaining = 0
    step(state, 0.05)
    step(state, state.countdown + 0.05)
    expect(state).toMatchObject({ phase: 'wave', wave: 2 })
  })

  it('enters the distinct boss phase on the final wave', () => {
    const state = createGame()
    state.wave = WAVES.length - 1
    dispatch(state, { type: 'start' })
    expect(state.phase).toBe('boss')
  })

  it('registers victory after the last boss wave unit and queued spawn are cleared', () => {
    const state = createGame()
    state.wave = WAVES.length - 1
    dispatch(state, { type: 'start' })
    state.enemies.length = 0
    state.spawnRemaining = 0
    step(state, 0.05)
    expect(state).toMatchObject({ phase: 'victory', remaining: 0 })
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'result', phase: 'victory' }))
  })

  it('reaches defeat through undefended enemy damage and floors the core at zero', () => {
    const state = started()
    step(state, 120)
    expect(state).toMatchObject({ phase: 'defeat', coreHp: 0 })
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'result', phase: 'defeat' }))
  })

  it('does not advance the simulation after a result', () => {
    const state = started()
    step(state, 120)
    const end = state.elapsed
    expect(step(state, 120).elapsed).toBe(end)
  })
})

describe('spawning and navigation', () => {
  it.each([18, 24, 31, 38, 27].map((count, index) => [index + 1, count] as const))('wave %i emits exactly %i units', (number, count) => {
    const state = createGame()
    state.wave = number - 1
    state.coreHp = 50_000
    dispatch(state, { type: 'start' })
    step(state, WAVES[number - 1].duration + 0.02)
    expect(state.spawnRemaining).toBe(0)
    expect(state.spawned).toBe(count)
  })

  it('uses precisely one boss in the final wave', () => {
    expect(WAVES.at(-1)?.groups.flatMap(group => group.pattern).filter(kind => kind === 'boss')).toEqual(['boss'])
    expect(WAVES.filter((_, i) => i !== 5 && i !== 11).flatMap(wave => wave.groups.flatMap(group => group.pattern))).not.toContain('boss')
  })

  it('moves the first enemy toward the next waypoint', () => {
    const state = started()
    step(state, 0.5)
    const enemy = state.enemies[0]
    const entry = PATHS[enemy.path][0]
    expect(Math.hypot(enemy.x - entry.x, enemy.z - entry.z)).toBeGreaterThan(0)
  })

  it('reuses a retired enemy record for a later spawn with a fresh entity id', () => {
    const state = started()
    step(state, 0.5)
    const first = state.enemies[0]
    const firstId = first.id
    dispatch(state, { type: 'skill', kind: 'strike', position: first })
    expect(state.enemyPool).toContain(first)
    step(state, 3)
    expect(state.enemies[0]).toBe(first)
    expect(state.enemies[0].id).not.toBe(firstId)
    expect(state.enemies[0].hp).toBe(state.enemies[0].maxHp)
  })

  it('emits a charged boss attack before its discharge', () => {
    const state = createGame()
    state.wave = WAVES.length - 1
    state.coreHp = 50_000
    dispatch(state, { type: 'start' })
    step(state, WAVES.at(-1)!.duration + 20)
    const pulses = state.events.filter(event => event.type === 'bossAttack')
    expect(pulses[0].value).toBe(0)
    expect(pulses[1].value).toBeGreaterThan(0)
  })

  it('ends in defeat if the living boss physically breaches the core', () => {
    const state = createGame()
    state.wave = WAVES.length - 1
    state.coreHp = 50_000
    dispatch(state, { type: 'start' })
    const bossSpawn = WAVES.at(-1)!.schedule.find(spawn => spawn.kind === 'boss')!
    step(state, bossSpawn.at + 0.1)
    const boss = state.enemies.find(enemy => enemy.kind === 'boss')!
    state.enemies = [boss]
    state.coreHp = CORE_HP
    state.spawnRemaining = 0

    step(state, 80)

    expect(state).toMatchObject({ phase: 'defeat', coreHp: 0, kills: 0 })
  })
})

describe('full mission balance', () => {
  it('finishes every wave and both bosses on the starting budget and earned gold', () => {
    const state = createGame()
    const build = (padId: string, kind: 'vulcan' | 'frost' | 'sunburst'): Action => ({ type: 'build', padId, kind })
    const upgrade = (padId: string): Action => ({ type: 'upgrade', padId })
    const plans = [
      [build('p02', 'vulcan'), build('p03', 'frost'), build('p04', 'sunburst')],
      [upgrade('p02'), upgrade('p04'), upgrade('p03'), build('p09', 'vulcan')],
      [upgrade('p04'), upgrade('p02'), upgrade('p03'), upgrade('p09')],
      [upgrade('p09'), build('p12', 'sunburst'), build('p01', 'vulcan'), upgrade('p01')],
      [upgrade('p12'), upgrade('p01'), upgrade('p12'), build('p13', 'vulcan'), upgrade('p13'), build('p08', 'sunburst')],
    ]
    let phase: GameState['phase'] = state.phase
    let pulseFired = false
    let bossKilled = false
    const placeDefense = (wave: number) => {
      for (const action of plans[wave] ?? []) {
        dispatch(state, action)
        expect(state.events).toHaveLength(1)
      }
    }
    placeDefense(0)
    dispatch(state, { type: 'start' })
    for (let tick = 0; tick < 12_000 && state.phase !== 'defeat' && state.phase !== 'victory'; tick++) {
      step(state, 0.1)
      pulseFired ||= state.events.some(event => event.type === 'bossAttack' && (event.value ?? 0) > 0)
      bossKilled ||= state.events.some(event => event.type === 'death' && event.kind === 'boss')
      if (phase !== 'idle' && state.phase === 'idle') {
        expect(state.countdown).toBeCloseTo(INTERMISSION, 0)
        placeDefense(state.wave)
      }
      phase = state.phase
    }
    expect(state).toMatchObject({ phase: 'victory', wave: WAVES.length, kills: 392, bossesKilled: 2 })
    expect(state.coreHp).toBeGreaterThanOrEqual(64)
    expect(state.elapsed).toBeGreaterThanOrEqual(600)
    expect(state.elapsed).toBeLessThanOrEqual(1100)
    expect(pulseFired).toBe(true)
    expect(bossKilled).toBe(true)
  })
})

describe('armor and damage', () => {
  it('applies proportional physical mitigation', () => {
    expect(damageAfterArmor(100, ARMOR.bruiser)).toBeCloseTo(62)
  })

  it('leaves raw damage intact on an unarmored target', () => {
    expect(damageAfterArmor(19, 0)).toBe(19)
  })

  it('cannot turn damage negative when armor or damage is outside the supported range', () => {
    expect(damageAfterArmor(-10, 0.5)).toBe(0)
    expect(damageAfterArmor(10, 2)).toBe(0)
  })

  it('applies armor penetration before mitigation', () => {
    expect(damageAfterArmor(100, 0.30, 0.20)).toBeCloseTo(90)
  })

  it('reduces core HP and reports the damage after an undefended leak', () => {
    const state = started()
    step(state, 25)
    expect(state.coreHp).toBeLessThan(CORE_HP)
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'coreHit' }))
  })
})

describe('builds, upgrades and economy', () => {
  it.each(['vulcan', 'frost', 'sunburst'] as const)('can buy a %s tower for the advertised gold cost', (kind) => {
    const state = createGame()
    dispatch(state, { type: 'build', padId: PADS[0].id, kind })
    expect(state.gold).toBe(START_GOLD - TOWERS[kind].cost)
    expect(state.towers[0]).toMatchObject({ kind, level: 1, padId: PADS[0].id })
  })

  it('rejects occupied and nonexistent pads without spending gold', () => {
    const state = createGame()
    const build = { type: 'build', padId: PADS[0].id, kind: 'vulcan' } as const
    dispatch(state, build)
    dispatch(state, build)
    dispatch(state, { ...build, padId: 'off-map' })
    expect(state.towers).toHaveLength(1)
    expect(state.gold).toBe(START_GOLD - TOWERS.vulcan.cost)
  })

  it('rejects a build that exceeds the budget', () => {
    const state = createGame()
    state.gold = 0
    dispatch(state, { type: 'build', padId: PADS[0].id, kind: 'vulcan' })
    expect(state).toMatchObject({ towers: [], gold: 0 })
  })

  it.each(['vulcan', 'frost', 'sunburst'] as const)('increases the %s upgrade cost at each tier', (kind) => {
    expect(upgradeCost(kind, 1)).toBeGreaterThan(0)
    expect(upgradeCost(kind, 2)).toBeGreaterThan(upgradeCost(kind, 1))
    expect(upgradeCost(kind, 3)).toBe(0)
  })

  it('charges the exact cost for legal upgrades and caps a tower at level three', () => {
    const state = createGame()
    state.gold = 1000
    const padId = PADS[0].id
    dispatch(state, { type: 'build', padId, kind: 'vulcan' })
    for (let i = 0; i < 3; i++) dispatch(state, { type: 'upgrade', padId })
    expect(state.towers[0].level).toBe(3)
    expect(state.gold).toBe(1000 - TOWERS.vulcan.cost - upgradeCost('vulcan', 1) - upgradeCost('vulcan', 2))
  })

  it('improves damage, interval and range on upgrade', () => {
    const base = towerStats('vulcan', 1)
    const max = towerStats('vulcan', 3)
    expect(max.damage).toBeGreaterThan(base.damage)
    expect(max.range).toBeGreaterThan(base.range)
    expect(max.interval).toBeLessThan(base.interval)
  })

  it('earns gold after a real tower projectile kills an enemy', () => {
    const state = createGame()
    dispatch(state, { type: 'build', padId: 'p02', kind: 'vulcan' })
    const budget = state.gold
    dispatch(state, { type: 'start' })
    step(state, 24)
    expect(state.kills).toBeGreaterThan(0)
    expect(state.gold).toBeGreaterThan(budget)
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'death' }))
  })
})

describe('player skills', () => {
  it('keeps skills locked until a wave starts', () => {
    const state = createGame()
    dispatch(state, { type: 'skill', kind: 'stasis' })
    expect(state.cooldowns.stasis).toBe(0)
  })

  it('ticks a used cooldown down by elapsed game time', () => {
    const state = started()
    dispatch(state, { type: 'skill', kind: 'stasis' })
    expect(state.cooldowns.stasis).toBe(SKILLS.stasis.cooldown)
    step(state, 3)
    expect(state.cooldowns.stasis).toBeCloseTo(SKILLS.stasis.cooldown - 3)
  })

  it('does not allow a skill to be recast during its cooldown', () => {
    const state = started()
    dispatch(state, { type: 'skill', kind: 'stasis' })
    step(state, 2)
    const cooldown = state.cooldowns.stasis
    dispatch(state, { type: 'skill', kind: 'stasis' })
    expect(state.cooldowns.stasis).toBe(cooldown)
    expect(state.events).toHaveLength(0)
  })

  it('slows enemy movement while time stasis is active', () => {
    const control = started()
    const slowed = started()
    dispatch(slowed, { type: 'skill', kind: 'stasis' })
    step(control, 2)
    step(slowed, 2)
    expect(slowed.enemies[0].progress).toBeLessThan(control.enemies[0].progress)
  })

  it('uses a targeted orbital strike to deal area damage and award a bounty', () => {
    const state = started()
    step(state, 1)
    const { x, z } = state.enemies[0]
    dispatch(state, { type: 'skill', kind: 'strike', position: { x, z } })
    expect(state.kills).toBeGreaterThan(0)
    expect(state.gold).toBeGreaterThan(START_GOLD)
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'skill', kind: 'strike', x, z }))
  })
})
