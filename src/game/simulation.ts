import { STAGES, isStageId, hasLineOfSight, stageSpeedFactor, type StageId } from './stages'
import { castField, castBeam } from './tower-attacks'
import { impactDamage, linkedStats, TOWER_TUNING } from './synergies'
import {
  ABILITIES, ARMOR, CAMPAIGN_GROWTH, bossWeakPoint, DIFFICULTIES, ENEMIES, endlessScaling, getWave, SKILLS, TOWERS, TOWER_MAX_LEVEL, WAVES, WEAK_POINT_RADIUS,
} from './model'
import type {
  Action, Enemy, EnemyKind, GameOptions, GameState, Projectile, ScoreBreakdown, Tower, TowerBranch, TowerKind, TowerStats, Vec2,
} from './model'

const FRAME_STEP = 0.05
const EPSILON = 0.000001
const DAMAGE_SCALE = [1, 1.55, 2.27]
const INTERVAL_SCALE = [1, 0.87, 0.77]
const BOSS_INITIAL_PULSE = 6.2
const BOSS_CHARGE = 2.4
const BOSS_INTERRUPTED_PULSE = 10.5
const BOSS_ENRAGE_THRESHOLD = 0.42
const BOSS_MAX_JAM = 2.2

export function damageAfterArmor(damage: number, armor: number, penetration = 0): number {
  const mitigation = Math.min(1, Math.max(0, armor - penetration))
  return Math.max(0, damage * (1 - mitigation))
}

export function towerStats(kind: TowerKind, level: number, branch?: TowerBranch | null): TowerStats {
  const base = TOWERS[kind]
  const tier = Math.min(TOWER_MAX_LEVEL, Math.max(1, Math.trunc(level))) - 1
  const stats = {
    ...base,
    damage: Math.round(base.damage * DAMAGE_SCALE[tier]),
    interval: base.interval * INTERVAL_SCALE[tier],
    range: base.range + tier * 1.55,
    penetration: base.penetration + tier * 0.025,
    splash: base.splash ? base.splash + tier * 0.45 : 0,
    slowFactor: base.slowDuration ? base.slowFactor - tier * 0.035 : 1,
    slowDuration: base.slowDuration ? base.slowDuration + tier * 0.3 : 0,
  }
  if (tier > 0) {
    const bonus = tier === 1 ? 1 : 1.36
    if (branch === 'power') {
      stats.damage = Math.round(stats.damage * (1 + 0.20 * bonus))
      stats.penetration += 0.065 * bonus
      if (stats.chainJumps) stats.chainJumps++
      if (stats.allyMultiplier) stats.allyMultiplier += TOWER_TUNING.amplifierGain * bonus
    } else if (branch === 'control') {
      if (kind === 'prism') {
        stats.beamWidth = (base.beamWidth ?? 0) + TOWER_TUNING.refractionWidth * bonus
      } else if (kind === 'warden') {
        stats.slowDuration += TOWER_TUNING.interdictionDuration * bonus
        stats.slowFactor -= TOWER_TUNING.interdictionSlow * bonus
      } else if (kind === 'frost') {
        stats.slowFactor -= 0.10 * bonus
        stats.slowDuration += 0.85 * bonus
      } else if (kind === 'sunburst') {
        stats.splash += 1.6 * bonus
        stats.slowFactor = 1 - 0.21 * bonus
        stats.slowDuration = 1.45 * bonus
      } else if (kind === 'arc') {
        stats.chainRadius = (stats.chainRadius ?? 0) + 3.2 * bonus
        stats.slowFactor = 1 - 0.22 * bonus
        stats.slowDuration = 1.6 * bonus
      } else {
        stats.interval *= 1 - 0.16 * bonus
        stats.range += 1.75 * bonus
      }
    }
  }
  return { ...stats, dps: stats.damage / stats.interval }
}

export function upgradeCost(kind: TowerKind, level: number, _branch?: TowerBranch | null): number {
  if (level < 1 || level >= TOWER_MAX_LEVEL) return 0
  const multiplier = level === 1 ? 0.92 : 1.63
  return Math.round(TOWERS[kind].cost * multiplier / 5) * 5
}

export function createGame({ difficulty = 'normal', mode = 'campaign', stage = 'bastion', speed = 1 }: GameOptions = {}): GameState {
  const profile = DIFFICULTIES[difficulty]
  return {
    phase: 'idle', mode, difficulty, stage, speed, legacyThrough: 0, summoned: 0, paused: false, wave: 0,
    gold: profile.startingGold, coreHp: profile.coreHp, coreMaxHp: profile.coreHp,
    enemies: [], towers: [], projectiles: [], events: [],
    cooldowns: { strike: 0, stasis: 0 },
    remaining: 0, spawnRemaining: 0, spawned: 0, countdown: 0,
    progress: 0, elapsed: 0, kills: 0, stasis: 0, waveElapsed: 0,
    bossesKilled: 0, weakPointsBroken: 0,
    score: { kills: 0, waves: 0, bosses: 0, weakPoints: 0, core: 0, total: 0 },
    nextEntityId: 1, enemyPool: [], projectilePool: [],
  }
}

function startWave(state: GameState): void {
  state.wave++
  state.summoned = 0
  const wave = getWave(state.wave, state.mode, state.stage, state.legacyThrough)
  state.phase = wave.isBoss ? 'boss' : 'wave'
  state.countdown = 0
  state.waveElapsed = 0
  state.spawned = 0
  state.spawnRemaining = wave.total
  state.remaining = wave.total
  state.progress = 0
  state.events.push({ type: 'wave', x: 0, z: 0, wave: state.wave, phase: state.phase, value: wave.total })
}

function awardScore(state: GameState, bucket: Exclude<keyof ScoreBreakdown, 'total'>, base: number): void {
  const points = Math.round(base * DIFFICULTIES[state.difficulty].scoreMultiplier)
  state.score[bucket] += points
  state.score.total += points
}

function clearProjectiles(state: GameState): void {
  state.projectilePool.push(...state.projectiles)
  state.projectiles.length = 0
}

function finish(state: GameState, phase: 'victory' | 'defeat'): void {
  state.phase = phase
  state.paused = false
  clearProjectiles(state)
  state.events.push({ type: 'result', x: 0, z: 0, phase, kind: phase, wave: state.wave })
}

