import * as THREE from 'three';
import type { EnemyKind, TowerKind } from '../game/model';

export const enemyElevation = {
  runner: 0,
  bruiser: 0,
  wraith: 4.4,
  boss: 3.8,
  aegis: 0,
  mender: 1.8,
  phaser: 2.5,
} satisfies Record<EnemyKind, number>;

type GeometrySet = ReturnType<typeof geometrySet>;
type Materials = ReturnType<typeof materialSet>;
type PartMaterial = THREE.Material;

export interface TowerActor {
  root: THREE.Group;
  head: THREE.Group;
  motion: THREE.Group;
  levelLamps: THREE.Mesh[];
  powerBand?: THREE.Mesh;
  controlBand?: THREE.Mesh;
}

export interface EnemyActor {
  root: THREE.Group;
  body: THREE.Group;
  limbs: THREE.Group[];
  health: THREE.Group;
  healthFill: THREE.Mesh;
  hitFlash: THREE.Mesh;
  enrage: THREE.Group | null;
  ability: THREE.Group | null;
  crown: THREE.Group | null;
}

export interface ProjectileActor {
  root: THREE.Group;
  trailAt: number;
}

interface Batch {
  mesh: THREE.InstancedMesh;
  capacity: number;
  count: number;
}

/** Batch repeated solid parts across active actors while retaining their pickable meshes. */
export class ActorBatches {
  private readonly root = new THREE.Group();
  private readonly batches = new Map<string, Batch>();
  private readonly locations = new WeakMap<THREE.Mesh, Batch>();

  constructor(parent: THREE.Object3D) {
    parent.add(this.root);
  }

  collect(actors: THREE.Group) {
    for (const batch of this.batches.values()) batch.count = 0;
    for (const actor of actors.children) {
      actor.updateMatrixWorld(true);
      actor.traverseVisible(this.collectPart);
    }
    for (const { mesh, count } of this.batches.values()) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const { mesh } of this.batches.values()) mesh.dispose();
    this.batches.clear();
    this.root.removeFromParent();
  }

  private collectPart = (object: THREE.Object3D) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material) || object.material.transparent) return;
    let batch = this.locations.get(object);
    if (!batch) {
      const key = `${object.geometry.id}/${object.material.id}/${Number(object.castShadow)}`;
      batch = this.batches.get(key);
      if (!batch) {
        batch = { mesh: this.createMesh(object.geometry, object.material, object.castShadow, 16), capacity: 16, count: 0 };
        this.batches.set(key, batch);
      }
      this.locations.set(object, batch);
      object.layers.set(1);
      object.matrixAutoUpdate = false;
    }
    if (batch.count === batch.capacity) {
      const original = batch.mesh;
      batch.capacity *= 2;
      batch.mesh = this.createMesh(original.geometry, original.material as THREE.Material, original.castShadow, batch.capacity);
      (batch.mesh.instanceMatrix.array as Float32Array).set(original.instanceMatrix.array);
      original.removeFromParent();
      original.dispose();
    }
    batch.mesh.setMatrixAt(batch.count, object.matrixWorld);
    batch.count++;
  };

  private createMesh(geometry: THREE.BufferGeometry, material: THREE.Material, castShadow: boolean, capacity: number) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = castShadow;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    return mesh;
  }
}

function geometrySet() {
  return {
    box: new THREE.BoxGeometry(1, 1, 1),
    octagon: new THREE.CylinderGeometry(1, 1, 1, 8),
    hexagon: new THREE.CylinderGeometry(1, 1, 1, 6),
    bevel: new THREE.CylinderGeometry(0.72, 1, 1, 8),
    cone: new THREE.ConeGeometry(1, 1, 5),
    drill: new THREE.ConeGeometry(1, 1, 8),
    gem: new THREE.OctahedronGeometry(1, 0),
    stone: new THREE.IcosahedronGeometry(1, 0),
    wheel: new THREE.CylinderGeometry(1, 1, 1, 12),
    plane: new THREE.PlaneGeometry(1, 1),
    torus: new THREE.TorusGeometry(1, 0.058, 5, 24),
  };
}

