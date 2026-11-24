import * as THREE from 'three';
import { CHANNELS } from './terrain';

type Channel = typeof CHANNELS[number];

function channelGeometry(channel: Channel) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rows = 7;
  const points = channel.points.map((point) => new THREE.Vector3(point.x, point.y, point.z));
  const normals = points.slice(1).map((point, index) => {
    const dx = point.x - points[index].x;
    const dz = point.z - points[index].z;
    return new THREE.Vector3(-dz, 0, dx).normalize();
  });
  const tangents = points.map((_, index) => {
    const before = normals[Math.max(0, index - 1)];
    const after = normals[Math.min(normals.length - 1, index)];
    const miter = before.clone().add(after).normalize();
    return miter.multiplyScalar(Math.min(1.22, 1 / Math.max(0.73, miter.dot(after))));
  });
  const center = new THREE.Vector3();
  let column = 0;
  let length = 0;
  const section = (normal: THREE.Vector3, width: number, distance: number, shift: number) => {
    for (let row = 0; row <= rows; row += 1) {
      const fraction = row / rows;
      const lateral = (fraction - .5) * 2;
      positions.push(center.x + normal.x * lateral * width, center.y + shift * Math.sin(fraction * Math.PI),
        center.z + normal.z * lateral * width);
      uvs.push(fraction, distance / 3.8);
      if (column > 0 && row > 0) {
        const current = column * (rows + 1) + row;
        const previous = current - (rows + 1);
        indices.push(previous, current - 1, previous - 1, previous, current, current - 1);
      }
    }
    column += 1;
  };
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const span = a.distanceTo(b);
    const subdivisions = Math.ceil(span * 2);
    for (let j = i === 1 ? 0 : 1; j <= subdivisions; j += 1) {
      const step = j / subdivisions;
      const distance = length + span * step;
      center.copy(a).lerp(b, step);
      const normal = tangents[i - 1].clone().lerp(tangents[i], step);
      const taper = Math.min(1, .44 + distance * .34);
      const width = channel.width * taper * (.90 + Math.sin(distance * .93) * .095 + Math.sin(distance * 2.1) * .04);
      section(normal, width, distance, 0.035);
    }
    length += span;
  }
  const edge = points[points.length - 1];
  const outward = new THREE.Vector3(Math.cos(channel.angle), 0, Math.sin(channel.angle));
  const cliffNormal = new THREE.Vector3(-outward.z, 0, outward.x);
  for (let j = 1; j <= 28; j += 1) {
    const t = j / 28;
    // The liquid leaves the bank horizontally and then accelerates into the fall.
    center.copy(edge).addScaledVector(outward, 4.6 * Math.sin(t * 1.12) - 1.2 * t * t);
    center.y -= channel.fall * (t * .49 + t * t * .51);
    const normal = tangents[tangents.length - 1].clone().lerp(cliffNormal, Math.min(1, t * 6));
    section(normal, channel.width * (.94 - t * .19 + Math.sin(t * 18) * .07), length + t * channel.fall, .34 * t);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

const fluidVertex = `
  varying vec2 riverUv;
  varying float elevation;
  #include <fog_pars_vertex>
  void main() {
    riverUv = uv;
    elevation = position.y;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fluidNoise = `
  float hash21(vec2 v) {
    return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 v) {
    vec2 a = floor(v);
    vec2 f = fract(v);
    vec2 q = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(a), hash21(a + vec2(1, 0)), q.x),
      mix(hash21(a + vec2(0, 1)), hash21(a + 1.0), q.x), q.y);
  }
`;

const waterFragment = `
  uniform float time;
  varying vec2 riverUv;
  varying float elevation;
  #include <fog_pars_fragment>
  ${fluidNoise}

  void main() {
    float edge = abs(riverUv.x * 2.0 - 1.0);
    vec2 flow = riverUv * vec2(8.5, 4.7) + vec2(0.0, -time * 2.1);
    float curl = noise(flow * vec2(.71, .66));
    float lattice = sin(flow.x * 5.2 + flow.y * 1.7 + curl * 4.5);
    float falls = 1.0 - smoothstep(-5.3, -1.8, elevation);
    float strands = pow(.5 + .5 * sin(flow.x * 7.0 + curl * 3.6), 5.0) * (.23 + .54 * curl);
    float eddies = smoothstep(.35, .89, curl) * (.55 + .45 * lattice);
    float foam = smoothstep(.57, .91, edge + curl * .14) * (.24 + eddies * .63)
      + strands * falls * .8 + eddies * .39;
    vec3 color = mix(vec3(.025, .15, .195), vec3(.07, .36, .42), .46 + lattice * .20);
    color += vec3(.39, .62, .63) * foam;
    float cut = (1.0 - smoothstep(.81, 1.0, edge)) * smoothstep(.0, .1, riverUv.y);
    float fade = smoothstep(-20.8, -11.2, elevation);
    gl_FragColor = vec4(color, cut * fade * (.87 - falls * .23 + foam * .17));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const lavaFragment = `
  uniform float time;
  varying vec2 riverUv;
  varying float elevation;
  #include <fog_pars_fragment>
  ${fluidNoise}

  void main() {
    float edge = abs(riverUv.x * 2.0 - 1.0);
    vec2 flow = riverUv * vec2(6.4, 4.5) + vec2(0.0, -time * .73);
    float churn = noise(flow * vec2(1.13, .58)) * .72 + noise(flow * 2.85) * .28;
    float seams = (1.0 - smoothstep(.04, .24, abs(churn - .63)));
    float thermal = smoothstep(.42, .89, churn + .22 * (1.0 - edge));
    float hotspot = max(thermal, seams * .64) * (1.0 - smoothstep(.62, 1.0, edge));
    vec3 crust = mix(vec3(.099, .020, .012), vec3(.38, .062, .007), seams);
    vec3 color = mix(crust, vec3(2.45, .37, .020), pow(hotspot, 1.87));
    color += vec3(.81, .41, .075) * smoothstep(.80, .98, hotspot);
    float cut = (1.0 - smoothstep(.88, 1.0, edge)) * smoothstep(.0, .13, riverUv.y);
    gl_FragColor = vec4(color, cut * smoothstep(-19.0, -14.0, elevation));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export function makeChannels(parent: THREE.Object3D, glowTexture: THREE.Texture) {
  const uniforms = CHANNELS.map((channel) => {
    const material = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 } }]),
      vertexShader: fluidVertex,
      fragmentShader: channel.kind === 'lava' ? lavaFragment : waterFragment,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(channelGeometry(channel), material);
    mesh.name = channel.kind === 'lava' ? 'Molten basalt spillway' : 'Wind-fed watercourse';
    mesh.renderOrder = -1;
    parent.add(mesh);

    const bank = channel.points.at(-1)!;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      color: channel.kind === 'lava' ? 0xfa6334 : 0xaedfff,
      map: glowTexture, transparent: true, opacity: channel.kind === 'lava' ? .34 : .25,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    sprite.position.set(bank.x, bank.y - channel.fall * .62, bank.z);
    sprite.scale.set(channel.width * 4, channel.width * 7.3, 1);
    parent.add(sprite);
    return material.uniforms;
  });
  return (time: number) => {
    for (const uniform of uniforms) uniform.time.value = time;
  };
}