function refreshWave(state: GameState): void {
  state.remaining = state.spawnRemaining + state.enemies.length
  state.progress = 1 - state.remaining / (getWave(state.wave, state.mode, state.stage, state.legacyThrough).total + state.summoned)
  if (state.remaining > 0 || state.phase === 'defeat') return
  awardScore(state, 'waves', 300 + state.wave * 90)
  if (state.mode === 'campaign' && state.wave === WAVES.length) {
    awardScore(state, 'core', state.coreHp * 12)
    finish(state, 'victory')
    return
  }
  state.gold += 70 + state.wave * 24
  state.coreHp = Math.min(state.coreMaxHp, state.coreHp + 8)
  state.phase = 'idle'
  state.countdown = DIFFICULTIES[state.difficulty].intermission
  clearProjectiles(state)
}

export function dispatch(state: GameState, action: Action): GameState {
  state.events.length = 0
  if (action.type === 'restart') {
    return Object.assign(state, createGame({ difficulty: action.difficulty ?? state.difficulty, mode: action.mode ?? state.mode, stage: action.stage ?? state.stage, speed: action.speed ?? state.speed }))
  }
  if (state.phase === 'victory' || state.phase === 'defeat') return state
  if (action.type === 'togglePause') {
    state.paused = !state.paused
    return state
  }
  if (state.paused) return state

  switch (action.type) {
    case 'start':
      if (state.phase === 'idle') startWave(state)
      break
    case 'build': {
      const { padId, kind } = action
      const pad = STAGES[state.stage].pads.find(candidate => candidate.id === padId)
      const definition = TOWERS[kind]
      if (!pad || state.gold < definition.cost || state.towers.some(tower => tower.padId === padId)) break
      state.gold -= definition.cost
      state.towers.push({ ...pad, id: state.nextEntityId++, padId, kind, level: 1, branch: null, heading: 0, reload: 0, jam: 0, stats: towerStats(kind, 1) })
      state.events.push({ type: 'build', kind, x: pad.x, z: pad.z, value: 1 })
      break
    }
    case 'upgrade': {
      const tower = state.towers.find(candidate => candidate.padId === action.padId)
      if (!tower || tower.level >= TOWER_MAX_LEVEL) break
      if (tower.branch && action.branch && action.branch !== tower.branch) break
      const branch = tower.branch ?? action.branch ?? null
      const cost = upgradeCost(tower.kind, tower.level, branch)
      if (state.gold < cost) break
      state.gold -= cost
      tower.level++
      tower.branch = branch
      tower.stats = towerStats(tower.kind, tower.level, branch)
      state.events.push({ type: 'upgrade', kind: tower.kind, x: tower.x, z: tower.z, value: tower.level })
      break
    }
    case 'skill': {
      const { kind } = action
      if (state.phase === 'idle' || state.cooldowns[kind] > 0) break
      if (kind === 'strike') {
        const position = action.position ?? { x: 0, z: 0 }
        if (!Number.isFinite(position.x) || !Number.isFinite(position.z)) break
        const { radius, damage, cooldown, penetration } = SKILLS.strike
        state.cooldowns.strike = cooldown
        state.events.push({ type: 'skill', kind, x: position.x, z: position.z, value: radius })
        for (let i = state.enemies.length - 1; i >= 0; i--) {
          const enemy = state.enemies[i]
          if (distanceSquared(enemy, position) > radius * radius) continue
          const weakPoint = bossWeakPoint(enemy)
          if (weakPoint && distanceSquared(weakPoint, position) <= WEAK_POINT_RADIUS ** 2) {
            const bonus = Math.round(enemy.maxHp * 0.20)
            enemy.weakPointExposed = false
            enemy.weakPointBroken = true
            enemy.pulseCharge = 0
            enemy.pulseTimer = BOSS_INTERRUPTED_PULSE
            state.weakPointsBroken++
            awardScore(state, 'weakPoints', 450)
            state.events.push({ type: 'weakPoint', kind: 'boss', x: weakPoint.x, z: weakPoint.z, value: bonus })
            damageEnemy(state, i, bonus + damage, 1)
          } else damageEnemy(state, i, damage, penetration)
        }
        refreshWave(state)
      } else {
        state.stasis = SKILLS.stasis.duration
        state.cooldowns.stasis = SKILLS.stasis.cooldown
        state.events.push({ type: 'skill', kind, x: 0, z: 0, value: state.stasis })
      }
      break
    }
  }
  return state
}

function distanceSquared(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x
  const dz = a.z - b.z
  return dx * dx + dz * dz
}

export function enemyStats(state: Pick<GameState, 'wave' | 'mode' | 'stage' | 'legacyThrough' | 'difficulty'>, kind: EnemyKind) {
  const definition = ENEMIES[kind]
  const profile = DIFFICULTIES[state.difficulty]
  const legacy = state.wave <= state.legacyThrough
  let hp: number, haste: number
  let armor = ARMOR[kind]
  if (legacy) {
    const later = Math.max(0, state.wave - 5)
    hp = kind === 'boss' ? 1 + 0.23 * later : 1 + 0.23 * (Math.min(state.wave, 5) - 1) + 0.20 * later
    haste = kind === 'boss' ? 1 + 0.022 * later : 1 + 0.045 * (state.wave - 1)
  } else {
    const scaling = endlessScaling(state.wave)
    hp = state.mode === 'endless' ? scaling.hp : 1 + CAMPAIGN_GROWTH.hp * (state.wave - 1)
    haste = state.mode === 'endless' ? scaling.speed : 1 + CAMPAIGN_GROWTH.speed * (state.wave - 1)
    if (state.mode === 'endless') armor += scaling.armor
    if (kind === 'boss') {
      const prime = getWave(state.wave, state.mode, state.stage).bossRank === 'prime'
      hp = (prime ? ABILITIES.prime.hpMultiplier : 1) * (state.mode === 'endless' ? Math.sqrt(scaling.hp) : 1)
      haste = state.mode === 'endless' ? Math.sqrt(scaling.speed) : 1
    }
  }
  return { maxHp: Math.round(definition.hp * hp * profile.enemyHp), speed: definition.speed * haste * profile.enemySpeed, armor }
}

