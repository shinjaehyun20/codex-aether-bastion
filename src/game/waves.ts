import type { BossRank, EnemyKind, GameMode } from './model'
import type { StageId } from './stages'

interface SpawnGroup { at: number; until: number; pattern: readonly EnemyKind[] }
interface Spawn { at: number; kind: EnemyKind; path: number }
export interface WaveDefinition {
  name: string
  total: number
  duration: number
  bossRank: BossRank | null
  isBoss: boolean
  groups: readonly SpawnGroup[]
  schedule: readonly Spawn[]
}

function wave(name: string, index: number, groups: readonly SpawnGroup[], bossRank: BossRank = 'mid'): WaveDefinition {
  let nextPath = index
  const schedule = groups.flatMap(({ at, until, pattern }) =>
    pattern.map((kind, indexInGroup) => {
      const route = nextPath++ % 3
      return {
        at: at + (until - at) * indexInGroup / Math.max(1, pattern.length - 1),
        kind,
        path: kind === 'boss' ? 2 : route,
      }
    }))
  schedule.sort((a, b) => a.at - b.at)
  const isBoss = schedule.some(spawn => spawn.kind === 'boss')
  return { name, bossRank: isBoss ? bossRank : null, duration: schedule.at(-1)!.at, total: schedule.length, isBoss, groups, schedule }
}