function materialSet() {
  const metal = (color: number, roughness = 0.65, metalness = 0.32) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
  const glow = (color: number, strength = 1.25) =>
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: strength, roughness: 0.35 });
  return {
    iron: metal(0x29352c),
    dark: metal(0x16221e),
    recess: metal(0x101714),
    brass: metal(0xa6854d),
    sand: metal(0xcec288),
    steel: metal(0x92a69b),
    violetMetal: metal(0x605379),
    coral: metal(0xab5031),
    obsidian: metal(0x342523),
    lime: glow(0xcdf77c, 1.45),
    violet: glow(0xc696f6, 1.2),
    amber: glow(0xffa04a, 1.5),
    red: glow(0xff603d, 1.38),
    teal: glow(0x7cead4, 1.04),
    plasma: glow(0x72f5ff, 2.4),
    rail: glow(0xff70ba, 2.1),
    electricMetal: metal(0x46757b),
    roseMetal: metal(0x803e64),
    white: glow(0xf0ffd7, 1.67),
    flash: new THREE.MeshBasicMaterial({ color: 0xf4ffd8, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending }),
    healthBg: new THREE.MeshBasicMaterial({ color: 0x151a15, depthTest: false, depthWrite: false, transparent: true, opacity: 0.88 }),
    healthLow: new THREE.MeshBasicMaterial({ color: 0xf7a076, depthTest: false, depthWrite: false, transparent: true }),
    healthBoss: new THREE.MeshBasicMaterial({ color: 0xff7849, depthTest: false, depthWrite: false, transparent: true }),
  };
}

function group(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const value = new THREE.Group();
  value.position.set(x, y, z);
  parent.add(value);
  return value;
}

function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: PartMaterial,
  position: readonly [number, number, number],
  size: readonly [number, number, number],
  detail = false,
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.scale.set(...size);
  mesh.castShadow = !detail;
  mesh.receiveShadow = false;
  if (detail) mesh.userData.detail = true;
  parent.add(mesh);
  return mesh;
}

function towerFoundation(root: THREE.Group, g: GeometrySet, m: Materials, color: PartMaterial) {
  part(root, g.octagon, m.dark, [0, 0.18, 0], [1.48, 0.35, 1.48]);
  part(root, g.bevel, m.steel, [0, 0.45, 0], [1.37, 0.28, 1.37]);
  part(root, g.octagon, m.dark, [0, 0.63, 0], [1.07, 0.2, 1.07]);
  part(root, g.octagon, m.brass, [0, 0.76, 0], [0.93, 0.09, 0.93]);
  for (let i = 0; i < 4; i++) {
    const lug = group(root);
    lug.rotation.y = i * Math.PI / 2;
    part(lug, g.box, m.iron, [0, 0.31, 1.28], [0.62, 0.43, 0.57], true);
    part(lug, g.box, color, [0, 0.54, 1.29], [0.4, 0.055, 0.13], true);
  }
  const lamps = group(root, 0, 0.79, 0.83);
  return [-1, 0, 1].map((n) => {
    const lamp = part(lamps, g.box, color, [n * 0.25, 0, 0], [0.14, 0.12, 0.13]);
    lamp.visible = false;
    return lamp;
  });
}

