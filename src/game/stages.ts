import type { Vec2 } from './model'

export const STAGE_IDS = ['bastion', 'canyon', 'multiring'] as const
export type StageId = typeof STAGE_IDS[number]
export function isStageId(value: unknown): value is StageId {
  return STAGE_IDS.some(id => id === value)
}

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

type Pad = Vec2 & { id: string }
interface CameraFraming { azimuth: number; pitch: number; distance: number; titlePitch: number; titleDistance: number }
interface StageDefinition {
  paths: readonly (readonly Vec2[])[]
  pads: readonly Pad[]
  lengths: readonly number[]
  camera: CameraFraming
}

function stage(paths: StageDefinition['paths'], pads: readonly Pad[], camera: CameraFraming): StageDefinition {
  const lengths = paths.map(path => path.slice(1).reduce((sum, p, i) =>
    sum + Math.hypot(p.x - path[i].x, p.z - path[i].z), 0))
  return { paths, pads, lengths, camera }
}

function buildPads(points: readonly Vec2[]): Pad[] {
  return points.map((point, i) => ({ ...point, id: `p${String(i + 1).padStart(2, '0')}` }))
}

// The three gulches share a switchback at (-10,-4), then split around the citadel.
const canyonPaths = [
  locations([[-43,-17],[-34,-22],[-30,-12],[-22,-10],[-25,0],[-17,4],[-10,-4],[-4,-11],[4,-9],[0,0]]),
  locations([[24,-38],[19,-28],[7,-30],[3,-19],[-8,-24],[-15,-16],[-10,-4],[-3,5],[0,0]]),
  locations([[35,28],[24,24],[27,14],[16,11],[8,19],[-2,16],[-10,9],[-10,-4],[-4,-11],[4,-9],[0,0]]),
]
const canyonPads = buildPads(locations([
  [-6,2],[-16,-4],[-8,-12],[7,-5],[-31,-16],[-21,-4],[-19,-17],
  [-1,-22],[16,-24],[22,15],[12,15],[-1,10],[-13,14],
]))

export const RING_RADII = [34, 23, 12] as const
const turn = Math.PI / 12
function polar(radius: number, stop: number): Vec2 {
  return { x: radius * Math.cos(stop * turn), z: radius * Math.sin(stop * turn) }
}

const ringPaths = [0, 8, 16].map(gate => {
  const route: Vec2[] = [polar(42, gate)]
  for (let ring = 0; ring < RING_RADII.length; ring++) {
    const start = ring === 1 ? gate + 8 : gate
    const direction = ring === 1 ? -1 : 1
    for (let step = 0; step <= 8; step++) route.push(polar(RING_RADII[ring], start + direction * step))
  }
  return [...route, { x: 0, z: 0 }]
})

// Ring edges support only these sockets. No pads sit on the ring-transfer bridges.
const ringPads = buildPads([
  ...[2, 6, 10, 15, 20].map(i => polar(37.4, i)),
  ...[3, 11, 17, 22].map(i => polar(26.5, i)),
  ...[4, 12, 20].map(i => polar(15.5, i)),
])

export const STAGES: Record<StageId, StageDefinition> = {
  bastion: stage(PATHS, PADS, { azimuth: 0.72, pitch: 0.50, distance: 111, titlePitch: 0.44, titleDistance: 95 }),
  canyon: stage(canyonPaths, canyonPads, { azimuth: 0.22, pitch: 0.78, distance: 118, titlePitch: 0.65, titleDistance: 101 }),
  multiring: stage(ringPaths, ringPads, { azimuth: -0.62, pitch: 0.92, distance: 115, titlePitch: 0.81, titleDistance: 98 }),
}

// Axes of the mesas are shared by the terrain mesher and line-of-sight test.
export const CANYON_MESAS = [
  { x: -34, z: -4, rx: 4.1, rz: 9.0, height: 7.4 },
  { x: -23, z: -20, rx: 4.8, rz: 4.1, height: 8.2 },
  { x: -20, z: 11, rx: 5.4, rz: 4.5, height: 6.5 },
  { x: -10, z: -33, rx: 10.8, rz: 5.4, height: 7.3 },
  { x: 1, z: -13.6, rx: 3.0, rz: 2.1, height: 5.7 },
  { x: 11, z: -18, rx: 5.4, rz: 5.5, height: 7.8 },
  { x: 29, z: -16, rx: 5.8, rz: 10.8, height: 9.2 },
  { x: 8, z: 7, rx: 4.5, rz: 4.0, height: 5.9 },
  { x: 14, z: 27, rx: 6.0, rz: 5.0, height: 7.1 },
  { x: -7, z: 27, rx: 7.8, rz: 4.9, height: 6.7 },
  { x: -32, z: 22, rx: 4.6, rz: 7.8, height: 8.4 },
] as const

export function hasLineOfSight(stageId: StageId, from: Vec2, to: Vec2): boolean {
  if (stageId !== 'canyon') return true
  return CANYON_MESAS.every(mesa => {
    const x = (from.x - mesa.x) / mesa.rx
    const z = (from.z - mesa.z) / mesa.rz
    const dx = (to.x - from.x) / mesa.rx
    const dz = (to.z - from.z) / mesa.rz
    const length = dx * dx + dz * dz
    const t = length ? Math.max(0, Math.min(1, -(x * dx + z * dz) / length)) : 0
    return (x + dx * t) ** 2 + (z + dz * t) ** 2 >= 0.88 ** 2
  })
}

export const SPEED_ZONES: Record<StageId, readonly (Vec2 & { radius: number; factor: number })[]> = {
  bastion: [],
  canyon: [{ x: -10, z: -4, radius: 4.9, factor: 1.25 }],
  multiring: [0, 8, 16].map(gate => ({ ...polar(28.5, gate), radius: 3.4, factor: 0.7 })),
}

export function stageSpeedFactor(stageId: StageId, point: Vec2): number {
  for (const zone of SPEED_ZONES[stageId]) {
    if ((point.x - zone.x) ** 2 + (point.z - zone.z) ** 2 <= zone.radius ** 2) return zone.factor
  }
  return 1
}
