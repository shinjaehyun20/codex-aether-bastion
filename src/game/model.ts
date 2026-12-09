import type { StageId } from './stages'

export interface Vec2 { x: number; z: number }
export type TowerKind = 'vulcan' | 'frost' | 'sunburst' | 'arc' | 'rail' | 'prism' | 'warden'
export type TowerBranch = 'power' | 'control'
export type EnemyKind = 'runner' | 'bruiser' | 'wraith' | 'aegis' | 'mender' | 'phaser' | 'boss'
export type SkillKind = 'strike' | 'stasis'
export type Phase = 'idle' | 'wave' | 'boss' | 'victory' | 'defeat'
export type Difficulty = 'easy' | 'normal' | 'hell'
export type GameMode = 'campaign' | 'endless'
export type BossRank = 'mid' | 'prime'
export type BattleSpeed = 1 | 2 | 3
export interface GameOptions { difficulty?: Difficulty; mode?: GameMode; stage?: StageId; speed?: BattleSpeed }

export { PATHS, PADS } from './stages'
export { WAVES, CAMPAIGNS, getWave, endlessScaling } from './waves'
export type { WaveDefinition } from './waves'

export const CORE_HP = 100
export const START_GOLD = 420
export const INTERMISSION = 12
export const TOWER_MAX_LEVEL = 3

export const DIFFICULTIES = {
  easy: {
    name: '쉬움', description: '넉넉한 초기 자원과 약해진 적으로 방어선을 익힙니다.',
    startingGold: 485, coreHp: 125, enemyHp: 0.78, enemySpeed: 0.94,
    coreDamage: 0.76, reward: 1.10, scoreMultiplier: 0.8, intermission: 15,
  },
  normal: {
    name: '보통', description: '표준 자원과 적 능력치로 요새를 방어합니다.',
    startingGold: START_GOLD, coreHp: CORE_HP, enemyHp: 1, enemySpeed: 1,
    coreDamage: 1, reward: 1, scoreMultiplier: 1, intermission: INTERMISSION,
  },
  hell: {
    name: '지옥', description: '줄어든 초기 자원으로 빠르고 강한 적을 상대합니다.',
    startingGold: 390, coreHp: 90, enemyHp: 1.29, enemySpeed: 1.105,
    coreDamage: 1.2, reward: 1.05, scoreMultiplier: 1.5, intermission: 10,
  },
} as const

interface TowerDefinition {
  name: string
  description: string
  cost: number
  damage: number
  range: number
  interval: number
  color: number
  speed: number
  penetration: number
  splash: number
  slowFactor: number
  slowDuration: number
  guided: boolean
  chainJumps?: number
  beamWidth?: number
  allyMultiplier?: number
  chainRadius?: number
}

export const TOWERS: Record<TowerKind, TowerDefinition> = {
  vulcan: {
    name: '벌컨 포탑', description: '빠른 직사 탄환으로 가장 앞선 적을 제압합니다.',
    cost: 110, damage: 29, range: 15.5, interval: 0.60, color: 0xffbd73,
    speed: 40, penetration: 0.08, splash: 0, slowFactor: 1, slowDuration: 0, guided: false,
  },
  frost: {
    name: '서리 첨탑', description: '유도탄이 적을 추적해 이동 속도를 늦춥니다.',
    cost: 95, damage: 21, range: 16.5, interval: 1.03, color: 0x8edbff,
    speed: 22, penetration: 0.13, splash: 0, slowFactor: 0.51, slowDuration: 2.5, guided: true,
  },
  sunburst: {
    name: '광휘 포격대', description: '착탄 지점 일대의 적을 폭발로 공격합니다.',
    cost: 155, damage: 63, range: 17, interval: 1.52, color: 0xd6ff82,
    speed: 24, penetration: 0.18, splash: 4.6, slowFactor: 1, slowDuration: 0, guided: false,
  },
  arc: {
    name: '연쇄 전격기', description: '유도 전격이 첫 적을 맞히고 주변 두 적에게 연쇄됩니다.',
    cost: 150, damage: 45, range: 16.2, interval: 1.15, color: 0x73f8ff,
    speed: 36, penetration: 0.11, splash: 0, slowFactor: 1, slowDuration: 0, guided: true,
    chainJumps: 2, chainRadius: 7.5,
  },
  rail: {
    name: '레일 저격포', description: '장거리 직사 포격이 방어력을 크게 무시합니다.',
    cost: 175, damage: 128, range: 26.8, interval: 2.18, color: 0xff72ac,
    speed: 96, penetration: 0.43, splash: 0, slowFactor: 1, slowDuration: 0, guided: false,
  },
  prism: {
    name: '프리즘', description: '집광 수정이 일직선상의 모든 적을 관통합니다.',
    cost: 165, damage: 76, range: 24, interval: 2.05, color: 0xffdda6,
    speed: 0, penetration: 0.26, splash: 0, slowFactor: 1, slowDuration: 0, guided: false, beamWidth: 1.25,
  },
  warden: {
    name: '워든', description: '가장 가까운 아군 포탑을 강화하고 주변의 적을 감속합니다.',
    cost: 130, damage: 11, range: 13, interval: 2.4, color: 0x79edc3,
    speed: 0, penetration: 0.04, splash: 0, slowFactor: 0.76, slowDuration: 1.4, guided: false, allyMultiplier: 1.18,
  },
}

