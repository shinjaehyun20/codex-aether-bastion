import * as THREE from 'three';
import { SKILLS, TOWERS } from '../game/model';
import type { GameEvent, TowerKind } from '../game/model';

type Quality = 'high' | 'medium' | 'low';

type Ring = {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial>;
  life: number;
  duration: number;
  start: number;
  end: number;
  opacity: number;
};

type Arc = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  life: number;
};

type Column = {
  mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  life: number;
  duration: number;
  width: number;
  height: number;
};

type Label = {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  life: number;
  duration: number;
};

const PALETTE = {
  lime: 0xdbff78,
  white: 0xf9ffe2,
  ice: 0xbca5ff,
  amber: 0xffb354,
  ember: 0xff633c,
  red: 0xff414e,
  cyan: 0x79f7fa,
  rail: 0xff8cc8,
};

const SHOT_COLOR: Record<TowerKind, number> = {
  vulcan: PALETTE.lime,
  frost: PALETTE.ice,
  sunburst: PALETTE.amber,
  arc: PALETTE.cyan,
  rail: PALETTE.rail,
  prism: 0xffdd9d,
  warden: 0x80f4c8,
};

const PARTICLE_CAPACITY = 640;
const PARTICLE_STRIDE = 13;
const RING_CAPACITY = 28;
const COLUMN_CAPACITY = 7;
const LABEL_CAPACITY = 32;
const ARC_CAPACITY = 20;
const ARC_SEGMENTS = 9;
const ARC_DURATION = 0.24;

const PARTICLE_VERTEX = `
  uniform float uTime;
  uniform float uViewportHeight;
  uniform float uPointLimit;
  attribute vec3 aVelocity;
  attribute vec3 aColor;
  attribute vec4 aLife;
  varying vec3 vColor;
  varying float vRemaining;
  varying float vShape;
  varying vec2 vDirection;

  void main() {
    float age = uTime - aLife.x;
    if (age >= aLife.y || age < 0.0) {
      gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
      gl_PointSize = 1.0;
      return;
    }

    vRemaining = 1.0 - age / aLife.y;
    vShape = aLife.w;
    vColor = aColor;
    float gravity = vShape < 0.5 ? 4.5 : 0.3;
    vec3 point = position + aVelocity * age - vec3(0.0, gravity * age * age, 0.0);
    vec4 viewPosition = modelViewMatrix * vec4(point, 1.0);
    vec3 viewVelocity = mat3(modelViewMatrix) * aVelocity;
    vDirection = normalize(viewVelocity.xy + vec2(0.0001, 0.0));
    float sizeCurve = vShape > 0.5 && vShape < 1.5 ? 1.0 + age * 3.8 : 0.7 + vRemaining * 0.3;
    float pixelSize = aLife.z * sizeCurve * projectionMatrix[1][1] * uViewportHeight / max(1.0, -viewPosition.z);
    gl_PointSize = clamp(pixelSize, 1.2, uPointLimit);
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const PARTICLE_FRAGMENT = `
  varying vec3 vColor;
  varying float vRemaining;
  varying float vShape;
  varying vec2 vDirection;

  void main() {
    vec2 point = (gl_PointCoord * 2.0 - 1.0) * vec2(1.0, -1.0);
    vec2 axes = vec2(dot(point, vDirection), dot(point, vec2(-vDirection.y, vDirection.x)));
    float radius = length(point);
    float core = 0.0;
    float halo = 0.0;
    if (vShape < 0.5) {
      float diamond = abs(axes.x) + abs(axes.y) * 1.8;
      core = 1.0 - smoothstep(0.12, 0.7, diamond);
      halo = 0.54 * (1.0 - smoothstep(0.18, 1.0, diamond));
    } else if (vShape < 1.5) {
      core = 1.0 - smoothstep(0.06, 0.41, radius);
      halo = 0.65 * (1.0 - smoothstep(0.15, 1.0, radius));
    } else {
      float capsule = length(vec2(axes.x, axes.y * 2.7));
      core = 1.0 - smoothstep(0.0, 0.42, capsule);
      halo = 0.64 * (1.0 - smoothstep(0.13, 1.0, capsule));
    }
    float alpha = min(1.0, (core + halo) * vRemaining * vRemaining * 1.35);
    if (alpha < 0.025) discard;
    gl_FragColor = vec4(vColor * (1.1 + core * 1.5), alpha);
    #include <colorspace_fragment>
  }