function emitEnemy(state: GameState, kind: EnemyKind, path: number, summoner?: Enemy): void {
  const route = STAGES[state.stage].paths[path]
  const waypoint = summoner?.waypoint ?? 1
  const entry = summoner ?? route[0]
  const next = route[waypoint]
  const { maxHp, speed, armor } = enemyStats(state, kind)
  const bossRank = kind === 'boss' ? getWave(state.wave, state.mode, state.stage, state.legacyThrough).bossRank ?? 'mid' : 'mid'
  const pooled = state.enemyPool.pop()
  const fields: Enemy = {
    id: state.nextEntityId++, x: entry.x, z: entry.z, kind, hp: maxHp, maxHp, path, waypoint,
    heading: Math.atan2(next.x - entry.x, next.z - entry.z), progress: summoner?.progress ?? 0,
    spawnPath: path, summoned: Boolean(summoner), barrier: kind === 'aegis' ? maxHp * ABILITIES.aegis.shieldShare : 0,
    channel: 0, stagger: 0, tactic: 0, bossRank, abilityTimer: abilityPeriod(kind, bossRank),
    armor, speed, slow: 0, slowFactor: 1, pulseTimer: BOSS_INITIAL_PULSE, pulseCharge: 0,
    bossPhase: 1, weakPointExposed: false, weakPointBroken: false,
  }
  state.enemies.push(pooled ? Object.assign(pooled, fields) : fields)
  if (summoner) state.summoned++
  if (kind === 'boss') state.events.push({ type: 'bossSpawn', x: entry.x, z: entry.z, kind, value: maxHp })
}

function abilityPeriod(kind: EnemyKind, rank: Enemy['bossRank']) {
  if (kind === 'aegis' || kind === 'mender' || kind === 'phaser') return ABILITIES[kind].period
  return rank === 'prime' ? ABILITIES.prime.period : 0
}

function retireEnemy(state: GameState, index: number): void {
  const [enemy] = state.enemies.splice(index, 1)
  state.enemyPool.push(enemy)
}

function damageCore(state: GameState, kind: EnemyKind, damage: number): void {
  const dealt = Math.min(state.coreHp, damage)
  state.coreHp -= dealt
  state.events.push({ type: 'coreHit', kind, x: 0, z: 0, value: dealt })
  if (state.coreHp <= 0) finish(state, 'defeat')
}

function difficultyCoreDamage(state: GameState, rawDamage: number): number {
  const endlessScale = state.mode === 'endless' ? (state.wave <= state.legacyThrough
    ? 1 + Math.max(0, state.wave - 5) * 0.035 : endlessScaling(state.wave).coreDamage) : 1
  return Math.round(rawDamage * DIFFICULTIES[state.difficulty].coreDamage * endlessScale)
}

function rewardScale(state: GameState): number {
  return state.mode === 'endless' && state.wave > state.legacyThrough ? endlessScaling(state.wave).reward : 1
}

function damageEnemy(state: GameState, index: number, amount: number, penetration: number, kind?: TowerKind, stats?: TowerStats): void {
  const enemy = state.enemies[index]
  let damage = damageAfterArmor(amount, enemy.armor, penetration)
  if (enemy.barrier > 0) {
    const absorbed = Math.min(damage, enemy.barrier)
    enemy.barrier -= absorbed
    damage -= absorbed
    if (enemy.kind === 'aegis' && enemy.barrier === 0) enemy.stagger = ABILITIES.aegis.stagger
  }
  enemy.hp -= damage
  state.events.push({ type: 'hit', kind: enemy.kind, towerKind: kind, targetId: enemy.id, x: enemy.x, z: enemy.z, value: Math.round(damage) })
  if (enemy.hp <= 0) {
    const base = ENEMIES[enemy.kind].reward
    const reward = Math.round(base * DIFFICULTIES[state.difficulty].reward * rewardScale(state))
    state.gold += reward
    state.kills++
    awardScore(state, 'kills', base * 10)
    if (enemy.kind === 'boss') {
      state.bossesKilled++
      awardScore(state, 'bosses', 1500)
    }
    state.events.push({ type: 'death', kind: enemy.kind, x: enemy.x, z: enemy.z, value: reward })
    retireEnemy(state, index)
    return
  }
  if (enemy.kind === 'boss' && enemy.bossPhase === 1 && enemy.hp / enemy.maxHp < BOSS_ENRAGE_THRESHOLD) {
    enemy.bossPhase = 2
    enemy.weakPointBroken = false
    enemy.weakPointExposed = enemy.pulseCharge > 0
    state.events.push({ type: 'bossPhase', kind: 'boss', x: enemy.x, z: enemy.z, value: 2 })
  }
  if (stats?.slowDuration) {
    enemy.slow = Math.max(enemy.slow, stats.slowDuration)
    enemy.slowFactor = Math.min(enemy.slowFactor, stats.slowFactor)
  }
}

function enemySpeed(enemy: Enemy, stasis: number): number {
  const timeScale = stasis > 0 ? (enemy.kind === 'boss' ? SKILLS.stasis.bossFactor : SKILLS.stasis.factor) : 1
  const enrage = enemy.kind === 'boss' && enemy.bossPhase === 2 ? 1.28 : 1
  const healing = enemy.kind === 'mender' && enemy.channel > 0 ? ABILITIES.mender.moving : 1
  return enemy.stagger > 0 ? 0 : enemy.speed * enemy.slowFactor * timeScale * enrage * healing
}

function updateBoss(state: GameState, enemy: Enemy, dt: number): void {
  if (enemy.pulseCharge > 0) {
    enemy.pulseCharge = Math.max(0, enemy.pulseCharge - dt)
    if (enemy.pulseCharge > EPSILON) return
    enemy.pulseCharge = 0
    enemy.weakPointExposed = false
    const enrage = enemy.bossPhase === 2
    const damage = enrage ? 16 : 10
    const radius = enrage ? 20 : 16
    state.events.push({ type: 'bossAttack', kind: 'boss', x: enemy.x, z: enemy.z, value: damage })
    for (const tower of state.towers) {
      if (distanceSquared(tower, enemy) <= radius * radius) tower.jam = enrage ? BOSS_MAX_JAM : 1.35
    }
    if (enemy.x * enemy.x + enemy.z * enemy.z < 30 ** 2) damageCore(state, 'boss', difficultyCoreDamage(state, damage))
    enemy.pulseTimer = enrage ? 6.0 : 8.5
    return
  }
  enemy.pulseTimer -= dt
  if (enemy.pulseTimer <= 0) {
    enemy.pulseCharge = BOSS_CHARGE
    enemy.weakPointExposed = !enemy.weakPointBroken
    state.events.push({ type: 'bossAttack', kind: 'boss', x: enemy.x, z: enemy.z, value: 0 })
  }
}