export const TOWER_BRANCHES: Record<TowerKind, Record<TowerBranch, { name: string; description: string }>> = {
  vulcan: {
    power: { name: '철갑 탄두', description: '한 발의 피해와 방어 관통이 증가합니다.' },
    control: { name: '속사 구동부', description: '재장전이 크게 빨라지고 직사 사거리가 늘어납니다.' },
  },
  frost: {
    power: { name: '혹한 파편', description: '유도탄의 피해와 방어 관통이 증가합니다.' },
    control: { name: '영구 동토', description: '감속이 더 강하게 오래 지속됩니다.' },
  },
  sunburst: {
    power: { name: '고열 작약', description: '폭발 피해와 방어 관통이 증가합니다.' },
    control: { name: '확산 파동', description: '폭발 범위가 넓어지고 맞은 적을 감속합니다.' },
  },
  arc: {
    power: { name: '과충전', description: '전격 피해가 증가하고 한 대상을 더 맞힙니다.' },
    control: { name: '도전망', description: '전격이 더 먼 적에게 연쇄되며 맞은 적을 감속합니다.' },
  },
  rail: {
    power: { name: '중핵 사격', description: '관통탄의 피해와 방어 관통이 증가합니다.' },
    control: { name: '신속 장전', description: '재장전이 빨라지고 저격 사거리가 늘어납니다.' },
  },
  prism: {
    power: { name: '집속', description: '빔의 출력과 방어 관통이 증가합니다.' },
    control: { name: '굴절', description: '빔의 폭을 넓혀 나란히 진입하는 적을 함께 타격합니다.' },
  },
  warden: {
    power: { name: '출력 증폭', description: '연결된 아군 포탑의 피해를 더 크게 증폭합니다.' },
    control: { name: '차단 파동', description: '감속 파동의 지속 시간과 감속 강도가 증가합니다.' },
  },
}

export const SKILLS = {
  strike: {
    name: '궤도 폭격', description: '지정 지점 반경 11.5 안의 적에게 170 피해를 줍니다.',
    cooldown: 24, color: 0xffc96f, radius: 11.5, damage: 170, penetration: 0.15,
  },
  stasis: {
    name: '시간 왜곡', description: '7초 동안 전장의 모든 적을 느리게 만듭니다.',
    cooldown: 34, color: 0xa5dfff, duration: 7, factor: 0.40, bossFactor: 0.56,
  },
} satisfies Record<SkillKind, { name: string; description: string; cooldown: number; color: number } & Record<string, unknown>>

export const ARMOR: Record<EnemyKind, number> = {
  runner: 0.04,
  bruiser: 0.38,
  wraith: 0.12,
  aegis: 0.18, mender: 0.08, phaser: 0.10,
  boss: 0.25,
}

export const ENEMIES = {
  runner: { name: '균열 추적자', hp: 56, speed: 4.5, reward: 17, attack: 8 },
  bruiser: { name: '철갑 파쇄자', hp: 160, speed: 2.35, reward: 26, attack: 15 },
  wraith: { name: '그림자 비행체', hp: 88, speed: 3.65, reward: 24, attack: 12 },
  aegis: { name: '이지스', hp: 135, speed: 2.7, reward: 29, attack: 14 },
  mender: { name: '멘더', hp: 100, speed: 3.2, reward: 25, attack: 10 },
  phaser: { name: '페이저', hp: 80, speed: 3.0, reward: 23, attack: 11 },
  boss: { name: '균열의 군주', hp: 2450, speed: 1.77, reward: 180 },
} satisfies Record<EnemyKind, { name: string; hp: number; speed: number; reward: number; attack?: number }>

