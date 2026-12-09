import { ENEMIES, TOWERS } from './model'
import type { Difficulty, EnemyKind, GameEvent, GameMode, GameState, TowerKind } from './model'
import { STAGE_IDS, type StageId } from './stages'
import { restoreGame } from './simulation'

const prefix = 'aether-bastion-'
export interface BestRecord { score: number; wave: number }
export type SavedRun = { status: 'ready'; state: GameState } | { status: 'missing' | 'damaged'; state: null }

export function readStorage(key: string, fallback = ''): string {
  try {
    return localStorage.getItem(prefix + key) ?? fallback
  } catch {
    return fallback
  }
}

export function writeStorage(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(prefix + key)
    else localStorage.setItem(prefix + key, value)
    return true
  } catch {
    return false
  }
}

export function loadSavedRun(key: string): SavedRun {
  const name = prefix + key
  let serialized: string | null
  try {
    serialized = localStorage.getItem(name)
  } catch {
    return { status: 'missing', state: null }
  }
  if (serialized === null) return { status: 'missing', state: null }
  const state = restoreGame(serialized)
  if (state) return { status: 'ready', state }
  try {
    if (localStorage.getItem(name) === serialized) localStorage.removeItem(name)
  } catch {
    // Storage access may be revoked after the read. Ignore the damaged contents either way.
  }
  return { status: 'damaged', state: null }
}

function bestKey(mode: GameMode, difficulty: Difficulty, stage: StageId) {
  const key = `best-${mode}-${difficulty}`
  return stage === 'bastion' ? key : `${key}-${stage}`
}

export function loadBest(mode: GameMode, difficulty: Difficulty, stage: StageId = 'bastion'): BestRecord {
  try {
    const saved = JSON.parse(readStorage(bestKey(mode, difficulty, stage), '{}')) as Partial<BestRecord>
    if (typeof saved.score === 'number' && Number.isFinite(saved.score) && saved.score >= 0
        && typeof saved.wave === 'number' && Number.isInteger(saved.wave) && saved.wave >= 0) {
      return { score: saved.score, wave: saved.wave }
    }
  } catch {
    // Malformed entries do not affect a new run.
  }
  return { score: 0, wave: 0 }
}

export function updateBest(mode: GameMode, difficulty: Difficulty, score: number, wave: number, stage: StageId = 'bastion'): BestRecord {
  const previous = loadBest(mode, difficulty, stage)
  const best = { score: Math.max(score, previous.score), wave: Math.max(wave, previous.wave) }
  if (best.score !== previous.score || best.wave !== previous.wave) {
    writeStorage(bestKey(mode, difficulty, stage), JSON.stringify(best))
  }
  return best
}

export function loadStageRecords(mode: GameMode, difficulty: Difficulty): Record<StageId, BestRecord> {
  return {
    bastion: loadBest(mode, difficulty, 'bastion'),
    canyon: loadBest(mode, difficulty, 'canyon'),
    multiring: loadBest(mode, difficulty, 'multiring'),
  }
}

export interface CodexProgress { towers: TowerKind[]; enemies: EnemyKind[]; stages: StageId[] }

export function loadCodex(): CodexProgress {
  const towers = (Object.keys(TOWERS) as TowerKind[]).filter(id => readStorage(`codex-towers-${id}`) === '1')
  const enemies = (Object.keys(ENEMIES) as EnemyKind[]).filter(id => readStorage(`codex-enemies-${id}`) === '1')
  const stages = STAGE_IDS.filter(id => readStorage(`codex-stages-${id}`) === '1')
  return { towers, enemies, stages }
}

function unlock<T extends string>(items: T[], group: keyof CodexProgress, id: T) {
  if (items.includes(id)) return
  items.push(id)
  writeStorage(`codex-${group}-${id}`, '1')
}

export function recordDiscoveries(progress: CodexProgress, stage: StageId, events: readonly GameEvent[]) {
  for (const { type, kind } of events) {
    if (type === 'build' && kind && Object.hasOwn(TOWERS, kind)) unlock(progress.towers, 'towers', kind as TowerKind)
    if (type === 'death' && kind && Object.hasOwn(ENEMIES, kind)) unlock(progress.enemies, 'enemies', kind as EnemyKind)
    if (type === 'result' && kind === 'victory') unlock(progress.stages, 'stages', stage)
  }
}

export function recoverDiscoveries(progress: CodexProgress, state: GameState) {
  for (const tower of state.towers) unlock(progress.towers, 'towers', tower.kind)
  if (state.phase === 'victory') unlock(progress.stages, 'stages', state.stage)
}
