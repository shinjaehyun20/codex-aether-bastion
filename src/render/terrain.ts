import * as THREE from 'three';
import { PADS, PATHS } from '../game/model';
import type { WorldSurfaces } from './surfaces';

type Point = { x: number; z: number };

const ease = (lower: number, upper: number, value: number) => {
  const t = THREE.MathUtils.clamp((value - lower) / (upper - lower), 0, 1);
  return t * t * (3 - 2 * t);
};

function hash(x: number, z: number) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise(x: number, z: number) {
  const row = Math.floor(x);
  const column = Math.floor(z);
  const tx = ease(0, 1, x - row);
  const tz = ease(0, 1, z - column);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(hash(row, column), hash(row + 1, column), tx),
    THREE.MathUtils.lerp(hash(row, column + 1), hash(row + 1, column + 1), tx),
    tz,
  );
}

function distanceToSegment(x: number, z: number, start: Point, end: Point) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const t = THREE.MathUtils.clamp(((x - start.x) * dx + (z - start.z) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - start.x - dx * t, z - start.z - dz * t);
}

export function pathDistance(x: number, z: number) {
  let nearest = Infinity;
  for (const path of PATHS) {
    for (let i = 1; i < path.length; i += 1) {
      nearest = Math.min(nearest, distanceToSegment(x, z, path[i - 1], path[i]));
    }
  }
  return nearest;
}

export function rimRadius(angle: number) {
  return 53.8 + 3.3 * Math.sin(3 * angle + 0.4) + 2.7 * Math.sin(5 * angle - 1.1)
    + 1.5 * Math.sin(8 * angle + 0.7) + 0.8 * Math.cos(17 * angle);
}

function atRim(angle: number, y: number) {
  const radius = rimRadius(angle) + 0.42;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, y };
}

export const CHANNELS = [
  {
    kind: 'water', width: 1.80, angle: 1.35, fall: 18.2,
    points: [{ x: 6, z: 32, y: 0.8 }, { x: 12.1, z: 38.8, y: 0.24 },
      { x: 10.2, z: 45.5, y: -0.68 }, atRim(1.35, -2.26)],
  },
  {
    kind: 'lava', width: 1.85, angle: .47, fall: 15.9,
    points: [{ x: 30, z: 13, y: 0.42 }, { x: 35.6, z: 18.7, y: 0.16 },
      { x: 42.3, z: 19, y: -0.32 }, atRim(.47, -2.02)],
  },
] as const;