// Reposition the boss on a different invasion lane at the same fraction of its route.
function shiftRoute(state: GameState, enemy: Enemy) {
  const stage = STAGES[state.stage]
  const { x, z } = enemy
  const share = enemy.progress / stage.lengths[enemy.path]
  enemy.path = (enemy.path + 1) % stage.paths.length
  const path = stage.paths[enemy.path]
  enemy.progress = share * stage.lengths[enemy.path]
  let remaining = enemy.progress
  for (let i = 1; i < path.length; i++) {
    const start = path[i - 1]
    const dx = path[i].x - start.x, dz = path[i].z - start.z
    const segment = Math.hypot(dx, dz)
    if (remaining <= segment || i === path.length - 1) {
      enemy.waypoint = i
      enemy.x = start.x + dx * remaining / segment
      enemy.z = start.z + dz * remaining / segment
      enemy.heading = Math.atan2(dx, dz)
      state.events.push({ type: 'phaseJump', kind: enemy.kind, x, z, targetX: enemy.x, targetZ: enemy.z })
      return
    }
    remaining -= segment
  }
}

function updateAbility(state: GameState, enemy: Enemy, dt: number) {
  const period = abilityPeriod(enemy.kind, enemy.bossRank)
  if (!period) return
  enemy.abilityTimer = Math.max(0, enemy.abilityTimer - dt)
  enemy.stagger = Math.max(0, enemy.stagger - dt)
  if (enemy.channel > 0) {
    const elapsed = Math.min(dt, enemy.channel)
    enemy.channel = Math.max(0, enemy.channel - dt)
    if (enemy.kind === 'mender') {
      for (const ally of state.enemies) {
        if (ally.kind !== 'boss' && distanceSquared(ally, enemy) <= ABILITIES.mender.radius ** 2) {
          ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * ABILITIES.mender.healPerSecond * elapsed)
        }
      }
    } else if (enemy.channel === 0) enemy.barrier = 0
  }
  if (enemy.abilityTimer > EPSILON) return
  enemy.abilityTimer = period
  if (enemy.kind === 'aegis') enemy.barrier = enemy.maxHp * ABILITIES.aegis.shieldShare
  else if (enemy.kind === 'mender') enemy.channel = ABILITIES.mender.duration
  else if (enemy.kind === 'phaser') {
    const path = STAGES[state.stage].paths[enemy.path]
    if (enemy.waypoint < path.length - 1) {
      const next = path[enemy.waypoint++]
      state.events.push({ type: 'phaseJump', kind: enemy.kind, x: enemy.x, z: enemy.z, targetX: next.x, targetZ: next.z })
      enemy.progress += Math.hypot(next.x - enemy.x, next.z - enemy.z)
      enemy.x = next.x
      enemy.z = next.z
    }
  } else {
    if (enemy.tactic === 0 && state.summoned === 0) {
      for (let i = 0; i < ABILITIES.prime.summons; i++) emitEnemy(state, 'aegis', enemy.path, enemy)
    } else if (enemy.tactic === 2) shiftRoute(state, enemy)
    else {
      enemy.barrier = enemy.maxHp * ABILITIES.prime.shieldShare
      enemy.channel = ABILITIES.prime.shieldDuration
    }
    enemy.tactic = (enemy.tactic + 1) % 3
  }
}

function moveEnemy(state: GameState, enemy: Enemy, dt: number): boolean {
  const path = STAGES[state.stage].paths[enemy.path]
  enemy.slow = Math.max(0, enemy.slow - dt)
  if (enemy.slow === 0) enemy.slowFactor = 1
  const charging = enemy.pulseCharge > 0 ? 0.45 : 1
  let budget = enemySpeed(enemy, state.stasis) * dt * charging * stageSpeedFactor(state.stage, enemy)
  while (budget > 0 && enemy.waypoint < path.length) {
    const next = path[enemy.waypoint]
    const dx = next.x - enemy.x
    const dz = next.z - enemy.z
    const segment = Math.hypot(dx, dz)
    enemy.heading = Math.atan2(dx, dz)
    if (budget < segment) {
      enemy.x += dx * budget / segment
      enemy.z += dz * budget / segment
      enemy.progress += budget
      break
    }
    enemy.x = next.x
    enemy.z = next.z
    enemy.waypoint++
    enemy.progress += segment
    budget -= segment
  }
  return enemy.waypoint === path.length
}

function shoot(state: GameState, tower: Tower, enemy: Enemy): void {
  const { stats, kind } = tower
  if (kind === 'prism' || kind === 'warden') {
    tower.reload += stats.interval
    tower.heading = Math.atan2(enemy.x - tower.x, enemy.z - tower.z)
    const attack = linkedStats(tower, state.towers, stats).stats
    if (kind === 'prism') castBeam(state, tower, attack, damageEnemy)
    else castField(state, tower, attack, damageEnemy)
    return
  }
  const timeToTarget = Math.sqrt(distanceSquared(tower, enemy)) / stats.speed
  const lead = stats.guided ? 0 : timeToTarget * enemySpeed(enemy, state.stasis) * stageSpeedFactor(state.stage, enemy)
  const targetX = enemy.x + Math.sin(enemy.heading) * lead
  const targetZ = enemy.z + Math.cos(enemy.heading) * lead
  tower.heading = Math.atan2(targetX - tower.x, targetZ - tower.z)
  tower.reload += stats.interval
  const pooled = state.projectilePool.pop()
  const fields: Projectile = {
    id: state.nextEntityId++, sourceId: tower.id, kind, level: tower.level, branch: tower.branch, targetId: enemy.id, targetX, targetZ,
    x: tower.x, z: tower.z, progress: 0, guided: stats.guided,
    length: Math.max(EPSILON, Math.hypot(targetX - tower.x, targetZ - tower.z)), stats,
  }
  state.projectiles.push(pooled ? Object.assign(pooled, fields) : fields)
  state.events.push({ type: 'shot', kind, x: tower.x, z: tower.z })
}

function aimTowers(state: GameState, dt: number): void {
  for (const tower of state.towers) {
    tower.jam = Math.max(0, tower.jam - dt)
    if (tower.jam > 0) continue
    tower.reload = Math.max(-dt, tower.reload - dt)
    if (tower.reload > 0) continue
    let target: Enemy | undefined
    let furthest = -1
    for (const enemy of state.enemies) {
      if (distanceSquared(enemy, tower) > tower.stats.range ** 2 || !hasLineOfSight(state.stage, tower, enemy)) continue
      const threat = enemy.progress / STAGES[state.stage].lengths[enemy.path]
      if (threat > furthest) {
        target = enemy
        furthest = threat
      }
    }
    if (target) shoot(state, tower, target)
  }
}

