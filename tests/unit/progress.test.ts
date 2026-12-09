import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGame, dispatch } from '../../src/game/simulation'
import { loadBest, loadCodex, loadStageRecords, recordDiscoveries, recoverDiscoveries, updateBest } from '../../src/game/storage'

describe('field records and discoveries', () => {
  let values: Map<string, string>
  beforeEach(() => {
    values = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('reads existing endless records on Bastion and isolates stage, difficulty and mode', () => {
    values.set('aether-bastion-best-endless-normal', '{"score":900,"wave":5}')
    const result = updateBest('endless', 'normal', 700, 7, 'canyon')
    expect(loadStageRecords('endless', 'normal')).toEqual({
      bastion: { score: 900, wave: 5 }, canyon: result, multiring: { score: 0, wave: 0 },
    })
    expect(updateBest('endless', 'normal', 400, 3, 'canyon')).toEqual(result)
    expect(loadBest('campaign', 'normal', 'canyon').score).toBe(0)
    expect(loadBest('endless', 'easy', 'canyon').score).toBe(0)
  })

  it('unlocks on build, kill and victory and retains discoveries across sessions', () => {
    const book = loadCodex()
    const state = createGame()
    dispatch(state, { type: 'build', kind: 'prism', padId: 'p01' })
    recordDiscoveries(book, 'canyon', state.events)
    recordDiscoveries(book, 'canyon', [
      { type: 'hit', kind: 'mender', x: 0, z: 0 },
      { type: 'death', kind: 'aegis', x: 1, z: 4 },
      { type: 'result', kind: 'defeat', x: 0, z: 0 },
    ])
    expect(loadCodex()).toEqual({ towers: ['prism'], enemies: ['aegis'], stages: [] })
    recordDiscoveries(book, 'canyon', [{ type: 'result', kind: 'victory', x: 0, z: 0 }])
    recoverDiscoveries(book, state)
    expect(loadCodex()).toEqual({ towers: ['prism'], enemies: ['aegis'], stages: ['canyon'] })
  })
})
