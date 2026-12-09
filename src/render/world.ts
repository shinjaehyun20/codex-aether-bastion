import * as THREE from 'three';
import { PADS, PATHS, STAGES, type StageId } from '../game/stages';
import { decorateStage, makeStageTerrain, STAGE_HEIGHT } from './stage-terrain';
import { makeChannels } from './fluids';
import { createWorldSurfaces, type WorldSurfaces } from './surfaces';
import { biome, channelDistance, groundHeight, makeTerrain, mapPlanarUv, pathDistance, rimRadius } from './terrain';

export { groundHeight };

const tau = Math.PI * 2;

function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function stone(color: number, roughness = 0.83, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
}

function emissive(color: number, intensity = 0.65) {
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, roughness: 0.38, flatShading: true,
  });
}

function mesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  shadow = false,
) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = shadow;
  object.receiveShadow = shadow;
  parent.add(object);
  return object;
}

type Instance = { x: number; y: number; z: number; sx: number; sy: number; sz: number; angle: number; color?: number };
function instances(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  placements: Instance[],
  shadow = false,
) {
  const object = new THREE.InstancedMesh(geometry, material, placements.length);
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();
  for (const [index, item] of placements.entries()) {
    transform.position.set(item.x, item.y, item.z);
    transform.setRotationFromEuler(new THREE.Euler(0, item.angle, 0));
    transform.scale.set(item.sx, item.sy, item.sz);
    transform.updateMatrix();
    object.setMatrixAt(index, transform.matrix);
    if (item.color !== undefined) object.setColorAt(index, tint.set(item.color));
  }
  object.castShadow = shadow;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function createGlowTexture() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const distance = 2 * Math.hypot(column - (size - 1) / 2, row - (size - 1) / 2) / size;
      const index = (row * size + column) * 4;
      data[index] = 255;
      data[index + 1] = 255;
      data[index + 2] = 255;
      data[index + 3] = Math.round(Math.max(0, 1 - distance) ** 2.3 * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function glow(parent: THREE.Object3D, texture: THREE.Texture, color: number, size: number, y: number, opacity: number) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  sprite.position.y = y;
  sprite.scale.set(size, size, 1);
  parent.add(sprite);
  return sprite;
}

function makeSky(root: THREE.Group, stage: StageId) {
  const sky = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      zenith: { value: new THREE.Color(stage === 'canyon' ? 0x352f40 : stage === 'multiring' ? 0x071829 : 0x0a1a21) },
      horizon: { value: new THREE.Color(stage === 'canyon' ? 0x997058 : stage === 'multiring' ? 0x254967 : 0x3c555c) },
      abyss: { value: new THREE.Color(stage === 'canyon' ? 0x523d39 : stage === 'multiring' ? 0x101e38 : 0x192f39) },
      daylight: { value: new THREE.Color(0x938c66) },
      time: { value: 0 },
      pressure: { value: 0 },
      strands: { value: 1 },
    },
    vertexShader: `
      varying vec3 skyDirection;
      void main() {
        skyDirection = position;
        vec4 clip = projectionMatrix * (viewMatrix * vec4(position, 0.0));
        gl_Position = vec4(clip.xy, clip.w * .99999, clip.w);
      }`,
    fragmentShader: `
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform vec3 abyss;
      uniform vec3 daylight;
      uniform float time;
      uniform float pressure;
      uniform float strands;
      varying vec3 skyDirection;

      float cloudBank(vec2 p) {
        return sin(p.x * 2.0 + sin(p.y * 1.80)) * .49
          + sin(p.x * 3.28 - p.y * 2.73) * .32
          + cos(p.y * 6.1 + p.x * 4.5 + sin(p.x * 1.58)) * .19;
      }
      void main() {
        vec3 dir = normalize(skyDirection);
        vec3 color = mix(horizon, zenith, smoothstep(-0.14, 0.68, dir.y));
        color = mix(color, abyss, smoothstep(0.02, 0.68, -dir.y));
        float sun = pow(max(0., dot(dir, normalize(vec3(-0.62, 0.10, -0.8)))), 6.);
        color += daylight * sun * 0.09;
        vec2 sky = dir.xz * (2.3 / (abs(dir.y) + .32)) + vec2(time * .023, time * .017);
        float band = cloudBank(sky);
        float density = smoothstep(-.17, .80, band) * (1.0 - smoothstep(.08, .69, abs(dir.y)));
        vec3 cloud = mix(vec3(.035, .08, .10), vec3(.15, .20, .21), smoothstep(.03, .8, band));
        color = mix(color, cloud, density * (.38 + pressure * .32));
        float heading = atan(dir.x, dir.z);
        float curve = -.20 + sin(heading * 2.0 + time * .08) * .046 + .028 * sin(heading * 5.0 - time * .036);
        float ribbon = exp(-abs(dir.y - curve) * 27.) + .47 * exp(-abs(dir.y - curve - .091) * 23.);
        float filament = .47 + .39 * sin(heading * 18. + sin(heading * 41.) * 1.34 - time * .37);
        float spread = smoothstep(.08, .88, cos(heading + 2.55));
        vec3 hue = mix(vec3(.038, .23, .19), vec3(.24, .13, .29), pressure);
        color += hue * ribbon * filament * spread * strands;
        color = mix(color, color * vec3(1.16, .86, .92), pressure * .7);
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sphere = mesh(root, new THREE.SphereGeometry(160, 35, 22), sky, 0, 0, 0);
  sphere.name = 'Foglit sky';
  sphere.frustumCulled = false;
  sphere.renderOrder = -10;
  return {
    animate(time: number, pressure: number) {
      sky.uniforms.time.value = time;
      sky.uniforms.pressure.value = pressure;
    },
    setQuality(visible: boolean) { sky.uniforms.strands.value = Number(visible); },
  };
}

function makeFlora(root: THREE.Group, detail: THREE.Group) {
  const random = randomSequence(9521527);
  const trees: Instance[] = [];
  const trunks: Instance[] = [];
  const crownColors = [0x204d3e, 0x2a5b46, 0x365e46, 0x415e42, 0x487450, 0x59764b, 0x4a6645];
  const arePadClear = (x: number, z: number, width: number) =>
    PADS.every((pad) => Math.hypot(x - pad.x, z - pad.z) > width);
  const areBreachesClear = (x: number, z: number) => PATHS.every(([entry]) => {
    const dx = x - entry.x;
    const dz = z - entry.z;
    const forward = dx * .66 + dz * .75;
    const side = dx * .75 - dz * .66;
    return Math.hypot(dx, dz) > 6.2 && !(forward > 0 && forward < 12 && Math.abs(side) < 2.6);
  });
  for (let tries = 0; tries < 3400 && trunks.length < 236; tries += 1) {
    const angle = random() * tau;
    const radius = 10 + Math.sqrt(random()) * (rimRadius(angle) - 11.2);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const forest = biome(x, z);
    if (pathDistance(x, z) < 3.0 || channelDistance(x, z) < 2.75 || !arePadClear(x, z, 3.0) || !areBreachesClear(x, z)
      || trunks.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 2.35)
      || random() < Math.max(0, (forest - 0.45) * 2.8)) continue;
    const y = groundHeight(x, z);
    const ht = (2.6 + random() * 3.85) * (radius > 25 ? 1.16 : 0.76);
    const width = ht * (0.22 + random() * 0.08);
    const rotation = random() * tau;
    trunks.push({ x, y: y + ht * 0.27, z, sx: ht * 0.085, sy: ht * 0.7, sz: ht * 0.085, angle: rotation });
    for (let tier = 0; tier < 3; tier += 1) {
      const color = crownColors[Math.floor(random() * crownColors.length)];
      const taper = 1 - tier * 0.21;
      trees.push({
        x, y: y + ht * (0.42 + tier * 0.205), z, sx: width * taper,
        sy: ht * (0.45 - tier * 0.045), sz: width * taper, angle: rotation + tier * 0.42, color,
      });
    }
  }
  instances(root, new THREE.CylinderGeometry(0.40, 0.55, 1, 5), stone(0x513e31), trunks, true);
  instances(root, new THREE.ConeGeometry(1, 1, 6), stone(0xffffff), trees, true);

  const boulders: Instance[] = [];
  const shrubs: Instance[] = [];
  const grains = [0x657865, 0x788474, 0x5f6355, 0x8e8d72, 0x374941, 0x4a5d52];
  const heather = [0x749654, 0x939c5d, 0x557c52, 0x537855, 0xb09f64];
  for (let i = 0; i < 620; i += 1) {
    const angle = random() * tau;
    const radius = 7.4 + Math.sqrt(random()) * (rimRadius(angle) - 7.9);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (pathDistance(x, z) < 1.85 || channelDistance(x, z) < 1.9 || !arePadClear(x, z, 1.97)) continue;
    const y = groundHeight(x, z);
    const size = 0.15 + random() ** 2 * 1.55;
    const color = grains[Math.floor(random() * grains.length)];
    const angleY = random() * tau;
    if (i % 3 === 0) {
      boulders.push({ x, y: y + size * 0.15, z, sx: size, sy: size * 0.75, sz: size * 0.78, angle: angleY, color });
    } else {
      shrubs.push({
        x, y: y + 0.14, z, sx: size * 0.60, sy: size * 0.59, sz: size * 0.60, angle: angleY,
        color: heather[Math.floor(random() * heather.length)],
      });
    }
  }
  instances(root, new THREE.DodecahedronGeometry(1, 0), stone(0xffffff), boulders, true);
  instances(detail, new THREE.IcosahedronGeometry(1, 0), stone(0xffffff), shrubs);

  const rockNeedles: Instance[] = [];
  const grassTops: Instance[] = [];
  const crystalSeams: Instance[] = [];
  for (let i = 0; i < 25; i += 1) {
    const angle = tau * (i + random() * 0.55) / 25;
    const radius = rimRadius(angle) + random() * 2.0 - 1.9;
    const size = 1.4 + random() ** 2 * 2.3;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (pathDistance(x, z) < 3.3 || channelDistance(x, z) < 3.1) continue;
    const y = groundHeight(x, z) - 1.4;
    rockNeedles.push({ x, y: y - size * 0.6, z, sx: size, sy: size * 2.8, sz: size * 0.92, angle, color: 0x4b5651 });
    grassTops.push({ x, y: y + size * 0.54, z, sx: size * 0.92, sy: size * 0.44, sz: size * 0.88, angle, color: 0x69784f });
    if (i % 4 === 0) {
      for (let shard = 0; shard < 3; shard += 1) {
        const length = 0.75 + random() * 1.75;
        const spread = (shard - 1) * (0.55 + random() * 0.43);
        crystalSeams.push({
          x: x + Math.sin(angle) * spread, y: y + size * 0.99 + length * 0.45,
          z: z - Math.cos(angle) * spread, sx: length * 0.24, sy: length, sz: length * 0.21,
          angle: random() * tau,
        });
      }
    }
  }
  instances(root, new THREE.IcosahedronGeometry(1, 0), stone(0xffffff), rockNeedles, true);
  instances(root, new THREE.DodecahedronGeometry(1, 0), stone(0xffffff), grassTops, true);
  instances(detail, new THREE.OctahedronGeometry(1, 0), emissive(0xa9d86c, 0.66), crystalSeams);
}

type HeightAt = (x: number, z: number) => number;
function makeRoutes(root: THREE.Group, surfaces: WorldSurfaces, stage: StageId, heightAt: HeightAt) {
  const { paths, pads } = STAGES[stage];
  const seenSegments = new Set<string>();
  const random = randomSequence(61497);
  const braziers: Instance[] = [];
  const flames: Instance[] = [];
  const waystones: Instance[] = [];
  const routeLamps: Instance[] = [];
  const positions: number[] = [];
  const colors: number[] = [];
  const pavers = stage === 'multiring' ? [0x73969d, 0x849fa6, 0x6b8993] : [0x9c9174, 0x8f836c, 0xa49c7d, 0x8c876f, 0xb1a78a];
  const tint = new THREE.Color();

  const addTile = (start: THREE.Vector2, end: THREE.Vector2, startNormal: THREE.Vector2,
    endNormal: THREE.Vector2, left: number, right: number, color: number, lift: number) => {
    const corners = [
      start.clone().addScaledVector(startNormal, left), start.clone().addScaledVector(startNormal, right),
      end.clone().addScaledVector(endNormal, left), end.clone().addScaledVector(endNormal, right),
    ];
    tint.set(color);
    for (const index of [0, 2, 1, 1, 2, 3]) {
      const point = corners[index];
      positions.push(point.x, heightAt(point.x, point.y) + lift, point.y);
      colors.push(tint.r, tint.g, tint.b);
    }
  };

  for (const path of paths) {
    const points = path.map((point) => new THREE.Vector2(point.x, point.z));
    const segmentNormals = points.slice(1).map((point, index) => {
      const normal = point.clone().sub(points[index]).normalize();
      return new THREE.Vector2(-normal.y, normal.x);
    });
    const normals = points.map((_, index) => {
      const back = segmentNormals[Math.max(0, index - 1)];
      const front = segmentNormals[Math.min(segmentNormals.length - 1, index)];
      const miter = back.clone().add(front).normalize();
      return miter.multiplyScalar(Math.min(1.42, 1 / Math.max(0.65, miter.dot(front))));
    });
    for (let segment = 0; segment < points.length - 1; segment += 1) {
      const a = points[segment];
      const b = points[segment + 1];
      if (stage === 'canyon') {
        const key = `${a.x}:${a.y}:${b.x}:${b.y}`;
        if (seenSegments.has(key)) continue;
        seenSegments.add(key);
      }
      const length = a.distanceTo(b);
      const count = Math.ceil(length / 1.09);
      for (let tile = 0; tile < count; tile += 1) {
        const t0 = tile / count;
        const t1 = (tile + 1) / count;
        const start = a.clone().lerp(b, t0);
        const end = a.clone().lerp(b, t1);
        const n0 = normals[segment].clone().lerp(normals[segment + 1], t0);
        const n1 = normals[segment].clone().lerp(normals[segment + 1], t1);
        addTile(start, end, n0, n1, -1.5, 1.5, 0x645c49, 0.12);
        const grout = 0.027;
        const insetStart = start.clone().lerp(end, grout);
        const insetEnd = end.clone().lerp(start, grout);
        const joint = -0.42 + random() * 0.84;
        addTile(insetStart, insetEnd, n0, n1, -1.29, joint - grout, pavers[Math.floor(random() * pavers.length)], 0.17);
        addTile(insetStart, insetEnd, n0, n1, joint + grout, 1.29, pavers[Math.floor(random() * pavers.length)], 0.17);
        if (t0 > 0.05 && t0 < 0.9 && tile % 3 === 1 && start.length() > 6.7) {
          for (const side of [-1, 1]) {
            const x = start.x + n0.x * 1.48 * side;
            const z = start.y + n0.y * 1.48 * side;
            const y = heightAt(x, z);
            waystones.push({ x, y: y + 0.24, z, sx: 0.20, sy: 0.35, sz: 0.45, angle: Math.atan2(n0.x, n0.y) });
            routeLamps.push({ x, y: y + 0.428, z, sx: 0.14, sy: 0.06, sz: 0.32, angle: Math.atan2(n0.x, n0.y) });
          }
        }
      }
      if (stage === 'multiring' || a.length() < 8.8 || segment === 0) continue;
      const anchor = a.clone().lerp(b, 0.46);
      const normal = segmentNormals[segment];
      for (const side of segment % 2 ? [-1, 1] : [-1]) {
        const x = anchor.x + normal.x * 1.78 * side;
        const z = anchor.y + normal.y * 1.78 * side;
        if (pads.some((pad) => Math.hypot(pad.x - x, pad.z - z) < 1.95)) continue;
        const y = heightAt(x, z);
        braziers.push({ x, y: y + 0.43, z, sx: 0.24, sy: 0.88, sz: 0.24, angle: random() * tau });
        flames.push({ x, y: y + 1.01, z, sx: 0.16, sy: 0.25, sz: 0.16, angle: random() * tau });
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  mapPlanarUv(geometry, .58);
  const pavement = mesh(root, geometry, new THREE.MeshStandardMaterial({
    ...surfaces.slate, color: 0xffffff, vertexColors: true, roughness: 0.92, side: THREE.DoubleSide,
    normalScale: new THREE.Vector2(.37, .37),
  }), 0, 0, 0);
  pavement.name = 'Waypoints · paved approach lanes';
  pavement.receiveShadow = true;
  instances(root, new THREE.BoxGeometry(), stone(0x8a866e), waystones);
  instances(root, new THREE.BoxGeometry(), emissive(0xea8b47, 0.72), routeLamps);
  if (braziers.length) instances(root, new THREE.CylinderGeometry(1.0, 0.6, 1, 6), stone(0x5c4940, 0.4, 0.38), braziers);
  if (flames.length) instances(root, new THREE.OctahedronGeometry(1), emissive(0xffb260, 1.55), flames);
  return pavement.material as THREE.MeshStandardMaterial;
}

function makePads(root: THREE.Group, stage: StageId, heightAt: HeightAt) {
  const pads = new Map<string, THREE.Group>();
  const base = new THREE.CylinderGeometry(1.54, 1.72, 0.39, 8, 1, false, Math.PI / 8);
  const platform = stone(0x565e58, 0.74, 0.3);
  const brackets: Instance[] = [];
  const torqued: Instance[] = [];
  const centerTicks: Instance[] = [];
  for (const pad of STAGES[stage].pads) {
    const group = new THREE.Group();
    const y = heightAt(pad.x, pad.z);
    group.position.set(pad.x, y, pad.z);
    group.name = `Build pad ${pad.id}`;
    group.userData.padId = pad.id;
    const disk = mesh(group, base, platform, 0, 0.135, 0);
    disk.receiveShadow = true;
    disk.userData.padId = pad.id;
    root.add(group);
    pads.set(pad.id, group);
    brackets.push({ x: pad.x, y: y + 0.335, z: pad.z, sx: 1.28, sy: 0.075, sz: 1.28, angle: Math.PI / 8 });
    for (let i = 0; i < 4; i += 1) {
      const angle = Math.PI * (i + 0.5) / 2;
      torqued.push({
        x: pad.x + Math.cos(angle) * 1.17, y: y + 0.389, z: pad.z + Math.sin(angle) * 1.17,
        sx: 0.34, sy: 0.10, sz: 0.16, angle: -angle + Math.PI / 2,
      });
    }
    centerTicks.push(
      { x: pad.x, y: y + 0.39, z: pad.z, sx: 0.66, sy: 0.067, sz: 0.09, angle: 0 },
      { x: pad.x, y: y + 0.39, z: pad.z, sx: 0.66, sy: 0.067, sz: 0.09, angle: Math.PI / 2 },
    );
  }
  instances(root, new THREE.CylinderGeometry(1, 1, 1, 8), stone(0x273c38, 0.73, 0.30), brackets);
  instances(root, new THREE.BoxGeometry(), emissive(0x92ae68, 0.35), torqued);
  instances(root, new THREE.BoxGeometry(), emissive(0xc1d995, 0.75), centerTicks);
  return pads;
}

function makeCore(root: THREE.Group, texture: THREE.Texture, surfaces: WorldSurfaces, heightAt: HeightAt) {
  const core = new THREE.Group();
  core.name = 'Aether Bastion';
  core.position.y = heightAt(0, 0);
  core.scale.y = 1.53;
  root.add(core);
  const shadowSlate = stone(0x3a4947, 0.9, 0.19);
  const paleSlate = stone(0xa6a795, 0.84, 0.15);
  const ashSlate = stone(0x637169, 0.83, 0.19);
  const bronze = stone(0x9f8259, 0.52, 0.50);
  const iron = stone(0x2a3837, 0.52, 0.38);
  const lime = emissive(0xa4d946, 0.76);
  const towerInk = emissive(0x92bf64, 0.62);
  const runeGold = emissive(0xf9b657, 0.82);
  for (const material of [shadowSlate, paleSlate, ashSlate]) {
    Object.assign(material, surfaces.slate);
    material.normalScale.set(.5, .5);
  }
  const cube = new THREE.BoxGeometry();
  const platform = (r1: number, r2: number, height: number, y: number, mat: THREE.Material) =>
    mesh(core, new THREE.CylinderGeometry(r1, r2, height, 8, 1, false, Math.PI / 8), mat, 0, y, 0, true);

  platform(6.40, 6.61, 0.72, 0.2, shadowSlate);
  platform(6.30, 6.41, 0.12, 0.60, bronze);
  platform(5.71, 6.27, 0.44, 0.85, ashSlate);
  platform(5.28, 5.62, 0.35, 1.22, paleSlate);
  platform(4.52, 5.32, 0.67, 1.55, shadowSlate);
  platform(4.13, 4.52, 0.13, 1.95, bronze);
  platform(2.68, 4.11, 0.87, 2.42, paleSlate);
  platform(2.53, 2.72, 0.20, 2.94, iron);
  platform(1.64, 1.93, 0.66, 3.28, ashSlate);
  platform(1.71, 1.65, 0.105, 3.68, bronze);

  const buttresses: Instance[] = [];
  const ledges: Instance[] = [];
  const inserts: Instance[] = [];
  const trim: Instance[] = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = i * tau / 8 + Math.PI / 8;
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const tangent = -angle + Math.PI / 2;
    buttresses.push({ x: 5.08 * ux, y: 1.17, z: 5.08 * uz, sx: 0.73, sy: 0.87, sz: 1.08, angle: tangent });
    ledges.push({ x: 5.16 * ux, y: 1.65, z: 5.16 * uz, sx: 0.83, sy: 0.18, sz: 1.23, angle: tangent });
    inserts.push({ x: 5.71 * ux, y: 1.38, z: 5.71 * uz, sx: 0.35, sy: 0.16, sz: 0.10, angle: tangent });
    trim.push({ x: 2.55 * ux, y: 2.90, z: 2.55 * uz, sx: 0.26, sy: 0.16, sz: 0.2, angle: tangent });
  }
  instances(core, cube, ashSlate, buttresses, true);
  instances(core, cube, paleSlate, ledges, true);
  instances(core, cube, towerInk, inserts);
  instances(core, cube, lime, trim);

  const walls: Instance[] = [];
  const battlements: Instance[] = [];
  const relief: Instance[] = [];
  const windows: Instance[] = [];
  for (const angle of [0.31, 1.49, 2.30, 3.01, 4.12, 4.79, 5.36]) {
    const tangent = -angle + Math.PI / 2;
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    walls.push({ x: 3.82 * ux, y: 2.25, z: 3.82 * uz, sx: 2.18, sy: 1.55, sz: 0.56, angle: tangent });
    relief.push({ x: 4.16 * ux, y: 2.39, z: 4.16 * uz, sx: 0.63, sy: 1.08, sz: 0.16, angle: tangent });
    windows.push({ x: 4.25 * ux, y: 2.51, z: 4.25 * uz, sx: 0.16, sy: 0.69, sz: 0.035, angle: tangent });
    battlements.push({ x: 3.84 * ux, y: 3.02, z: 3.84 * uz, sx: 2.28, sy: 0.14, sz: 0.73, angle: tangent });
    for (let dentil = -1; dentil <= 1; dentil += 1) {
      battlements.push({
        x: 3.82 * ux - 0.76 * dentil * uz, y: 3.18, z: 3.82 * uz + 0.76 * dentil * ux,
        sx: 0.37, sy: 0.36, sz: 0.52, angle: tangent,
      });
    }
  }
  instances(core, cube, ashSlate, walls, true);
  instances(core, cube, paleSlate, battlements, true);
  instances(core, cube, iron, relief, true);
  instances(core, cube, runeGold, windows);

  const cornerGeometry = new THREE.CylinderGeometry(0.69, 1.08, 2.8, 5);
  const neck = new THREE.CylinderGeometry(0.56, 0.82, 0.38, 5);
  const armor = new THREE.CylinderGeometry(0.77, 0.72, 0.15, 5);
  const spire = new THREE.ConeGeometry(0.57, 1.35, 5);
  const slender = new THREE.BoxGeometry(0.12, 0.82, 0.12);
  const towerLocations = [0.24, 1.69, 3.17, 4.64];
  for (const angle of towerLocations) {
    const tower = new THREE.Group();
    tower.position.set(3.93 * Math.cos(angle), 0, 3.93 * Math.sin(angle));
    tower.rotation.y = -angle;
    core.add(tower);
    mesh(tower, cornerGeometry, paleSlate, 0, 2.21, 0, true);
    mesh(tower, neck, ashSlate, 0, 3.73, 0, true);
    mesh(tower, armor, bronze, 0, 3.77, 0, true);
    mesh(tower, armor, iron, 0, 3.45, 0, true);
    mesh(tower, spire, iron, 0, 4.49, 0, true);
    mesh(tower, slender, towerInk, 0.80, 2.72, 0);
    mesh(tower, new THREE.OctahedronGeometry(0.145), lime, 0, 5.17, 0);
  }

  const crystalPivot = new THREE.Group();
  crystalPivot.position.y = 6.72;
  core.add(crystalPivot);
  const crystal = mesh(crystalPivot, new THREE.OctahedronGeometry(1.35), lime, 0, 0, 0);
  crystal.scale.set(0.92, 1.91, 0.86);
  const rib = mesh(crystalPivot, new THREE.TorusGeometry(1.33, 0.035, 5, 6), towerInk, 0, -0.70, 0);
  rib.rotation.x = Math.PI / 2;
  const crystalHalo = glow(crystalPivot, texture, 0xcdff82, 10, 0, 0.86);

  const beamGeometry = new THREE.CylinderGeometry(0.085, 0.38, 3.85, 7, 1, true);
  const beamMaterial = new THREE.MeshBasicMaterial({
    color: 0xadf97f, transparent: true, opacity: 0.16, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const beam = mesh(core, beamGeometry, beamMaterial, 0, 5.33, 0);
  const fragments = new THREE.Group();
  fragments.position.y = 6.85;
  core.add(fragments);
  const fragmentGeometry = new THREE.OctahedronGeometry(0.22);
  for (let i = 0; i < 6; i += 1) {
    const angle = i * tau / 6;
    const fragment = mesh(fragments, fragmentGeometry, i % 2 === 0 ? lime : towerInk,
      Math.cos(angle) * (2.06 + 0.18 * i), (i % 3) * 0.62 - 0.6, Math.sin(angle) * (2.06 + 0.18 * i));
    fragment.scale.y = 1.73;
    fragment.rotation.z = 0.36;
  }
  const innerHalo = glow(core, texture, 0xc3ff91, 6, 3.81, 0.60);
  const signal = new THREE.PointLight(0xc3ee86, 34, 17, 1.42);
  signal.position.y = 6.5;
  core.add(signal);

  const healthy = new THREE.Color(0xb5e65b);
  const critical = new THREE.Color(0xff6549);
  const color = new THREE.Color();

  return {
    core,
    animate(time: number, healthRatio: number) {
      const alert = THREE.MathUtils.clamp((0.52 - healthRatio) * 2.45, 0, 1);
      color.copy(healthy).lerp(critical, alert);
      lime.color.copy(color);
      lime.emissive.copy(color);
      lime.emissiveIntensity = 0.69 + Math.cos(time * (2.1 + alert * 6.3)) * 0.15;
      crystalPivot.rotation.y = time * 0.31;
      crystalPivot.position.y = 6.73 + Math.sin(time * 1.73) * 0.22;
      fragments.rotation.y = -time * 0.21;
      signal.color.copy(color);
      signal.intensity = 29 + Math.sin(time * 2.9) * 5.5;
      crystalHalo.material.color.copy(color);
      crystalHalo.material.opacity = 0.71 + Math.sin(time * 2.2) * 0.13;
      innerHalo.material.color.copy(color);
      beamMaterial.color.copy(color);
      beam.scale.x = beam.scale.z = 1 + Math.sin(time * 3.4) * 0.18;
    },
  };
}

function makePortals(root: THREE.Group, texture: THREE.Texture, stage: StageId, heightAt: HeightAt) {
  const archMaterial = stone(0x594b45, 0.77, 0.35);
  const brass = stone(0x8c6852, 0.53, 0.52);
  const heat = emissive(0xff7440, 1.47);
  const pillar = new THREE.BoxGeometry(0.68, 2.25, 0.89);
  const pedestal = new THREE.CylinderGeometry(0.85, 1.02, 0.32, 6);
  const lantern = new THREE.OctahedronGeometry(0.36);
  const uprightArch = new THREE.TorusGeometry(2.24, 0.28, 5, 14, Math.PI);
  const trimArch = new THREE.TorusGeometry(2.25, 0.055, 4, 14, Math.PI);
  const base = new THREE.CylinderGeometry(2.48, 2.68, 0.32, 8);
  const shear = new THREE.CircleGeometry(1.98, 32);
  const energy = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec2 point;
      void main() {
        point = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec2 point;
      void main() {
        float radius = length(point);
        float angle = atan(point.y, point.x);
        float ripple = sin(radius * 39. - time * 4. + sin(angle * 6. + time) * 1.8) * .5 + .5;
        float glow = (1. - smoothstep(.3, 1., radius)) * .28 + exp(-pow((radius - .87)*11., 2.)) * .50;
        float lower = smoothstep(-.93, -.42, point.y);
        gl_FragColor = vec4(1., .19 + .17 * ripple, .035, glow * (.67 + ripple*.33) * lower);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  for (const [index, path] of STAGES[stage].paths.entries()) {
    const entrance = path[0];
    const next = path[1];
    const portal = new THREE.Group();
    portal.name = `Inbound breach ${index + 1}`;
    portal.position.set(entrance.x, heightAt(entrance.x, entrance.z), entrance.z);
    portal.rotation.y = Math.atan2(next.x - entrance.x, next.z - entrance.z);
    root.add(portal);
    mesh(portal, base, archMaterial, 0, 0.12, 0, true);
    mesh(portal, uprightArch, archMaterial, 0, 2.01, 0, true);
    mesh(portal, trimArch, heat, 0, 2.01, 0.269);
    const window = mesh(portal, shear, energy, 0, 2.2, 0);
    window.scale.y = 1.05;
    for (const side of [-1, 1]) {
      mesh(portal, pillar, archMaterial, 2.24 * side, 1.18, 0, true);
      mesh(portal, pedestal, brass, 2.24 * side, 0.23, 0, true);
      mesh(portal, lantern, heat, 2.24 * side, 2.13, 0.49);
    }
    const haze = glow(portal, texture, 0xff7144, 7.8, 2.1, 0.51);
    haze.position.z = 0.5;
  }
  return (time: number) => { energy.uniforms.time.value = time; };
}

function makeRitualCircles(root: THREE.Group, stage: StageId, heightAt: HeightAt) {
  const body = new THREE.PlaneGeometry(2, 2);
  body.rotateX(-Math.PI / 2);
  const sigil = (color: number, amplitude: number) => new THREE.ShaderMaterial({
    uniforms: {
      tone: { value: new THREE.Color(color) },
      time: { value: 0 },
      amplitude: { value: amplitude },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: `
      varying vec2 circle;
      void main() {
        circle = uv * 2. - 1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 tone;
      uniform float time;
      uniform float amplitude;
      varying vec2 circle;
      float line(float d, float width) { return 1. - smoothstep(width, width * 1.5, abs(d)); }
      void main() {
        float radius = length(circle);
        float angle = atan(circle.y, circle.x);
        float dial = angle * 3.8197 - time * .16;
        float mark = abs(fract(dial + .5) - .5);
        float major = abs(fract(dial * .25 + .5) - .5);
        float ring = line(radius - .92, .008) + line(radius - .75, .008) * .76;
        float script = line(mark - .16 - sin(radius * 42.) * .12, .037)
          * smoothstep(.765, .800, radius) * (1. - smoothstep(.866, .895, radius));
        float needles = line(major, .026) * smoothstep(.65, .72, radius) * (1. - smoothstep(.91, .98, radius));
        float pulse = .79 + .21 * sin(angle * 4. - time * 3.);
        float alpha = clamp(ring + script * .83 + needles, 0., 1.) * pulse * amplitude;
        gl_FragColor = vec4(tone * (1.15 + .90 * pulse), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const aether = sigil(0xb3ef60, .65);
  const coreRing = mesh(root, body, aether, 0, heightAt(0, 0) + 1.70, 0);
  coreRing.name = 'Aether Bastion seal';
  coreRing.scale.set(6.43, 1, 6.43);
  const ember = sigil(0xff7434, .64);
  for (const [entry, target] of STAGES[stage].paths) {
    const x = THREE.MathUtils.lerp(entry.x, target.x, .31);
    const z = THREE.MathUtils.lerp(entry.z, target.z, .31);
    const circle = mesh(root, body, ember, x, heightAt(x, z) + .35, z);
    circle.name = 'Breach seal';
    circle.scale.set(1.18, 1, 1.18);
  }
  return (time: number, pressure: number) => {
    aether.uniforms.time.value = time;
    aether.uniforms.amplitude.value = .66 + pressure * .28;
    ember.uniforms.time.value = time * .76;
    ember.uniforms.amplitude.value = .58 + pressure * .41;
  };
}

function makeFractures(root: THREE.Group) {
  const energy = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec2 point;
      void main() {
        point = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec2 point;
      void main() {
        float phase = point.y * 38. + time * 1.8;
        float a = .14 + .61 * pow(max(0., cos(point.x * 28. + sin(phase * .2) * .75)), 9.);
        a *= (.70 + .30 * sin(phase + point.x * 13.)) * sin(point.x * 3.14159);
        a *= smoothstep(0., .38, point.y);
        gl_FragColor = vec4(.25, .87, .68, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const stoneBowl = new THREE.DodecahedronGeometry(1, 0);
  const shelfRock = stone(0x445447);
  for (const [angle, width, height] of [[2.66, 1.05, 12], [5.02, 1.4, 11.4]]) {
    const axis = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const radius = rimRadius(angle);
    const x = axis.x * radius;
    const z = axis.z * radius;
    const y = groundHeight(x, z);
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const segments = 10;
    for (let segment = 0; segment <= segments; segment += 1) {
      const t = segment / segments;
      const r = radius + 0.7 + 2.2 * Math.sin(t * 1.8) - t * t * 1.2;
      const yy = y + 0.18 - height * t;
      const spread = width * (0.64 + 0.36 * Math.sin(t * 1.9));
      positions.push(axis.x * r - axis.z * spread, yy, axis.z * r + axis.x * spread);
      positions.push(axis.x * r + axis.z * spread, yy, axis.z * r - axis.x * spread);
      uvs.push(0, 1 - t, 1, 1 - t);
      if (segment) {
        const a = 2 * (segment - 1);
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const stream = mesh(root, geometry, energy, 0, 0, 0);
    stream.name = 'Aether seeping through the cliff';
    const shelf = mesh(root, stoneBowl, shelfRock, x, y - 0.52, z);
    shelf.scale.set(width * 1.02, 0.61, width * 0.68);
    shelf.rotation.y = -angle + Math.PI * 0.5;
  }
  return (time: number) => { energy.uniforms.time.value = time; };
}

function makeDistantIslands(detail: THREE.Group) {
  const rock = new THREE.ConeGeometry(1, 1, 8);
  const top = new THREE.CylinderGeometry(0.98, 1.0, 0.18, 8);
  const canopy = new THREE.ConeGeometry(1, 1, 5);
  const pools = [
    [-64, -8, -85, 9], [-24, -19, -99, 6], [-91, -20, -28, 10],
    [8, -21, -102, 12], [73, -31, -71, 6], [84, -18, -51, 8],
    [-100, -14, 21, 10], [-80, -7, 56, 5], [87, -20, 36, 7], [14, -20, 103, 9],
  ];
  const random = randomSequence(17717);
  const rocks: Instance[] = [];
  const tops: Instance[] = [];
  const pines: Instance[] = [];
  for (const [x, y, z, size] of pools) {
    const angle = random() * tau;
    const height = size * (1.45 + random() * 0.45);
    rocks.push({ x, y: y - height * 0.49, z, sx: size, sy: height, sz: size * 0.76, angle });
    tops.push({ x, y, z, sx: size, sy: size, sz: size * 0.76, angle });
    for (let tree = 0; tree < 8; tree += 1) {
      const theta = random() * tau;
      const radial = Math.sqrt(random()) * size * 0.72;
      const treeHeight = 1.4 + random() ** 2 * 3.7;
      pines.push({
        x: x + Math.cos(theta) * radial, y: y + size * 0.08 + treeHeight * 0.5, z: z + Math.sin(theta) * radial * 0.75,
        sx: treeHeight * 0.33, sy: treeHeight, sz: treeHeight * 0.33, angle: theta,
      });
    }
  }
  rock.rotateZ(Math.PI);
  instances(detail, rock, stone(0x4b5954), rocks);
  instances(detail, top, stone(0x53654e), tops);
  instances(detail, canopy, stone(0x314d42), pines);
}

function makeMist(detail: THREE.Group) {
  const size = 64;
  const random = randomSequence(454198);
  const cloud = new Uint8Array(size * size);
  const coarseGrain = Array.from({ length: 64 }, () => random());
  const fineGrain = Array.from({ length: 256 }, () => random());
  const roll = (grain: number[], width: number, x: number, z: number) => {
    const px = x * width / size;
    const pz = z * width / size;
    const ix = Math.floor(px);
    const iz = Math.floor(pz);
    const tx = px - ix;
    const tz = pz - iz;
    const sx = tx * tx * (3 - 2 * tx);
    const sz = tz * tz * (3 - 2 * tz);
    const at = (column: number, row: number) => grain[(row % width) * width + (column % width)];
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(at(ix, iz), at(ix + 1, iz), sx),
      THREE.MathUtils.lerp(at(ix, iz + 1), at(ix + 1, iz + 1), sx),
      sz,
    );
  };
  for (let z = 0; z < size; z += 1) {
    for (let x = 0; x < size; x += 1) cloud[z * size + x] = (roll(coarseGrain, 8, x, z) * 0.79 + roll(fineGrain, 16, x, z) * 0.21) * 255;
  }
  const texture = new THREE.DataTexture(cloud, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { billow: { value: texture }, time: { value: 0 } },
    vertexShader: `
      varying vec2 point;
      void main() {
        point = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D billow;
      uniform float time;
      varying vec2 point;
      void main() {
        vec2 drift = vec2(time * .0012, time * .00185);
        vec2 stretch = point * vec2(.0057, .0085);
        float cloud = texture2D(billow, stretch + drift).r;
        cloud = cloud * .72 + texture2D(billow, stretch * 1.85 - drift).r * .28;
        float alpha = smoothstep(.29, .72, cloud) * .68 * (1. - smoothstep(116., 155., length(point)));
        vec3 color = mix(vec3(.029, .075, .090), vec3(.16, .26, .28), cloud);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const ocean = mesh(detail, new THREE.PlaneGeometry(450, 450), material, 0, -31, 0);
  ocean.name = 'Moving cloud bank under the cliffs';
  ocean.rotation.x = -Math.PI / 2;
  ocean.renderOrder = -2;
  return {
    animate(time: number) { material.uniforms.time.value = time; },
    dispose() { texture.dispose(); },
  };
}

function makeWind(detail: THREE.Group) {
  const pointCount = 90;
  const points = new Float32Array(pointCount * 3);
  const random = randomSequence(598809);
  for (let i = 0; i < pointCount; i += 1) {
    const angle = random() * tau;
    const radius = 8 + Math.sqrt(random()) * 54;
    points[3 * i] = radius * Math.cos(angle);
    points[3 * i + 1] = 1.4 + random() * 8;
    points[3 * i + 2] = radius * Math.sin(angle);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      uniform float time;
      varying float alpha;
      void main() {
        float seed = position.x * .415 + position.y * 1.94 + position.z * .62;
        vec3 point = position + vec3(sin(time * .17 + seed) * 2.4, sin(time * .36 + seed) * 1.5, cos(seed + time * .24));
        vec4 view = modelViewMatrix * vec4(point, 1.);
        alpha = (.19 + .51 * pow(.5 + sin(time * 1.15 + seed) * .5, 2.)) * (1. - smoothstep(72., 175., -view.z));
        gl_Position = projectionMatrix * view;
        gl_PointSize = max(1.1, 220. / -view.z);
      }`,
    fragmentShader: `
      varying float alpha;
      void main() {
        float distance = length(gl_PointCoord - .5);
        gl_FragColor = vec4(.87, .91, .48, alpha * (1. - smoothstep(.05, .50, distance)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  detail.add(new THREE.Points(geometry, material));
  return (time: number) => { material.uniforms.time.value = time; };
}

type WorldAtmosphere = { wave: number; boss: boolean };

export function createWorld(scene: THREE.Scene, stage: StageId = 'bastion') {
  const heightAt = stage === 'bastion' ? groundHeight : STAGE_HEIGHT[stage];
  const fogTone = { bastion: 0x41595f, canyon: 0x926e62, multiring: 0x314965 }[stage];
  const sunTone = { bastion: 0xffe4ab, canyon: 0xffc49b, multiring: 0xbadfff }[stage];
  const root = new THREE.Group();
  root.name = `Aetherwild · ${stage}`;
  const detail = new THREE.Group();
  detail.name = 'Optional environmental detail';
  const highDetail = new THREE.Group();
  highDetail.name = 'High-quality atmospheric particles and undergrowth';
  scene.add(root);
  root.add(detail, highDetail);
  const fog = new THREE.FogExp2(fogTone, 0.0045);
  scene.fog = fog;
  const sky = makeSky(root, stage);

  const ambient = new THREE.HemisphereLight(0xe7edcd, 0x60756b, 2.0);
  const sun = new THREE.DirectionalLight(sunTone, 2.75);
  if (stage === 'canyon') sun.position.set(-51, 40, -21);
  else if (stage === 'multiring') sun.position.set(26, 60, -40);
  else sun.position.set(-32, 62, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 145;
  sun.shadow.camera.left = sun.shadow.camera.bottom = -58;
  sun.shadow.camera.right = sun.shadow.camera.top = 58;
  sun.shadow.normalBias = 0.07;
  sun.shadow.bias = -0.00024;
  sun.shadow.radius = 2;
  const lightRim = new THREE.DirectionalLight(0x9fc7bc, 0.58);
  lightRim.position.set(45, 25, -61);
  root.add(ambient, sun, lightRim, sun.target);

  const surfaces = createWorldSurfaces();
  const { ground, cliffs } = stage === 'bastion' ? makeTerrain(surfaces) : makeStageTerrain(stage, surfaces);
  root.add(ground, cliffs);
  if (stage === 'bastion') makeFlora(root, highDetail);
  else decorateStage(stage, root, detail);
  const routeMaterial = makeRoutes(root, surfaces, stage, heightAt);
  const pads = makePads(root, stage, heightAt);
  const glowTexture = createGlowTexture();
  const keep = makeCore(root, glowTexture, surfaces, heightAt);
  const animatePortals = makePortals(root, glowTexture, stage, heightAt);
  const animateChannels = stage === 'bastion' ? makeChannels(root, glowTexture) : null;
  const animateCircles = makeRitualCircles(root, stage, heightAt);
  const animateFractures = stage === 'bastion' ? makeFractures(root) : null;
  if (stage === 'bastion') makeDistantIslands(detail);
  const mist = makeMist(detail);
  const animateWind = makeWind(highDetail);
  const fogNear = new THREE.Color(fogTone);
  const fogDanger = new THREE.Color(0x544859);
  const sunNeutral = new THREE.Color(sunTone);
  const sunDanger = new THREE.Color(0xffc98d);
  let pressure = 0;
  let previousTime = 0;

  return {
    ground, pads, heightAt, core: keep.core,
    animate(time: number, healthRatio: number, atmosphere?: WorldAtmosphere) {
      const delta = THREE.MathUtils.clamp(time - previousTime, 0, .2);
      previousTime = time;
      const wavePressure = THREE.MathUtils.clamp(((atmosphere?.wave ?? 1) - 1) / 5, 0, .78);
      const danger = atmosphere?.boss ? 1 : wavePressure;
      pressure = THREE.MathUtils.damp(pressure, danger, .64, delta);
      fog.color.copy(fogNear).lerp(fogDanger, pressure * .86);
      fog.density = .0045 + pressure * .0037;
      sun.color.copy(sunNeutral).lerp(sunDanger, pressure * .49);
      ambient.intensity = 2 - pressure * .37;
      sky.animate(time, pressure);
      keep.animate(time, healthRatio);
      animatePortals(time);
      animateChannels?.(time);
      animateCircles(time, pressure);
      animateFractures?.(time);
      mist.animate(time);
      animateWind(time);
    },
    setQuality(quality: boolean | 'low' | 'medium' | 'high') {
      const low = quality === true || quality === 'low';
      const high = quality === false || quality === 'high';
      sun.castShadow = !low;
      detail.visible = !low;
      highDetail.visible = high;
      sky.setQuality(!low);
      const size = high ? 1024 : 640;
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
        sun.shadow.mapSize.setScalar(size);
      }
      for (const [material, textures] of [
        [ground.material, surfaces.earth], [cliffs.material, surfaces.basalt], [routeMaterial, surfaces.slate],
      ] as const) {
        const normal = low ? null : textures.normalMap;
        const roughness = low ? null : textures.roughnessMap;
        if (material.normalMap === normal && material.roughnessMap === roughness) continue;
        material.normalMap = normal;
        material.roughnessMap = roughness;
        material.needsUpdate = true;
      }
    },
    dispose() {
      scene.remove(root);
      if (scene.fog === fog) scene.fog = null;
      sun.shadow.dispose();
      glowTexture.dispose();
      mist.dispose();
      surfaces.dispose();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      root.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) geometries.add(object.geometry);
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
          const list = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of list) materials.add(material);
        }
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
