import type { Difficulty, GameMode, GameState } from './model'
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

export function loadBest(mode: GameMode, difficulty: Difficulty): BestRecord {
  try {
    const saved = JSON.parse(readStorage(`best-${mode}-${difficulty}`, '{}')) as Partial<BestRecord>
    if (typeof saved.score === 'number' && Number.isFinite(saved.score) && saved.score >= 0
        && typeof saved.wave === 'number' && Number.isInteger(saved.wave) && saved.wave >= 0) {
      return { score: saved.score, wave: saved.wave }
    }
  } catch {
    // Malformed entries do not affect a new run.
  }
  return { score: 0, wave: 0 }
}

export function updateBest(mode: GameMode, difficulty: Difficulty, score: number, wave: number): BestRecord {
  const previous = loadBest(mode, difficulty)
  const best = { score: Math.max(score, previous.score), wave: Math.max(wave, previous.wave) }
  if (best.score !== previous.score || best.wave !== previous.wave) {
    writeStorage(`best-${mode}-${difficulty}`, JSON.stringify(best))
  }
  return best
}