function vulcan(root: THREE.Group, g: GeometrySet, m: Materials) {
  const levelLamps = towerFoundation(root, g, m, m.lime);
  part(root, g.bevel, m.steel, [0, 1.15, 0], [0.76, 0.72, 0.76]);
  part(root, g.octagon, m.iron, [0, 1.53, 0], [0.84, 0.17, 0.84]);
  const head = group(root, 0, 1.67, 0);
  const shell = part(head, g.box, m.sand, [0, 0.47, -0.21], [1.9, 0.88, 1.56]);
  shell.rotation.x = -0.055;
  part(head, g.box, m.iron, [0, 0.36, 0.08], [1.69, 0.75, 1.64]);
  part(head, g.bevel, m.brass, [0, 1.0, -0.31], [0.73, 0.25, 0.65]);
  part(head, g.box, m.lime, [0, 1.14, -0.28], [0.63, 0.054, 0.23], true);
  for (const side of [-1, 1]) {
    part(head, g.box, m.steel, [side * 1.01, 0.42, -0.26], [0.23, 0.62, 1.04]);
    part(head, g.box, m.lime, [side * 1.14, 0.48, -0.3], [0.035, 0.15, 0.54], true);
    for (let i = 0; i < 3; i++) {
      part(head, g.box, m.dark, [side * 1.025, 0.75, -0.67 + i * 0.19], [0.15, 0.18, 0.07], true);
    }
  }
  const motion = group(head, 0, 0.42, 0.78);
  const collar = part(motion, g.wheel, m.brass, [0, 0, 0.13], [0.54, 0.44, 0.54]);
  collar.rotation.x = Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3;
    const x = Math.cos(angle) * 0.26;
    const y = Math.sin(angle) * 0.26;
    part(motion, g.wheel, m.dark, [x, y, 0.83], [0.15, 1.23, 0.15]).rotation.x = Math.PI / 2;
    part(motion, g.wheel, m.steel, [x, y, 1.29], [0.19, 0.35, 0.19]).rotation.x = Math.PI / 2;
    part(motion, g.wheel, m.lime, [x, y, 1.48], [0.105, 0.026, 0.105], true).rotation.x = Math.PI / 2;
  }
  return { root, head, motion, levelLamps };
}

function frost(root: THREE.Group, g: GeometrySet, m: Materials) {
  const levelLamps = towerFoundation(root, g, m, m.violet);
  part(root, g.bevel, m.violetMetal, [0, 1.24, 0], [0.78, 0.86, 0.78]);
  part(root, g.octagon, m.dark, [0, 1.68, 0], [0.54, 0.18, 0.54]);
  const head = group(root, 0, 1.7, 0);
  for (let i = 0; i < 4; i++) {
    const petal = group(head);
    petal.rotation.y = i * Math.PI / 2 + Math.PI / 4;
    part(petal, g.box, m.steel, [0, 0.43, 0.84], [0.34, 1.15, 0.39]).rotation.x = 0.3;
    part(petal, g.bevel, m.violetMetal, [0, 1.23, 0.73], [0.34, 0.64, 0.34]).rotation.x = -0.42;
    part(petal, g.box, m.violet, [0, 0.62, 1.05], [0.15, 0.65, 0.047], true).rotation.x = 0.3;
  }
  const motion = group(head, 0, 1.07, 0);
  part(motion, g.gem, m.violet, [0, 0.16, 0], [0.67, 1.07, 0.67]);
  part(motion, g.gem, m.white, [0.16, 0.34, 0.16], [0.27, 0.56, 0.27], true);
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + i * Math.PI / 2;
    part(motion, g.gem, m.violet, [Math.cos(angle) * 0.84, -0.01, Math.sin(angle) * 0.84], [0.14, 0.33, 0.14], true);
  }
  return { root, head, motion, levelLamps };
}

function sunburst(root: THREE.Group, g: GeometrySet, m: Materials) {
  const levelLamps = towerFoundation(root, g, m, m.amber);
  part(root, g.bevel, m.brass, [0, 1.14, 0], [0.84, 0.69, 0.84]);
  part(root, g.hexagon, m.dark, [0, 1.57, 0], [0.93, 0.27, 0.93]);
  const head = group(root, 0, 1.7, 0);
  for (const side of [-1, 1]) {
    part(head, g.box, m.sand, [side * 0.62, 0.36, 0], [0.42, 0.86, 1.31]);
    part(head, g.wheel, m.iron, [side * 0.87, 0.48, 0.02], [0.46, 0.19, 0.46]).rotation.z = Math.PI / 2;
    part(head, g.wheel, m.amber, [side * 0.98, 0.48, 0.02], [0.19, 0.043, 0.19], true).rotation.z = Math.PI / 2;
  }
  const motion = group(head, 0, 0.48, 0.03);
  motion.rotation.x = Math.PI / 4;
  part(motion, g.hexagon, m.iron, [0, 0.36, 0], [0.58, 1.23, 0.58]);
  part(motion, g.hexagon, m.brass, [0, 0.91, 0], [0.65, 0.23, 0.65]);
  part(motion, g.hexagon, m.recess, [0, 1.035, 0], [0.49, 0.04, 0.49]);
  part(motion, g.gem, m.amber, [0, 1.24, 0], [0.35, 0.41, 0.35]);
  for (let i = 0; i < 6; i++) {
    const rail = group(motion);
    rail.rotation.y = i * Math.PI / 3;
    part(rail, g.box, m.steel, [0, 0.52, 0.53], [0.17, 0.74, 0.12], true);
  }
  return { root, head, motion, levelLamps };
}

