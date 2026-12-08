export interface Vec2 { x: number; z: number }
export type TowerKind = 'vulcan' | 'frost' | 'sunburst' | 'arc' | 'rail' | 'prism' | 'warden'
export type TowerBranch = 'power' | 'control'
export type EnemyKind = 'runner' | 'bruiser' | 'wraith' | 'boss'
export type SkillKind = 'strike' | 'stasis'
export type Phase = 'idle' | 'wave' | 'boss' | 'victory' | 'defeat'
export type Difficulty = 'easy' | 'normal' | 'hell'
export type GameMode = 'campaign' | 'endless'
export interface GameOptions { difficulty?: Difficulty; mode?: GameMode }

const locations = (pairs: readonly (readonly [number, number])[]): readonly Vec2[] =>
  pairs.map(([x, z]) => ({ x, z }))

export const PATHS: readonly (readonly Vec2[])[] = [
  locations([[-43, -15], [-35, -12], [-28, -20], [-19, -17], [-16, -9], [-8, -7], [0, 0]]),
  locations([[23, -41], [19, -32], [26, -24], [23, -15], [13, -13], [7, -7], [0, 0]]),
  locations([[31, 35], [25, 27], [13, 28], [6, 19], [11, 10], [7, 5], [0, 0]]),
]

export const PADS: readonly (Vec2 & { id: string })[] = locations([
  [1, 8], [-8, -1], [3, -9], [12, 3], [-14, -3], [-20, -12], [-26, -14],
  [11, -18], [19, -21], [28, -17], [12, 21], [19, 23], [25, 32], [-7, 17], [3, -21],
]).map((position, i) => ({ ...position, id: `p${String(i + 1).padStart(2, '0')}` }))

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
  boss: 0.25,
}

export const ENEMIES = {
  runner: { name: '균열 추적자', hp: 56, speed: 4.5, reward: 17, attack: 8 },
  bruiser: { name: '철갑 파쇄자', hp: 160, speed: 2.35, reward: 26, attack: 15 },
  wraith: { name: '그림자 비행체', hp: 88, speed: 3.65, reward: 24, attack: 12 },
  boss: { name: '균열의 군주', hp: 2450, speed: 1.77, reward: 180 },
} satisfies Record<EnemyKind, { name: string; hp: number; speed: number; reward: number; attack?: number }>

interface SpawnGroup { at: number; until: number; pattern: readonly EnemyKind[] }
interface Spawn { at: number; kind: EnemyKind; path: number }
export interface WaveDefinition {
  name: string
  total: number
  duration: number
  isBoss: boolean
  groups: readonly SpawnGroup[]
  schedule: readonly Spawn[]
}

function wave(name: string, index: number, groups: readonly SpawnGroup[]): WaveDefinition {
  let nextPath = index
  const schedule = groups.flatMap(({ at, until, pattern }) =>
    pattern.map((kind, indexInGroup) => {
      const route = nextPath++ % PATHS.length
      return {
        at: at + (until - at) * indexInGroup / Math.max(1, pattern.length - 1),
        kind,
        path: kind === 'boss' ? 2 : route,
      }
    }))
  const isBoss = schedule.some(spawn => spawn.kind === 'boss')
  return { name, duration: schedule.at(-1)!.at, total: schedule.length, isBoss, groups, schedule }
}