`;

const GLOW_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RING_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 point = (vUv - vec2(0.5)) * 2.0;
    float radius = length(point);
    float angle = atan(point.y, point.x);
    float head = 1.0 - smoothstep(0.012, 0.066, abs(radius - 0.934));
    float tail = smoothstep(0.77, 0.94, radius) * (1.0 - smoothstep(0.96, 1.0, radius));
    float ripple = 0.75 + sin(angle * 13.0 + radius * 24.0 - uTime * 8.0) * 0.25;
    gl_FragColor = vec4(uColor * (1.15 + head * 0.75), uOpacity * (head * 0.66 + 0.30 * tail * ripple));
    #include <colorspace_fragment>
  }
`;

const ARC_FRAGMENT = `
  uniform float uBeam;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float crossArc = abs(vUv.y * 2.0 - 1.0);
    float core = 1.0 - smoothstep(0.04, 0.29, crossArc);
    float glow = 1.0 - smoothstep(0.12, 1.0, crossArc);
    float pulse = 0.75 + sin(vUv.x * 31.0 - uTime * 90.0) * 0.25;
    float taper = smoothstep(0.0, 0.035, vUv.x) * (1.0 - smoothstep(0.97, 1.0, vUv.x));
    vec3 color = mix(vec3(0.04, 0.7, 0.96), vec3(1.2, 2.0, 2.4), core);
    if (uBeam > 0.5) color = mix(vec3(1.8, 0.66, 0.23), vec3(2.5, 2.24, 1.8), core);
    gl_FragColor = vec4(color, (core + glow * 0.42) * uOpacity * pulse * taper);
    #include <colorspace_fragment>
  }
`;

function glowMaterial(fragmentShader: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color() },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: GLOW_VERTEX,
    fragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
}

function createSparkMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
}

function getHitHeight(kind: string | undefined): number {
  if (kind === 'wraith') return 3.9;
  if (kind === 'boss') return 3.25;
  if (kind === 'mender') return 2;
  if (kind === 'phaser') return 2.7;
  return kind === 'bruiser' || kind === 'aegis' ? 1.65 : 1.1;
}

function isTowerKind(kind: GameEvent['kind']): kind is TowerKind {
  return kind !== undefined && Object.hasOwn(TOWERS, kind);
}

