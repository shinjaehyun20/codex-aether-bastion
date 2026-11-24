import * as THREE from 'three';

export type RenderQuality = 'low' | 'medium' | 'high';

export interface PassBudget {
  passes: number;
  renderPixels: number;
  worldPixels: number;
  canvasPixels: number;
  postPixels: number;
  shaderTextureReadsLowerBound: number;
  shaderTextureReadsUpperBound: number;
}

export const emptyPassBudget: Readonly<PassBudget> = Object.freeze({
  passes: 0, renderPixels: 0, worldPixels: 0, canvasPixels: 0, postPixels: 0,
  shaderTextureReadsLowerBound: 0, shaderTextureReadsUpperBound: 0,
});

function passBudget(canvasPixels: number, worldPixels: number, bloomPixels: number): PassBudget {
  if (!bloomPixels) {
    return { ...emptyPassBudget, passes: 1, renderPixels: canvasPixels, worldPixels: canvasPixels, canvasPixels };
  }
  // The scope is the explicit color passes. Scene overdraw and renderer-managed shadow maps are separate.
  const postPixels = canvasPixels + 3 * bloomPixels;
  const bloomReads = (4 + 5 + 5) * bloomPixels;
  return {
    passes: 5, renderPixels: worldPixels + postPixels, worldPixels, canvasPixels, postPixels,
    // Composite: center + four FXAA probes + depth + bloom, with 2 edge taps and 2 fringe taps conditional.
    shaderTextureReadsLowerBound: bloomReads + 7 * canvasPixels,
    shaderTextureReadsUpperBound: bloomReads + 11 * canvasPixels,
  };
}

const screenVertex = `
  varying vec2 point;
  void main() {
    point = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const bloomExtract = `
  uniform sampler2D image;
  uniform vec2 texel;
  uniform vec2 threshold;
  varying vec2 point;
  void main() {
    vec3 color = 0.25 * (
      texture2D(image, point + texel * vec2(-1.,-1.)).rgb +
      texture2D(image, point + texel * vec2( 1.,-1.)).rgb +
      texture2D(image, point + texel * vec2(-1., 1.)).rgb +
      texture2D(image, point + texel * vec2( 1., 1.)).rgb
    );
    float high = max(color.r, max(color.g, color.b));
    gl_FragColor = vec4(min(color, vec3(4.0)) * smoothstep(threshold.x, threshold.y, high), 1.);
  }
`;

const bloomBlur = `
  uniform sampler2D image;
  uniform vec2 axis;
  varying vec2 point;
  void main() {
    vec3 color = texture2D(image, point).rgb * .227027;
    color += (texture2D(image, point + axis * 1.384615).rgb + texture2D(image, point - axis * 1.384615).rgb) * .316216;
    color += (texture2D(image, point + axis * 3.230769).rgb + texture2D(image, point - axis * 3.230769).rgb) * .070270;
    gl_FragColor = vec4(color, 1.);
  }
