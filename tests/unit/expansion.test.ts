import { describe, expect, it } from 'vitest'
import { bossWeakPoint, DIFFICULTIES, getWave, PATHS, TOWERS, WAVES } from '../../src/game/model'
import type { Difficulty, GameMode, TowerKind } from '../../src/game/model'
import { createGame, dispatch, restoreGame, serializeGame, step, towerStats } from '../../src/game/simulation'

const startWave = () => dispatch(createGame(), { type: 'start' })

describe('difficulty and endless progression', () => {
  it.each(['easy', 'normal', 'hell'] as const)('creates a playable %s profile', (difficulty) => {
    const state = createGame({ difficulty })
    expect(state).toMatchObject({ difficulty, gold: DIFFICULTIES[difficulty].startingGold, coreHp: DIFFICULTIES[difficulty].coreHp })
  })

  it('spawns tougher runners on hell than on easy', () => {
    const easy = dispatch(createGame({ difficulty: 'easy' }), { type: 'start' })
    const hell = dispatch(createGame({ difficulty: 'hell' }), { type: 'start' })
    step(easy, 1)
    step(hell, 1)
    expect(hell.enemies[0].hp).toBeGreaterThan(easy.enemies[0].hp)
    expect(hell.enemies[0].speed).toBeGreaterThan(easy.enemies[0].speed)
  })

  it('restores the selected profile and mode when restarting', () => {
    const state = dispatch(createGame({ difficulty: 'hell', mode: 'endless' }), { type: 'start' })
    step(state, 20)
    dispatch(state, { type: 'restart' })
    expect(state).toMatchObject({ difficulty: 'hell', mode: 'endless', wave: 0, elapsed: 0 })
  })

  it('advances endless past the fifth wave into a deterministic sixth wave', () => {
    const state = createGame({ mode: 'endless' })
    state.wave = 4
    dispatch(state, { type: 'start' })
    expect(state.phase).toBe('boss')
    state.spawnRemaining = 0
    step(state, 0.05)
    expect(state.phase).toBe('idle')
    step(state, state.countdown + 0.05)
    expect(state).toMatchObject({ wave: 6, phase: 'wave', remaining: getWave(6, 'endless').total })
    expect(getWave(6, 'endless').schedule).toEqual(getWave(6, 'endless').schedule)
  })

  it('includes a stronger recurring boss and valid lane entries in wave ten', () => {
    const wave = getWave(10, 'endless')
    expect(wave.isBoss).toBe(true)
    expect(wave.total).toBeGreaterThan(WAVES.at(-1)!.total)
    expect(wave.schedule.filter(spawn => spawn.kind === 'boss')).toHaveLength(1)
    expect(wave.schedule.every(spawn => spawn.path >= 0 && spawn.path < PATHS.length)).toBe(true)
  })
})

describe('new turrets and upgrade branches', () => {
  it.each(['arc', 'rail'] as const)('builds a %s with its advertised budget', (kind) => {
    const state = createGame()
    const previous = state.gold
    dispatch(state, { type: 'build', padId: 'p02', kind })
    expect(state.towers[0]).toMatchObject({ kind, level: 1, branch: null })
    expect(state.gold).toBe(previous - TOWERS[kind].cost)
  })

  it('grows the rail tower across distinct power and control upgrade paths', () => {
    const power = towerStats('rail', 3, 'power')
    const control = towerStats('rail', 3, 'control')
    expect(power.damage).toBeGreaterThan(control.damage)
    expect(control.interval).toBeLessThan(power.interval)
  })

  it('persists its turret branch and rejects switching branches at level three', () => {
    const state = createGame()
    state.gold = 1000
    dispatch(state, { type: 'build', padId: 'p02', kind: 'arc' })
    dispatch(state, { type: 'upgrade', padId: 'p02', branch: 'control' })
    const gold = state.gold
    dispatch(state, { type: 'upgrade', padId: 'p02', branch: 'power' })
    expect(state.towers[0]).toMatchObject({ branch: 'control', level: 2 })
    expect(state.gold).toBe(gold)
    dispatch(state, { type: 'upgrade', padId: 'p02' })
    expect(state.towers[0]).toMatchObject({ branch: 'control', level: 3 })
  })

  it('chains an arc projectile from one enemy to a nearby second target', () => {
    const state = createGame()
    state.wave = 3
    state.coreHp = 50_000
    dispatch(state, { type: 'build', padId: 'p03', kind: 'arc' })
    dispatch(state, { type: 'start' })
    step(state, 40)
    const bolt = state.events.find(event => event.type === 'chain')!
    expect(bolt).toMatchObject({ kind: 'arc', targetX: expect.any(Number), targetZ: expect.any(Number) })
    expect(Math.hypot(bolt.x - bolt.targetX!, bolt.z - bolt.targetZ!)).toBeLessThan(TOWERS.arc.chainRadius!)
  })
})