function arc(root: THREE.Group, g: GeometrySet, m: Materials) {
  const levelLamps = towerFoundation(root, g, m, m.plasma);
  part(root, g.bevel, m.electricMetal, [0, 1.12, 0], [0.78, 0.72, 0.78]);
  part(root, g.octagon, m.dark, [0, 1.51, 0], [1.02, 0.21, 1.02]);
  const head = group(root, 0, 1.59, 0);
  for (let index = 0; index < 3; index++) {
    const column = group(head);
    column.rotation.y = index * Math.PI * 2 / 3;
    part(column, g.box, m.iron, [0, 0.91, 0.80], [0.33, 1.73, 0.36]).rotation.x = -0.19;
    part(column, g.box, m.steel, [0, 1.24, 0.91], [0.51, 0.25, 0.39]).rotation.x = -0.19;
    part(column, g.box, m.plasma, [0, 1.25, 1.12], [0.29, 0.085, 0.055], true);
    const cap = part(column, g.gem, m.plasma, [0, 1.93, 0.69], [0.24, 0.37, 0.24]);
    cap.rotation.z = 0.44;
  }
  const motion = group(head, 0, 1.45, 0);
  part(motion, g.stone, m.plasma, [0, 0.16, 0], [0.42, 0.54, 0.42]);
  part(motion, g.torus, m.violet, [0, 0.16, 0], [0.84, 0.84, 0.84], true).rotation.x = Math.PI / 3;
  part(motion, g.torus, m.plasma, [0, 0.16, 0], [0.76, 0.76, 0.76], true).rotation.x = -Math.PI / 3;
  return { root, head, motion, levelLamps };
}

function rail(root: THREE.Group, g: GeometrySet, m: Materials) {
  const levelLamps = towerFoundation(root, g, m, m.rail);
  part(root, g.bevel, m.roseMetal, [0, 1.12, 0], [0.8, 0.70, 0.8]);
  part(root, g.octagon, m.steel, [0, 1.52, 0], [0.84, 0.17, 0.84]);
  const head = group(root, 0, 1.66, 0);
  part(head, g.box, m.iron, [0, 0.47, -0.38], [1.46, 0.85, 1.88]);
  part(head, g.box, m.roseMetal, [0, 0.98, -0.68], [1.15, 0.24, 1.34]);
  part(head, g.gem, m.rail, [0, 1.21, -0.54], [0.24, 0.31, 0.59]);
  const motion = group(head, 0, 0.46, 0.21);
  for (const side of [-1, 1]) {
    part(motion, g.box, m.steel, [side * 0.44, 0, 0.99], [0.27, 0.42, 2.91]);
    part(motion, g.box, m.roseMetal, [side * 0.62, 0.02, 0.63], [0.26, 0.42, 1.81]);
    part(motion, g.box, m.rail, [side * 0.29, 0.04, 1.05], [0.032, 0.14, 2.31]);
    part(motion, g.box, m.rail, [side * 0.44, 0.015, 2.47], [0.26, 0.18, 0.075], true);
  }
  part(motion, g.box, m.violetMetal, [0, 0.28, 0.55], [1.38, 0.18, 0.54]);
  return { root, head, motion, levelLamps };
}

