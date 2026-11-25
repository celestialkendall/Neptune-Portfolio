// Window transitions between a device screen and the full page.
//
//  • 'genie' (MacBook): macOS genie. A finely subdivided quad whose vertices travel from the
//    window on the 3D MacBook screen (projected to screen space) to the full viewport. Rows
//    farther from the source lead and width leads height, which gives the curved funnel.
//    Running it backwards is "minimize".
//
//  • 'app' (iPhone): iOS "open from notification". The notification card's rectangle grows
//    uniformly into the full page. The page is mapped with object-fit: cover, so it is never
//    stretched, and it fades in over the card (the card's artwork first, then its colour,
//    then the app), like launching an app from the lock screen.
import * as THREE from 'three';

const vertexShader = /* glsl */ `
  uniform vec2 uC[4];       // source corners in NDC: bottom-left, bottom-right, top-left, top-right
  uniform float uP;         // 0 = at the source, 1 = full screen
  uniform float uMode;      // 0 = genie, 1 = app zoom
  varying vec2 vUv;

  float easeInOut(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  }

  void main() {
    vUv = uv;
    vec2 src = mix(mix(uC[0], uC[1], uv.x), mix(uC[2], uC[3], uv.x), uv.y);
    vec2 dst = uv * 2.0 - 1.0;
    float tx, ty;
    if (uMode < 0.5) {
      float lag = 1.0 - uv.y;                                 // bottom rows trail behind
      ty = easeInOut(clamp(uP * 1.6 - lag * 0.6, 0.0, 1.0));
      tx = easeInOut(clamp(uP * 2.0 - lag * 1.0, 0.0, 1.0)); // width leads height
    } else {
      tx = ty = uP;                                           // uniform growth (eased on the CPU)
    }
    gl_Position = vec4(mix(src.x, dst.x, tx), mix(src.y, dst.y, ty), 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uTex;      // the page
  uniform sampler2D uCardTex;  // snapshot of the notification card (app mode)
  uniform vec2 uSize;          // page texture size in px
  uniform vec2 uQuadPx;        // current on-screen size of the quad in CSS px (app mode)
  uniform float uRadius;       // corner radius: texture px (genie) / CSS px (app)
  uniform float uP;
  uniform float uMode;
  uniform float uFade;         // app mode: 0 = card, 1 = app
  uniform vec3 uCardColor;
  varying vec2 vUv;

  // 4-tap rotated-grid supersample: crisp while small, no shimmer
  vec4 sharp(sampler2D t, vec2 uv) {
    vec2 sx = dFdx(uv), sy = dFdy(uv);
    return 0.25 * (
      texture2D(t, uv + 0.125 * sx + 0.375 * sy, -1.0) +
      texture2D(t, uv + 0.375 * sx - 0.125 * sy, -1.0) +
      texture2D(t, uv - 0.125 * sx - 0.375 * sy, -1.0) +
      texture2D(t, uv - 0.375 * sx + 0.125 * sy, -1.0));
  }

  float roundedMask(vec2 px, vec2 size, float r) {
    vec2 q = min(px, size - px);
    if (q.x < r && q.y < r) return clamp(r - length(vec2(r) - q) + 0.5, 0.0, 1.0);
    return 1.0;
  }

  void main() {
    if (uMode < 0.5) {
      vec4 c = sharp(uTex, vUv);
      float a = roundedMask(vUv * uSize, uSize, uRadius);
      gl_FragColor = vec4(c.rgb, c.a * a);
    } else {
      // object-fit: cover, so the page keeps its aspect whatever shape the quad has
      float qa = uQuadPx.x / max(uQuadPx.y, 1.0);
      float ta = uSize.x / uSize.y;
      vec2 cuv = vUv;
      if (qa < ta) cuv.x = 0.5 + (vUv.x - 0.5) * (qa / ta);
      else cuv.y = 0.5 + (vUv.y - 0.5) * (ta / qa);
      vec3 app = sharp(uTex, cuv).rgb;
      vec3 card = sharp(uCardTex, vUv).rgb;
      // the card's own artwork only shows while it's still card-sized
      vec3 base = mix(uCardColor, card, 1.0 - smoothstep(0.0, 0.1, uP));
      vec3 col = mix(base, app, uFade);
      float a = roundedMask(vUv * uQuadPx, uQuadPx, uRadius);
      gl_FragColor = vec4(col, a);
    }
    #include <colorspace_fragment>
  }
`;

