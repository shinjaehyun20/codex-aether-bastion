import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ABILITIES, CAMPAIGNS, DIFFICULTIES, ENEMIES, endlessScaling, getWave } from '../../src/game/model'
import { createGame, dispatch, restoreGame, serializeGame, step } from '../../src/game/simulation'
import { STAGES, STAGE_IDS, type StageId } from '../../src/game/stages'

const budgets: Record<StageId, readonly number[]> = {
  bastion: [18, 24, 31, 38, 27, 29, 31, 34, 36, 39, 42, 41],
  canyon: [16, 20, 24, 28, 30, 30, 36, 38, 40, 42, 46, 44],
  multiring: [19, 22, 26, 30, 33, 31, 38, 39, 42, 45, 48, 47],
}

describe('campaign deployments', () => {
  it.each(STAGE_IDS)('uses twelve ordered formations and two boss ranks in %s', stage => {
    const waves = CAMPAIGNS[stage]
    expect(waves.map(w => w.total)).toEqual(budgets[stage])
    expect(waves.filter(w => w.isBoss)).toEqual([waves[5], waves[11]])
    expect([waves[5].bossRank, waves[11].bossRank]).toEqual(['mid', 'prime'])
    waves.forEach((w, i) => {
      expect(getWave(i + 1, 'campaign', stage)).toBe(w)
      expect(w.schedule.filter(s => s.kind === 'boss')).toHaveLength(w.isBoss ? 1 : 0)
      expect(w.schedule).toHaveLength(w.total)
      expect(w.schedule.every((spawn, n) => spawn.at >= (w.schedule[n - 1]?.at ?? 0)
        && STAGES[stage].paths[spawn.path].length > 1)).toBe(true)
      expect(w.duration).toBe(w.schedule.at(-1)!.at)
    })
  })
  it.each(['easy', 'normal', 'hell'] as const)('applies the %s opening HP, speed and bounty multipliers', difficulty => {
    const state = dispatch(createGame({ difficulty }), { type: 'start' })
    step(state, 0.05)
    const runner = state.enemies[0], base = ENEMIES.runner, profile = DIFFICULTIES[difficulty]
    expect(runner.maxHp).toBe(Math.round(base.hp * profile.enemyHp))
    expect(runner.speed).toBe(base.speed * profile.enemySpeed)
    dispatch(state, { type: 'skill', kind: 'strike', position: runner })
    expect(state.gold).toBe(profile.startingGold + Math.round(base.reward * profile.reward))
  })
  it('preserves positive, gentler endless growth past round thirty', () => {
    for (const stat of ['hp', 'armor', 'speed', 'reward'] as const) {
      for (let round = 2; round <= 200; round++) {
        expect(endlessScaling(round)[stat]).toBeGreaterThan(endlessScaling(round - 1)[stat])
      }
      const earlyIncrement = endlessScaling(30)[stat] - endlessScaling(29)[stat]
      for (let round = 31; round <= 200; round++) {
        expect(endlessScaling(round)[stat] - endlessScaling(round - 1)[stat]).toBeLessThan(earlyIncrement)
      }
    }
  })
  it('alternates bosses every fifth endless round and deploys every enemy class', () => {
    const firstTen = Array.from({ length: 10 }, (_, n) => getWave(n + 1, 'endless'))
    expect(new Set(firstTen.flatMap(w => w.schedule.map(s => s.kind)))).toEqual(new Set(Object.keys(ENEMIES)))
    for (let round = 1; round <= 60; round++) {
      const w = getWave(round, 'endless')
      expect(w.bossRank).toBe(round % 10 === 0 ? 'prime' : round % 5 === 0 ? 'mid' : null)
      expect(w.total).toBeLessThanOrEqual(65)
    }
  })
})

function engage(number: number, seconds: number) {
  const state = createGame()
  state.wave = number - 1
  dispatch(state, { type: 'start' })
  state.coreHp = 50_000
  step(state, seconds)
  return state
}

