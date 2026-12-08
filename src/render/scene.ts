import * as THREE from 'three';
import { bossWeakPoint, SKILLS, TOWERS, WEAK_POINT_RADIUS } from '../game/model';
import type { Enemy, EnemyKind, GameEvent, GameState, Projectile, SkillKind, Tower, TowerKind, Vec2 } from '../game/model';
import { ActorBatches, ActorLibrary, enemyElevation } from './actors';
import type { EnemyActor, ProjectileActor, TowerActor } from './actors';
import { Effects } from './effects';
import { GpuFrameTimer } from './gpu-timer';
import { BattlefieldPost, emptyPassBudget } from './post';
import type { PassBudget, RenderQuality } from './post';
import { rimRadius } from './terrain';
import { createWorld } from './world';
import { STAGES, type StageId } from '../game/stages';
import { stageRadius } from './stage-terrain';

export interface SceneHit {
  padId: string | null;
  point: Vec2 | null;
}

type Framing = 'title' | 'game';
type Actor = { root: THREE.Group };

interface RenderFrame {
  number: number;
  budget: Readonly<PassBudget>;
  drawCalls: number;
  triangles: number;
  pixelRatio: number;
  cpuFrameMs: number;
  cpuSubmitMs: number;
  shadowRefresh: boolean;
}

interface RenderEntity { id: number; kind: string }
interface ActiveActor<A extends Actor, K extends string> { actor: A; kind: K }

class ActorPool<A extends Actor, K extends string, E extends RenderEntity & { kind: K }> {
  private readonly active = new Map<number, ActiveActor<A, K>>();
  private readonly idle = new Map<K, A[]>();
  private readonly present = new Set<number>();
  private lowDetail = false;

  constructor(private readonly scene: THREE.Group, private readonly create: (kind: K) => A) {}

  sync(entities: readonly E[], animate: (actor: A, entity: E, acquired: boolean) => void) {
    this.present.clear();
    for (const entity of entities) this.present.add(entity.id);
    for (const [id, record] of this.active) {
      if (!this.present.has(id)) this.release(id, record);
    }
    for (const entity of entities) {
      const previous = this.active.get(entity.id);
      const actor = previous?.actor ?? this.acquire(entity.id, entity.kind);
      animate(actor, entity, !previous);
    }
  }

  setLowDetail(value: boolean) {
    if (this.lowDetail === value) return;
    this.lowDetail = value;
    for (const { actor } of this.active.values()) this.applyDetail(actor);
  }

  clear() {
    for (const [id, record] of this.active) this.release(id, record);
  }

  private acquire(id: number, kind: K) {
    const actor = this.idle.get(kind)?.pop() ?? this.create(kind);
    this.active.set(id, { actor, kind });
    this.applyDetail(actor);
    this.scene.add(actor.root);
    return actor;
  }

  private release(id: number, { actor, kind }: ActiveActor<A, K>) {
    const idle = this.idle.get(kind) ?? [];
    this.active.delete(id);
    this.scene.remove(actor.root);
    idle.push(actor);
    this.idle.set(kind, idle);
  }

  private applyDetail(actor: A) {
    actor.root.traverse((node) => {
      if (node.userData.detail) node.visible = !this.lowDetail;
    });
  }
}

const direction = new THREE.Vector3();
const projected = new THREE.Vector3();
const TAU = Math.PI * 2;
const padHeight = 0.37;
const pixelRatioCaps: Record<RenderQuality, number> = { high: 1.65, medium: 1.18, low: 0.84 };