describe('boss weak point and score', () => {
  it('exposes an aimable weak point while charging and rewards a precise orbital strike', () => {
    const state = createGame()
    state.wave = WAVES.length - 1
    state.coreHp = 50_000
    dispatch(state, { type: 'start' })
    step(state, 38)
    const boss = state.enemies.find(enemy => enemy.kind === 'boss')!
    const aim = bossWeakPoint(boss)
    expect(boss.weakPointExposed).toBe(true)
    expect(aim).not.toBeNull()
    const hp = boss.hp
    dispatch(state, { type: 'skill', kind: 'strike', position: aim! })
    expect(boss.weakPointBroken).toBe(true)
    expect(boss.pulseCharge).toBe(0)
    expect(hp - boss.hp).toBeGreaterThan(300)
    expect(state.score.weakPoints).toBeGreaterThan(0)
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'weakPoint' }))
  })

  it('switches the boss to phase two when damage drops it below 42% health', () => {
    const state = createGame()
    state.wave = WAVES.length - 1
    state.coreHp = 50_000
    dispatch(state, { type: 'start' })
    step(state, 32)
    const boss = state.enemies.find(enemy => enemy.kind === 'boss')!
    boss.hp = boss.maxHp * 0.43
    dispatch(state, { type: 'skill', kind: 'strike', position: boss })
    expect(boss.bossPhase).toBe(2)
    expect(state.events).toContainEqual(expect.objectContaining({ type: 'bossPhase', value: 2 }))
  })

  it('requires aim at the exposed weak point even if the boss is inside the blast radius', () => {
    const state = createGame()
    state.wave = WAVES.length - 1
    state.coreHp = 50_000
    dispatch(state, { type: 'start' })
    step(state, 38)
    const boss = state.enemies.find(enemy => enemy.kind === 'boss')!
    expect(boss.weakPointExposed).toBe(true)
    dispatch(state, { type: 'skill', kind: 'strike', position: boss })
    expect(boss.weakPointBroken).toBe(false)
    expect(boss.pulseCharge).toBeGreaterThan(0)
    expect(state.score.weakPoints).toBe(0)
  })

  it('reports increasing kill points and a score total equal to the breakdown', () => {
    const state = startWave()
    step(state, 1)
    dispatch(state, { type: 'skill', kind: 'strike', position: state.enemies[0] })
    expect(state.score.kills).toBeGreaterThan(0)
    const { total, ...components } = state.score
    expect(total).toBe(Object.values(components).reduce((sum, component) => sum + component, 0))
  })
})

