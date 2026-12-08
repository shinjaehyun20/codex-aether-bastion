import { describe, expect, it } from 'vitest'
import { CANYON_MESAS, hasLineOfSight, isStageId, PADS, PATHS, RING_RADII, SPEED_ZONES, STAGE_IDS, STAGES, stageSpeedFactor } from '../../src/game/stages'

describe('battlefield geometry', () => {
  it.each(STAGE_IDS)('%s has complete routes to the core and distinct buildable sites', id => {
    const { paths, pads, lengths } = STAGES[id]
    expect(paths).toHaveLength(3)
    expect(new Set(pads.map(p => p.id)).size).toBe(pads.length)
    expect(new Set(pads.map(p => [p.x, p.z].join(','))).size).toBe(pads.length)
    expect(pads.length).toBeGreaterThanOrEqual(12)
    for (const [i, points] of paths.entries()) {
      expect(points.at(-1)).toEqual({ x: 0, z: 0 })
      expect(points.length).toBeGreaterThanOrEqual(7)
      expect(Math.hypot(points[0].x, points[0].z)).toBeGreaterThan(38)
      const distances = points.slice(1).map((p, j) => Math.hypot(p.x - points[j].x, p.z - points[j].z))
      expect(Math.min(...distances)).toBeGreaterThan(0)
      expect(distances.reduce((a, b) => a + b, 0)).toBeCloseTo(lengths[i])
    }
  })

  it('retains the original Bastion routes and socket IDs', () => {
    expect(STAGES.bastion.pads).toBe(PADS)
    expect(STAGES.bastion.paths).toBe(PATHS)
    expect(PADS.at(-1)).toEqual({ id: 'p15', x: 3, z: -21 })
    expect(isStageId('bastion')).toBe(true)
    expect(isStageId('unknown')).toBe(false)
  })

  it('converges on a shared switchback in the canyon, with blocked and clear firing lines', () => {
    for (const path of STAGES.canyon.paths) expect(path).toContainEqual({ x: -10, z: -4 })
    const mesa = CANYON_MESAS[0]
    const from = { x: mesa.x - 7, z: mesa.z }, to = { x: mesa.x + 7, z: mesa.z }
    expect(hasLineOfSight('canyon', from, to)).toBe(false)
    expect(hasLineOfSight('bastion', from, to)).toBe(true)
    expect(hasLineOfSight('canyon', STAGES.canyon.pads[0], { x: -10, z: -4 })).toBe(true)
    expect(Math.min(...STAGES.canyon.lengths)).toBeGreaterThan(Math.max(...STAGES.bastion.lengths))
  })

  it('changes rings at three distinct transfer gates and limits sites by deck', () => {
    for (const path of STAGES.multiring.paths) {
      for (const r of RING_RADII) expect(path.filter(p => Math.abs(Math.hypot(p.x, p.z) - r) < 0.01)).toHaveLength(9)
    }
    expect(RING_RADII.map(r => STAGES.multiring.pads.filter(p => Math.abs(Math.hypot(p.x, p.z) - r) < 4).length)).toEqual([5, 4, 3])
  })

  it('applies local speed modifiers inside the marked crossing and bridge fields', () => {
    expect(stageSpeedFactor('canyon', SPEED_ZONES.canyon[0])).toBe(1.25)
    for (const gate of SPEED_ZONES.multiring) expect(stageSpeedFactor('multiring', gate)).toBe(0.7)
    for (const id of STAGE_IDS) expect(stageSpeedFactor(id, { x: 0, z: 0 })).toBe(1)
  })
})