const originalCampaign: readonly WaveDefinition[] = [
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

// Each squad repeats its listed formation across a timed group of attackers.
const squads = {
  scouts: ['runner', 'wraith', 'runner', 'bruiser'],
  armor: ['bruiser', 'aegis', 'runner', 'bruiser'],
  screen: ['aegis', 'runner', 'runner', 'wraith'],
  flight: ['wraith', 'phaser', 'wraith', 'runner'],
  convoy: ['bruiser', 'mender', 'aegis', 'bruiser'],
  breach: ['phaser', 'runner', 'phaser', 'aegis'],
  escort: ['aegis', 'mender', 'wraith', 'phaser', 'bruiser'],
} as const satisfies Record<string, readonly EnemyKind[]>

type Squad = keyof typeof squads
type Deployment = readonly [name: string, count: number, front: Squad, reserves: Squad]

function deployment([name, count, front, reserves]: Deployment, index: number, cadence: number, bossRank?: BossRank) {
  const groups: SpawnGroup[] = []
  for (let group = 0; group < 4; group++) {
    const roster = squads[group % 2 === 0 ? front : reserves]
    const size = Math.floor(count / 4) + Number(group < count % 4)
    const at = group * cadence
    groups.push({ at, until: at + cadence - 3, pattern: Array.from({ length: size }, (_, i) => roster[i % roster.length]) })
  }
  if (bossRank) groups.push({ at: 31, until: 31, pattern: ['boss'] })
  return wave(name, index, groups, bossRank)
}

const bastionReinforcements: Deployment[] = [
  ['방벽 행군', 27, 'screen', 'armor'],
  ['균열의 군주', 28, 'armor', 'scouts'],
  ['수복 대열', 31, 'convoy', 'screen'],
  ['도약 공습', 34, 'flight', 'breach'],
  ['중장 돌파', 36, 'convoy', 'armor'],
  ['공중 포위', 39, 'breach', 'flight'],
  ['균열 폭주', 42, 'escort', 'breach'],
  ['강화된 균열의 군주', 40, 'convoy', 'escort'],
]
const canyonCampaign: Deployment[] = [
  ['협곡 정찰대', 16, 'scouts', 'scouts'], ['방벽 행군', 20, 'screen', 'scouts'],
  ['교차로 매복', 24, 'armor', 'flight'], ['중장 돌파', 28, 'convoy', 'armor'],
  ['도약 공습', 30, 'breach', 'flight'], ['균열의 군주', 29, 'screen', 'armor'],
  ['수복 대열', 36, 'convoy', 'screen'], ['교차로 매복', 38, 'breach', 'armor'],
  ['방벽 행군', 40, 'screen', 'escort'], ['중장 돌파', 42, 'armor', 'convoy'],
  ['균열 폭주', 46, 'convoy', 'breach'], ['강화된 균열의 군주', 43, 'escort', 'armor'],
]
const ringCampaign: Deployment[] = [
  ['외곽 진입', 19, 'scouts', 'flight'], ['도약 공습', 22, 'breach', 'scouts'],
  ['링 전환', 26, 'flight', 'screen'], ['수복 대열', 30, 'convoy', 'scouts'],
  ['공중 포위', 33, 'flight', 'breach'], ['균열의 군주', 30, 'flight', 'convoy'],
  ['내환 돌입', 38, 'breach', 'convoy'], ['링 전환', 39, 'escort', 'flight'],
  ['방벽 행군', 42, 'screen', 'convoy'], ['내환 돌입', 45, 'breach', 'escort'],
  ['균열 폭주', 48, 'flight', 'escort'], ['강화된 균열의 군주', 46, 'breach', 'convoy'],
]

function campaignRound(row: Deployment, index: number, cadence: number) {
  return deployment(row, index, cadence, index === 5 ? 'mid' : index === 11 ? 'prime' : undefined)
}

export const CAMPAIGNS: Record<StageId, readonly WaveDefinition[]> = {
  bastion: [...originalCampaign.slice(0, 4), ...bastionReinforcements.map((row, i) => campaignRound(row, i + 4, 12))],
  canyon: canyonCampaign.map((row, i) => campaignRound(row, i, 11)),
  multiring: ringCampaign.map((row, i) => campaignRound(row, i, 10)),
}
export const WAVES = CAMPAIGNS.bastion

/** After round 30, logarithmic growth keeps the first derivative positive and diminishing. */
export function endlessScaling(round: number) {
  const early = Math.min(29, Math.max(0, round - 1))
  const late = Math.log1p(Math.max(0, round - 30) / 6)
  return {
    coreDamage: 1 + 0.035 * early + 0.10 * late,
    hp: 1 + 0.20 * early + 0.75 * late,
    armor: 0.004 * early + 0.12 * (1 - Math.exp(-0.12 * late)),
    speed: 1 + 0.028 * early + 0.10 * late,
    reward: 1 + 0.018 * early + 0.06 * late,
  }
}

const originalRoster: readonly EnemyKind[] = ['runner', 'bruiser', 'wraith', 'runner', 'wraith', 'bruiser', 'runner']

function originalEndless(number: number) {
  const size = Math.min(16, 8 + Math.floor((number - 6) / 2))
  const isBoss = number % 5 === 0
  const groups = Array.from({ length: 4 }, (_, group): SpawnGroup => {
    const at = group * 14
    const pattern = Array.from({ length: size }, (_, index) => originalRoster[(number + index * 3 + group * 2) % originalRoster.length])
    if (isBoss && group === 2) pattern.unshift('boss')
    return { at, until: at + 12, pattern }
  })
  return wave(isBoss ? '군주의 귀환' : '기나긴 침공', number - 1, groups)
}

const endlessDecks: Record<StageId, readonly Squad[]> = {
  bastion: ['scouts', 'screen', 'flight', 'armor', 'convoy', 'breach', 'escort'],
  canyon: ['screen', 'scouts', 'armor', 'convoy', 'escort', 'flight', 'breach'],
  multiring: ['scouts', 'flight', 'breach', 'screen', 'convoy', 'escort', 'armor'],
}

// Only keep the most recently requested generated round for each stage and ruleset.
const endlessCache = new Map<string, { number: number; wave: WaveDefinition }>()

export function getWave(number: number, mode: GameMode, stage: StageId = 'bastion', legacyThrough = 0): WaveDefinition {
  number = Math.max(1, Math.trunc(number))
  const legacy = number <= legacyThrough
  if (legacy && number <= originalCampaign.length) return originalCampaign[number - 1]
  if (mode === 'campaign') return CAMPAIGNS[stage][Math.min(number, WAVES.length) - 1]
  const key = legacy ? 'legacy' : stage
  const cached = endlessCache.get(key)
  if (cached?.number === number) return cached.wave
  const deck = endlessDecks[stage]
  const rank = number % 10 === 0 ? 'prime' : number % 5 === 0 ? 'mid' : undefined
  const count = Math.min(64, 15 + number * 3)
  const front = deck[(number - 1) % deck.length]
  const reserves = deck[(number + 1) % deck.length]
  const definition = legacy ? originalEndless(number) : deployment(
    [rank === 'prime' ? '강화된 균열의 군주' : rank ? '군주의 귀환' : '기나긴 침공', count, front, reserves],
    number - 1, 13, rank,
  )
  endlessCache.set(key, { number, wave: definition })
  return definition
}
