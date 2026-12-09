import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGame, dispatch, restoreGame, serializeGame, step } from '../../src/game/simulation'
import { loadSavedRun, writeStorage } from '../../src/game/storage'

const key = 'save-v2'
const storedKey = `aether-bastion-${key}`

function withStorage(entries: Record<string, string> = {}) {
  const values = new Map(Object.entries(entries))
  const storage = {
    getItem: vi.fn((name: string) => values.get(name) ?? null),
    setItem: vi.fn((name: string, value: string) => { values.set(name, value) }),
    removeItem: vi.fn((name: string) => { values.delete(name) }),
  }
  vi.stubGlobal('localStorage', storage)
  return { values, storage }
}

function activeRun() {
  const state = createGame({ mode: 'endless', difficulty: 'easy' })
  dispatch(state, { type: 'build', padId: 'p02', kind: 'rail' })
  dispatch(state, { type: 'upgrade', padId: 'p02', branch: 'control' })
  dispatch(state, { type: 'start' })
  step(state, 5)
  return state
}

afterEach(() => vi.unstubAllGlobals())

describe('saved run recovery', () => {
  it('distinguishes missing storage from a damaged save', () => {
    const { storage } = withStorage()
    expect(loadSavedRun(key)).toEqual({ status: 'missing', state: null })
    expect(storage.removeItem).not.toHaveBeenCalled()
  })

  it.each(['', '{', '{"version":1,"state":{}}', 'null'])('discards a present damaged save %j exactly once', (saved) => {
    const { values, storage } = withStorage({ [storedKey]: saved, 'aether-bastion-language': 'en' })
    expect(loadSavedRun(key)).toEqual({ status: 'damaged', state: null })
    expect(loadSavedRun(key)).toEqual({ status: 'missing', state: null })
    expect(storage.removeItem).toHaveBeenCalledExactlyOnceWith(storedKey)
    expect(values.get('aether-bastion-language')).toBe('en')
  })

  it('loads a valid combat snapshot without rewriting it', () => {
    const original = activeRun()
    const serialized = serializeGame(original)
    const { values, storage } = withStorage({ [storedKey]: serialized })
    const result = loadSavedRun(key)
    expect(result.status).toBe('ready')
    expect(result.state).toMatchObject({ mode: 'endless', difficulty: 'easy', elapsed: original.elapsed, towers: original.towers })
    expect(values.get(storedKey)).toBe(serialized)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(storage.removeItem).not.toHaveBeenCalled()
  })

  it('accepts the next valid checkpoint after discarding a corrupt one', () => {
    const original = activeRun()
    const corrupt = JSON.parse(serializeGame(original))
    corrupt.state.enemies[0].speed = 0
    withStorage({ [storedKey]: JSON.stringify(corrupt) })
    expect(loadSavedRun(key).status).toBe('damaged')
    expect(writeStorage(key, serializeGame(original))).toBe(true)
    const result = loadSavedRun(key)
    expect(result.status).toBe('ready')
    expect(result.state).toMatchObject({ elapsed: original.elapsed, remaining: original.remaining })
  })

  it('keeps a corrupt snapshot out of the game when storage cleanup is denied', () => {
    const { storage } = withStorage({ [storedKey]: '{' })
    storage.removeItem.mockImplementation(() => { throw new Error('denied') })
    expect(loadSavedRun(key)).toEqual({ status: 'damaged', state: null })
  })

  it('falls back silently when storage reads are denied', () => {
    const { storage } = withStorage()
    storage.getItem.mockImplementation(() => { throw new Error('denied') })
    expect(loadSavedRun(key)).toEqual({ status: 'missing', state: null })
  })

  it('does not delete a save another session replaced during validation', () => {
    const valid = serializeGame(activeRun())
    const { storage } = withStorage({ [storedKey]: valid })
    storage.getItem.mockReturnValueOnce('{')
    expect(loadSavedRun(key).status).toBe('damaged')
    expect(storage.removeItem).not.toHaveBeenCalled()
    expect(loadSavedRun(key).status).toBe('ready')
  })
})

describe('save state invariants', () => {
  it.each([
    ['nonmoving enemy', { enemies: [{ speed: 0 }] }],
    ['inconsistent recorded progress', { progress: 0.75 }],
    ['wrong combat phase', { phase: 'boss' }],
    ['active intermission timer', { countdown: 13 }],
    ['oversized stasis timer', { stasis: 90 }],
    ['combat time beyond the possible wave duration', { elapsed: 10_000 }],
    ['unearned resource total', { gold: Number.MAX_SAFE_INTEGER }],
    ['wave timer ahead of total campaign time', { waveElapsed: 20 }],
    ['spawn count ahead of its timestamp', { elapsed: 1, waveElapsed: 1 }],
    ['initial session with combat statistics', { phase: 'idle', wave: 0, remaining: 0, spawnRemaining: 0, spawned: 0, enemies: [] }],
    ['boss points without a boss kill', { score: { kills: 0, waves: 0, bosses: 1, weakPoints: 0, core: 0, total: 1 } }],
    ['exhausted identity counter', { nextEntityId: Number.MAX_SAFE_INTEGER }],
  ] as const)('rejects %s', (_reason, patch) => {
    const saved = JSON.parse(serializeGame(activeRun()))
    if ('enemies' in patch && patch.enemies.length) {
      Object.assign(saved.state.enemies[0], patch.enemies[0])
    } else Object.assign(saved.state, patch)
    expect(restoreGame(JSON.stringify(saved))).toBeNull()
  })

  it('rejects campaign boss wave marked as ordinary combat', () => {
    const state = createGame()
    state.wave = 5
    state.elapsed = 275
    state.score.waves = 2850
    state.score.total = 2850
    dispatch(state, { type: 'start' })
    expect(restoreGame(serializeGame(state))?.phase).toBe('boss')
    state.phase = 'wave'
    expect(restoreGame(serializeGame(state))).toBeNull()
  })

  it('rejects an enemy position that is not on its saved route segment', () => {
    const state = activeRun()
    state.enemies[0].z += 10
    expect(restoreGame(serializeGame(state))).toBeNull()
  })
})