export const WAVES: readonly WaveDefinition[] = [
  wave('침투', 0, [
    { at: 0, until: 9, pattern: ['runner', 'runner', 'runner', 'bruiser'] },
    { at: 13, until: 23, pattern: ['runner', 'wraith', 'runner', 'bruiser'] },
    { at: 26, until: 36, pattern: ['runner', 'bruiser', 'runner', 'wraith', 'runner'] },
    { at: 39, until: 51, pattern: ['wraith', 'runner', 'bruiser', 'runner', 'bruiser'] },
  ]),
  wave('중장 돌파', 1, [
    { at: 0, until: 10, pattern: ['bruiser', 'runner', 'bruiser', 'runner', 'bruiser', 'runner'] },
    { at: 14, until: 24, pattern: ['bruiser', 'bruiser', 'wraith', 'runner', 'bruiser', 'runner'] },
    { at: 28, until: 38, pattern: ['wraith', 'bruiser', 'runner', 'bruiser', 'bruiser', 'wraith'] },
    { at: 42, until: 54, pattern: ['bruiser', 'runner', 'bruiser', 'runner', 'wraith', 'bruiser'] },
  ]),
  wave('공중 포위', 2, [
    { at: 0, until: 12, pattern: ['wraith', 'runner', 'wraith', 'wraith', 'runner', 'wraith', 'bruiser'] },
    { at: 15, until: 27, pattern: ['wraith', 'wraith', 'runner', 'wraith', 'bruiser', 'runner', 'wraith', 'wraith'] },
    { at: 30, until: 42, pattern: ['runner', 'wraith', 'bruiser', 'wraith', 'wraith', 'runner', 'wraith', 'bruiser'] },
    { at: 45, until: 57, pattern: ['wraith', 'bruiser', 'wraith', 'runner', 'wraith', 'wraith', 'bruiser', 'wraith'] },
  ]),
  wave('균열 폭주', 3, [
    { at: 0, until: 12, pattern: ['runner', 'runner', 'bruiser', 'wraith', 'bruiser', 'runner', 'wraith', 'runner', 'bruiser'] },
    { at: 15, until: 27, pattern: ['bruiser', 'wraith', 'runner', 'runner', 'bruiser', 'bruiser', 'runner', 'wraith', 'runner'] },
    { at: 30, until: 42, pattern: ['wraith', 'runner', 'runner', 'bruiser', 'wraith', 'runner', 'bruiser', 'wraith', 'runner', 'bruiser'] },
    { at: 45, until: 60, pattern: ['runner', 'wraith', 'bruiser', 'bruiser', 'wraith', 'bruiser', 'runner', 'bruiser', 'wraith', 'runner'] },
  ]),
  wave('균열의 군주', 4, [
    { at: 0, until: 12, pattern: ['bruiser', 'wraith', 'runner', 'bruiser', 'wraith', 'bruiser'] },
    { at: 16, until: 28, pattern: ['runner', 'wraith', 'bruiser', 'bruiser', 'runner', 'wraith', 'runner'] },
    { at: 31, until: 46, pattern: ['boss', 'bruiser', 'runner', 'wraith', 'bruiser', 'runner', 'wraith'] },
    { at: 50, until: 66, pattern: ['bruiser', 'runner', 'wraith', 'wraith', 'bruiser', 'runner', 'bruiser'] },
  ]),
]

const REINFORCEMENTS: readonly EnemyKind[] = ['runner', 'bruiser', 'wraith', 'runner', 'wraith', 'bruiser', 'runner']
const generatedWaves = new Map<number, WaveDefinition>()

export function getWave(number: number, mode: GameMode): WaveDefinition {
  if (number <= WAVES.length || mode === 'campaign') {
    return WAVES[Math.min(WAVES.length, Math.max(1, number)) - 1]
  }
  const cached = generatedWaves.get(number)
  if (cached) return cached
  const isBoss = number % 5 === 0
  const squadSize = Math.min(16, 8 + Math.floor((number - 6) / 2))
  const groups = Array.from({ length: 4 }, (_, groupIndex): SpawnGroup => {
    const at = groupIndex * 14
    const pattern = Array.from({ length: squadSize }, (_, index) =>
      REINFORCEMENTS[(number + index * 3 + groupIndex * 2) % REINFORCEMENTS.length])
    if (isBoss && groupIndex === 2) pattern.unshift('boss')
    return { at, until: at + 12, pattern }
  })
  const result = wave(isBoss ? '군주의 귀환' : '기나긴 침공', number - 1, groups)
  generatedWaves.set(number, result)
  return result
}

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
  type: 'wave' | 'shot' | 'hit' | 'death' | 'coreHit' | 'skill' | 'build' | 'upgrade' | 'bossAttack' | 'bossSpawn' | 'bossPhase' | 'weakPoint' | 'chain' | 'result'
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
  | { type: 'restart'; difficulty?: Difficulty; mode?: GameMode }
  | { type: 'build'; padId: string; kind: TowerKind }
  | { type: 'upgrade'; padId: string; branch?: TowerBranch }
  | { type: 'skill'; kind: SkillKind; position?: Vec2 }