export class Effects {
  private readonly group = new THREE.Group();
  private readonly particleGeometry = new THREE.BufferGeometry();
  private readonly particleData = new THREE.InterleavedBuffer(new Float32Array(PARTICLE_CAPACITY * PARTICLE_STRIDE), PARTICLE_STRIDE);
  private readonly particleMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uViewportHeight: { value: 720 }, uPointLimit: { value: 56 } },
    vertexShader: PARTICLE_VERTEX,
    fragmentShader: PARTICLE_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly points = new THREE.Points(this.particleGeometry, this.particleMaterial);
  private readonly ringGeometry = new THREE.RingGeometry(0.77, 1, 40);
  private readonly columnGeometry = new THREE.CylinderGeometry(0.48, 1, 1, 8, 1, true);
  private readonly rings: Ring[] = [];
  private readonly columns: Column[] = [];
  private readonly labels: Label[] = [];
  private readonly arcs: Arc[] = [];
  private readonly drawingSize = new THREE.Vector2();
  private readonly particleColor = new THREE.Color();
  private quality: Quality = 'high';
  private clock = 0;
  private liveUntil = 0;
  private particleDirty = false;
  private randomState = 122949829;
  private particleCursor = 0;
  private ringCursor = 0;
  private columnCursor = 0;
  private labelCursor = 0;
  private arcCursor = 0;

  constructor(scene: THREE.Scene, private readonly groundHeight: (x: number, z: number) => number) {
    this.group.name = 'Pooled battle effects';
    scene.add(this.group);
    this.particleData.setUsage(THREE.DynamicDrawUsage);
    this.particleGeometry.setAttribute('position', new THREE.InterleavedBufferAttribute(this.particleData, 3, 0));
    this.particleGeometry.setAttribute('aVelocity', new THREE.InterleavedBufferAttribute(this.particleData, 3, 3));
    this.particleGeometry.setAttribute('aColor', new THREE.InterleavedBufferAttribute(this.particleData, 3, 6));
    this.particleGeometry.setAttribute('aLife', new THREE.InterleavedBufferAttribute(this.particleData, 4, 9));
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.onBeforeRender = (renderer) => {
      const height = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(this.drawingSize).y;
      this.particleMaterial.uniforms.uViewportHeight.value = height;
    };
    this.group.add(this.points);

    for (let i = 0; i < RING_CAPACITY; i++) {
      const mesh = new THREE.Mesh(this.ringGeometry, glowMaterial(RING_FRAGMENT));
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, life: 0, duration: 0, start: 0, end: 0, opacity: 0 });
    }

    for (let i = 0; i < ARC_CAPACITY; i++) this.arcs.push(this.createArc());

    for (let i = 0; i < COLUMN_CAPACITY; i++) {
      const mesh = new THREE.Mesh(this.columnGeometry, createSparkMaterial());
      mesh.visible = false;
      this.group.add(mesh);
      this.columns.push({ mesh, life: 0, duration: 0, width: 0, height: 0 });
    }

    for (let i = 0; i < LABEL_CAPACITY; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 64;
      const context = canvas.getContext('2d');
      if (!context) continue;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, toneMapped: false }));
      sprite.visible = false;
      sprite.renderOrder = 5;
      this.group.add(sprite);
      this.labels.push({ sprite, canvas, context, texture, life: 0, duration: 0 });
    }
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.particleMaterial.uniforms.uPointLimit.value = quality === 'high' ? 56 : quality === 'medium' ? 39 : 27;
  }

  trail(x: number, y: number, z: number, kind: TowerKind, dirX = 0, dirZ = 0): void {
    if (this.quality === 'low' && (kind === 'vulcan' || kind === 'arc')) return;
    const duration = kind === 'rail' ? 0.30 : kind === 'sunburst' ? 0.24 : 0.16;
    const size = kind === 'rail' ? 0.68 : kind === 'sunburst' ? 0.80 : 0.40;
    const shape = Math.abs(dirX) + Math.abs(dirZ) > 0 ? 2 : 1;
    this.particle(x, y, z, dirX * 0.9, 0.13, dirZ * 0.9, SHOT_COLOR[kind], duration, size, shape);
  }

  spawn(event: GameEvent): void {
    const { x, z } = event;
    const ground = this.groundHeight(x, z);
    const towerKind = event.towerKind ?? (isTowerKind(event.kind) ? event.kind : undefined);
    const towerColor = towerKind ? SHOT_COLOR[towerKind] : PALETTE.white;
    switch (event.type) {
      case 'shot':
        this.burst(x, ground + 2.5, z, towerColor, 3, 3.2, 0.26, 0.14, 1.1);
        if (towerKind === 'prism' && event.targetX !== undefined && event.targetZ !== undefined) {
          const endY = this.groundHeight(event.targetX, event.targetZ) + getHitHeight(event.targetKind);
          this.lightning(x, ground + 2.55, z, event.targetX, endY, event.targetZ, true);
        }
        if (towerKind === 'warden') this.ring(x, ground + 0.6, z, towerColor, 0.8, event.value ?? TOWERS.warden.range, 0.48, 0.78);
        if (towerKind === 'rail') this.flash(x, ground + 3.2, z, PALETTE.rail, 1.65, 0.22);
        break;
      case 'hit': {
        const height = getHitHeight(event.kind);
        this.burst(x, ground + height, z, towerColor, 5, 4.7, 0.39, 0.15, 2.2);
        if (towerKind === 'sunburst') {
          this.ring(x, ground + 0.35, z, PALETTE.amber, 0.45, 4.1, 0.46, 0.76);
          this.flash(x, ground + height, z, PALETTE.amber, 1.8, 0.28);
        } else if (towerKind === 'arc' || towerKind === 'rail') {
          this.flash(x, ground + height, z, towerColor, 1.2, 0.2);
        }
        if (event.value && event.value > 0) {
          this.damageLabel(x, ground + height + 1.1, z, Math.round(event.value), towerColor);
        }
        break;
      }
      case 'chain':
        if (event.targetX !== undefined && event.targetZ !== undefined) {
          const fromY = ground + getHitHeight(event.sourceKind);
          const toY = this.groundHeight(event.targetX, event.targetZ) + getHitHeight(event.targetKind);
          this.lightning(x, fromY, z, event.targetX, toY, event.targetZ);
          this.flash(event.targetX, toY, event.targetZ, PALETTE.cyan, 1.25, 0.24);
        }
        break;
      case 'phaseJump': {
        if (event.targetX === undefined || event.targetZ === undefined) break;
        const boss = event.kind === 'boss';
        const radius = boss ? 4.5 : 1.9;
        const color = boss ? PALETTE.rail : PALETTE.ice;
        const endY = this.groundHeight(event.targetX, event.targetZ);
        this.ring(x, ground + 0.3, z, color, radius, 0.28, 0.36, 0.88);
        this.ring(event.targetX, endY + 0.3, event.targetZ, color, 0.28, radius, 0.45, 0.95);
        this.burst(event.targetX, endY + getHitHeight(event.kind), event.targetZ, color, boss ? 18 : 5, 3.8, 0.36, 0.17, 1.6);
        break;
      }
      case 'death': {
        const boss = event.kind === 'boss';
        const center = ground + getHitHeight(event.kind);
        this.burst(x, center, z, PALETTE.ember, boss ? 92 : 15,
          boss ? 13 : 7.5, boss ? 1.2 : 0.66, boss ? 0.39 : 0.25, 5.1);
        this.flash(x, center, z, PALETTE.amber, boss ? 6 : 1.6, boss ? 0.65 : 0.32);
        this.ring(x, ground + 0.15, z, PALETTE.amber, 0.7, boss ? 10 : 2.9, boss ? 0.94 : 0.44, 0.75);
        if (boss) {
          this.ring(x, ground + 0.75, z, PALETTE.ember, 3.5, 16, 1.43, 0.95);
          this.column(x, ground + 0.9, z, PALETTE.ember, 4.0, 22, 0.9);
        }
        break;
      }
      case 'coreHit':
        this.ring(x, ground + 1.5, z, PALETTE.red, 3, 9, 0.68, 0.95);
        this.burst(x, ground + 4.8, z, PALETTE.ember, 21, 7.8, 0.84, 0.3, 4.6);
        this.flash(x, ground + 4.2, z, PALETTE.red, 3.2, 0.5);
        if (event.value && event.value > 0) this.damageLabel(x, ground + 6, z, Math.round(event.value), PALETTE.red);
        break;
      case 'skill':
        if (event.kind === 'strike') {
          const radius = event.value ?? SKILLS.strike.radius;
          this.column(x, ground + 0.3, z, PALETTE.white, 1.35, 35, 0.43);
          this.column(x, ground + 0.3, z, PALETTE.amber, 3.5, 32, 0.69);
          this.ring(x, ground + 0.55, z, PALETTE.lime, 1.1, radius, 0.6, 1);
          this.ring(x, ground + 0.36, z, PALETTE.ember, 0.2, radius * 1.35, 1.05, 0.9);
          this.burst(x, ground + 1.2, z, PALETTE.amber, 62, 15, 0.98, 0.48, 8);
          this.flash(x, ground + 0.9, z, PALETTE.amber, 5.2, 0.61);
        } else {
          this.ring(x, ground + 0.8, z, PALETTE.ice, 3, 43, 1.5, 0.9);
          this.ring(x, ground + 0.45, z, PALETTE.white, 1.6, 29, 1.1, 0.75);
          this.burst(x, ground + 5, z, PALETTE.ice, 33, 12, 1.4, 0.34, 4);
        }
        break;
      case 'build':
      case 'upgrade':
        this.column(x, ground + 0.3, z, towerColor, 1.35, 6.2, 0.45);
        this.ring(x, ground + 0.38, z, towerColor, 0.65, 3.5, 0.66, 0.82);
        this.burst(x, ground + 0.9, z, towerColor, 17, 4, 0.79, 0.23, 4);
        break;
      case 'bossSpawn':
        this.column(x, ground + 0.1, z, PALETTE.red, 5.2, 32, 1.65);
        this.column(x, ground + 0.2, z, PALETTE.amber, 2.1, 38, 0.79);
        this.ring(x, ground + 0.7, z, PALETTE.red, 2.5, 21, 1.67, 1);
        this.ring(x, ground + 0.3, z, PALETTE.amber, 0.8, 13, 0.95, 0.8);
        this.flash(x, ground + 3, z, PALETTE.ember, 7.8, 1.15);
        this.burst(x, ground + 3.0, z, PALETTE.ember, 70, 11, 1.65, 0.50, 7.3);
        break;
      case 'bossPhase':
        this.column(x, ground + 0.1, z, PALETTE.red, 4.2, 23, 1.0);
        this.ring(x, ground + 0.5, z, PALETTE.ember, 3.5, 15, 1.43, 0.92);
        this.burst(x, ground + 4.2, z, PALETTE.red, 53, 8.8, 1.32, 0.41, 7.6);
        this.flash(x, ground + 3.8, z, PALETTE.red, 6.1, 0.78);
        break;
      case 'weakPoint':
        this.flash(x, ground + 4.2, z, PALETTE.cyan, 4.1, 0.54);
        this.ring(x, ground + 0.64, z, PALETTE.cyan, 0.55, 8.5, 0.70, 0.94);
        this.burst(x, ground + 4.2, z, PALETTE.cyan, 31, 9.3, 0.82, 0.33, 4.1);
        break;
      case 'bossAttack':
        if (event.value) {
          this.ring(x, ground + 0.75, z, PALETTE.red, 1, 13, 0.83, 1);
          this.burst(x, ground + 3.8, z, PALETTE.red, 34, 11, 0.9, 0.34, 5);
          this.flash(x, ground + 3.8, z, PALETTE.ember, 4.2, 0.57);
        } else {
          this.ring(x, ground + 1.1, z, PALETTE.ember, 9.3, 2, 1.08, 0.95);
        }
        break;
      case 'wave':
        if (event.phase === 'boss') this.ring(x, ground + 0.45, z, PALETTE.red, 4, 37, 1.28, 0.85);
        break;
      case 'result':
        if (event.phase === 'victory') {
          this.burst(x, ground + 7, z, PALETTE.lime, 66, 13.5, 1.65, 0.36, 7);
          this.ring(x, ground + 1.1, z, PALETTE.lime, 3, 27, 1.4, 0.8);
        } else {
          this.burst(x, ground + 6.8, z, PALETTE.red, 65, 15, 1.4, 0.48, 6);
          this.ring(x, ground + 0.7, z, PALETTE.ember, 3, 20, 1.2, 0.95);
        }
        break;
    }
  }

  update(dt: number): void {
    this.clock += dt;
    this.points.visible = this.clock < this.liveUntil;
    this.particleMaterial.uniforms.uTime.value = this.clock;
    if (this.particleDirty) {
      this.particleData.needsUpdate = true;
      this.particleGeometry.setDrawRange(0, Math.min(this.particleCursor, PARTICLE_CAPACITY));
      this.particleDirty = false;
    }

    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.mesh.visible = false;
        continue;
      }
      const remaining = ring.life / ring.duration;
      ring.mesh.scale.setScalar(THREE.MathUtils.lerp(ring.end, ring.start, remaining * remaining));
      ring.mesh.material.uniforms.uOpacity.value = ring.opacity * remaining;
      ring.mesh.material.uniforms.uTime.value = this.clock;
    }

    for (const column of this.columns) {
      if (!column.mesh.visible) continue;
      column.life -= dt;
      if (column.life <= 0) {
        column.mesh.visible = false;
        continue;
      }
      const remaining = column.life / column.duration;
      const width = column.width * Math.max(0.07, remaining);
      column.mesh.scale.set(width, column.height, width);
      column.mesh.material.opacity = 0.76 * remaining;
      column.mesh.rotation.y += dt * 2;
    }

    for (const label of this.labels) {
      if (!label.sprite.visible) continue;
      label.life -= dt;
      if (label.life <= 0) {
        label.sprite.visible = false;
        continue;
      }
      label.sprite.position.y += dt * 2.8;
      label.sprite.material.opacity = Math.min(1, label.life / (label.duration * 0.44));
    }
    for (const arc of this.arcs) {
      if (!arc.mesh.visible) continue;
      arc.life -= dt;
      if (arc.life <= 0) {
        arc.mesh.visible = false;
        continue;
      }
      arc.mesh.material.uniforms.uOpacity.value = Math.min(1, arc.life * 6 / ARC_DURATION);
      arc.mesh.material.uniforms.uTime.value = this.clock;
    }
  }

  clear(): void {
    this.points.visible = false;
    this.particleData.array.fill(0);
    this.particleCursor = 0;
    this.particleDirty = true;
    this.clock = 0;
    this.liveUntil = 0;
    this.randomState = 122949829;
    for (const ring of this.rings) ring.mesh.visible = false;
    for (const column of this.columns) column.mesh.visible = false;
    for (const label of this.labels) label.sprite.visible = false;
    for (const arc of this.arcs) arc.mesh.visible = false;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.particleGeometry.dispose();
    this.particleMaterial.dispose();
    this.ringGeometry.dispose();
    this.columnGeometry.dispose();
    for (const ring of this.rings) ring.mesh.material.dispose();
    for (const column of this.columns) column.mesh.material.dispose();
    for (const label of this.labels) {
      label.texture.dispose();
      label.sprite.material.dispose();
    }
    for (const arc of this.arcs) {
      arc.mesh.geometry.dispose();
      arc.mesh.material.dispose();
    }
  }

  private burst(
    x: number, y: number, z: number, color: number, count: number, speed: number,
    duration: number, size: number, lift: number,
  ): void {
    const density = this.quality === 'high' ? 1 : this.quality === 'medium' ? 0.63 : 0.4;
    const countAtQuality = Math.ceil(count * density);
    for (let i = 0; i < countAtQuality; i++) {
      const angle = this.random() * Math.PI * 2;
      const push = speed * (this.random() * 0.8 + 0.2);
      const lifetime = duration * (this.random() * 0.55 + 0.45);
      const driftY = (this.random() * 0.7 + 0.3) * lift;
      this.particle(x, y, z, Math.cos(angle) * push, driftY, Math.sin(angle) * push,
        i % 4 === 0 ? PALETTE.white : color, lifetime, size * (this.random() * 0.75 + 0.35) * 2.5, 0);
    }
  }

  private flash(x: number, y: number, z: number, color: number, size: number, duration: number): void {
    this.particle(x, y, z, 0, 0.22, 0, color, duration, size, 1);
    this.particle(x, y, z, 0, 0, 0, PALETTE.white, duration * 0.55, size * 0.48, 1);
  }

  private particle(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    color: number, duration: number, size: number, shape: number,
  ): void {
    const offset = (this.particleCursor++ % PARTICLE_CAPACITY) * PARTICLE_STRIDE;
    const data = this.particleData.array;
    this.particleColor.setHex(color);
    data[offset] = x;
    data[offset + 1] = y;
    data[offset + 2] = z;
    data[offset + 3] = vx;
    data[offset + 4] = vy;
    data[offset + 5] = vz;
    data[offset + 6] = this.particleColor.r;
    data[offset + 7] = this.particleColor.g;
    data[offset + 8] = this.particleColor.b;
    data[offset + 9] = this.clock;
    data[offset + 10] = duration;
    data[offset + 11] = size;
    data[offset + 12] = shape;
    this.liveUntil = Math.max(this.liveUntil, this.clock + duration);
    this.particleDirty = true;
  }

  private random(): number {
    this.randomState ^= this.randomState << 13;
    this.randomState ^= this.randomState >>> 17;
    this.randomState ^= this.randomState << 5;
    return (this.randomState >>> 0) / 0x100000000;
  }

  private ring(x: number, y: number, z: number, color: number, start: number, end: number, duration: number, opacity: number): void {
    const ring = this.rings[this.ringCursor++ % RING_CAPACITY];
    ring.mesh.position.set(x, y, z);
    ring.mesh.material.uniforms.uColor.value.setHex(color);
    ring.mesh.material.uniforms.uOpacity.value = opacity;
    ring.mesh.scale.setScalar(start);
    ring.mesh.visible = true;
    ring.life = duration;
    ring.duration = duration;
    ring.start = start;
    ring.end = end;
    ring.opacity = opacity;
  }

  private createArc(): Arc {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array((ARC_SEGMENTS + 1) * 6), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array((ARC_SEGMENTS + 1) * 4);
    const index: number[] = [];
    for (let i = 0; i <= ARC_SEGMENTS; i++) {
      const t = i / ARC_SEGMENTS;
      const vi = i * 2;
      uv.set([t, 0, t, 1], i * 4);
      if (i < ARC_SEGMENTS) index.push(vi, vi + 1, vi + 2, vi + 2, vi + 1, vi + 3);
    }
    geometry.setAttribute('position', position);
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, glowMaterial(ARC_FRAGMENT));
    mesh.material.uniforms.uBeam = { value: 0 };
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.group.add(mesh);
    return { mesh, life: 0 };
  }

  private lightning(x: number, y: number, z: number, tx: number, ty: number, tz: number, beam = false): void {
    const dx = tx - x;
    const dz = tz - z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.05) return;
    const arc = this.arcs[this.arcCursor++ % ARC_CAPACITY];
    const position = arc.mesh.geometry.getAttribute('position');
    const ax = -dz / distance;
    const az = dx / distance;
    const width = this.quality === 'high' ? 0.38 : 0.29;
    const jaggedness = Math.min(1.45, distance * 0.12);
    for (let segment = 0; segment <= ARC_SEGMENTS; segment++) {
      const t = segment / ARC_SEGMENTS;
      const envelope = Math.sin(Math.PI * t);
      const kink = beam ? 0 : (this.random() * 2 - 1) * jaggedness * envelope;
      const px = x + dx * t + ax * kink;
      const py = THREE.MathUtils.lerp(y, ty, t) + (beam ? 0 : (0.6 + this.random() * 0.75) * envelope);
      const pz = z + dz * t + az * kink;
      position.setXYZ(segment * 2, px - ax * width, py, pz - az * width);
      position.setXYZ(segment * 2 + 1, px + ax * width, py, pz + az * width);
    }
    position.needsUpdate = true;
    arc.mesh.material.uniforms.uBeam.value = Number(beam);
    arc.life = ARC_DURATION;
    arc.mesh.material.uniforms.uOpacity.value = 1;
    arc.mesh.visible = true;
  }

  private column(x: number, y: number, z: number, color: number, width: number, height: number, duration: number): void {
    const column = this.columns[this.columnCursor++ % COLUMN_CAPACITY];
    column.mesh.position.set(x, y + height / 2, z);
    column.mesh.material.color.setHex(color);
    column.mesh.material.opacity = 0.76;
    column.mesh.scale.set(width, height, width);
    column.mesh.visible = true;
    column.life = duration;
    column.duration = duration;
    column.width = width;
    column.height = height;
  }

  private damageLabel(x: number, y: number, z: number, value: number, color: number): void {
    if (this.labels.length === 0) return;
    const cap = this.quality === 'low' ? 12 : this.quality === 'medium' ? 22 : LABEL_CAPACITY;
    const label = this.labels[this.labelCursor++ % Math.min(cap, this.labels.length)];
    const { canvas, context, sprite, texture } = label;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = 'bold 43px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.lineWidth = 8;
    context.strokeStyle = '#151718';
    context.fillStyle = '#' + color.toString(16).padStart(6, '0');
    context.strokeText(String(value), canvas.width / 2, canvas.height / 2 + 2);
    context.fillText(String(value), canvas.width / 2, canvas.height / 2 + 2);
    texture.needsUpdate = true;
    sprite.position.set(x, y, z);
    sprite.scale.set(3.9, 1.95, 1);
    sprite.material.opacity = 1;
    sprite.visible = true;
    label.duration = 0.7;
    label.life = label.duration;
  }
}