export const CAMPAIGN_GROWTH = { hp: 0.23, speed: 0.045 } as const

export const ABILITIES = {
  aegis: { period: 6, shieldShare: 0.38, stagger: 1.15 },
  mender: { period: 5.5, radius: 8, duration: 1.5, healPerSecond: 0.09, moving: 0.36 },
  phaser: { period: 5.8 },
  prime: { period: 4.2, shieldShare: 0.075, shieldDuration: 3, summons: 2, hpMultiplier: 2.8 },
} as const

export const WEAK_POINT_RADIUS = 3.2

export function bossWeakPoint(enemy: Enemy): Vec2 | null {
  if (enemy.kind !== 'boss' || !enemy.weakPointExposed || enemy.weakPointBroken) return null
  return { x: enemy.x - Math.sin(enemy.heading) * 3.8, z: enemy.z - Math.cos(enemy.heading) * 3.8 }
}

export interface Enemy extends Vec2 {
  id: number
  kind: EnemyKind
  hp: number
  maxHp: number
  heading: number
  slow: number
  slowFactor: number
  path: number
  waypoint: number
  progress: number
  speed: number
  armor: number
  spawnPath: number
  summoned: boolean
  barrier: number
  stagger: number
  channel: number
  abilityTimer: number
  bossRank: BossRank
  tactic: number
  pulseTimer: number
  pulseCharge: number
  bossPhase: 1 | 2
  weakPointExposed: boolean
  weakPointBroken: boolean
}

export interface Tower extends Vec2 {
  id: number
  padId: string
  kind: TowerKind
  level: number
  branch: TowerBranch | null
  heading: number
  reload: number
  jam: number
  stats: TowerStats
}

export interface TowerStats extends TowerDefinition { dps: number }

export interface Projectile extends Vec2 {
  sourceId?: number
  id: number
  kind: TowerKind
  level: number
  branch: TowerBranch | null
  targetId: number
  targetX: number
  targetZ: number
  progress: number
  length: number
  guided: boolean
  stats: TowerStats
}

export interface GameEvent extends Vec2 {
  type: 'wave' | 'shot' | 'hit' | 'death' | 'coreHit' | 'skill' | 'build' | 'upgrade' | 'bossAttack' | 'bossSpawn' | 'bossPhase' | 'phaseJump' | 'weakPoint' | 'chain' | 'result'
  kind?: TowerKind | EnemyKind | SkillKind | 'victory' | 'defeat'
  towerKind?: TowerKind
  value?: number
  wave?: number
  phase?: Phase
  targetId?: number
  targetX?: number
  targetZ?: number
  sourceKind?: EnemyKind
  targetKind?: EnemyKind
}

export interface ScoreBreakdown {
  kills: number
  waves: number
  bosses: number
  weakPoints: number
  core: number
  total: number
}

export interface GameState {
  phase: Phase
  mode: GameMode
  difficulty: Difficulty
  stage: StageId
  speed: BattleSpeed
  /** Last round authored by the v1 schedule when resuming a v1 snapshot. */
  legacyThrough: number
  summoned: number
  paused: boolean
  wave: number
  gold: number
  coreHp: number
  coreMaxHp: number
  enemies: Enemy[]
  towers: Tower[]
  projectiles: Projectile[]
  events: GameEvent[]
  cooldowns: Record<SkillKind, number>
  remaining: number
  spawnRemaining: number
  spawned: number
  countdown: number
  progress: number
  elapsed: number
  kills: number
  bossesKilled: number
  weakPointsBroken: number
  score: ScoreBreakdown
  stasis: number
  waveElapsed: number
  nextEntityId: number
  enemyPool: Enemy[]
  projectilePool: Projectile[]
}

export type Action =
  | { type: 'start' | 'togglePause' }
  | ({ type: 'restart' } & GameOptions)
  | { type: 'build'; padId: string; kind: TowerKind }
  | { type: 'upgrade'; padId: string; branch?: TowerBranch }
  | { type: 'skill'; kind: SkillKind; position?: Vec2 }