function updateProjectiles(state: GameState, dt: number): void {
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const projectile = state.projectiles[i]
    const { guided, kind } = projectile
    const targetIndex = state.enemies.findIndex(enemy => enemy.id === projectile.targetId)
    const target = state.enemies[targetIndex]
    if (guided && target) {
      projectile.targetX = target.x
      projectile.targetZ = target.z
    }
    const dx = projectile.targetX - projectile.x
    const dz = projectile.targetZ - projectile.z
    const remaining = Math.hypot(dx, dz)
    const budget = projectile.stats.speed * dt
    if (remaining > budget) {
      projectile.x += dx * budget / remaining
      projectile.z += dz * budget / remaining
      projectile.progress = Math.min(0.99, projectile.progress + budget / projectile.length)
      continue
    }
    projectile.x = projectile.targetX
    projectile.z = projectile.targetZ
    projectile.progress = 1
    const source = state.towers.find(tower => tower.id === projectile.sourceId)
    const { stats, frostRail } = source ? linkedStats(source, state.towers, projectile.stats) : { stats: projectile.stats, frostRail: false }
    if (stats.splash > 0) {
      for (let j = state.enemies.length - 1; j >= 0; j--) {
        if (distanceSquared(state.enemies[j], projectile) <= stats.splash ** 2) {
          damageEnemy(state, j, stats.damage, stats.penetration, kind, stats)
        }
      }
    } else if (target && (guided || distanceSquared(target, projectile) < 2.35 ** 2)) {
      damageEnemy(state, targetIndex, impactDamage(stats, frostRail, target), stats.penetration, kind, stats)
      if (stats.chainJumps) chainLightning(state, target, stats)
    }
    state.projectiles.splice(i, 1)
    state.projectilePool.push(projectile)
  }
}

function chainLightning(state: GameState, first: Enemy, stats: TowerStats): void {
  const struck = new Set([first.id])
  let source = first
  let damage = stats.damage
  for (let jump = 0; jump < (stats.chainJumps ?? 0); jump++) {
    let nearest = (stats.chainRadius ?? 0) ** 2
    let targetIndex = -1
    for (const [index, candidate] of state.enemies.entries()) {
      if (struck.has(candidate.id)) continue
      const distance = distanceSquared(candidate, source)
      if (distance >= nearest) continue
      nearest = distance
      targetIndex = index
    }
    if (targetIndex < 0) break
    const target = state.enemies[targetIndex]
    damage *= 0.73
    state.events.push({
      type: 'chain', kind: 'arc', x: source.x, z: source.z, targetX: target.x, targetZ: target.z,
      sourceKind: source.kind, targetKind: target.kind, value: Math.round(damage),
    })
    struck.add(target.id)
    damageEnemy(state, targetIndex, damage, stats.penetration, 'arc', stats)
    source = target
  }
}

function tick(state: GameState, dt: number): void {
  if (state.wave > 0) state.elapsed += dt
  state.stasis = Math.max(0, state.stasis - dt)
  state.cooldowns.strike = Math.max(0, state.cooldowns.strike - dt)
  state.cooldowns.stasis = Math.max(0, state.cooldowns.stasis - dt)
  if (state.phase === 'idle') {
    if (state.wave > 0) {
      state.countdown = Math.max(0, state.countdown - dt)
      if (state.countdown <= EPSILON) startWave(state)
    }
    return
  }

  state.waveElapsed += dt
  const wave = getWave(state.wave, state.mode, state.stage, state.legacyThrough)
  while (state.spawnRemaining > 0 && wave.schedule[state.spawned].at <= state.waveElapsed + EPSILON) {
    const spawn = wave.schedule[state.spawned]
    emitEnemy(state, spawn.kind, spawn.path)
    state.spawned++
    state.spawnRemaining--
  }
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const enemy = state.enemies[i]
    if (enemy.kind === 'boss') updateBoss(state, enemy, dt)
    if (isFinished(state)) break
    updateAbility(state, enemy, dt)
    if (moveEnemy(state, enemy, dt)) {
      const damage = enemy.kind === 'boss' ? state.coreHp : difficultyCoreDamage(state, ENEMIES[enemy.kind].attack)
      damageCore(state, enemy.kind, damage)
      retireEnemy(state, i)
      if (isFinished(state)) break
    }
  }
  if (state.coreHp > 0) {
    aimTowers(state, dt)
    updateProjectiles(state, dt)
  }
  refreshWave(state)
}

function isFinished(state: GameState): boolean {
  return state.phase === 'victory' || state.phase === 'defeat'
}

/** Advance game time in bounded steps. Events cover all elapsed substeps in call order. */
export function step(state: GameState, seconds: number): GameState {
  state.events.length = 0
  if (state.paused || !Number.isFinite(seconds) || seconds <= 0) return state
  let remaining = seconds
  while (remaining > EPSILON && !isFinished(state)) {
    const dt = Math.min(FRAME_STEP, remaining)
    tick(state, dt)
    remaining -= dt
  }
  return state
}

const SAVE_VERSION = 2
const SCORE_COMPONENTS = ['kills', 'waves', 'bosses', 'weakPoints', 'core'] as const
const PHASES = ['idle', 'wave', 'boss', 'victory', 'defeat'] as const
const MAX_SAVE_LENGTH = 262_144
const SAVE_ROUTE_TOLERANCE = 0.0001
const TOWER_KINDS = Object.keys(TOWERS) as TowerKind[]
const MAX_RELOAD = Math.max(...TOWER_KINDS.map(kind => TOWERS[kind].interval))
const MAX_SLOW = Math.max(...TOWER_KINDS.map(kind => towerStats(kind, TOWER_MAX_LEVEL, 'control').slowDuration))
const MIN_SLOW_FACTOR = Math.min(...TOWER_KINDS.map(kind => towerStats(kind, TOWER_MAX_LEVEL, 'control').slowFactor))
const MIN_ENEMY_SPEED = Math.min(...Object.values(ENEMIES).map(enemy => enemy.speed))
const MAX_SPAWN_TIME = 66 // Longest schedule, including the original fifth round.

