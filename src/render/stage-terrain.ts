import * as THREE from 'three';
import { CANYON_MESAS, RING_RADII, SPEED_ZONES, STAGES } from '../game/stages';
import type { StageId } from '../game/stages';
import { mapPlanarUv } from './terrain';
import type { WorldSurfaces } from './surfaces';

type NewStage = Exclude<StageId, 'bastion'>;
const tau = 2 * Math.PI;
const smooth = THREE.MathUtils.smoothstep;
const ringGates = [0, tau / 3, 2 * tau / 3].map(a => [Math.cos(a), Math.sin(a)]);
const ringLevels = [0, 2.9, 5.8] as const;

export function stageRadius(id: NewStage, a: number) {
  return id === 'multiring' ? 43.5 : 47 + 2.5 * Math.cos(2 * a + 0.4) + 1.6 * Math.sin(5 * a);
}

function deckHeight(r: number) {
  return THREE.MathUtils.lerp(8, 5.8, smooth(r, 5.2, 9)) - 2.9 * smooth(r, 15.8, 19) - 2.9 * smooth(r, 26.8, 30);
}

function ringHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  if (r <= 5.6) return deckHeight(r);
  const rim = Math.min(Math.abs(r - 12), Math.abs(r - 23), Math.abs(r - 34));
  let support = 1 - smooth(rim, 4.35, 4.95);
  for (const [dx, dz] of ringGates) {
    if (x * dx + z * dz < 0) continue;
    const width = Math.abs(z * dx - x * dz);
    support = Math.max(support, 1 - smooth(width, 1.95, 2.8));
  }
  return THREE.MathUtils.lerp(-6.7, deckHeight(r), support);
}

const canyonEdges = STAGES.canyon.paths.flatMap(path => path.slice(1).map((b, i) => {
  const a = path[i];
  const dx = b.x - a.x, dz = b.z - a.z;
  return { x: a.x, z: a.z, dx, dz, invLength: 1 / (dx * dx + dz * dz) };
}));

function canyonRelief(x: number, z: number) {
  let bank = Math.max(0, Math.hypot(x, z) - 5);
  for (const edge of canyonEdges) {
    const t = THREE.MathUtils.clamp(((x - edge.x) * edge.dx + (z - edge.z) * edge.dz) * edge.invLength, 0, 1);
    bank = Math.min(bank, Math.hypot(x - edge.x - edge.dx * t, z - edge.z - edge.dz * t));
  }
  let padGap = Infinity;
  for (const pad of STAGES.canyon.pads) padGap = Math.min(padGap, Math.hypot(pad.x - x, pad.z - z));
  const grain = Math.sin(x * 0.37 + z * 0.16) * Math.cos(z * 0.61 - x * 0.09);
  const spine = 2.3 + 1.4 * Math.cos(z * 0.18 - x * 0.12) + 0.55 * grain;
  let height = smooth(bank, 3.2, 6.8) * spine + smooth(bank, 8.2 + grain, 11.7 + grain) * (4.0 + spine);
  for (const mesa of CANYON_MESAS) {
    const d = ((x - mesa.x) / mesa.rx) ** 2 + ((z - mesa.z) / mesa.rz) ** 2;
    if (d > 2.2) continue;
    const shoulder = 0.24 * (1 - smooth(d, 0.96, 1.9));
    const face = 0.76 * (1 - smooth(d + grain * 0.13, 0.47, 1.4));
    height = Math.max(height, (shoulder + face) * mesa.height);
  }
  const floor = 0.46 + 0.52 * Math.sin(x * 0.097 + z * 0.09) + 0.30 * Math.sin(z * 0.22);
  return floor + height * smooth(padGap, 1.85, 4.1) * smooth(bank, 1.8, 4.0);
}

// Sample erosion once. Moving actors and mouse picking interpolate the same height field as the mesh.
const extent = 52, side = extent * 2 + 1;
let canyonField: Float32Array | undefined;
function canyonHeight(x: number, z: number) {
  if (!canyonField) {
    canyonField = new Float32Array(side * side);
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) canyonField[j * side + i] = canyonRelief(i - extent, j - extent);
    }
  }
  const u = THREE.MathUtils.clamp(x + extent, 0, side - 1.001);
  const v = THREE.MathUtils.clamp(z + extent, 0, side - 1.001);
  const i = Math.floor(u), j = Math.floor(v), k = j * side + i;
  const top = THREE.MathUtils.lerp(canyonField[k], canyonField[k + 1], u - i);
  const bottom = THREE.MathUtils.lerp(canyonField[k + side], canyonField[k + side + 1], u - i);
  return THREE.MathUtils.lerp(top, bottom, v - j);
}