describe('enemy counterplay', () => {
  it('absorbs a hit, staggers on a shield break, then regenerates the Aegis barrier', () => {
    const state = engage(9, 9)
    const enemy = state.enemies.find(e => e.kind === 'aegis')!
    expect(enemy.barrier).toBeGreaterThan(0)
    const shield = enemy.barrier, hp = enemy.hp
    dispatch(state, { type: 'skill', kind: 'strike', position: enemy })
    expect(enemy.hp).toBeCloseTo(hp - (170 * (1 - Math.max(0, enemy.armor - 0.15)) - shield))
    expect(enemy.stagger).toBe(ABILITIES.aegis.stagger)
    const x = enemy.x, z = enemy.z
    step(state, 0.5)
    expect([enemy.x, enemy.z]).toEqual([x, z])
    step(state, ABILITIES.aegis.period)
    expect(enemy.barrier).toBeGreaterThan(0)
  })
  it('channels repairs into wounded neighbors while the Mender moves slowly', () => {
    const state = engage(7, 5)
    const mender = state.enemies.find(e => e.kind === 'mender')!
    const ally = state.enemies.find(e => e !== mender)!
    Object.assign(ally, { x: mender.x, z: mender.z, path: mender.path, waypoint: mender.waypoint, progress: mender.progress })
    ally.hp = ally.maxHp / 2
    mender.abilityTimer = 0
    const before = mender.progress
    step(state, 0.5)
    expect(ally.hp).toBeGreaterThan(ally.maxHp / 2)
    expect(mender.progress - before).toBeCloseTo(mender.speed * 0.5 * ABILITIES.mender.moving)
  })
  it('jumps the current segment and continues from the next waypoint', () => {
    const state = engage(8, 6)
    const enemy = state.enemies.find(e => e.kind === 'phaser')!
    const waypoint = enemy.waypoint, before = enemy.progress
    enemy.abilityTimer = 0
    step(state, 0.05)
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'phaseJump', kind: 'phaser' }))
    expect(enemy.waypoint).toBe(waypoint + 1)
    expect(enemy.progress - before).toBeGreaterThan(enemy.speed * 0.05)
  })
  it('summons escorts, switches shields, then folds onto a different route as the final lord', () => {
    const state = engage(12, 31.1)
    const lord = state.enemies.find(e => e.kind === 'boss')!
    const path = lord.path
    expect(lord.bossRank).toBe('prime')
    step(state, ABILITIES.prime.period)
    expect(state.enemies.filter(e => e.summoned)).toHaveLength(ABILITIES.prime.summons)
    step(state, ABILITIES.prime.period)
    expect(lord.barrier).toBeGreaterThan(0)
    step(state, ABILITIES.prime.period)
    expect(lord.barrier).toBe(0)
    expect(lord.path).not.toBe(path)
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'phaseJump', kind: 'boss' }))
    expect(state.remaining).toBe(state.enemies.length + state.spawnRemaining)
  })
})

describe('v1 migration', () => {
  it('continues the shipped fifth-wave boss save, checkpoints it and enters the v2 campaign', () => {
    const fixture = readFileSync(new URL('../fixtures/v1-bastion-boss.json', import.meta.url), 'utf8')
    const state = restoreGame(fixture)!
    expect(state).toMatchObject({ stage: 'bastion', speed: 1, legacyThrough: 5, phase: 'boss', wave: 5, kills: 122 })
    for (let tick = 0; tick < 200 && state.wave === 5; tick++) {
      step(state, 0.5)
      expect(restoreGame(serializeGame(state))).not.toBeNull()
    }
    expect(state).toMatchObject({ wave: 6, phase: 'boss', bossesKilled: 1 })
    expect(JSON.parse(serializeGame(state)).version).toBe(2)
  })
})

describe('stage defenses and checkpoints', () => {
  const deployments = {
    canyon: ['p02', 'p01', 'p03', 'p04', 'p06', 'p08', 'p10', 'p09'],
    multiring: ['p10', 'p11', 'p12', 'p06', 'p07', 'p08', 'p09', 'p02'],
  } as const
  it.each(['canyon', 'multiring'] as const)('can defend %s on a normal budget and restore checkpoints after each wave', stage => {
    const state = createGame({ stage, speed: 3 })
    const sites = deployments[stage]
    const battery = ['rail', 'frost', 'sunburst', 'prism', 'arc', 'rail', 'sunburst', 'warden'] as const
    for (let round = 0; round < CAMPAIGNS[stage].length; round++) {
      sites.forEach((padId, i) => {
        if (!state.towers.some(t => t.padId === padId)) dispatch(state, { type: 'build', padId, kind: battery[i] })
        if (round > 0) dispatch(state, { type: 'upgrade', padId, branch: 'power' })
      })
      dispatch(state, { type: 'start' })
      let elapsed = 0
      while (state.phase === 'wave' || state.phase === 'boss') {
        step(state, 0.5)
        elapsed += 0.5
        if (elapsed % 5 === 0) expect(restoreGame(serializeGame(state))?.stage).toBe(stage)
      }
      expect(state.phase, `round ${round + 1}`).not.toBe('defeat')
      expect(restoreGame(serializeGame(state))).toMatchObject({ wave: round + 1, stage, speed: 3, phase: state.phase })
    }
    expect(state).toMatchObject({ phase: 'victory', bossesKilled: 2 })
  })
})