`;

const composite = `
  uniform sampler2D image;
  uniform sampler2D bloom;
  uniform sampler2D depth;
  uniform vec2 texel;
  uniform vec2 clipPlanes;
  uniform vec3 fogColor;
  uniform float aberration;
  uniform float bloomStrength;
  varying vec2 point;

  float sampleLuma(vec3 color) {
    return dot(color, vec3(.299, .587, .114));
  }

  vec3 antialias(vec2 uv, vec3 center) {
    vec3 nw = texture2D(image, uv + vec2(-1., -1.) * texel).rgb;
    vec3 ne = texture2D(image, uv + vec2( 1., -1.) * texel).rgb;
    vec3 sw = texture2D(image, uv + vec2(-1.,  1.) * texel).rgb;
    vec3 se = texture2D(image, uv + vec2( 1.,  1.) * texel).rgb;
    vec4 corners = vec4(sampleLuma(nw), sampleLuma(ne), sampleLuma(sw), sampleLuma(se));
    float luma = sampleLuma(center);
    float low = min(luma, min(min(corners.x, corners.y), min(corners.z, corners.w)));
    float high = max(luma, max(max(corners.x, corners.y), max(corners.z, corners.w)));
    if (high - low < max(.04, .12 * high)) return center;
    vec2 direction = vec2(-dot(corners, vec4(1., 1., -1., -1.)), dot(corners, vec4(1., -1., 1., -1.)));
    float reduce = max(dot(corners, vec4(.03125)), .0078125);
    direction = texel * clamp(direction / (min(abs(direction.x), abs(direction.y)) + reduce), -5., 5.);
    vec3 inner = .5 * (texture2D(image, uv - direction / 6.).rgb + texture2D(image, uv + direction / 6.).rgb);
    return mix(center, inner, .67);
  }

  void main() {
    vec3 center = texture2D(image, point).rgb;
    vec3 color = antialias(point, center);
    vec2 radial = (point - vec2(.5, .52)) * 2.;
    float edge = dot(radial, radial);
    if (aberration > .001 && edge > .28) {
      vec2 fringe = texel * radial * aberration * smoothstep(.28, 1.85, edge);
      color.r += (texture2D(image, point + fringe).r - center.r) * .55;
      color.b += (texture2D(image, point - fringe).b - center.b) * .55;
    }
    float clipDepth = texture2D(depth, point).r;
    float distanceFromEye = clipPlanes.x * clipPlanes.y / max(.01, clipPlanes.y - clipDepth * (clipPlanes.y - clipPlanes.x));
    float distanceFog = smoothstep(43., 177., distanceFromEye) * step(clipDepth, .99999);
    float groundFog = distanceFog * mix(.31, 1., 1. - smoothstep(.18, .79, point.y));
    color = mix(color, fogColor, .13 * groundFog);
    color += texture2D(bloom, point).rgb * bloomStrength;
    color *= 1. - .18 * smoothstep(.36, 1.83, edge);
    gl_FragColor = vec4(max(vec3(0.), color), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, toneMapped = false) {
  return new THREE.ShaderMaterial({
    uniforms,
    fragmentShader,
    vertexShader: screenVertex,
    depthTest: false,
    depthWrite: false,
    toneMapped,
  });
}

export class BattlefieldPost {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly geometry = new THREE.BufferGeometry();
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private targets: ReturnType<typeof this.createTargets>;
  private readonly bloomExtract = pass(bloomExtract, { image: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: new THREE.Vector2() } });
  private readonly bloomBlur = pass(bloomBlur, { image: { value: null }, axis: { value: new THREE.Vector2() } });
  private readonly composite = pass(composite, {
    image: { value: null }, bloom: { value: null }, depth: { value: null },
    texel: { value: new THREE.Vector2() }, clipPlanes: { value: new THREE.Vector2() },
    fogColor: { value: new THREE.Color(0x3d544d) }, aberration: { value: 0 }, bloomStrength: { value: 0 },
  }, true);
  private quality: RenderQuality = 'high';
  private workload: Readonly<PassBudget> = emptyPassBudget;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.targets = this.createTargets();
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(this.geometry, this.composite);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  get enabled() { return this.quality !== 'low'; }
  get budget() { return this.workload; }

  resize(width: number, height: number, quality: RenderQuality) {
    this.quality = quality;
    const { world, bloom, blur } = this.targets;
    const worldScale = quality === 'high' ? .93 : quality === 'medium' ? .73 : 0;
    const bloomScale = quality === 'high' ? .27 : quality === 'medium' ? .17 : 0;
    world.setSize(Math.max(1, Math.round(width * worldScale)), Math.max(1, Math.round(height * worldScale)));
    bloom.setSize(Math.max(1, Math.round(width * bloomScale)), Math.max(1, Math.round(height * bloomScale)));
    blur.setSize(bloom.width, bloom.height);
    this.composite.uniforms.texel.value.set(1 / world.width, 1 / world.height);
    this.bloomExtract.uniforms.texel.value.set(1 / world.width, 1 / world.height);
    this.workload = passBudget(width * height, world.width * world.height, this.enabled ? bloom.width * bloom.height : 0);
  }

  render(world: THREE.Scene, camera: THREE.PerspectiveCamera, shake: number) {
    this.renderer.info.reset();
    if (!this.enabled) {
      this.renderer.render(world, camera);
      return;
    }

    const { world: colorTarget, bloom, blur } = this.targets;
    this.renderer.setRenderTarget(colorTarget);
    this.renderer.render(world, camera);
    this.draw(this.bloomExtract, bloom);
    this.bloomBlur.uniforms.image.value = bloom.texture;
    this.bloomBlur.uniforms.axis.value.set(1 / bloom.width, 0);
    this.draw(this.bloomBlur, blur);
    this.bloomBlur.uniforms.image.value = blur.texture;
    this.bloomBlur.uniforms.axis.value.set(0, 1 / bloom.height);
    this.draw(this.bloomBlur, bloom);

    const uniforms = this.composite.uniforms;
    if (world.fog) uniforms.fogColor.value.copy(world.fog.color);
    uniforms.clipPlanes.value.set(camera.near, camera.far);
    uniforms.aberration.value = this.quality === 'high' ? .48 + Math.min(1.2, shake) * 1.15 : .24;
    uniforms.bloomStrength.value = this.quality === 'high' ? .38 : .29;
    this.draw(this.composite, null);
  }

  releaseLostResources() {
    this.dispose();
    this.workload = emptyPassBudget;
  }

  rebuildTargets() { this.targets = this.createTargets(); }

  dispose() {
    this.disposeTargets();
    this.bloomExtract.dispose();
    this.bloomBlur.dispose();
    this.composite.dispose();
    this.geometry.dispose();
  }

  private createTargets() {
    const hdr = this.renderer.extensions.has('EXT_color_buffer_float');
    const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    const world = new THREE.WebGLRenderTarget(1, 1, { type, depthTexture });
    const bloom = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    const blur = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    this.bloomExtract.uniforms.image.value = world.texture;
    this.bloomExtract.uniforms.threshold.value.set(hdr ? 1.03 : 0.76, hdr ? 1.75 : 1.0);
    this.composite.uniforms.image.value = world.texture;
    this.composite.uniforms.bloom.value = bloom.texture;
    this.composite.uniforms.depth.value = depthTexture;
    return { world, bloom, blur };
  }

  private disposeTargets() {
    for (const target of Object.values(this.targets)) target.dispose();
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }
}