export const STAGE_HEIGHT = { canyon: canyonHeight, multiring: ringHeight };

function faceColor(stage: NewStage, x: number, y: number, z: number, grit: number) {
  if (stage === 'canyon') {
    if (y > 6.3) return grit > 0.8 ? 0xbb8b68 : 0xb08263;
    if (y > 1.7) return [0xa16b52, 0x8e5e4d, 0xb07c5b, 0x99715a][Math.floor((y + z * 0.035 + x * 0.018) * 1.6) % 4];
    return Math.sin(x * 0.17 + z * 0.28) > 0.3 ? 0x96765b : 0x8d715a;
  }
  if (y < -2.0) return grit > 0.72 ? 0x1e4757 : 0x142e42;
  const sector = Math.floor((Math.atan2(z, x) + Math.PI) * 12 / Math.PI);
  const band = Math.floor(Math.hypot(x, z) / 2.5);
  return (sector + band) % 2 === 0 ? 0x496672 : 0x3b5567;
}

/** The concentric sampling grid keeps the ring walls vertical and the gangways level. */
export function makeStageTerrain(stage: NewStage, surfaces: WorldSurfaces) {
  const segments = stage === 'multiring' ? 120 : 160;
  const rings = stage === 'multiring' ? 76 : 62;
  const heightAt = STAGE_HEIGHT[stage];
  const indexed = new THREE.BufferGeometry();
  const positions = [0, heightAt(0, 0), 0];
  const indices: number[] = [];
  for (let row = 1; row <= rings; row++) {
    for (let i = 0; i < segments; i++) {
      const angle = i / segments * tau;
      const r = stageRadius(stage, angle) * row / rings;
      const x = r * Math.cos(angle), z = r * Math.sin(angle);
      positions.push(x, heightAt(x, z), z);
      const here = 1 + (row - 1) * segments + i;
      const next = 1 + (row - 1) * segments + (i + 1) % segments;
      if (row === 1) indices.push(0, next, here);
      else indices.push(here - segments, next, here, here - segments, next - segments, next);
    }
  }
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  indexed.setIndex(indices);
  const geometry = indexed.toNonIndexed();
  indexed.dispose();
  geometry.computeVertexNormals();
  mapPlanarUv(geometry, stage === 'canyon' ? 0.23 : 0.4);
  const vertices = geometry.getAttribute('position');
  const colors = new Float32Array(vertices.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < vertices.count; i += 3) {
    const x = (vertices.getX(i) + vertices.getX(i + 1) + vertices.getX(i + 2)) / 3;
    const y = (vertices.getY(i) + vertices.getY(i + 1) + vertices.getY(i + 2)) / 3;
    const z = (vertices.getZ(i) + vertices.getZ(i + 1) + vertices.getZ(i + 2)) / 3;
    const noise = Math.sin(x * 17.7 + z * 41.3) * 1463;
    const grit = noise - Math.floor(noise);
    color.setHex(faceColor(stage, x, y, z, grit)).multiplyScalar(0.93 + grit * 0.1);
    for (let j = 0; j < 3; j++) color.toArray(colors, (i + j) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const ground = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    ...surfaces.earth, vertexColors: true, roughness: 0.89, metalness: stage === 'multiring' ? 0.42 : 0.03,
  }));
  ground.name = stage === 'canyon' ? 'Stratified canyon mesa and defiles' : 'Three reactor decks with radial bridges';
  ground.receiveShadow = true;

  const sides: number[] = [];
  const side = (angle: number, layer: number) => {
    const radius = stageRadius(stage, angle);
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const r = radius * [1, 0.97, 0.8][layer];
    return [dx * r, layer === 0 ? heightAt(dx * r, dz * r) : layer === 1 ? -8.4 : -15.5, dz * r];
  };
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < 2; j++) {
      const a = i / segments * tau, b = (i + 1) / segments * tau;
      sides.push(...side(a, j), ...side(b, j), ...side(a, j + 1), ...side(a, j + 1), ...side(b, j), ...side(b, j + 1));
    }
  }
  const skirt = new THREE.BufferGeometry();
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(sides, 3));
  skirt.computeVertexNormals();
  mapPlanarUv(skirt, 0.25);
  const cliffs = new THREE.Mesh(skirt, new THREE.MeshStandardMaterial({
    ...surfaces.basalt, color: stage === 'canyon' ? 0x805646 : 0x354b61, roughness: 0.85, side: THREE.DoubleSide,
  }));
  cliffs.receiveShadow = true;
  return { ground, cliffs };
}