function prism(root: THREE.Group, g: GeometrySet, m: Materials) {
  const levelLamps = towerFoundation(root, g, m, m.amber);
  part(root, g.bevel, m.brass, [0, 1.14, 0], [0.87, 0.7, 0.87]);
  const head = group(root, 0, 1.47, 0);
  for (const side of [-1, 1]) {
    part(head, g.box, m.sand, [side * 0.86, 0.52, 0], [0.29, 1.25, 0.57]).rotation.z = side * 0.24;
    part(head, g.wheel, m.brass, [side * 0.94, 0.97, 0], [0.42, 0.26, 0.42]).rotation.z = Math.PI / 2;
  }
  const motion = group(head, 0, 1.02, 0);
  part(motion, g.gem, m.white, [0, 0, 0.42], [0.55, 0.62, 1.68]);
  for (let index = 0; index < 3; index++) {
    const prismFrame = group(motion);
    prismFrame.rotation.z = index * Math.PI * 2 / 3;
    part(prismFrame, g.gem, m.brass, [0, 0.64, -0.16], [0.29, 0.32, 1.54]);
    part(prismFrame, g.gem, m.amber, [0, 0.70, 0.14], [0.16, 0.25, 1.28]);
  }
  return { root, head, motion, levelLamps };
}

function warden(root: THREE.Group, g: GeometrySet, m: Materials) {
  const levelLamps = towerFoundation(root, g, m, m.teal);
  part(root, g.bevel, m.iron, [0, 1.0, 0], [0.93, 0.45, 0.93]);
  const head = group(root, 0, 1.1, 0);
  for (let i = 0; i < 3; i++) {
    const leg = group(head);
    leg.rotation.y = i * Math.PI * 2 / 3;
    part(leg, g.box, m.electricMetal, [0, 0.67, 0.61], [0.36, 1.76, 0.44]).rotation.x = -0.46;
    part(leg, g.box, m.teal, [0, 0.48, 0.9], [0.16, 0.67, 0.1], true).rotation.x = -0.46;
  }
  const motion = group(head, 0, 1.48, 0);
  part(motion, g.bevel, m.steel, [0, 0.08, 0], [1.28, 0.38, 1.28]).rotation.x = Math.PI;
  part(motion, g.torus, m.teal, [0, 0.26, 0], [1.21, 1.21, 1.21]).rotation.x = Math.PI / 2;
  part(motion, g.drill, m.dark, [0, 0.65, 0], [0.33, 1.12, 0.33]);
  part(motion, g.gem, m.teal, [0, 1.15, 0], [0.28, 0.47, 0.28]);
  return { root, head, motion, levelLamps };
}

function runner(body: THREE.Group, g: GeometrySet, m: Materials) {
  const hull = part(body, g.stone, m.obsidian, [0, 0.83, -0.15], [0.81, 0.67, 1.35]);
  hull.rotation.y = Math.PI / 4;
  part(body, g.bevel, m.coral, [0, 1.14, -0.15], [0.58, 0.39, 0.84]);
  part(body, g.gem, m.amber, [0, 1.36, -0.28], [0.21, 0.25, 0.42]);
  part(body, g.box, m.dark, [0, 0.76, 0.91], [0.72, 0.5, 0.61]);
  part(body, g.box, m.amber, [0, 0.87, 1.23], [0.68, 0.12, 0.062]);
  return [-1, 1].flatMap((side) => [-0.54, 0.48].map((z) => {
    const leg = group(body, side * 0.63, 0.8, z);
    part(leg, g.box, m.obsidian, [side * 0.26, -0.1, 0], [0.65, 0.21, 0.21]).rotation.z = -side * 0.42;
    part(leg, g.box, m.coral, [side * 0.49, -0.43, 0.07], [0.2, 0.58, 0.22]).rotation.x = -0.25;
    part(leg, g.box, m.dark, [side * 0.49, -0.71, 0.18], [0.32, 0.12, 0.5], true);
    return leg;
  }));
}