function channelSample(x: number, z: number, channel: typeof CHANNELS[number]) {
  let distance = Infinity;
  let y = 0;
  for (let i = 1; i < channel.points.length; i += 1) {
    const start = channel.points[i - 1];
    const end = channel.points[i];
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const t = THREE.MathUtils.clamp(((x - start.x) * dx + (z - start.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const gap = Math.hypot(x - start.x - dx * t, z - start.z - dz * t);
    if (gap >= distance) continue;
    distance = gap;
    y = THREE.MathUtils.lerp(start.y, end.y, t);
  }
  return { distance, y };
}

export function channelDistance(x: number, z: number) {
  return Math.min(channelSample(x, z, CHANNELS[0]).distance, channelSample(x, z, CHANNELS[1]).distance);
}

function roadHeight(x: number, z: number) {
  return 0.62 + 0.80 * Math.sin(x * 0.078 + z * 0.08) - 0.4 * Math.cos(z * 0.16);
}

export function biome(x: number, z: number) {
  return 0.73 * noise(x * 0.065 + 11, z * 0.065 - 4) + 0.27 * noise(x * 0.14, z * 0.14);
}

export function groundHeight(x: number, z: number) {
  const radius = Math.hypot(x, z);
  const edge = rimRadius(Math.atan2(z, x));
  const ridges = noise(x * 0.11 + 2, z * 0.105 - 12);
  const detail = noise(x * 0.25 - 4, z * 0.25 + 1);
  const height = 0.35 + (ridges - 0.46) * 5.7 + (detail - 0.5) * 1.22
    + (biome(x, z) - 0.56) * 4.7 - 1.9 * ease(edge - 6, edge + 1, radius);
  const path = pathDistance(x, z);
  let surface = THREE.MathUtils.lerp(roadHeight(x, z), height, ease(1.35, 4.15, path));
  if (radius >= 30) {
    for (const channel of CHANNELS) {
      const { distance, y } = channelSample(x, z, channel);
      surface = THREE.MathUtils.lerp(y - 0.61, surface, ease(channel.width * 1.12, channel.width + 2.4, distance));
    }
  }
  for (const pad of PADS) {
    const distance = Math.hypot(x - pad.x, z - pad.z);
    if (distance < 2.8) {
      surface = THREE.MathUtils.lerp(roadHeight(pad.x, pad.z) + 0.14, surface, ease(1.56, 2.8, distance));
    }
  }
  return THREE.MathUtils.lerp(0.82, surface, ease(5.1, 8.1, radius));
}

function terrainColor(x: number, y: number, z: number, center: THREE.Color) {
  const value = biome(x, z);
  const distance = pathDistance(x, z);
  const rim = rimRadius(Math.atan2(z, x));
  const radius = Math.hypot(x, z);
  const grit = hash(x, z);
  if (radius >= 31 && channelDistance(x, z) < 2.9) {
    const accent = channelSample(x, z, CHANNELS[1]).distance < 2.9 ? 0x39302b : 0x344b49;
    return center.set(accent).multiplyScalar(0.85 + grit * 0.2);
  }
  if (radius > rim - 2.3 || y > 3.15) {
    return center.set(y > 3.8 ? 0x4d5550 : 0x4d5a47).multiplyScalar(0.78 + grit * 0.36);
  }
  if (distance < 2.7) {
    return center.set(0x736a47).multiplyScalar(0.86 + grit * 0.27);
  }
  const color = value < 0.38 ? 0x385041 : value < 0.56 ? 0x526840 : value < 0.69 ? 0x72814b : 0x8b8155;
  return center.set(color).multiplyScalar(0.76 + grit * 0.37);
}

function colorTerrain(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position');
  const colors: number[] = [];
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i += 3) {
    const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const y = (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3;
    const z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
    terrainColor(x, y, z, color);
    for (let vertex = 0; vertex < 3; vertex += 1) colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

export function mapPlanarUv(geometry: THREE.BufferGeometry, scale: number) {
  const positions = geometry.getAttribute('position');
  const texels = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i += 1) {
    texels[i * 2] = positions.getX(i) * scale;
    texels[i * 2 + 1] = positions.getZ(i) * scale;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(texels, 2));
}

export function makeTerrain(surfaces: WorldSurfaces) {
  const segments = 112;
  const layers = 29;
  const points = [0, groundHeight(0, 0), 0];
  const indices: number[] = [];
  for (let ring = 1; ring <= layers; ring += 1) {
    const fraction = ring / layers;
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment + (ring % 2) * 0.5) / segments * Math.PI * 2;
      const radius = rimRadius(angle) * fraction;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      points.push(x, groundHeight(x, z), z);
      const index = 1 + (ring - 1) * segments + segment;
      const next = 1 + (ring - 1) * segments + (segment + 1) % segments;
      if (ring === 1) {
        indices.push(0, next, index);
      } else if (ring % 2 === 0) {
        indices.push(index, index - segments, next, index - segments, next - segments, next);
      } else {
        indices.push(index, index - segments, next - segments, index, next - segments, next);
      }
    }
  }
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  indexed.setIndex(indices);
  const triangles = indexed.toNonIndexed();
  indexed.dispose();
  triangles.computeVertexNormals();
  colorTerrain(triangles);
  mapPlanarUv(triangles, .33);

  const ground = new THREE.Mesh(triangles, new THREE.MeshStandardMaterial({
    ...surfaces.earth, vertexColors: true, roughness: 0.98, normalScale: new THREE.Vector2(.58, .58),
  }));
  ground.name = 'Procedural heightmap · woodland, moor and stone';
  ground.receiveShadow = true;

  const cliffPoints: number[] = [];
  const cliffIndices: number[] = [];
  const cliffRings = [1, 1.012, 0.94, 0.88, 0.60, 0.28, 0.045];
  const cliffLevels = [0, -3.0, -7.2, -12.7, -19.2, -24.0, -26.0];
  for (const [layer, proportion] of cliffRings.entries()) {
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment + (layers % 2) * 0.5 + (layer % 2) * 0.28) / segments * Math.PI * 2;
      const radius = rimRadius(angle);
      const jitter = layer ? (noise(segment * 0.29, layer * 0.6) - 0.5) * 5.2 : 0;
      let recess = 0;
      if (layer === 1 || layer === 2) {
        for (const channel of CHANNELS) {
          const arc = Math.abs(Math.atan2(Math.sin(angle - channel.angle), Math.cos(angle - channel.angle))) * radius;
          recess = Math.max(recess, (1 - ease(channel.width * .8, channel.width + 2.42, arc)) * (layer === 1 ? 4.25 : 1.84));
        }
      }
      const x = Math.cos(angle) * (radius * proportion + jitter - recess);
      const z = Math.sin(angle) * (radius * proportion + jitter - recess);
      const y = (layer === 0 ? groundHeight(x, z) : (noise(segment * 0.51, layer * 2) - 0.5) * 4.0) + cliffLevels[layer];
      cliffPoints.push(x, y, z);
      if (layer) {
        const current = layer * segments + segment;
        const next = layer * segments + (segment + 1) % segments;
        cliffIndices.push(current, next, current - segments, next, next - segments, current - segments);
      }
    }
  }
  const cliffIndexed = new THREE.BufferGeometry();
  cliffIndexed.setAttribute('position', new THREE.Float32BufferAttribute(cliffPoints, 3));
  cliffIndexed.setIndex(cliffIndices);
  const cliffTriangles = cliffIndexed.toNonIndexed();
  cliffIndexed.dispose();
  cliffTriangles.computeVertexNormals();
  const cliffColors: number[] = [];
  const cliffUv: number[] = [];
  const color = new THREE.Color();
  const cliffPosition = cliffTriangles.getAttribute('position');
  for (let i = 0; i < cliffPosition.count; i += 3) {
    const y = cliffPosition.getY(i);
    const light = hash(i * 0.37, Math.floor(y));
    color.set(y > -4 && light < 0.28 ? 0x4b5148 : y > -12 ? 0x414947 : y > -21 ? 0x303a3e : 0x232a31);
    color.multiplyScalar(0.71 + light * 0.54);
    const orientation = Math.atan2(cliffPosition.getZ(i), cliffPosition.getX(i));
    for (let v = 0; v < 3; v += 1) {
      cliffColors.push(color.r, color.g, color.b);
      const angle = Math.atan2(cliffPosition.getZ(i + v), cliffPosition.getX(i + v));
      const continuous = orientation + Math.atan2(Math.sin(angle - orientation), Math.cos(angle - orientation));
      cliffUv.push(continuous * 12 / Math.PI, cliffPosition.getY(i + v) * .39);
    }
  }
  cliffTriangles.setAttribute('color', new THREE.Float32BufferAttribute(cliffColors, 3));
  cliffTriangles.setAttribute('uv', new THREE.Float32BufferAttribute(cliffUv, 2));
  const cliffs = new THREE.Mesh(cliffTriangles, new THREE.MeshStandardMaterial({
    ...surfaces.basalt, vertexColors: true, roughness: 0.98, side: THREE.DoubleSide,
    normalScale: new THREE.Vector2(.45, .45),
  }));
  cliffs.name = 'Exposed basalt strata';
  cliffs.receiveShadow = true;
  return { ground, cliffs };
}
