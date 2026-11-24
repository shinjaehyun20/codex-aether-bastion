import { describe, expect, it } from 'vitest'
import { FrameQuality, nextQualityMode } from '../../src/game/quality'

function feed(controller: FrameQuality, milliseconds: number, count: number) {
  for (let index = 0; index < count; index++) controller.sample(milliseconds)
}

describe('adaptive frame quality', () => {
  it('cycles the available preferences without exposing the internal middle tier', () => {
    expect(['auto', nextQualityMode('auto'), nextQualityMode('high'), nextQualityMode('low')]).toEqual(['auto', 'high', 'low', 'auto'])
  })

  it('derives a finite FPS from rendered frame timings', () => {
    const controller = new FrameQuality('auto', 'high')
    feed(controller, 20, 60)
    expect(controller.fps).toBe(50)
  })

  it('downgrades an overloaded GPU through both resolution tiers', () => {
    const controller = new FrameQuality('auto', 'high')
    feed(controller, 130, 22)
    expect(controller.tier).toBe('low')
  })

  it('recovers when sustained timing has spare frame budget', () => {
    const controller = new FrameQuality('auto', 'low')
    feed(controller, 14, 110)
    expect(controller.tier).toBe('low')
    feed(controller, 14, 410)
    expect(controller.tier).toBe('high')
  })

  it('keeps an explicit preference when frames drop', () => {
    const controller = new FrameQuality('high', 'medium')
    feed(controller, 100, 30)
    expect(controller.tier).toBe('high')
    controller.setMode('low')
    feed(controller, 12, 450)
    expect(controller.tier).toBe('low')
  })

  it('ignores timing data that cannot describe a rendered frame', () => {
    const controller = new FrameQuality('auto', 'medium')
    for (const invalid of [0, NaN, -2, Infinity, 5000]) controller.sample(invalid)
    expect(controller.tier).toBe('medium')
    expect(controller.fps).toBe(0)
  })

  it('records actual transition windows and their average duration', () => {
    const controller = new FrameQuality('auto', 'high')
    feed(controller, 130, 15)
    expect(controller.history).toEqual([
      { sequence: 1, mode: 'auto', from: 'high', to: 'medium', reason: 'slow-window', fps: 8, averageMs: 130, source: 'observed' },
      { sequence: 2, mode: 'auto', from: 'medium', to: 'low', reason: 'slow-window', fps: 8, averageMs: 130, source: 'observed' },
    ])
  })

  it('identifies test inputs independently from measured browser timings', () => {
    const controller = new FrameQuality('auto', 'high')
    for (let index = 0; index < 9; index++) controller.sample(125, 'test-input')
    expect(controller.history[0]).toMatchObject({ source: 'test-input', averageMs: 125 })
    controller.setMode('high')
    expect(controller.history[1]).toMatchObject({ reason: 'preference', source: 'user', mode: 'high' })
  })

  it('keeps the latest 24 entries without reusing sequence numbers', () => {
    const controller = new FrameQuality('high', 'high')
    for (let index = 0; index < 30; index++) controller.setMode(index % 2 === 0 ? 'low' : 'high')
    expect(controller.history).toHaveLength(24)
    expect(controller.history[0].sequence).toBe(7)
    expect(controller.history.at(-1)?.sequence).toBe(30)
  })
})
