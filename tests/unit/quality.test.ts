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
})