function bruiser(body: THREE.Group, g: GeometrySet, m: Materials) {
  part(body, g.box, m.dark, [0, 0.92, 0], [1.75, 1.3, 2.7]);
  part(body, g.bevel, m.obsidian, [0, 1.56, -0.12], [1.12, 0.78, 1.25]);
  part(body, g.bevel, m.coral, [0, 1.98, -0.28], [0.87, 0.48, 0.92]);
  part(body, g.gem, m.red, [0, 2.27, -0.35], [0.36, 0.35, 0.45]);
  part(body, g.box, m.red, [0, 1.29, 1.37], [0.82, 0.16, 0.075]);
  part(body, g.box, m.coral, [0, 0.78, 1.46], [1.48, 0.53, 0.46]).rotation.x = -0.2;
  return [-1, 1].map((side) => {
    const tread = group(body, side * 1.02, 0.6, 0);
    part(tread, g.box, m.recess, [0, 0, 0], [0.61, 0.94, 2.91]);
    for (let i = 0; i < 4; i++) {
      const wheel = part(tread, g.wheel, m.iron, [side * 0.326, 0, -1.03 + i * 0.68], [0.4, 0.15, 0.4], i > 0 && i < 3);
      wheel.rotation.z = Math.PI / 2;
    }
    part(tread, g.box, m.coral, [side * 0.03, 0.53, 0.04], [0.68, 0.4, 2.22]);
    part(tread, g.box, m.red, [side * 0.38, 0.55, 0.1], [0.055, 0.13, 0.97], true);
    return tread;
  });
}

function wraith(body: THREE.Group, g: GeometrySet, m: Materials) {
  part(body, g.stone, m.iron, [0, 0, 0], [0.65, 0.52, 1.57]);
  part(body, g.gem, m.teal, [0, 0.38, 0.14], [0.43, 0.49, 0.71]);
  part(body, g.gem, m.white, [0, 0.12, 0.93], [0.17, 0.23, 0.45]);
  return [-1, 1].map((side) => {
    const wing = group(body, side * 0.43, 0, 0.27);
    part(wing, g.gem, m.violetMetal, [side * 1.18, 0, -0.22], [1.84, 0.17, 0.66]).rotation.y = side * 0.25;
    part(wing, g.gem, m.teal, [side * 1.31, 0.12, -0.18], [1.36, 0.077, 0.22], true).rotation.y = side * 0.25;
    part(wing, g.box, m.steel, [side * 1.74, -0.01, -0.24], [0.23, 0.24, 0.98], true).rotation.y = -side * 0.32;
    part(wing, g.drill, m.teal, [side * 1.73, -0.07, -0.77], [0.15, 0.58, 0.15], true).rotation.x = -Math.PI / 2;
    return wing;
  });
}

function aegis(body: THREE.Group, g: GeometrySet, m: Materials) {
  part(body, g.bevel, m.electricMetal, [0, 1.16, 0], [1.24, 1.5, 1.48]);
  part(body, g.gem, m.plasma, [0, 1.92, 0.2], [0.38, 0.53, 0.47]);
  part(body, g.bevel, m.steel, [0, 1.32, 1.08], [1.21, 1.51, 0.41]).rotation.x = -0.17;
  part(body, g.box, m.plasma, [0, 1.55, 1.47], [1.36, 0.13, 0.09]);
  return [-1, 1].flatMap(side => [-0.72, 0.69].map(z => {
    const leg = group(body, side * 0.95, 0.72, z);
    part(leg, g.box, m.dark, [0, -0.24, 0], [0.57, 0.75, 0.7]);
    part(leg, g.bevel, m.electricMetal, [side * 0.16, -0.51, 0.1], [0.55, 0.35, 0.57]);
    return leg;
  }));
}

function mender(body: THREE.Group, g: GeometrySet, m: Materials) {
  part(body, g.stone, m.iron, [0, 0, 0], [0.64, 0.7, 1.2]);
  part(body, g.gem, m.lime, [0, 0.38, 0.5], [0.35, 0.56, 0.49]);
  return [-1, 1].map(side => {
    const pod = group(body, side * 0.92, 0, -0.13);
    part(pod, g.box, m.brass, [-side * 0.3, 0, 0], [0.93, 0.23, 0.38]);
    part(pod, g.bevel, m.steel, [0, 0.29, 0], [0.6, 0.57, 0.76]);
    part(pod, g.hexagon, m.teal, [0, -0.13, 0], [0.43, 0.5, 0.59]);
    part(pod, g.gem, m.lime, [0, -0.54, 0], [0.28, 0.42, 0.38]);
    return pod;
  });
}