const smooth = (t) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};
const smoothstep = (a, b, t) => smooth((t - a) / (b - a));

function makeTex() {
  const t = new THREE.CanvasTexture(document.createElement('canvas'));
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 16;
  return t;
}

export class Genie {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.texture = makeTex();
    this.cardTexture = makeTex();
    this.uniforms = {
      uC: { value: [0, 1, 2, 3].map(() => new THREE.Vector2()) },
      uP: { value: 0 },
      uMode: { value: 0 },
      uTex: { value: this.texture },
      uCardTex: { value: this.cardTexture },
      uSize: { value: new THREE.Vector2(1, 1) },
      uQuadPx: { value: new THREE.Vector2(1, 1) },
      uRadius: { value: 0 },
      uFade: { value: 0 },
      uCardColor: { value: new THREE.Color(0.2, 0.2, 0.2) },
    };
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2, 48, 96),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;

    // The scene behind dims as the window comes forward, like focus shifting to it.
    this.backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
    );
    this.backdrop.frustumCulled = false;
    this.scene.add(this.backdrop, this.mesh);

    this.visible = false;
    this.cornerSource = null; // () => [bl, br, tl, tr] in NDC, re-evaluated every frame
    this.radiusAtSource = 24; // genie: corner radius in page-texture px
    this.cardRadiusFrac = 0.058; // app: card corner radius / card width
    this._p = 0;
    this.mode = 'genie';
  }

  /** 'genie' (MacBook window) or 'app' (iPhone notification). */
  set mode(m) {
    this._mode = m;
    this.uniforms.uMode.value = m === 'app' ? 1 : 0;
  }

  get mode() {
    return this._mode;
  }

  setImage(canvas) {
    this.texture.image = canvas;
    this.texture.needsUpdate = true;
    this.uniforms.uSize.value.set(canvas.width, canvas.height);
  }

  /** Card snapshot + its base colour (sRGB 0..1) for the iPhone transition. */
  setCard(canvas, srgb) {
    this.cardTexture.image = canvas;
    this.cardTexture.needsUpdate = true;
    this.uniforms.uCardColor.value.setRGB(srgb[0], srgb[1], srgb[2], THREE.SRGBColorSpace);
  }

  set progress(p) {
    this._p = p;
    this.uniforms.uP.value = p;
    this.backdrop.material.opacity = 0.6 * smooth(p * 1.4);
    if (this._mode === 'app') {
      this.uniforms.uFade.value = smoothstep(0.08, 0.45, p);
    } else {
      // window corners round off as it shrinks, square when full screen
      this.uniforms.uRadius.value = this.radiusAtSource * (1 - smooth(p));
    }
  }

  get progress() {
    return this._p;
  }

  render(renderer) {
    if (!this.visible) return;
    if (this.cornerSource) {
      const c = this.cornerSource();
      for (let i = 0; i < 4; i++) this.uniforms.uC.value[i].copy(c[i]);
    }
    if (this._mode === 'app') this.#updateAppQuad();
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
  }

  /** On-screen size of the growing card (CSS px) and its corner radius. */
  #updateAppQuad() {
    const hw = window.innerWidth / 2;
    const hh = window.innerHeight / 2;
    const p = this._p;
    const C = this.uniforms.uC.value;
    const D = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    const at = (i, t) => [(C[i].x + (D[i][0] - C[i].x) * t) * hw, (C[i].y + (D[i][1] - C[i].y) * t) * hh];
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const size = (t) => {
      const q = [0, 1, 2, 3].map((i) => at(i, t));
      return [(dist(q[0], q[1]) + dist(q[2], q[3])) / 2, (dist(q[0], q[2]) + dist(q[1], q[3])) / 2];
    };
    const [w, h] = size(p);
    this.uniforms.uQuadPx.value.set(w, h);
    // card corner → a phone-like corner while flying → square once it fills the page
    const r0 = this.cardRadiusFrac * size(0)[0];
    const rFly = Math.max(r0, 0.045 * Math.min(hw, hh) * 2);
    this.uniforms.uRadius.value = (r0 + (rFly - r0) * smoothstep(0, 0.35, p)) * (1 - smoothstep(0.82, 1, p));
  }
}
