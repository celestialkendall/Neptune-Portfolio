// The 3D scene: renderer, space background, MacBook + iPhone, and the
// animation state that the intro + scroll timeline drive.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
// Hashed filenames from the build (e.g. assets/macbook-3f9a1c.glb): cached for a year and
// re-downloaded only when the model actually changes.
import MACBOOK_URL from './assets/models/macbook.glb?url';
import IPHONE_URL from './assets/models/iphone.glb?url';

const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

// ───────── image quality helpers ─────────

const TEX_SLOTS = [
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap',
  'transmissionMap', 'thicknessMap', 'anisotropyMap', 'specularColorMap', 'specularIntensityMap',
  'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'iridescenceMap',
  'iridescenceThicknessMap', 'sheenColorMap', 'sheenRoughnessMap',
];

/** Full trilinear + max anisotropic filtering on every model texture (glTF defaults to 1x, and
 *  one of the MacBook's grille maps ships with nearest-neighbour sampling). */
function sharpenTextures(root, aniso) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      for (const k of TEX_SLOTS) {
        const t = m[k];
        if (!t?.isTexture) continue;
        t.anisotropy = aniso;
        t.magFilter = THREE.LinearFilter;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.generateMipmaps = true;
        t.needsUpdate = true;
      }
    }
  });
}

/** The MacBook's top-case grille texture is a 252px dot grid; rebuild it at 8x so the holes stay round. */
function makeGrilleTexture(aniso) {
  const N = 14; // dots per side, same layout as the original
  const S = 2016; // 252 * 8
  const step = S / N;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgb(221,221,221)';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#000';
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      ctx.beginPath();
      ctx.arc((x + 0.5) * step, (y + 0.5) * step, step * 0.278, 0, Math.PI * 2);
      ctx.fill();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

// Screen sampling: 4 rotated-grid taps inside each pixel's footprint, each one mip sharper.
// Small UI text stays crisp at a distance without shimmering, like a photo of a real panel.
const SUPERSAMPLED_MAP = /* glsl */ `
#ifdef USE_MAP
  vec2 ssx = dFdx( vMapUv );
  vec2 ssy = dFdy( vMapUv );
  vec4 sampledDiffuseColor = 0.25 * (
    texture2D( map, vMapUv + 0.125 * ssx + 0.375 * ssy, -1.0 ) +
    texture2D( map, vMapUv + 0.375 * ssx - 0.125 * ssy, -1.0 ) +
    texture2D( map, vMapUv - 0.125 * ssx - 0.375 * ssy, -1.0 ) +
    texture2D( map, vMapUv - 0.375 * ssx + 0.125 * ssy, -1.0 ) );
  diffuseColor *= sampledDiffuseColor;
#endif
`;

function makeScreenMaterial(map, opts = {}) {
  const m = new THREE.MeshBasicMaterial({ map, color: 0x000000, toneMapped: false, ...opts });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', SUPERSAMPLED_MAP);
  };
  m.customProgramCacheKey = () => 'supersampled-screen';
  return m;
}

// ───────── look: studio reflections, shadows, materials ─────────

/**
 * A black photo studio with soft boxes, used only for reflections. Metal and glass pick up
 * long clean highlight streaks (like product photography) instead of a generic room.
 */
function makeStudioEnvironment(renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x030303, side: THREE.BackSide })));
  const box = (w, h, intensity, pos, look = [0, 0, 0]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.lookAt(...look);
    env.add(m);
  };
  box(7, 3, 3.2, [0, 6, 1]); // overhead key
  box(1.2, 7, 5.5, [-6, 1.5, 1.5]); // left strip
  box(1.2, 7, 3.0, [6, 1.5, 2.5]); // right strip
  box(9, 2, 1.6, [0, 3, -7]); // back rim
  box(8, 4, 0.7, [0, 1, 7]); // soft front fill (gives screens and lenses a gentle sheen)
  box(14, 14, 0.12, [0, -6, 0]); // faint floor bounce
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  env.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return tex;
}