function phaser(body: THREE.Group, g: GeometrySet, m: Materials) {
  const core = part(body, g.gem, m.violet, [0, 0, 0.54], [0.47, 0.62, 1.27]);
  core.rotation.z = Math.PI / 4;
  return [-1, 1].map(side => {
    const blade = group(body, side * 0.58, 0.06, -0.22);
    part(blade, g.gem, m.violetMetal, [side * 0.46, 0, -0.18], [0.4, 0.57, 1.51]).rotation.y = -side * 0.47;
    part(blade, g.gem, m.rail, [side * 0.71, 0.18, -0.68], [0.13, 0.31, 0.97]).rotation.y = -side * 0.47;
    return blade;
  });
}

function boss(body: THREE.Group, g: GeometrySet, m: Materials) {
  part(body, g.stone, m.obsidian, [0, 0.46, 0], [2.32, 1.95, 2.2]);
  part(body, g.gem, m.amber, [0, 0.42, 1.53], [0.78, 1.07, 0.78]);
  part(body, g.gem, m.red, [0, 2.28, 0], [0.91, 1.21, 0.91]);
  part(body, g.gem, m.dark, [0, -1.32, 0], [0.81, 1.58, 0.84]);
  part(body, g.torus, m.amber, [0, -0.59, 0], [2.24, 2.24, 2.24], true).rotation.x = Math.PI / 2;
  part(body, g.torus, m.red, [0, 2.59, 0], [1.2, 1.2, 1.2], true).rotation.x = Math.PI / 2.4;
  return [-1, 1].map((side) => {
    const arm = group(body, side * 2.08, 0.7, -0.15);
    part(arm, g.stone, m.coral, [side * 0.38, 0.26, 0.07], [0.98, 0.78, 1.37]).rotation.y = side * 0.25;
    part(arm, g.stone, m.obsidian, [side * 1.02, -0.22, -0.16], [0.99, 1.01, 1.22]);
    part(arm, g.gem, m.red, [side * 1.36, -0.62, 0.45], [0.44, 0.99, 0.48]);
    part(arm, g.cone, m.coral, [side * 0.28, 1.19, -0.11], [0.37, 1.5, 0.37]).rotation.z = -side * 0.34;
    part(arm, g.cone, m.coral, [side * 0.93, -1.12, 0.01], [0.48, 1.24, 0.48]).rotation.z = Math.PI + side * 0.12;
    return arm;
  });
}

export class ActorLibrary {
  private readonly geometry = geometrySet();
  private readonly materials = materialSet();

  createTower(kind: TowerKind): TowerActor {
    const root = new THREE.Group();
    const actor: TowerActor = { vulcan, frost, sunburst, arc, rail, prism, warden }[kind](root, this.geometry, this.materials);
    actor.powerBand = part(root, this.geometry.torus, this.materials.rail, [0, 0.64, 0], [1.09, 1.09, 1.09]);
    actor.controlBand = part(root, this.geometry.torus, this.materials.plasma, [0, 0.64, 0], [1.09, 1.09, 1.09]);
    actor.powerBand.rotation.x = actor.controlBand.rotation.x = Math.PI / 2;
    return actor;
  }