export function serializeGame(state: GameState): string {
  const { events: _events, enemyPool: _enemies, projectilePool: _projectiles, ...run } = state
  return JSON.stringify({ version: SAVE_VERSION, state: run })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function bounded(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return bounded(value, min, max) && Number.isSafeInteger(value)
}

function listed<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}

function definedKey<T extends object>(value: unknown, definitions: T): value is keyof T {
  return typeof value === 'string' && Object.hasOwn(definitions, value)
}

function validBranch(value: unknown, level: number): value is TowerBranch | null {
  return value === null || (level >= 2 && (value === 'power' || value === 'control'))
}

function restoreTower(value: unknown, stage: StageId): Tower | null {
  if (!isRecord(value) || !integer(value.id, 1) || !definedKey(value.kind, TOWERS)
    || !integer(value.level, 1, TOWER_MAX_LEVEL) || !validBranch(value.branch, value.level)
    || !bounded(value.heading, -Math.PI, Math.PI) || !bounded(value.reload, -FRAME_STEP, MAX_RELOAD)
    || !bounded(value.jam, 0, BOSS_MAX_JAM)) return null
  const pad = STAGES[stage].pads.find(({ id }) => id === value.padId)
  if (!pad) return null
  return {
    ...pad, id: value.id, padId: pad.id, kind: value.kind, level: value.level, branch: value.branch,
    heading: value.heading, reload: value.reload, jam: value.jam,
    stats: towerStats(value.kind, value.level, value.branch),
  }
}

function restoreProjectile(value: unknown): Projectile | null {
  if (!isRecord(value) || !integer(value.id, 1) || !integer(value.targetId, 1, value.id - 1) || !definedKey(value.kind, TOWERS)
    || !integer(value.level, 1, TOWER_MAX_LEVEL) || !validBranch(value.branch, value.level)
    || !bounded(value.progress, 0, 1) || !bounded(value.length, EPSILON)) return null
  if (!['x', 'z', 'targetX', 'targetZ'].every(key => bounded(value[key], -1000, 1000))) return null
  if (value.kind === 'prism' || value.kind === 'warden') return null
  if (value.sourceId !== undefined && !integer(value.sourceId, 1, value.id - 1)) return null
  const stats = towerStats(value.kind, value.level, value.branch)
  return {
    sourceId: value.sourceId,
    id: value.id, kind: value.kind, level: value.level, branch: value.branch, targetId: value.targetId,
    targetX: Number(value.targetX), targetZ: Number(value.targetZ), x: Number(value.x), z: Number(value.z),
    progress: value.progress, guided: stats.guided, length: value.length, stats,
  }
}

function validEnemy(value: unknown, stage: StageId): value is Enemy {
  if (!isRecord(value) || !integer(value.id, 1) || !definedKey(value.kind, ENEMIES)
    || !integer(value.path, 0, STAGES[stage].paths.length - 1) || !integer(value.waypoint, 1, STAGES[stage].paths[value.path].length - 1)
    || !integer(value.bossPhase, 1, 2) || !bounded(value.maxHp, 1) || !bounded(value.hp, Number.MIN_VALUE, value.maxHp)
    || !bounded(value.heading, -Math.PI, Math.PI) || !bounded(value.slowFactor, MIN_SLOW_FACTOR, 1) || !bounded(value.armor, 0, 1)
    || typeof value.weakPointExposed !== 'boolean' || typeof value.weakPointBroken !== 'boolean') return false
  if (!bounded(value.x, -1000, 1000) || !bounded(value.z, -1000, 1000)) return false
  if (!listed(value.bossRank, ['mid', 'prime']) || !integer(value.spawnPath, 0, STAGES[stage].paths.length - 1)
    || typeof value.summoned !== 'boolean' || !integer(value.tactic, 0, 2)
    || !bounded(value.abilityTimer, 0, abilityPeriod(value.kind, value.bossRank))
    || !bounded(value.channel, 0, value.kind === 'mender' ? ABILITIES.mender.duration : value.bossRank === 'prime' ? ABILITIES.prime.shieldDuration : 0)
    || !bounded(value.stagger, 0, value.kind === 'aegis' ? ABILITIES.aegis.stagger : 0)) return false
  const barrierShare = value.kind === 'aegis' ? ABILITIES.aegis.shieldShare : value.bossRank === 'prime' ? ABILITIES.prime.shieldShare : 0
  return bounded(value.barrier, 0, value.maxHp * barrierShare) && bounded(value.pulseTimer, -FRAME_STEP, BOSS_INTERRUPTED_PULSE)
    && bounded(value.pulseCharge, 0, BOSS_CHARGE) && bounded(value.slow, 0, MAX_SLOW)
    && (value.slow > 0 || value.slowFactor === 1) && bounded(value.progress) && bounded(value.speed, Number.MIN_VALUE)
}

function validEnemyPath(state: GameState, enemy: Enemy): boolean {
  const { speed, maxHp, armor } = enemyStats(state, enemy.kind)
  if (enemy.speed !== speed || enemy.maxHp !== maxHp || enemy.armor !== armor) return false
  const path = STAGES[state.stage].paths[enemy.path]
  const start = path[enemy.waypoint - 1]
  const end = path[enemy.waypoint]
  const distance = Math.hypot(start.x - enemy.x, start.z - enemy.z)
  const distanceLeft = Math.hypot(end.x - enemy.x, end.z - enemy.z)
  if (Math.abs(distance + distanceLeft - Math.hypot(end.x - start.x, end.z - start.z)) > SAVE_ROUTE_TOLERANCE) return false
  let progress = distance
  for (let index = 1; index < enemy.waypoint; index++) {
    progress += Math.hypot(path[index].x - path[index - 1].x, path[index].z - path[index - 1].z)
  }
  if (Math.abs(progress - enemy.progress) > SAVE_ROUTE_TOLERANCE) return false
  if (enemy.kind !== 'boss') {
    return enemy.bossRank === 'mid' && enemy.path === enemy.spawnPath && enemy.tactic === 0 && enemy.bossPhase === 1 && enemy.pulseTimer === BOSS_INITIAL_PULSE && enemy.pulseCharge === 0
      && !enemy.weakPointExposed && !enemy.weakPointBroken
  }
  const phase = enemy.hp / enemy.maxHp < BOSS_ENRAGE_THRESHOLD ? 2 : 1
  const rank = getWave(state.wave, state.mode, state.stage, state.legacyThrough).bossRank
  return enemy.bossRank === rank && (rank === 'prime' || enemy.path === enemy.spawnPath) && enemy.bossPhase === phase && enemy.weakPointExposed === (enemy.pulseCharge > 0 && !enemy.weakPointBroken)
}