export function decorateStage(stage: NewStage, root: THREE.Group, detail: THREE.Group) {
  const heightAt = STAGE_HEIGHT[stage];
  const sockets = STAGES[stage].pads;
  const body = new THREE.MeshStandardMaterial({ color: stage === 'canyon' ? 0xa77452 : 0x64798c, roughness: 0.65, metalness: 0.42 });
  const highlight = stage === 'canyon' ? 0xff7942 : 0x54d9f4;
  const lamp = new THREE.MeshStandardMaterial({ color: highlight, emissive: highlight, emissiveIntensity: 1.2 });
  if (stage === 'multiring') {
    // Faceted bands follow the inner and outer edges of each deck. Radial gaps mark the transfer gates.
    const segments = 48;
    const rails: THREE.Matrix4[] = [], lamps: THREE.Matrix4[] = [];
    const transform = new THREE.Object3D();
    for (const [ring, radius] of RING_RADII.entries()) {
      for (const edge of [-4.1, 4.2]) {
        for (let sector = 0; sector < segments; sector++) {
          if (sector % 16 <= 1 || sector % 16 >= 14) continue;
          const angle = (sector + 0.5) / segments * tau;
          const r = radius + edge;
          const x = r * Math.cos(angle), z = r * Math.sin(angle);
          if (sockets.some(p => Math.hypot(x - p.x, z - p.z) < 2.1)) continue;
          transform.position.set(x, ringLevels[ring] + 0.28, z);
          transform.rotation.y = -angle;
          transform.scale.set(0.48, 0.72, r * tau / segments * 0.93);
          transform.updateMatrix();
          rails.push(transform.matrix.clone());
          transform.position.y += 0.4;
          transform.scale.set(0.16, 0.1, r * tau / segments * 0.75);
          transform.updateMatrix();
          lamps.push(transform.matrix.clone());
        }
      }
    }
    for (const [mat, matrices] of [[body, rails], [lamp, lamps]] as const) {
      const band = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, matrices.length);
      matrices.forEach((matrix, i) => band.setMatrixAt(i, matrix));
      root.add(band);
    }
  } else {
    // Angular scree and seam crystals punctuate the valley shoulders.
    const rocks: THREE.Matrix4[] = [], crystals: THREE.Matrix4[] = [];
    const transform = new THREE.Object3D();
    const f = (i: number) => { const n = Math.sin(i * 281.17) * 31301.91; return n - Math.floor(n); };
    for (let i = 0; i < 600; i++) {
      const angle = f(i + 1) * tau;
      const r = Math.sqrt(f(3 * i + 971)) * 45;
      const x = r * Math.cos(angle), z = r * Math.sin(angle);
      const y = heightAt(x, z);
      if (y < 1.4 || sockets.some(p => Math.hypot(p.x - x, p.z - z) < 2.2)) continue;
      const size = 0.2 + f(i + 81) ** 3 * 1.0;
      transform.position.set(x, y + size * 0.07, z);
      transform.rotation.set(f(i + 13) * 0.3, angle, f(i + 91) * 0.3);
      transform.scale.set(size * 1.6, size * 0.68, size);
      transform.updateMatrix();
      rocks.push(transform.matrix.clone());
      if (i % 13 === 0) {
        transform.position.y += size * 0.3;
        transform.scale.set(0.23, size + 0.62, 0.26);
        transform.updateMatrix();
        crystals.push(transform.matrix.clone());
      }
    }
    const scatter = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1), body, rocks.length);
    rocks.forEach((m, i) => scatter.setMatrixAt(i, m));
    scatter.castShadow = true;
    detail.add(scatter);
    const seams = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), lamp, crystals.length);
    crystals.forEach((m, i) => seams.setMatrixAt(i, m));
    root.add(seams);
  }
  for (const zone of SPEED_ZONES[stage]) {
    const geometry = new THREE.RingGeometry(zone.radius - 0.12, zone.radius, 48);
    geometry.rotateX(-Math.PI / 2);
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + zone.x, z = p.getZ(i) + zone.z;
      p.setXYZ(i, x, heightAt(x, z) + 0.24, z);
    }
    geometry.computeVertexNormals();
    root.add(new THREE.Mesh(geometry, lamp));
  }
}