const DEFENSE_PLAN: readonly (readonly (readonly [string, TowerKind?])[])[] = [
  [['p02', 'vulcan'], ['p03', 'frost'], ['p04', 'sunburst']],
  [['p02'], ['p04'], ['p03'], ['p09', 'vulcan']],
  [['p04'], ['p02'], ['p03'], ['p09']],
  [['p09'], ['p12', 'sunburst'], ['p01', 'vulcan'], ['p01']],
  [['p12'], ['p01'], ['p12'], ['p13', 'vulcan'], ['p13'], ['p08', 'sunburst']],
  [['p13'], ['p08'], ['p08'], ['p06', 'rail'], ['p06'], ['p06'], ['p10', 'arc'], ['p10'], ['p10']],
  [['p07', 'rail'], ['p07'], ['p07'], ['p11', 'arc'], ['p11'], ['p11'], ['p05', 'rail'], ['p05'], ['p05']],
  [['p14', 'sunburst'], ['p14'], ['p14'], ['p15', 'arc'], ['p15'], ['p15']],
  [['p06'], ['p06'], ['p07'], ['p07'], ['p10'], ['p10'], ['p11'], ['p11'], ['p05'], ['p05'], ['p14'], ['p14'], ['p15'], ['p15']],
]

function runDefense(difficulty: Difficulty, mode: GameMode, stopAtWave: number) {
  const state = createGame({ difficulty, mode })
  const reinforce = () => {
    for (const [padId, kind] of DEFENSE_PLAN[state.wave] ?? []) {
      dispatch(state, kind ? { type: 'build', padId, kind } : { type: 'upgrade', padId, branch: 'power' })
    }
  }
  reinforce()
  dispatch(state, { type: 'start' })
  let priorPhase: typeof state.phase = state.phase
  for (let tick = 0; tick < 12_000 && state.wave < stopAtWave && state.phase !== 'victory' && state.phase !== 'defeat'; tick++) {
    step(state, 0.1)
    if (priorPhase !== 'idle' && state.phase === 'idle') reinforce()
    priorPhase = state.phase
  }
  return state
}

describe('expansion balance', () => {
  it.each(['easy', 'normal', 'hell'] as const)('wins the %s campaign across twelve waves using branch upgrades', (difficulty) => {
    const state = runDefense(difficulty, 'campaign', WAVES.length + 1)
    expect(state).toMatchObject({ phase: 'victory', bossesKilled: 2, kills: 392 })
    expect(state.coreHp).toBeGreaterThan(0)
    expect(state.elapsed).toBeGreaterThanOrEqual(600)
    expect(state.elapsed).toBeLessThanOrEqual(1100)
    expect(state.score.core).toBeGreaterThan(0)
  })

  it('clears wave ten and two bosses in an actual endless run', () => {
    const state = runDefense('normal', 'endless', 11)
    expect(state).toMatchObject({ phase: 'wave', wave: 11, bossesKilled: 2 })
    expect(state.elapsed).toBeGreaterThan(600)
    expect(state.coreHp).toBeGreaterThan(0)
    expect(state.towers.some(tower => tower.kind === 'arc' || tower.kind === 'rail')).toBe(true)
  })
})

describe('serializable run state', () => {
  it('round trips a partly played endless hell run and advances deterministically', () => {
    const state = createGame({ mode: 'endless', difficulty: 'hell' })
    dispatch(state, { type: 'build', kind: 'rail', padId: 'p02' })
    dispatch(state, { type: 'upgrade', padId: 'p02', branch: 'power' })
    dispatch(state, { type: 'start' })
    step(state, 12)
    dispatch(state, { type: 'skill', kind: 'stasis' })
    const restored = restoreGame(serializeGame(state))!
    expect(restored).toMatchObject({ mode: 'endless', difficulty: 'hell', elapsed: state.elapsed, wave: 1 })
    expect(restored.elapsed).toBeCloseTo(12)
    expect(restored.towers).toEqual(state.towers)
    expect(restored.enemies).toEqual(state.enemies)
    step(restored, 10)
    step(state, 10)
    expect(JSON.parse(serializeGame(restored))).toEqual(JSON.parse(serializeGame(state)))
  })

  it.each(['', 'null', '{', '{"version":3}', '{"version":2,"state":{"phase":"wave"}}'])('rejects invalid saves %j safely', (serialized) => {
    expect(restoreGame(serialized)).toBeNull()
  })
})