/** Glass that shows only its reflections (added on top), like a camera cover or screen glass. */
function reflectiveGlass({ roughness = 0.03, intensity = 1.5 } = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: 0x000000,
    metalness: 0,
    roughness,
    clearcoat: 1,
    clearcoatRoughness: Math.min(roughness, 0.05),
    envMapIntensity: intensity,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

function enableShadows(root, { skip = () => false } = {}) {
  root.traverse((o) => {
    if (!o.isMesh || skip(o)) return;
    const transparent = [].concat(o.material).some((m) => m.transparent);
    o.castShadow = !transparent;
    o.receiveShadow = true;
  });
}

// ───────── space background ─────────

function makeStars(count) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    // random point on a thick spherical shell
    const u = Math.random() * 2 - 1;
    const th = Math.random() * Math.PI * 2;
    const r = 5 + Math.random() * 14;
    const s = Math.sqrt(1 - u * u);
    pos[i * 3] = r * s * Math.cos(th);
    pos[i * 3 + 1] = r * u;
    pos[i * 3 + 2] = r * s * Math.sin(th);
    const big = Math.random() > 0.97;
    size[i] = big ? 2.2 + Math.random() * 1.8 : 0.6 + Math.random() * 1.3;
    phase[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPR;
      varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPR * 1.6;
        vA = 0.55 + 0.45 * sin(uTime * (0.5 + aPhase * 1.5) + aPhase * 40.0);
        vA *= smoothstep(0.6, 2.4, aSize) * 0.5 + 0.5;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        a = a * a;
        gl_FragColor = vec4(vec3(1.0), a * vA);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

function makePlanet() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLight: { value: new THREE.Vector3(0.6, 0.5, -0.75).normalize() } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vObj;
      varying vec3 vView;
      void main() {
        vObj = position;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      varying vec3 vN;
      varying vec3 vObj;
      varying vec3 vView;
      void main() {
        vec3 n = normalize(vN);
        float diff = max(dot(n, uLight), 0.0);
        float y = normalize(vObj).y;
        float bands = 0.78 + 0.12 * sin(y * 26.0 + sin(y * 7.0) * 2.0) + 0.1 * sin(y * 61.0);
        float rim = pow(1.0 - max(dot(n, vView), 0.0), 4.0);
        // a dim, back-lit crescent: it should sit behind the devices, never compete with them
        vec3 col = vec3(0.9) * bands * pow(diff, 2.0) * 0.16;
        col += vec3(1.0) * rim * (0.015 + 0.38 * smoothstep(0.0, 0.7, dot(n, uLight)));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), mat);
  return m;
}

// ───────── stage ─────────

export class Stage {
  constructor(canvas, { macScreen, phoneScreen }) {
    this.canvas = canvas;
    this.macScreen = macScreen;
    this.phoneScreen = phoneScreen;
    this.overlay = null; // genie
    this.paused = false;
    this.coarse = matchMedia('(pointer: coarse)').matches;

    // Animation state (0..1). The intro timeline and the scroll timeline tween these.
    this.state = {
      macIntro: 0,
      phoneIntro: 0,
      macTurn: 0,
      lid: 0,
      macPower: 0,
      phoneSpin: 0,
      phonePower: 0,
      cam: 0,
      travel: 0,
      introCam: 0,
    };
    this.hover = { mac: 0, phone: 0 };
    this.hoverTarget = null;
    // While a window is flying in/out (or open), devices hold their exact pose: no hover
    // changes, no pointer parallax changes. `time` only advances while frames render, so
    // the idle float continues seamlessly after the scene was paused.
    this.frozen = false;
    this.time = 0;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // Desktop renders supersampled (up to 2x, within a pixel budget) and steps down
    // automatically if the GPU can't hold ~45fps. See #pixelRatioCap / #adaptQuality.
    this.prLimit = Infinity;
    this.perf = { last: 0, acc: 0, n: 0 };
    // model texture images are released after upload (see #uploadAndFreeTextures), so if the
    // GPU context is lost and restored (rare: driver reset, tab sleeping), start fresh
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setClearColor(0x000000, 1);
    // soft shadows: lid on keyboard, keys on the deck, the camera bump on the iPhone's back
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.02, 40);
    this.camTarget = new THREE.Vector3();

    this.scene.environment = makeStudioEnvironment(renderer);
    this.scene.environmentIntensity = 0.9;

    const key = new THREE.DirectionalLight(0xffffff, 1.7);
    key.position.set(1.0, 2.4, 2.2);
    key.target.position.set(0.05, 0.03, 0);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(this.coarse ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -0.5, right: 0.5, top: 0.5, bottom: -0.5, near: 1.5, far: 5.5 });
    key.shadow.bias = -0.0002;
    key.shadow.normalBias = 0.0012;
    key.shadow.radius = 3;
    const rim = new THREE.DirectionalLight(0xffffff, 3.0);
    rim.position.set(-2.2, 1.4, -2.6);
    const fill = new THREE.HemisphereLight(0xffffff, 0x000000, 0.25);
    this.scene.add(key, key.target, rim, fill);

    this.stars = makeStars(this.coarse ? 1600 : 2800);
    this.scene.add(this.stars);
    this.planet = makePlanet();
    this.scene.add(this.planet);

    this.pointer = new THREE.Vector2(0, 0);
    this.pointerSmooth = new THREE.Vector2(0, 0);
    this.pointerNDC = new THREE.Vector2(10, 10);
    this.raycaster = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this._v = new THREE.Vector3();
    this.aniso = renderer.capabilities.getMaxAnisotropy();
  }

  /** Render resolution: supersampled on desktop (<=2x and <= ~9.5 MP), device-native on touch. */
  #pixelRatioCap(w, h) {
    const dpr = window.devicePixelRatio || 1;
    if (this.coarse) return Math.min(dpr, 2);
    const budget = Math.sqrt(9.5e6 / (w * h));
    return Math.min(2, Math.max(dpr, budget));
  }

  #applyPixelRatio() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.max(1, Math.min(this.#pixelRatioCap(w, h), this.prLimit));
    if (Math.abs(pr - this.renderer.getPixelRatio()) > 0.001) this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.stars.material.uniforms.uPR.value = pr;
  }

  /** If frames average slower than ~45fps, step the render resolution down. */
  #adaptQuality() {
    const now = performance.now();
    const d = now - this.perf.last;
    this.perf.last = now;
    if (d > 100 || document.visibilityState !== 'visible') return; // tab switch / throttled
    this.perf.acc += d;
    this.perf.n += 1;
    if (this.perf.n < 90) return;
    const avg = this.perf.acc / this.perf.n;
    this.perf.acc = 0;
    this.perf.n = 0;
    const pr = this.renderer.getPixelRatio();
    if (avg > 22 && pr > 1.01) {
      this.prLimit = Math.max(1, pr - 0.25);
      this.#applyPixelRatio();
    }
  }

  async load(onProgress) {
    // Full-quality models, losslessly compressed (scripts/optimize-models.mjs): lossless WebP
    // textures + meshopt's lossless geometry codec. Progress is reported by bytes.
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const bytes = { mac: [0, 15.6e6], phone: [0, 2.8e6] };
    const report = () => {
      const loaded = bytes.mac[0] + bytes.phone[0];
      const total = bytes.mac[1] + bytes.phone[1];
      onProgress?.(Math.min(1, loaded / total));
    };
    const load = (url, key) =>
      new Promise((res, rej) =>
        loader.load(
          url,
          res,
          (e) => {
            bytes[key] = [e.loaded, e.total || bytes[key][1]];
            report();
          },
          rej,
        ),
      );
    const [mac, phone] = await Promise.all([load(MACBOOK_URL, 'mac'), load(IPHONE_URL, 'phone')]);
    this.#setupMac(mac.scene);
    this.#setupPhone(phone.scene);
    this.resize();
    // compile everything up front so the first scroll doesn't hitch
    this.renderer.compile(this.scene, this.camera);
    this.#uploadAndFreeTextures([mac.scene, phone.scene]);
  }

  /**
   * Upload every model texture to the GPU now, then release the browser's decoded copy of
   * the image (~60 MB of RAM for the MacBook alone). The GPU keeps the texture; nothing
   * visible changes. If the GPU context is ever lost, the page reloads to restore it.
   */
  #uploadAndFreeTextures(roots) {
    const seen = new Set();
    for (const root of roots) {
      root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) {
          for (const k of TEX_SLOTS) {
            const t = m[k];
            if (!t?.isTexture || seen.has(t) || t.isCanvasTexture) continue;
            seen.add(t);
            this.renderer.initTexture(t);
            const img = t.image;
            if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
              img.close();
              t.image = { width: img.width, height: img.height }; // keep dimensions for three's bookkeeping
            }
          }
        }
      });
    }
  }

  #setupMac(model) {
    this.lid = model.getObjectByName('Lid');
    // The export has the lid open (~110°); remember that as "open", and start closed.
    this.lidOpenX = this.lid.rotation.x;
    model.traverse((o) => {
      if (!o.isMesh) return;
      const name = o.material?.name;
      if (name === 'OLED') {
        this.macScreenMesh = o;
        o.material = makeScreenMaterial(this.macScreen.texture, { side: THREE.DoubleSide });
        o.geometry.computeBoundingBox();
      } else if (name === 'Display glass nanotexture') {
        // The original is a 60% black film that relied on a 10x emissive screen behind it.
        // Instead: a reflection-only layer, so the panel picks up a soft studio sheen.
        o.material = reflectiveGlass({ roughness: 0.32, intensity: 0.45 });
      } else if (name === 'Keycap') {
        // The legends were drawn with glass transmission, which samples a blurred copy of the
        // scene (the "mushy" glow). Print them directly instead, with a faint backlight.
        const m = o.material;
        m.transmission = 0;
        m.transmissionMap = null;
        m.emissiveMap = m.map;
        m.emissive = new THREE.Color(0xffffff);
        m.emissiveIntensity = 0.16;
        m.roughness = 0.58; // matte black caps, like the real keyboard
        m.envMapIntensity = 0.55;
        m.needsUpdate = true;
      } else if (name === 'Apple logo') {
        // modern MacBooks have a mirror-polished logo, not a glowing one
        const m = o.material;
        m.emissive.setScalar(0);
        m.emissiveIntensity = 0;
        m.color.setScalar(0.92);
        m.metalness = 1;
        m.roughness = 0.06;
        m.envMapIntensity = 1.4;
      } else if (name === 'Camera lens') {
        o.material = reflectiveGlass({ roughness: 0.01, intensity: 2.6 });
      } else if (name === 'top case speaker grill') {
        const m = o.material;
        const t = makeGrilleTexture(this.aniso);
        if (m.map) t.channel = m.map.channel;
        m.map = t;
        m.needsUpdate = true;
      }
    });
    sharpenTextures(model, this.aniso);
    enableShadows(model, { skip: (o) => o === this.macScreenMesh });
    const rig = new THREE.Group(); // driven by intro + scroll
    const float = new THREE.Group(); // idle bobbing
    rig.add(float);
    float.add(model);
    this.scene.add(rig);
    this.mac = { rig, float, model };
  }

  #setupPhone(model) {
    model.traverse((o) => {
      if (o.isMesh && o.name === 'Front_Screen') {
        this.phoneScreenMesh = o;
        o.material = makeScreenMaterial(this.phoneScreen.texture, {
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -4,
        });
        o.geometry.computeBoundingBox();
      }
    });
    sharpenTextures(model, this.aniso);
    this.#polishPhone(model);
    enableShadows(model, { skip: (o) => o === this.phoneScreenMesh || o === this.phoneGloss });
    model.position.y = -0.075; // pivot around the middle of the phone
    const rig = new THREE.Group();
    const float = new THREE.Group();
    rig.add(float);
    float.add(model);
    this.scene.add(rig);
    this.phone = { rig, float, model };
  }

  /** Camera lenses, cover glass and screen glass on the iPhone. */
  #polishPhone(model) {
    const lens = /^BASE_Cam_Lens(0[123]|_Front)$/;
    const seen = new Set();
    model.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      const name = m?.name ?? '';
      if (name === 'BASE_Glass' || name === 'BASE_Flash_Glass') {
        // the camera cover glass was fully transparent, which also hid its reflections
        o.material = reflectiveGlass({ roughness: 0.02, intensity: name === 'BASE_Glass' ? 2.4 : 1.6 });
        return;
      }
      if (seen.has(m)) return;
      seen.add(m);
      if (lens.test(name)) {
        // coated optics: glossy, a touch of iridescent coating, crisp studio highlights
        m.roughness = 0.08;
        m.clearcoat = 1;
        m.clearcoatRoughness = 0.02;
        m.iridescence = 0.45;
        m.envMapIntensity = 1.8;
      } else if (name === 'BASE_Cam_Lens_Outer') {
        m.roughness = 0.04;
        m.envMapIntensity = 2.2;
      } else if (name === 'BASE_Cam_Edge_Black' || name === 'BASE_Black') {
        m.envMapIntensity = 1.6;
      } else if (/Side_Panel|Antenna|Button/.test(name)) {
        m.envMapIntensity = 1.25; // polished titanium-like frame
      } else if (name === 'COLOUR_Blue_Backpanel') {
        m.envMapIntensity = 1.2;
      }
    });
    // a glass layer over the display so the lock screen catches reflections like a real phone
    const screen = this.phoneScreenMesh;
    this.phoneGloss = new THREE.Mesh(screen.geometry, reflectiveGlass({ roughness: 0.05, intensity: 0.55 }));
    this.phoneGloss.position.copy(screen.position);
    this.phoneGloss.position.z += 0.0002;
    this.phoneGloss.renderOrder = 2;
    screen.parent.add(this.phoneGloss);
  }

  // ───────── layout (responsive framing) ─────────

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.#applyPixelRatio();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.layout = this.#computeLayout(w / h);
  }

  #computeLayout(aspect) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const tanH = tanV * aspect;
    const fitW = (width, min) => Math.max(min, width / 2 / tanH);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    if (aspect >= 1) {
      const macPos = V(-0.07, 0, 0);
      const phonePos = V(0.25, 0.02, 0.07);
      const dS = fitW(0.78, 1.05);
      const startTarget = V(0.07, 0.015 + dS * tanV * 0.3, 0);
      const dE = Math.max(fitW(0.68, 0.66), 0.21 / tanV);
      const endTarget = V(0.05, 0.085, -0.06);
      return {
        macPos,
        phonePos,
        start: { target: startTarget, pos: startTarget.clone().add(V(0, dS * 0.16, dS)) },
        end: { target: endTarget, pos: endTarget.clone().add(V(0, 0.05, dE)) },
        planet: { pos: V(-4.2, -2.6, -8.5), r: 2.8 },
      };
    }
    // portrait / phones
    const macPos = V(0, 0.03, 0);
    const phonePos = V(0.11, -0.1, 0.16);
    const dS = fitW(0.46, 1.1);
    const startTarget = V(0.03, 0.0 + dS * tanV * 0.22, 0.04);
    const dE = fitW(0.37, 0.7);
    const endTarget = V(0.02, 0.06, 0.0);
    return {
      macPos,
      phonePos,
      start: { target: startTarget, pos: startTarget.clone().add(V(0, dS * 0.14, dS)) },
      end: { target: endTarget, pos: endTarget.clone().add(V(0, 0.06, dE)) },
      planet: { pos: V(-2.6, -3.9, -8.5), r: 2.8 },
    };
  }

  // ───────── input ─────────

  setPointer(clientX, clientY) {
    if (this.frozen) return;
    const x = (clientX / window.innerWidth) * 2 - 1;
    const y = -(clientY / window.innerHeight) * 2 + 1;
    this.pointer.set(x, y);
    this.pointerNDC.set(x, y);
  }

  /** Returns 'mac' | 'phone' | null for a screen point. */
  pick(clientX, clientY) {
    if (!this.macScreenMesh) return null;
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets = [];
    if (this.state.macPower > 0.5) targets.push(this.macScreenMesh);
    if (this.state.phonePower > 0.5) targets.push(this.phoneScreenMesh);
    if (!targets.length) return null;
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    if (!hit) return null;
    return hit.object === this.macScreenMesh ? 'mac' : 'phone';
  }

  /**
   * Projected corners (NDC) [bl, br, tl, tr] of a rectangle on a screen, given in that screen's
   * UVs (v = 0 at the top). Mac: the window by default. Phone: the whole screen by default.
   */
  screenQuad(source, uv) {
    const out = [];
    if (source === 'phone') {
      const m = this.phoneScreenMesh;
      const bb = m.geometry.boundingBox;
      m.updateWorldMatrix(true, false);
      const { u0, v0, u1, v1 } = uv || { u0: 0, v0: 0, u1: 1, v1: 1 };
      // phone screen UVs: u along +x, v = 0 at the top (max y)
      for (const [u, v] of [
        [u0, v1],
        [u1, v1],
        [u0, v0],
        [u1, v0],
      ]) {
        this._v
          .set(lerp(bb.min.x, bb.max.x, u), lerp(bb.max.y, bb.min.y, v), bb.max.z)
          .applyMatrix4(m.matrixWorld)
          .project(this.camera);
        out.push(new THREE.Vector2(this._v.x, this._v.y));
      }
      return out;
    }
    const m = this.macScreenMesh;
    const bb = m.geometry.boundingBox;
    m.updateWorldMatrix(true, false);
    const { u0, v0, u1, v1 } = uv || this.macScreen.windowUV;
    // OLED UVs: u runs along +x, v=0 is the top edge (max z, farthest from the hinge)
    const P = (u, v) =>
      this._v
        .set(lerp(bb.min.x, bb.max.x, u), bb.max.y, lerp(bb.max.z, bb.min.z, v))
        .applyMatrix4(m.matrixWorld)
        .project(this.camera);
    for (const [u, v] of [
      [u0, v1],
      [u1, v1],
      [u0, v0],
      [u1, v0],
    ]) {
      const p = P(u, v);
      out.push(new THREE.Vector2(p.x, p.y));
    }
    return out;
  }

  // ───────── per-frame ─────────

  update() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const t = this.time;
    const s = this.state;
    const L = this.layout;
    if (!this.mac || !L) return;

    // MacBook
    {
      const intro = s.macIntro;
      const turn = s.macTurn;
      const { rig, float } = this.mac;
      rig.position.copy(L.macPos);
      rig.position.y += (1 - intro) * -0.55;
      rig.position.z += (1 - intro) * -0.9;
      rig.position.x += (1 - intro) * -0.25;
      rig.rotation.set(
        lerp(0.95, 0.06, turn) + (1 - intro) * -1.1,
        lerp(-0.55, -0.05, turn) + (1 - intro) * 1.4,
        lerp(0.16, 0, turn) + (1 - intro) * 0.5,
      );
      const calm = 1 - 0.7 * s.cam;
      const hv = this.hover.mac;
      float.position.y = Math.sin(t * 0.8) * 0.006 * calm + hv * 0.004;
      float.position.z = hv * 0.014;
      float.rotation.z = Math.sin(t * 0.55) * 0.02 * calm;
      float.rotation.x = Math.sin(t * 0.7 + 1) * 0.015 * calm + hv * 0.03;
      this.lid.rotation.x = lerp(0, this.lidOpenX, s.lid);
      // wake: brightness ramps up while the picture settles from a slight zoom
      const p = s.macPower;
      this.macScreenMesh.material.color.setScalar(p * p);
      this.macScreen.texture.repeat.setScalar(1 / (1 + 0.035 * (1 - easeOutCubic(p))));
    }

    // iPhone
    {
      const intro = s.phoneIntro;
      const { rig, float } = this.phone;
      rig.position.copy(L.phonePos);
      rig.position.x += (1 - intro) * 0.45;
      rig.position.y += (1 - intro) * -0.45;
      rig.position.z += (1 - intro) * -0.7;
      const spin = s.phoneSpin;
      rig.rotation.set(
        lerp(0.28, -0.04, spin) + (1 - intro) * 0.8,
        -0.42 - (1 - spin) * Math.PI * 3 + (1 - intro) * -2.2,
        lerp(-0.3, 0.05, spin) + (1 - intro) * -0.6,
      );
      const hv = this.hover.phone;
      float.position.y = Math.sin(t * 0.9 + 2) * 0.008 + hv * 0.004;
      float.position.z = hv * 0.012;
      float.rotation.z = Math.sin(t * 0.6 + 1) * 0.03;
      float.rotation.y = Math.sin(t * 0.4) * 0.05 + hv * 0.12;
      const p = s.phonePower;
      this.phoneScreenMesh.material.color.setScalar(p * p);
      this.phoneScreen.texture.repeat.setScalar(1 / (1 + 0.08 * (1 - easeOutCubic(p))));
    }

    // Camera
    {
      const c = s.cam;
      this.pointerSmooth.lerp(this.pointer, 1 - Math.pow(0.001, dt));
      const par = this.coarse ? 0 : 1;
      this.camTarget.lerpVectors(L.start.target, L.end.target, c);
      this.camera.position.lerpVectors(L.start.pos, L.end.pos, c);
      // intro: the camera drifts in from further out as the devices arrive
      const back = 1 - s.introCam;
      if (back > 0) {
        this._v.subVectors(this.camera.position, this.camTarget).multiplyScalar(0.45 * back);
        this.camera.position.add(this._v);
        this.camera.position.y += 0.08 * back;
      }
      this.camera.position.x += this.pointerSmooth.x * 0.035 * par;
      this.camera.position.y += this.pointerSmooth.y * 0.02 * par;
      this.camera.lookAt(this.camTarget);
    }

    // Background
    this.stars.material.uniforms.uTime.value = t;
    this.stars.rotation.y = t * 0.004 + s.travel * 0.35;
    this.stars.rotation.x = s.travel * 0.08;
    this.planet.position.copy(L.planet.pos);
    this.planet.position.y += s.travel * 0.9;
    this.planet.position.x -= s.travel * 0.4;
    this.planet.scale.setScalar(L.planet.r);
    this.planet.rotation.y = t * 0.01;

    // Hover (desktop): pointer cursor + the device lifts slightly toward you.
    // Frozen during open/close so the device never drops back mid-transition.
    if (this.frozen) {
      this.canvas.classList.remove('is-hovering-screen');
      return;
    }
    this.hoverTarget = null;
    if (!this.coarse && this.pointerNDC.x < 5) {
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const targets = [];
      if (s.macPower > 0.5) targets.push(this.macScreenMesh);
      if (s.phonePower > 0.5) targets.push(this.phoneScreenMesh);
      const hit = targets.length ? this.raycaster.intersectObjects(targets, false)[0] : null;
      if (hit) this.hoverTarget = hit.object === this.macScreenMesh ? 'mac' : 'phone';
    }
    this.canvas.classList.toggle('is-hovering-screen', !!this.hoverTarget);
    const k = 1 - Math.pow(0.002, dt);
    this.hover.mac += ((this.hoverTarget === 'mac' ? 1 : 0) - this.hover.mac) * k;
    this.hover.phone += ((this.hoverTarget === 'phone' ? 1 : 0) - this.hover.phone) * k;
  }

  render() {
    if (this.paused) {
      this.perf.last = 0;
      return;
    }
    this.#adaptQuality();
    this.update();
    this.renderer.render(this.scene, this.camera);
    this.overlay?.render(this.renderer);
  }
}