function nearestAngle(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

class GroundRing {
  readonly group = new THREE.Group();
  private readonly strip: THREE.BufferGeometry;
  private readonly dashes: THREE.BufferGeometry;
  private readonly stripMaterial = new THREE.MeshBasicMaterial({
    color: 0xd8fa89, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide,
  });
  private readonly dashMaterial = new THREE.MeshBasicMaterial({
    color: 0xe3ffa8, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide,
  });
  private signature = '';

  constructor(private readonly heightAt: (x: number, z: number) => number, private readonly radiusAt: (a: number) => number) {
    this.strip = this.geometry(112);
    this.dashes = this.geometry(56);
    const strip = new THREE.Mesh(this.strip, this.stripMaterial);
    const dashes = new THREE.Mesh(this.dashes, this.dashMaterial);
    strip.frustumCulled = false;
    dashes.frustumCulled = false;
    strip.renderOrder = 2;
    dashes.renderOrder = 3;
    this.group.add(strip, dashes);
    this.group.visible = false;
  }

  set(point: Vec2 | null, radius: number, color: number) {
    this.group.visible = Boolean(point);
    if (!point) { this.signature = ''; return; }
    const signature = `${point.x.toFixed(2)} ${point.z.toFixed(2)} ${radius} ${color}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.stripMaterial.color.setHex(color);
    this.dashMaterial.color.setHex(color);
    this.write(this.strip, point, radius, 0.26, 0.995, 0.24);
    this.write(this.dashes, point, radius, 0.34, 0.43, 0.27);
  }

  dispose() {
    this.strip.dispose();
    this.dashes.dispose();
    this.stripMaterial.dispose();
    this.dashMaterial.dispose();
  }

  private geometry(count: number) {
    const geometry = new THREE.BufferGeometry();
    const positions = new THREE.BufferAttribute(new Float32Array(count * 12), 3);
    positions.setUsage(THREE.DynamicDrawUsage);
    const indices = new Uint16Array(count * 6);
    for (let index = 0; index < count; index++) {
      const vertex = index * 4;
      indices.set([vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3], index * 6);
    }
    geometry.setAttribute('position', positions);
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return geometry;
  }

  private write(geometry: THREE.BufferGeometry, center: Vec2, radius: number, width: number, ratio: number, yOffset: number) {
    const positions = geometry.getAttribute('position');
    const count = positions.count / 4;
    const vertex = (index: number, angle: number, distance: number) => {
      const x = center.x + Math.cos(angle) * distance;
      const z = center.z + Math.sin(angle) * distance;
      positions.setXYZ(index, x, this.heightAt(x, z) + yOffset, z);
    };
    for (let index = 0; index < count; index++) {
      const from = TAU * index / count;
      const to = TAU * (index + ratio) / count;
      const start = index * 4;
      const mid = (from + to) / 2;
      const x = center.x + Math.cos(mid) * radius;
      const z = center.z + Math.sin(mid) * radius;
      if (Math.hypot(x, z) > this.radiusAt(Math.atan2(z, x))) {
        for (let offset = 0; offset < 4; offset++) positions.setXYZ(start + offset, 0, 0, 0);
        continue;
      }
      vertex(start, from, radius - width);
      vertex(start + 1, from, radius + width);
      vertex(start + 2, to, radius + width);
      vertex(start + 3, to, radius - width);
    }
    positions.needsUpdate = true;
  }
}

class WeakPointMarker {
  readonly root = new THREE.Group();
  private readonly marker = new THREE.Group();
  private readonly halo = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.82, 24), new THREE.MeshBasicMaterial({
    color: 0xffd660, side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: false, opacity: 0.72,
  }));
  private readonly crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.49), new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.85, 1.37, 0.31), transparent: true, depthWrite: false, depthTest: false,
  }));
  private readonly geometry = new THREE.CylinderGeometry(0.033, 0.10, 3.55, 7, 1, true);
  private readonly beam = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({
    color: 0xffd469, side: THREE.DoubleSide, transparent: true, depthWrite: false, opacity: 0.34, blending: THREE.AdditiveBlending,
  }));

  constructor(private readonly heightAt: (x: number, z: number) => number) {
    this.halo.scale.setScalar(1.37);
    this.halo.renderOrder = 13;
    this.crystal.renderOrder = 14;
    this.beam.position.y = 1.81;
    this.marker.add(this.halo, this.crystal);
    this.root.add(this.marker, this.beam);
    this.root.visible = false;
  }

  set(location: Vec2 | null, time: number, camera: THREE.PerspectiveCamera) {
    this.root.visible = Boolean(location);
    if (!location) return;
    this.root.position.set(location.x, this.heightAt(location.x, location.z) + 0.24, location.z);
    this.marker.position.y = 3.8 + 0.16 * Math.sin(time * 5);
    this.marker.quaternion.copy(camera.quaternion);
    this.crystal.rotation.y = time * 3.1;
    this.crystal.rotation.z = Math.PI / 4;
    this.halo.material.opacity = 0.48 + Math.sin(time * 9) * 0.23;
  }

  dispose() {
    for (const object of [this.halo, this.crystal, this.beam]) {
      object.geometry.dispose();
      object.material.dispose();
    }
  }
}

export class BastionScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.4, 410);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly post: BattlefieldPost;
  private readonly timer: GpuFrameTimer;
  private readonly dynamic = new THREE.Group();
  private stage: StageId = 'bastion';
  private world: ReturnType<typeof createWorld>;
  private readonly heightAt = (x: number, z: number) => this.world.heightAt(x, z);
  private readonly radiusAt = (a: number) => this.stage === 'bastion' ? rimRadius(a) : stageRadius(this.stage, a);
  private readonly padById = new Map<string, Vec2 & { id: string; height: number }>();
  private readonly padIdsByPoint = new Map<string, string>();
  private readonly effects: Effects;
  private readonly library = new ActorLibrary();
  private readonly batches = new ActorBatches(this.scene);
  private readonly towers: ActorPool<TowerActor, TowerKind, Tower>;
  private readonly enemies: ActorPool<EnemyActor, EnemyKind, Enemy>;
  private readonly projectiles: ActorPool<ProjectileActor, TowerKind, Projectile>;
  private readonly selectionRing = new GroundRing(this.heightAt, this.radiusAt);
  private readonly aimRing = new GroundRing(this.heightAt, this.radiusAt);
  private readonly weakPointRing = new GroundRing(this.heightAt, this.radiusAt);
  private readonly weakPointMarker = new WeakPointMarker(this.heightAt);
  private readonly picker = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly overlaps: THREE.Intersection[] = [];
  private readonly towerRoots: THREE.Group[] = [];
  private padRoots: THREE.Group[] = [];
  private pickGround: THREE.Object3D[] = [];
  private readonly groundPoint = new THREE.Vector3();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly towerShotTimes = new Map<string, number>();
  private readonly aim = new THREE.Vector3(0, -2.8, 0);
  private readonly listener = new AbortController();
  private readonly enemyKinds = new Map<number, EnemyKind>();
  private readonly flashes = new Map<number, number>();
  private readonly touches = new Map<number, { x: number; y: number }>();
  private quality: RenderQuality = 'high';
  private unavailable = false;
  private lossControl: WEBGL_lose_context | null = null;
  private restorations = 0;
  private frameNumber = 0;
  private lastFrame: RenderFrame | null = null;
  private framing: Framing = 'game';
  private ability: SkillKind | null = null;
  private weakPoint: Vec2 | null = null;
  private pointerHit: SceneHit | null = null;
  private hoverClient: { x: number; y: number } | null = null;
  private drag: { id: number; x: number; y: number; travel: number; button: number } | null = null;
  private width = 0;
  private height = 0;
  private canvasLeft = 0;
  private canvasTop = 0;
  private canvasWidth = 1;
  private canvasHeight = 1;
  private visualTime = 0;
  private pinchDistance = 0;
  private introTime = 0;
  private shadowAt = -1;
  private shake = 0;
  private azimuth = STAGES.bastion.camera.azimuth;
  private pitch = STAGES.bastion.camera.pitch;
  private distance = STAGES.bastion.camera.distance;
  private targetAzimuth = STAGES.bastion.camera.azimuth;
  private targetPitch = STAGES.bastion.camera.pitch;
  private targetDistance = STAGES.bastion.camera.distance;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onClick: (hit: SceneHit) => void) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.post = new BattlefieldPost(this.renderer);
    this.timer = new GpuFrameTimer(this.renderer.getContext() as WebGL2RenderingContext);
    this.world = createWorld(this.scene);
    this.picker.layers.enable(1);
    this.bindStage();
    this.effects = new Effects(this.scene, this.heightAt);
    this.towers = new ActorPool(this.dynamic, (kind) => this.library.createTower(kind));
    this.enemies = new ActorPool(this.dynamic, (kind) => this.library.createEnemy(kind));
    this.projectiles = new ActorPool(this.dynamic, (kind) => this.library.createProjectile(kind));
    this.scene.add(this.dynamic, this.selectionRing.group, this.aimRing.group, this.weakPointRing.group, this.weakPointMarker.root);
    this.canvas.addEventListener('pointerdown', this.onPointerDown, { signal: this.listener.signal });
    this.canvas.addEventListener('pointermove', this.onPointerMove, { signal: this.listener.signal });
    this.canvas.addEventListener('pointerup', this.onPointerUp, { signal: this.listener.signal });
    this.canvas.addEventListener('pointercancel', this.onPointerCancel, { signal: this.listener.signal });
    this.canvas.addEventListener('pointerleave', this.onPointerLeave, { signal: this.listener.signal });
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false, signal: this.listener.signal });
    this.canvas.addEventListener('contextmenu', this.onContextMenu, { signal: this.listener.signal });
    this.canvas.addEventListener('webglcontextlost', this.onNativeLoss, { signal: this.listener.signal });
    this.canvas.addEventListener('webglcontextrestored', this.onNativeRestore, { signal: this.listener.signal });
    this.resize();
    this.updateCamera(0);
  }

  setStage(stage: StageId) {
    if (stage === this.stage) return;
    const previous = this.world;
    this.world = createWorld(this.scene, stage);
    this.stage = stage;
    previous.dispose();
    this.bindStage();
    this.reset();
    this.world.setQuality(this.quality);
    this.updateCamera(0);
  }

  private bindStage() {
    this.padRoots = [...this.world.pads.values()];
    this.pickGround = [this.world.ground];
    this.padById.clear();
    this.padIdsByPoint.clear();
    for (const pad of STAGES[this.stage].pads) {
      this.padById.set(pad.id, { ...pad, height: this.heightAt(pad.x, pad.z) });
      this.padIdsByPoint.set(`${pad.x}:${pad.z}`, pad.id);
    }
  }

  private defaultView() {
    const { azimuth, pitch, distance, titlePitch, titleDistance } = STAGES[this.stage].camera;
    this.targetAzimuth = azimuth;
    this.targetPitch = this.framing === 'title' ? titlePitch : pitch;
    this.targetDistance = this.framing === 'title' ? titleDistance : distance;
  }

  resize(force = false) {
    if (this.contextLost) return;
    const bounds = this.canvas.getBoundingClientRect();
    this.canvasLeft = bounds.left;
    this.canvasTop = bounds.top;
    this.canvasWidth = Math.max(1, bounds.width);
    this.canvasHeight = Math.max(1, bounds.height);
    const width = Math.round(this.canvasWidth);
    const height = Math.round(this.canvasHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, pixelRatioCaps[this.quality]);
    if (!force && width === this.width && height === this.height && dpr === this.renderer.getPixelRatio()) return;
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    const gl = this.renderer.getContext();
    this.post.resize(gl.drawingBufferWidth, gl.drawingBufferHeight, this.quality);
  }

  setQuality(quality: RenderQuality) {
    if (this.quality === quality) return;
    this.quality = quality;
    if (!this.contextLost) this.applyQuality();
  }

  private applyQuality() {
    const shadow = this.quality === 'high';
    this.renderer.shadowMap.enabled = shadow;
    this.renderer.shadowMap.needsUpdate = shadow;
    this.world.setQuality(this.quality);
    this.effects.setQuality(this.quality);
    const refresh = new Set<THREE.Material>();
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) refresh.add(material);
    });
    for (const material of refresh) material.needsUpdate = true;
    this.resize(true);
  }

  getMetrics() {
    const frame = this.lastFrame;
    const gpu = this.timer.sample;
    return {
      ...(frame?.budget ?? emptyPassBudget),
      drawCalls: frame?.drawCalls ?? 0,
      triangles: frame?.triangles ?? 0,
      pixelRatio: frame?.pixelRatio ?? this.renderer.getPixelRatio(),
      postprocessing: Boolean(frame && frame.budget.passes > 1),
      frame: frame?.number ?? null,
      cpuFrameMs: frame?.cpuFrameMs ?? null,
      cpuSubmitMs: frame?.cpuSubmitMs ?? null,
      shadowRefresh: frame?.shadowRefresh ?? false,
      gpuTimerSupported: this.timer.supported,
      gpuMs: gpu?.milliseconds ?? null,
      gpuFrame: gpu?.frame ?? null,
      contextRestorations: this.restorations,
    };
  }

  get contextLost() { return this.unavailable || this.renderer.getContext().isContextLost(); }

  loseContext() {
    if (this.contextLost) return false;
    this.lossControl = this.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!this.lossControl) return false;
    this.lossControl.loseContext();
    return true;
  }

  restoreContext() {
    if (!this.unavailable || !this.lossControl) return false;
    this.lossControl.restoreContext();
    return true;
  }

  recoverContext() {
    if (this.renderer.getContext().isContextLost()) return false;
    if (!this.unavailable) return true;
    // Three's earlier native listener recreates its GL caches. Render targets and shadow textures belong to this scene.
    try {
      this.renderer.resetState();
      this.renderer.info.autoReset = false;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.post.rebuildTargets();
      this.timer.reconnect();
      this.unavailable = false;
      this.applyQuality();
      this.lossControl = null;
      this.restorations++;
      return true;
    } catch (error) {
      this.unavailable = true;
      console.warn('WebGL scene recovery failed', error);
      return false;
    }
  }

  setFraming(mode: Framing) {
    if (mode === this.framing) return;
    this.framing = mode;
    this.defaultView();
    if (this.visualTime === 0) this.updateCamera(0);
  }

  handleEvents(events: readonly GameEvent[]) {
    for (const event of events) {
      this.effects.spawn(event);
      if (event.type === 'shot') {
        const padId = this.padIdsByPoint.get(`${event.x}:${event.z}`);
        if (padId) this.towerShotTimes.set(padId, this.visualTime);
      }
      if (event.type === 'hit' && event.targetId !== undefined) this.flashes.set(event.targetId, this.visualTime);
      if (this.quality === 'high' && (event.type === 'build' || event.type === 'upgrade' || event.type === 'wave' || event.type === 'death' || event.type === 'coreHit')) {
        this.renderer.shadowMap.needsUpdate = true;
      }
      if (event.type === 'coreHit') this.shake = Math.max(this.shake, 0.64);
      if (event.type === 'bossAttack') this.shake = Math.max(this.shake, 0.78);
      if (event.type === 'bossSpawn') {
        this.introTime = 1.7;
        this.shake = Math.max(this.shake, 0.93);
      }
      if (event.type === 'bossPhase' || event.type === 'weakPoint') this.shake = Math.max(this.shake, 1.05);
      if (event.type === 'skill' && event.kind === 'strike') this.shake = Math.max(this.shake, 0.52);
    }
  }

  render(state: GameState, dt: number, selectedPad: string | null, buildKind: TowerKind | null = null, ability: SkillKind | null = null) {
    if (this.contextLost) return;
    const start = performance.now();
    this.resize();
    this.ability = ability;
    const frameTime = Math.min(dt, 0.05);
    const motionTime = state.paused ? 0 : frameTime;
    this.visualTime += motionTime;
    this.introTime = Math.max(0, this.introTime - motionTime);
    this.updateCamera(Math.min(dt, 0.2));
    this.world.animate(this.visualTime, state.coreHp / state.coreMaxHp, { wave: state.wave, boss: state.phase === 'boss' });
    this.updateActors(state, motionTime);
    this.effects.update(motionTime);
    this.batches.collect(this.dynamic);
    this.updateRings(state, selectedPad, buildKind);
    if (this.quality === 'high' && state.enemies.length && this.visualTime - this.shadowAt >= 1 / 18) {
      this.shadowAt = this.visualTime;
      this.renderer.shadowMap.needsUpdate = true;
    }
    const frame = this.frameNumber + 1;
    const shadowRefresh = this.renderer.shadowMap.enabled && this.renderer.shadowMap.needsUpdate;
    const query = this.timer.begin(frame);
    const submittedAt = performance.now();
    try {
      this.post.render(this.scene, this.camera, this.shake);
    } finally {
      this.timer.end(query);
    }
    if (this.contextLost) return;
    const end = performance.now();
    this.frameNumber = frame;
    this.lastFrame = {
      number: frame, budget: this.post.budget,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      pixelRatio: this.renderer.getPixelRatio(),
      cpuFrameMs: end - start, cpuSubmitMs: end - submittedAt, shadowRefresh,
    };
  }

  projectPad(id: string) {
    const pad = this.padById.get(id);
    if (!pad) return null;
    projected.set(pad.x, pad.height + padHeight + 0.02, pad.z).project(this.camera);
    return {
      x: this.canvasLeft + (projected.x + 1) * this.canvasWidth / 2,
      y: this.canvasTop + (1 - projected.y) * this.canvasHeight / 2,
      visible: Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 && Math.abs(projected.z) <= 1,
    };
  }

  samplePixels() {
    if (this.contextLost) return { distinct: 0, nonBlack: 0, sampled: 0 };
    this.post.render(this.scene, this.camera, this.shake);
    const gl = this.renderer.getContext();
    const pixel = new Uint8Array(4);
    const colors = new Set<number>();
    let nonBlack = 0;
    let sampled = 0;
    for (let row = 1; row <= 11; row++) {
      for (let column = 1; column <= 15; column++) {
        const x = Math.min(gl.drawingBufferWidth - 1, Math.floor(gl.drawingBufferWidth * column / 16));
        const y = Math.min(gl.drawingBufferHeight - 1, Math.floor(gl.drawingBufferHeight * row / 12));
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        colors.add((pixel[0] << 16) | (pixel[1] << 8) | pixel[2]);
        if (pixel[0] + pixel[1] + pixel[2] > 9) nonBlack++;
        sampled++;
      }
    }
    return { distinct: colors.size, nonBlack, sampled };
  }

  reset() {
    this.towers.clear();
    this.enemies.clear();
    this.projectiles.clear();
    this.effects.clear();
    this.towerShotTimes.clear();
    this.enemyKinds.clear();
    this.flashes.clear();
    this.weakPoint = null;
    this.weakPointRing.set(null, 0, 0);
    this.weakPointMarker.set(null, 0, this.camera);
    this.towerRoots.length = 0;
    this.selectionRing.set(null, 0, 0);
    this.aimRing.set(null, 0, 0);
    this.pointerHit = null;
    this.ability = null;
    this.shake = 0;
    this.introTime = 0;
    this.defaultView();
    this.renderer.shadowMap.needsUpdate = this.quality === 'high';
  }

  dispose() {
    this.listener.abort();
    this.timer.clear();
    this.effects.dispose();
    this.selectionRing.dispose();
    this.aimRing.dispose();
    this.weakPointRing.dispose();
    this.weakPointMarker.dispose();
    this.batches.dispose();
    this.library.dispose();
    this.world.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }

  private onNativeLoss = (event: Event) => {
    event.preventDefault();
    this.unavailable = true;
    this.lastFrame = null;
    this.timer.contextLost();
    // Release wrappers while the context is lost so old handles cannot be deleted against the restored context.
    this.post.releaseLostResources();
    this.releaseLostSceneBindings();
    if (this.drag && this.canvas.hasPointerCapture(this.drag.id)) this.canvas.releasePointerCapture(this.drag.id);
    for (const id of this.touches.keys()) {
      if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
    }
    this.touches.clear();
    this.drag = null;
    this.pinchDistance = 0;
    this.pointerHit = null;
    this.hoverClient = null;
  };

  private releaseLostSceneBindings() {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((object) => {
      if (object instanceof THREE.DirectionalLight || object instanceof THREE.PointLight || object instanceof THREE.SpotLight) {
        object.shadow.dispose();
        object.shadow.map = null;
        object.shadow.mapPass = null;
        object.shadow.needsUpdate = true;
      }
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list) materials.add(material);
      }
    });
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      if (material instanceof THREE.ShaderMaterial) {
        for (const { value } of Object.values(material.uniforms)) if (value instanceof THREE.Texture) textures.add(value);
      }
      material.dispose();
    }
    for (const geometry of geometries) geometry.dispose();
    for (const texture of textures) texture.dispose();
  }

  private onNativeRestore = () => { this.recoverContext(); };

  private updateCamera(dt: number) {
    const smoothing = dt === 0 ? 1 : 1 - Math.exp(-dt * 12);
    this.azimuth = THREE.MathUtils.lerp(this.azimuth, this.targetAzimuth, smoothing);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, smoothing);
    this.distance = THREE.MathUtils.lerp(this.distance, this.targetDistance, smoothing);
    const introZoom = Math.sin(Math.PI * this.introTime / 1.7) * 0.08;
    const reach = this.distance * (1 - introZoom) * Math.max(1, 1.38 / Math.max(this.camera.aspect, 0.72));
    const rightX = Math.cos(this.azimuth);
    const rightZ = -Math.sin(this.azimuth);
    const title = this.framing === 'title' && this.camera.aspect > 1.26;
    const titleOffset = title ? -24 : 0;
    const forward = title ? 7 : 5;
    this.aim.x = THREE.MathUtils.lerp(this.aim.x, rightX * titleOffset + Math.sin(this.azimuth) * forward, smoothing);
    this.aim.y = THREE.MathUtils.lerp(this.aim.y, title ? -1.7 : this.stage === 'multiring' ? 1.6 : this.stage === 'canyon' ? -0.8 : -3.0, smoothing);
    this.aim.z = THREE.MathUtils.lerp(this.aim.z, rightZ * titleOffset + Math.cos(this.azimuth) * forward, smoothing);
    this.shake *= Math.exp(-7.5 * dt);
    const jitterX = this.shake * Math.sin(this.visualTime * 72);
    const jitterY = this.shake * Math.cos(this.visualTime * 92) * 0.57;
    const radius = Math.cos(this.pitch) * reach;
    this.camera.position.set(
      this.aim.x + Math.sin(this.azimuth) * radius + rightX * jitterX,
      this.aim.y + Math.sin(this.pitch) * reach + jitterY,
      this.aim.z + Math.cos(this.azimuth) * radius + rightZ * jitterX,
    );
    this.camera.lookAt(this.aim);
    this.camera.updateMatrixWorld();
  }

  private updateActors(state: GameState, dt: number) {
    const lowDetail = this.quality === 'low' || this.distance > 125;
    this.towers.setLowDetail(lowDetail);
    this.enemies.setLowDetail(lowDetail);
    this.projectiles.setLowDetail(lowDetail);
    this.enemyKinds.clear();
    this.towerRoots.length = 0;
    this.weakPoint = null;
    for (const [id, began] of this.flashes) {
      if (this.visualTime - began > 0.14) this.flashes.delete(id);
    }
    for (const enemy of state.enemies) this.enemyKinds.set(enemy.id, enemy.kind);
    this.towers.sync(state.towers, (actor, tower, acquired) => this.animateTower(actor, tower, acquired, dt));
    this.enemies.sync(state.enemies, (actor, enemy, acquired) => this.animateEnemy(actor, enemy, acquired, dt));
    this.projectiles.sync(state.projectiles, (actor, projectile, acquired) => this.animateProjectile(actor, projectile, acquired, dt));
    this.weakPointMarker.set(this.weakPoint, this.visualTime, this.camera);
    this.weakPointRing.set(this.weakPoint, WEAK_POINT_RADIUS, 0xffd660);
  }

  private animateTower(actor: TowerActor, tower: Tower, acquired: boolean, dt: number) {
    actor.root.userData.padId = tower.padId;
    this.towerRoots.push(actor.root);
    if (acquired) actor.root.position.set(tower.x, (this.padById.get(tower.padId)?.height ?? 0) + padHeight, tower.z);
    const spin = 1 - Math.exp(-dt * 14);
    actor.head.rotation.y = acquired ? tower.heading : actor.head.rotation.y + nearestAngle(actor.head.rotation.y, tower.heading) * spin;
    for (const [index, lamp] of actor.levelLamps.entries()) lamp.visible = index < tower.level;
    if (actor.powerBand) actor.powerBand.visible = tower.branch === 'power';
    if (actor.controlBand) actor.controlBand.visible = tower.branch === 'control';
    const shotAt = this.towerShotTimes.get(tower.padId) ?? -20;
    const recoil = Math.max(0, 1 - (this.visualTime - shotAt) * 6);
    if (tower.kind === 'vulcan') {
      actor.motion.rotation.z += dt * (1.1 + 21 * recoil);
      actor.motion.position.z = 0.78 - 0.24 * recoil;
    } else if (tower.kind === 'frost' || tower.kind === 'arc') {
      actor.motion.rotation.y = this.visualTime * (tower.kind === 'arc' ? 2.9 : 1.85);
      actor.motion.position.y = (tower.kind === 'arc' ? 1.45 : 1.1) + Math.sin(this.visualTime * 3 + tower.id) * 0.16;
    } else if (tower.kind === 'prism') {
      actor.motion.rotation.z += dt * (0.75 + recoil * 6);
    } else if (tower.kind === 'warden') {
      actor.motion.position.y = 1.48 + Math.sin(this.visualTime * 2.5 + tower.id) * 0.12;
    } else if (tower.kind === 'rail') {
      actor.motion.position.z = 0.21 - recoil * 0.37;
    } else {
      actor.motion.rotation.x = Math.PI / 4 + recoil * 0.2;
      actor.motion.position.y = 0.48 - recoil * 0.17;
    }
  }

  private animateEnemy(actor: EnemyActor, enemy: Enemy, acquired: boolean, dt: number) {
    const flight = enemyElevation[enemy.kind];
    const phase = this.visualTime * (enemy.kind === 'runner' ? 13 : enemy.kind === 'boss' ? 2.1 : 5) + enemy.id * 0.91;
    const isFlying = flight > 0;
    const height = this.heightAt(enemy.x, enemy.z) + flight;
    actor.root.position.set(enemy.x, height, enemy.z);
    const turn = 1 - Math.exp(-dt * 14);
    actor.body.rotation.y = acquired ? enemy.heading : actor.body.rotation.y + nearestAngle(actor.body.rotation.y, enemy.heading) * turn;
    actor.body.position.y = (isFlying ? 0.46 : 0.055) * Math.sin(phase) + (enemy.kind === 'boss' ? enemy.pulseCharge * 0.32 : 0);
    actor.hitFlash.visible = this.flashes.has(enemy.id);
    if (actor.crown) actor.crown.visible = enemy.bossRank === 'prime';
    if (actor.ability) {
      actor.ability.visible = enemy.barrier > 0 || (enemy.kind === 'mender' && enemy.channel > 0)
        || (enemy.kind === 'phaser' && enemy.abilityTimer < 0.7);
      if (actor.ability.visible) {
        actor.ability.rotation.y = this.visualTime * 2.8;
        actor.ability.scale.setScalar(1 + Math.sin(phase * 1.4) * 0.08);
      }
    }
    if (enemy.kind === 'boss' && actor.enrage) {
      const enraged = enemy.bossPhase === 2;
      if (!this.weakPoint) this.weakPoint = bossWeakPoint(enemy);
      actor.body.scale.setScalar(enraged ? 1.13 : 1);
      actor.enrage.visible = enraged;
      if (enraged) {
        actor.enrage.rotation.y = this.visualTime * 2.75;
        actor.enrage.position.y = 1.7 + Math.sin(phase * 1.8) * 0.56;
      }
    }
    for (const [index, limb] of actor.limbs.entries()) {
      const side = index % 2 === 0 ? -1 : 1;
      if (enemy.kind === 'runner' || enemy.kind === 'aegis') limb.rotation.x = 0.35 * Math.sin(phase + index * Math.PI * 0.75);
      if (isFlying) limb.rotation.z = side * Math.sin(phase + side * 0.25) * (enemy.kind === 'boss' ? 0.15 + enemy.pulseCharge * 0.1 : 0.29);
    }
    actor.health.visible = enemy.kind === 'boss' || (this.quality === 'high' && enemy.hp < enemy.maxHp);
    if (actor.health.visible) {
      actor.health.quaternion.copy(this.camera.quaternion);
      const ratio = Math.max(0, enemy.hp / enemy.maxHp);
      const width = actor.healthFill.userData.width as number;
      actor.healthFill.scale.x = width * ratio;
      actor.healthFill.position.x = (ratio - 1) * width * 0.5;
    }
  }

  private animateProjectile(actor: ProjectileActor, projectile: Projectile, acquired: boolean, dt: number) {
    direction.set(projectile.targetX - projectile.x, 0, projectile.targetZ - projectile.z);
    const target = this.enemyKinds.get(projectile.targetId);
    const targetHeight = target ? enemyElevation[target] + 0.8 : 0.8;
    const progress = Math.max(0, Math.min(1, projectile.progress));
    const arc = projectile.kind === 'sunburst' ? Math.sin(progress * Math.PI) * 5.2 : 0;
    const height = this.heightAt(projectile.x, projectile.z) + THREE.MathUtils.lerp(2.5, targetHeight, progress) + arc;
    actor.root.position.set(projectile.x, height, projectile.z);
    actor.root.rotation.y = Math.atan2(direction.x, direction.z);
    if (projectile.kind === 'sunburst') actor.root.rotation.x = -Math.cos(progress * Math.PI) * 0.48;
    if (acquired) actor.trailAt = -1;
    const trailInterval = this.quality === 'high' ? 0.025 : 0.065;
    if (this.quality !== 'low' && dt > 0 && this.visualTime - actor.trailAt >= trailInterval) {
      actor.trailAt = this.visualTime;
      direction.normalize();
      this.effects.trail(projectile.x, height, projectile.z, projectile.kind, direction.x, direction.z);
    }
  }

  private updateRings(state: GameState, selectedPad: string | null, buildKind: TowerKind | null) {
    if (!this.drag && this.hoverClient && (this.ability === 'strike' || !this.pointerHit)) {
      this.pointerHit = this.getHit(this.hoverClient.x, this.hoverClient.y);
    }
    const pad = this.padById.get(selectedPad ?? this.pointerHit?.padId ?? '');
    const selectedTower = pad && state.towers.find((tower) => tower.padId === pad.id);
    const radius = selectedTower?.stats.range ?? (buildKind ? TOWERS[buildKind].range : 0);
    this.selectionRing.set(radius && pad ? pad : null, radius, 0xd9f784);
    this.aimRing.set(this.ability === 'strike' ? this.pointerHit?.point ?? null : null, SKILLS.strike.radius, 0xffbc69);
  }

  private getHit(clientX: number, clientY: number, exact = false): SceneHit {
    const bounds = this.canvas.getBoundingClientRect();
    this.pointer.set(2 * (clientX - bounds.left) / bounds.width - 1, 1 - 2 * (clientY - bounds.top) / bounds.height);
    this.picker.setFromCamera(this.pointer, this.camera);
    this.overlaps.length = 0;
    if (this.ability === 'strike' && this.weakPoint && this.picker.intersectObject(this.weakPointMarker.root, true, this.overlaps).length) {
      return { padId: null, point: this.weakPoint };
    }
    if (exact) {
      const terrain = this.picker.intersectObjects(this.pickGround, false, this.overlaps)[0];
      this.overlaps.length = 0;
      this.picker.intersectObjects(this.towerRoots, true, this.overlaps);
      this.picker.intersectObjects(this.padRoots, true, this.overlaps);
      const closest = this.overlaps[0];
      let object = closest && (!terrain || closest.distance <= terrain.distance + 0.35) ? closest.object : undefined;
      while (object && !object.userData.padId) object = object.parent ?? undefined;
      if (terrain || object) {
        const point = terrain?.point ?? closest.point;
        return { padId: (object?.userData.padId as string | undefined) ?? null, point: { x: point.x, z: point.z } };
      }
    }
    if (!this.picker.ray.intersectPlane(this.groundPlane, this.groundPoint)) return { padId: null, point: null };
    for (let iteration = 0; iteration < 3; iteration++) {
      this.groundPlane.constant = -this.heightAt(this.groundPoint.x, this.groundPoint.z);
      this.picker.ray.intersectPlane(this.groundPlane, this.groundPoint);
    }
    this.groundPlane.constant = 0;
    const { x, z } = this.groundPoint;
    let padId: string | null = null;
    let closest = 2.55 ** 2;
    for (const pad of STAGES[this.stage].pads) {
      const distance = (pad.x - x) ** 2 + (pad.z - z) ** 2;
      if (distance >= closest) continue;
      closest = distance;
      padId = pad.id;
    }
    return { padId, point: Math.hypot(x, z) <= this.radiusAt(Math.atan2(z, x)) ? { x, z } : null };
  }

  private onPointerDown = (event: PointerEvent) => {
    if (this.contextLost) return;
    if (event.pointerType === 'touch') {
      if (this.touches.size >= 2) return;
      this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.canvas.setPointerCapture(event.pointerId);
      if (this.touches.size === 2) {
        this.drag = null;
        this.pointerHit = null;
        this.pinchDistance = this.currentPinchDistance();
        return;
      }
    }
    if (this.drag || (event.button !== 0 && event.button !== 2)) return;
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, travel: 0, button: event.button };
    if (!this.canvas.hasPointerCapture(event.pointerId)) this.canvas.setPointerCapture(event.pointerId);
  };

  private onPointerMove = (event: PointerEvent) => {
    if (this.contextLost) return;
    if (event.pointerType === 'touch') {
      const touch = this.touches.get(event.pointerId);
      if (!touch) return;
      touch.x = event.clientX;
      touch.y = event.clientY;
      if (this.touches.size === 2) {
        const distance = this.currentPinchDistance();
        if (distance > 2 && this.pinchDistance > 2) this.zoom(this.pinchDistance / distance);
        this.pinchDistance = distance;
        return;
      }
    }
    this.hoverClient = { x: event.clientX, y: event.clientY };
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) {
      this.pointerHit = this.getHit(event.clientX, event.clientY);
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.travel += Math.hypot(dx, dy);
    if (drag.travel < 3) return;
    this.targetAzimuth -= dx * 0.0065;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + dy * 0.0045, 0.29, 1.27);
    this.pointerHit = null;
  };

  private onPointerUp = (event: PointerEvent) => {
    if (event.pointerType === 'touch' && this.finishTouch(event.pointerId)) return;
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    this.drag = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    this.pointerHit = this.getHit(event.clientX, event.clientY, true);
    if (drag.travel < 5 && drag.button === 0) this.onClick(this.pointerHit);
  };

  private onPointerCancel = (event: PointerEvent) => {
    if (event.pointerType === 'touch' && this.finishTouch(event.pointerId)) return;
    this.drag = null;
    this.hoverClient = null;
    this.pointerHit = null;
  };

  private onPointerLeave = () => {
    if (!this.drag) {
      this.hoverClient = null;
      this.pointerHit = null;
    }
  };

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    if (this.contextLost) return;
    const factor = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? this.height : 1;
    this.zoom(Math.exp(event.deltaY * factor * 0.0012));
  };

  private zoom(factor: number) {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance * factor, 41, 155);
    this.pointerHit = null;
  }

  private currentPinchDistance() {
    const [first, second] = this.touches.values();
    return first && second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
  }

  private finishTouch(pointerId: number) {
    const wasPinching = this.touches.size === 2;
    if (!this.touches.delete(pointerId) || !wasPinching) return false;
    if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    this.pinchDistance = 0;
    this.hoverClient = null;
    const [remaining] = this.touches.entries();
    // Suppress a tap from either finger after a two-finger gesture.
    this.drag = remaining ? { id: remaining[0], ...remaining[1], travel: 5, button: 0 } : null;
    return true;
  }

  private onContextMenu = (event: MouseEvent) => event.preventDefault();
}
