import * as THREE from 'three';

type Rock = 'earth' | 'slate' | 'basalt';

function grain(x: number, y: number, seed: number) {
  let hash = Math.imul(x + seed, 374761393) + Math.imul(y - seed, 668265263);
  hash = Math.imul(hash ^ hash >>> 13, 1274126177);
  return ((hash ^ hash >>> 16) >>> 0) / 4294967296;
}

function periodicNoise(x: number, y: number, period: number, seed: number) {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const dx = x - left;
  const dy = y - top;
  const sx = dx * dx * (3 - 2 * dx);
  const sy = dy * dy * (3 - 2 * dy);
  const sample = (column: number, row: number) => grain((column + period) % period, (row + period) % period, seed);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(sample(left, top), sample(left + 1, top), sx),
    THREE.MathUtils.lerp(sample(left, top + 1), sample(left + 1, top + 1), sx),
    sy,
  );
}

function relief(x: number, y: number, rock: Rock) {
  const broad = periodicNoise(x * 5, y * 5, 5, 95);
  const specks = periodicNoise(x * 27, y * 27, 27, 137);
  const grit = periodicNoise(x * 53, y * 53, 53, 281);
  if (rock === 'earth') return broad * .45 + specks * .30 + grit * .12;
  const slateBands = Math.sin((y + broad * .05) * Math.PI * 18) * .5 + .5;
  const schist = Math.cos((x + y + periodicNoise(x * 8, y * 8, 8, 46) * .045) * Math.PI * 34) * .5 + .5;
  if (rock === 'slate') return broad * .40 + slateBands * .070 + specks * .14 + grit * .08;
  return broad * .23 + slateBands * .15 + schist * .10 + specks * .29 + grit * .06;
}

function texture(data: Uint8Array, size: number) {
  const result = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.generateMipmaps = true;
  result.minFilter = THREE.LinearMipmapLinearFilter;
  result.magFilter = THREE.LinearFilter;
  result.needsUpdate = true;
  return result;
}

function surface(rock: Rock) {
  const size = 128;
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) height[y * size + x] = relief(x / size, y / size, rock);
  }
  const direction = new THREE.Vector3();
  const factor = rock === 'earth' ? 2.65 : rock === 'basalt' ? 3.45 : 2.8;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const scalar = at(x, y);
      const mottle = periodicNoise(x * 9 / size, y * 9 / size, 9, 318);
      const color = THREE.MathUtils.clamp(.73 + scalar * .30 + (mottle - .5) * .21, .62, 1);
      const microfacet = rock === 'earth' ? .72 + scalar * .33 : .46 + scalar * .50;
      const offset = (y * size + x) * 4;
      albedo.fill(Math.round(color * 255), offset, offset + 3);
      roughness.fill(Math.round(microfacet * 255), offset, offset + 3);
      direction.set(
        (at(x - 1, y) - at(x + 1, y)) * factor,
        (at(x, y - 1) - at(x, y + 1)) * factor,
        1,
      ).normalize();
      normal[offset] = Math.round((direction.x * .5 + .5) * 255);
      normal[offset + 1] = Math.round((direction.y * .5 + .5) * 255);
      normal[offset + 2] = Math.round((direction.z * .5 + .5) * 255);
      albedo[offset + 3] = roughness[offset + 3] = normal[offset + 3] = 255;
    }
  }
  return {
    map: texture(albedo, size),
    roughnessMap: texture(roughness, size),
    normalMap: texture(normal, size),
  };
}

export function createWorldSurfaces() {
  const earth = surface('earth');
  const slate = surface('slate');
  const basalt = surface('basalt');
  return {
    earth, slate, basalt,
    dispose() {
      for (const set of [earth, slate, basalt]) {
        set.map.dispose();
        set.roughnessMap.dispose();
        set.normalMap.dispose();
      }
    },
  };
}

export type WorldSurfaces = ReturnType<typeof createWorldSurfaces>;