function validRun(state: GameState): boolean {
  const { mode, difficulty, phase, wave: number, remaining, spawned, score } = state
  const profile = DIFFICULTIES[difficulty]
  if (state.stasis > SKILLS.stasis.duration || state.stasis > state.cooldowns.stasis
    || state.waveElapsed > state.elapsed + EPSILON || state.countdown > profile.intermission) return false
  const invalidTargets = new Set([...state.towers, ...state.projectiles].map(entity => entity.id))
  if (state.projectiles.some(projectile => invalidTargets.has(projectile.targetId))) return false
  if (number === 0) {
    return phase === 'idle' && state.summoned === 0 && state.elapsed === 0 && state.waveElapsed === 0 && state.countdown === 0
      && state.progress === 0 && state.kills === 0 && state.bossesKilled === 0 && state.weakPointsBroken === 0
      && score.total === 0 && state.gold <= profile.startingGold && state.coreHp === profile.coreHp
      && state.cooldowns.strike === 0 && state.cooldowns.stasis === 0 && state.projectiles.length === 0
      && state.nextEntityId === state.towers.length + 1
  }

  const definition = getWave(number, mode, state.stage, state.legacyThrough)
  const active = phase === 'wave' || phase === 'boss'
  if (active && (remaining === 0 || phase !== (definition.isBoss ? 'boss' : 'wave'))) return false
  if (phase === 'idle' ? state.countdown <= 0 : state.countdown !== 0) return false
  if (!active && state.projectiles.length > 0) return false
  if ((phase === 'victory' || phase === 'defeat') && state.paused) return false
  if (Math.abs(state.progress - (1 - remaining / (definition.total + state.summoned))) > EPSILON) return false

  const pending = definition.schedule[spawned]
  const lastSpawn = definition.schedule[spawned - 1]
  if (lastSpawn && lastSpawn.at > state.waveElapsed + EPSILON) return false
  if (pending && state.waveElapsed > 0 && pending.at <= state.waveElapsed + EPSILON) return false
  const waveSpawns = definition.schedule.slice(0, spawned)
  for (const enemy of state.enemies) {
    if (!validEnemyPath(state, enemy)) return false
    if (enemy.summoned) {
      if (enemy.kind !== 'aegis') return false
      continue
    }
    const index = waveSpawns.findIndex(spawn => spawn.kind === enemy.kind && spawn.path === enemy.spawnPath)
    if (index < 0) return false
    waveSpawns.splice(index, 1)
  }

  if (state.enemies.filter(enemy => enemy.summoned).length > state.summoned
    || (state.summoned > 0 && (definition.bossRank !== 'prime' || !definition.schedule.slice(0, spawned).some(s => s.kind === 'boss')))) return false
  const clearedWaves = active || phase === 'defeat' ? number - 1 : number
  const expectedWaveScore = (300 * clearedWaves + 45 * clearedWaves * (clearedWaves + 1)) * profile.scoreMultiplier
  const expectedCoreScore = phase === 'victory' ? Math.round(state.coreHp * 12 * profile.scoreMultiplier) : 0
  const priorBosses = mode === 'endless' ? Math.floor((number - 1) / 5)
    : Array.from({ length: number - 1 }, (_, i) => getWave(i + 1, mode, state.stage, state.legacyThrough)).filter(w => w.isBoss).length
  const bossMaximum = priorBosses + Number(definition.isBoss && definition.schedule.slice(0, spawned).some(spawn => spawn.kind === 'boss'))
  const regularKills = state.kills - state.bossesKilled
  if (regularKills < 0 || state.bossesKilled > bossMaximum || state.weakPointsBroken > bossMaximum * 2
    || (phase === 'victory' && state.bossesKilled !== bossMaximum)) return false
  if (score.waves !== Math.round(expectedWaveScore) || score.core !== expectedCoreScore
    || score.bosses !== state.bossesKilled * Math.round(1500 * profile.scoreMultiplier)
    || score.weakPoints !== state.weakPointsBroken * Math.round(450 * profile.scoreMultiplier)) return false

  const baseBossScore = state.bossesKilled * Math.round(ENEMIES.boss.reward * 10 * profile.scoreMultiplier)
  const minKillScore = regularKills * Math.round(ENEMIES.runner.reward * 10 * profile.scoreMultiplier)
  const maxRegularReward = Math.max(...Object.entries(ENEMIES).filter(([kind]) => kind !== 'boss').map(([, enemy]) => enemy.reward))
  const maxKillScore = regularKills * Math.round(maxRegularReward * 10 * profile.scoreMultiplier)
  if (!bounded(score.kills, baseBossScore + minKillScore, baseBossScore + maxKillScore)) return false
  const paidIntermissions = phase === 'victory' ? clearedWaves - 1 : clearedWaves
  const maxGold = profile.startingGold + regularKills * Math.round(maxRegularReward * profile.reward * rewardScale(state))
    + state.bossesKilled * Math.round(ENEMIES.boss.reward * profile.reward * rewardScale(state))
    + 70 * paidIntermissions + 12 * paidIntermissions * (paidIntermissions + 1)
  if (state.gold > maxGold) return false

  // First twelve rounds vary. Later endless schedules are capped in size and fixed in duration.
  const opening = Array.from({ length: Math.min(number - 1, WAVES.length) }, (_, i) => getWave(i + 1, mode, state.stage, state.legacyThrough))
  const tail = Math.max(0, number - 1 - opening.length)
  const legacyTail = Math.min(tail, Math.max(0, state.legacyThrough - opening.length))
  const possibleSpawns = spawned + state.summoned + opening.reduce((sum, w) => sum + w.total + (w.bossRank === 'prime' ? ABILITIES.prime.summons : 0), 0) + tail * (65 + ABILITIES.prime.summons)
  const requiredTime = state.waveElapsed + opening.reduce((sum, w) => sum + w.duration, 0) + legacyTail * 54 + (tail - legacyTail) * 49
  const minimumTravelSpeed = MIN_ENEMY_SPEED * profile.enemySpeed * MIN_SLOW_FACTOR * SKILLS.stasis.factor * 0.45
  const longestTravel = Math.max(...STAGES[state.stage].lengths) / minimumTravelSpeed
  const maxWaveTime = MAX_SPAWN_TIME + longestTravel + profile.intermission
  if (state.kills + state.enemies.length > possibleSpawns || state.elapsed + SAVE_ROUTE_TOLERANCE < requiredTime
    || state.waveElapsed > maxWaveTime || state.elapsed > number * maxWaveTime) return false
  const possibleIds = (state.elapsed * 4 + 3) * STAGES[state.stage].pads.length + possibleSpawns + 1
  return state.nextEntityId <= possibleIds
}