  createEnemy(kind: EnemyKind): EnemyActor {
    const root = new THREE.Group();
    const body = group(root);
    const limbs = { runner, bruiser, wraith, boss, aegis, mender, phaser }[kind](body, this.geometry, this.materials);
    const isBoss = kind === 'boss';
    const width = isBoss ? 5.2 : 1.9;
    const health = group(root, 0, isBoss ? 3.8 : kind === 'bruiser' ? 2.9 : 1.9, 0);
    const background = part(health, this.geometry.plane, this.materials.healthBg, [0, 0, 0], [width + 0.15, isBoss ? 0.33 : 0.22, 1]);
    background.castShadow = false;
    background.renderOrder = 9;
    const healthFill = part(health, this.geometry.plane, isBoss ? this.materials.healthBoss : this.materials.healthLow, [0, 0, 0.004], [width, isBoss ? 0.18 : 0.11, 1]);
    healthFill.castShadow = false;
    healthFill.userData.width = width;
    healthFill.renderOrder = 10;
    const flashScale: Record<EnemyKind, [number, number, number]> = { runner: [1.0, 0.7, 1.4], bruiser: [1.48, 1.15, 1.65], wraith: [1.86, 0.59, 1.36], aegis: [1.48, 1.12, 1.63], mender: [1.43, 0.75, 1.2], phaser: [1.4, 0.7, 1.64], boss: [2.95, 2.6, 2.85] };
    const hitFlash = part(body, this.geometry.stone, this.materials.flash, [0, isBoss ? 0.6 : enemyElevation[kind] ? 0.14 : 0.84, 0], flashScale[kind]);
    hitFlash.visible = false;
    hitFlash.castShadow = false;
    const enrage = isBoss ? group(body, 0, 1.7, 0) : null;
    if (enrage) {
      for (let index = 0; index < 6; index++) {
        const shard = group(enrage);
        shard.rotation.y = Math.PI * 2 * index / 6;
        part(shard, this.geometry.gem, this.materials.rail, [0, -0.2, 3.04], [0.22, 0.73, 0.23]).rotation.x = -0.35;
      }
      part(enrage, this.geometry.torus, this.materials.red, [0, -1.76, 0], [3.4, 3.4, 3.4]).rotation.x = Math.PI / 2;
      enrage.visible = false;
    }
    // Pulsing emitters share opaque meshes with the other actors at every quality tier.
    const ability = kind === 'aegis' || isBoss || kind === 'mender' || kind === 'phaser' ? group(body) : null;
    if (ability) {
      const size = isBoss ? 3.95 : 1.84;
      const color = kind === 'mender' ? this.materials.lime : kind === 'phaser' ? this.materials.violet : this.materials.plasma;
      ability.position.y = kind === 'aegis' ? 1.25 : 0;
      part(ability, this.geometry.torus, color, [0, 0, 0], [size, size, size]).rotation.x = Math.PI / 2;
      part(ability, this.geometry.torus, color, [0, 0, 0], [size, size, size]).rotation.y = Math.PI / 4;
      ability.visible = false;
    }
    const crown = isBoss ? group(body, 0, 2.45, 0) : null;
    if (crown) {
      for (let i = 0; i < 3; i++) {
        const spur = group(crown);
        spur.rotation.y = i * Math.PI * 2 / 3;
        part(spur, this.geometry.gem, this.materials.brass, [0, 0.56, 1.31], [0.47, 1.14, 0.54]).rotation.x = 0.35;
        part(spur, this.geometry.gem, this.materials.rail, [0, 1.16, 1.61], [0.23, 0.81, 0.28]).rotation.x = 0.35;
      }
      crown.visible = false;
    }
    return { root, body, limbs, health, healthFill, hitFlash, enrage, ability, crown };
  }

  createProjectile(kind: TowerKind): ProjectileActor {
    const root = new THREE.Group();
    const color = { vulcan: this.materials.lime, frost: this.materials.violet, sunburst: this.materials.amber, arc: this.materials.plasma, rail: this.materials.rail, prism: this.materials.white, warden: this.materials.teal }[kind];
    const size = kind === 'sunburst' ? 0.27 : 0.16;
    part(root, this.geometry.gem, color, [0, 0, 0], [size, size, kind === 'rail' ? 1.58 : kind === 'sunburst' ? 0.42 : 0.77], true).userData.detail = false;
    const tail = part(root, this.geometry.gem, color, [0, 0, -0.82], [size * 0.32, size * 0.32, 0.85], true);
    tail.renderOrder = 4;
    return { root, trailAt: -1 };
  }

  dispose() {
    for (const geometry of Object.values(this.geometry)) geometry.dispose();
    for (const material of Object.values(this.materials)) material.dispose();
  }
}