export function restoreGame(serialized: string): GameState | null {
  if (serialized.length > MAX_SAVE_LENGTH) return null
  let save: unknown
  try { save = JSON.parse(serialized) } catch { return null }
  if (!isRecord(save) || save.version !== SAVE_VERSION || !isRecord(save.state)) return null
  const raw = save.state
  if (!definedKey(raw.difficulty, DIFFICULTIES) || !listed(raw.mode, ['campaign', 'endless'])
    || !listed(raw.phase, PHASES) || typeof raw.paused !== 'boolean') return null
  const stage = raw.stage === undefined ? 'bastion' : raw.stage
  const speed = raw.speed === undefined ? 1 : raw.speed
  const legacyThrough = raw.legacyThrough ?? (raw.stage === undefined ? raw.wave : 0)
  const summoned = raw.summoned ?? 0
  if (!isStageId(stage) || (speed !== 1 && speed !== 2 && speed !== 3) || !integer(raw.wave)
    || !integer(legacyThrough, 0, raw.wave) || (legacyThrough > 0 && stage !== 'bastion')
    || (raw.mode === 'campaign' && legacyThrough > 5) || !integer(summoned, 0, ABILITIES.prime.summons)) return null
  const difficulty = DIFFICULTIES[raw.difficulty]
  if (raw.coreMaxHp !== difficulty.coreHp || !integer(raw.coreHp, 0, difficulty.coreHp)
    || (raw.coreHp === 0) !== (raw.phase === 'defeat')) return null
  if (!integer(raw.wave, 0, raw.mode === 'campaign' ? WAVES.length : Number.MAX_SAFE_INTEGER)) return null
  if (!['gold', 'remaining', 'spawnRemaining', 'spawned', 'kills', 'bossesKilled', 'weakPointsBroken'].every(key => integer(raw[key]))) return null
  if (!['elapsed', 'waveElapsed', 'countdown', 'stasis'].every(key => bounded(raw[key]))) return null
  if (!bounded(raw.progress, 0, 1) || !integer(raw.nextEntityId, 1, Number.MAX_SAFE_INTEGER - 1024)) return null
  if (!isRecord(raw.cooldowns) || !bounded(raw.cooldowns.strike, 0, SKILLS.strike.cooldown)
    || !bounded(raw.cooldowns.stasis, 0, SKILLS.stasis.cooldown)) return null
  if (!isRecord(raw.score) || ![...SCORE_COMPONENTS, 'total'].every(key => integer((raw.score as Record<string, unknown>)[key]))) return null
  const score = raw.score as unknown as ScoreBreakdown
  if (score.total !== SCORE_COMPONENTS.reduce((sum, key) => sum + score[key], 0)) return null
  if (!Array.isArray(raw.enemies) || !Array.isArray(raw.towers) || raw.towers.length > STAGES[stage].pads.length
    || !Array.isArray(raw.projectiles)) return null
  const enemies = raw.enemies.map(value => raw.stage === undefined && isRecord(value) ? {
    barrier: 0, stagger: 0, channel: 0, abilityTimer: 0, bossRank: 'mid', tactic: 0,
    spawnPath: value.path, summoned: false, ...value,
  } : value)
  if (!enemies.every(value => validEnemy(value, stage))) return null
  const towers = raw.towers.map(value => restoreTower(value, stage))
  const projectiles = raw.projectiles.map(restoreProjectile)
  if (!towers.every(tower => tower !== null) || !projectiles.every(projectile => projectile !== null)) return null
  if (new Set(towers.map(tower => tower.padId)).size !== towers.length) return null
  if (projectiles.some(shot => shot.sourceId !== undefined && !towers.some(tower => tower.id === shot.sourceId && tower.kind === shot.kind))) return null
  const ids = [...enemies, ...towers, ...projectiles].map(item => item.id)
  if (new Set(ids).size !== ids.length || ids.some(id => id >= (raw.nextEntityId as number))) return null
  const remaining = Number(raw.spawnRemaining) + enemies.length
  if (raw.remaining !== remaining || (raw.phase === 'idle' && remaining !== 0)) return null
  if (raw.wave > 0) {
    const wave = getWave(raw.wave, raw.mode, stage, legacyThrough)
    if (Number(raw.spawned) + Number(raw.spawnRemaining) !== wave.total || (raw.phase === 'boss' && !wave.isBoss)) return null
  } else if (raw.phase !== 'idle' || raw.spawned !== 0) return null
  if (raw.phase === 'victory' && (raw.mode !== 'campaign' || (raw.wave !== WAVES.length && !(raw.wave === 5 && legacyThrough === 5)) || remaining !== 0)) return null
  if (raw.phase === 'idle' && raw.mode === 'campaign' && raw.wave === WAVES.length) return null
  const restored: GameState = {
    ...createGame({ mode: raw.mode, difficulty: raw.difficulty, stage, speed }),
    legacyThrough, summoned,
    phase: raw.phase, paused: raw.paused, wave: raw.wave,
    gold: Number(raw.gold), coreHp: raw.coreHp, coreMaxHp: difficulty.coreHp,
    enemies, towers, projectiles,
    cooldowns: { strike: raw.cooldowns.strike, stasis: raw.cooldowns.stasis },
    remaining, spawnRemaining: Number(raw.spawnRemaining), spawned: Number(raw.spawned), countdown: Number(raw.countdown),
    progress: raw.progress, elapsed: Number(raw.elapsed), kills: Number(raw.kills), stasis: Number(raw.stasis),
    waveElapsed: Number(raw.waveElapsed), bossesKilled: Number(raw.bossesKilled), weakPointsBroken: Number(raw.weakPointsBroken),
    score: { kills: score.kills, waves: score.waves, bosses: score.bosses, weakPoints: score.weakPoints, core: score.core, total: score.total },
    nextEntityId: raw.nextEntityId,
  }
  return validRun(restored) ? restored : null
}
