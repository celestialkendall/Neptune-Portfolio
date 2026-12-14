// Canvas painters for everything that appears on a device screen:
//  • the portfolio "window" (painted from the live DOM so the genie lands pixel-aligned)
//  • the MacBook desktop (wallpaper, menu bar, dock + the window)
//  • the iPhone lock screen
import * as THREE from 'three';
import { site } from './content.js';

// ───────── helpers ─────────

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic starfield, positioned in normalized coords so it matches at any resolution. */
export function paintStarfield(ctx, w, h, { seed = 7, density = 1, scale = 1 } = {}) {
  const rand = mulberry32(seed);
  const count = Math.round(((w / scale) * (h / scale)) / 2600 * density);
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const big = rand() > 0.96;
    const r = (big ? 0.9 + rand() * 0.8 : 0.3 + rand() * 0.55) * scale;
    const a = big ? 0.75 + rand() * 0.25 : 0.2 + rand() * 0.5;
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (big && rand() > 0.5) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 6);
      g.addColorStop(0, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
    }
  }
}

/** The portfolio background: black, soft top glow, stars. Shared by the DOM and the texture. */
export function paintPortfolioBackground(ctx, w, h, scale) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, -h * 0.15, 0, w / 2, -h * 0.15, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(255,255,255,0.10)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  paintStarfield(ctx, w, h, { seed: 11, density: 0.9, scale });
}

/** Black-and-white space wallpaper with a huge planet rising from the bottom. */
function paintSpaceWallpaper(ctx, w, h, { seed = 3, planetY = 1.55, planetR = 1.05, cx = 0.5 } = {}) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const s = Math.min(w, h) / 900;
  paintStarfield(ctx, w, h, { seed, density: 1.6, scale: s * 1.6 });

  const R = Math.max(w, h) * planetR;
  const px = w * cx;
  const py = h * planetY;

  // atmosphere glow
  const glow = ctx.createRadialGradient(px, py, R * 0.96, px, py, R * 1.12);
  glow.addColorStop(0, 'rgba(255,255,255,0.55)');
  glow.addColorStop(0.25, 'rgba(255,255,255,0.16)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, R * 1.12, 0, Math.PI * 2);
  ctx.fill();

  // planet body
  const body = ctx.createRadialGradient(px, py - R * 0.9, R * 0.05, px, py, R);
  body.addColorStop(0, '#5a5a5a');
  body.addColorStop(0.35, '#1b1b1b');
  body.addColorStop(1, '#050505');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(px, py, R, 0, Math.PI * 2);
  ctx.fill();

  // thin bright rim
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1, 2.2 * s);
  ctx.beginPath();
  ctx.arc(px, py, R, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// ───────── the portfolio window, painted from the live DOM ─────────

function fontOf(cs) {
  return `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
}

/**
 * Draws an element's text word-by-word at the exact positions the browser laid it out.
 * Each word's Range rect is its inline content area, whose top sits one font-ascent above
 * the baseline, so the painted glyphs land on the same pixels as the live DOM text (no
 * approximated baselines, no re-implemented line wrapping).
 */
function paintTextExact(ctx, el, cs, origin) {
  ctx.font = fontOf(cs);
  ctx.fillStyle = cs.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  try {
    ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
  } catch {}
  const m = ctx.measureText('Hg');
  const ascent = m.fontBoundingBoxAscent ?? parseFloat(cs.fontSize) * 0.8;
  const upper = cs.textTransform === 'uppercase';
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const re = /\S+/g;
    let match;
    while ((match = re.exec(node.data))) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      // a word can only split across lines when it's hyphenated; draw it once on its first line
      const r = rects[0];
      ctx.fillText(upper ? match[0].toUpperCase() : match[0], r.left - origin.left, r.top - origin.top + ascent);
    }
  }
  try {
    ctx.letterSpacing = '0px';
  } catch {}
}

/**
 * Paints the top of the portfolio (background, title bar, hero) exactly as the DOM lays it out.
 * The portfolio element must be laid out (visibility:hidden is fine) and scrolled to the top.
 */
export function paintPortfolioWindow(canvas, root, cssW, cssH, scale) {
  canvas.width = Math.round(cssW * scale);
  canvas.height = Math.round(cssH * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  paintPortfolioBackground(ctx, canvas.width, canvas.height, scale);
  ctx.scale(scale, scale);

  const origin = root.getBoundingClientRect();
  const els = root.querySelectorAll('[data-paint]');
  for (const el of els) {
    const r = el.getBoundingClientRect();
    const x = r.left - origin.left;
    const y = r.top - origin.top;
    if (y > cssH || y + r.height < 0) continue;
    const cs = getComputedStyle(el);
    const kind = el.dataset.paint || 'text';

    if (kind === 'box') {
      ctx.fillStyle = cs.backgroundColor;
      ctx.fillRect(x, y, r.width, r.height);
      ctx.fillStyle = cs.borderBottomColor;
      ctx.fillRect(x, y + r.height - 1, r.width, 1);
      continue;
    }
    if (kind === 'light') {
      ctx.fillStyle = cs.backgroundColor;
      ctx.strokeStyle = cs.borderTopColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x + r.width / 2, y + r.height / 2, r.width / 2 - 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      continue;
    }
    if (kind === 'icon') {
      // inline SVG icon (single path, filled with currentColor)
      const path = el.querySelector('path');
      const vb = el.viewBox?.baseVal;
      if (path && vb?.width) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(r.width / vb.width, r.height / vb.height);
        ctx.translate(-vb.x, -vb.y);
        ctx.fillStyle = cs.color;
        ctx.fill(new Path2D(path.getAttribute('d')));
        ctx.restore();
      }
      continue;
    }
    if (kind === 'button') {
      const rad = Math.min(r.height / 2, parseFloat(cs.borderTopLeftRadius) || r.height / 2);
      roundRect(ctx, x + 0.5, y + 0.5, r.width - 1, r.height - 1, rad);
      const bg = cs.backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        ctx.fillStyle = bg;
        ctx.fill();
      }
      if (parseFloat(cs.borderTopWidth) > 0) {
        ctx.strokeStyle = cs.borderTopColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // text (also used for button labels)
    paintTextExact(ctx, el, cs, origin);
  }
  return canvas;
}

// ───────── Liquid Glass (macOS Tahoe / iOS 26) ─────────

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Portable soft blur of a whole canvas: downsample, then let smooth upsampling spread it. */
function softBlur(src, factor) {
  const small = makeCanvas(src.width / factor, src.height / factor);
  const s = small.getContext('2d');
  s.imageSmoothingQuality = 'high';
  s.drawImage(src, 0, 0, small.width, small.height);
  const mid = makeCanvas(small.width * 4, small.height * 4);
  const m = mid.getContext('2d');
  m.imageSmoothingQuality = 'high';
  m.drawImage(small, 0, 0, mid.width, mid.height);
  return mid;
}

/**
 * The blurred wallpaper the Liquid Glass panels sample. Painted at quarter size (the wallpaper is
 * resolution-independent and gets blurred anyway), so no full-size copy is ever allocated.
 */
function blurredWallpaper(w, h, opts, factor) {
  const q = makeCanvas(w / 4, h / 4);
  paintSpaceWallpaper(q.getContext('2d'), q.width, q.height, opts);
  const blurred = softBlur(q, factor / 4);
  q.width = q.height = 0;
  return blurred;
}

const initialsOf = (name) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/**
 * A Liquid Glass panel. The backdrop (pre-blurred) is magnified slightly, like looking through
 * a lens; a soft tint and top sheen lift it; a refraction glow hugs the inside of the rim; and
 * a specular rim catches light on the top-left and bottom-right edges.
 */
function liquidGlass(ctx, backdrop, fullW, x, y, w, h, r, { tint = 0.1, refract = 0.1, rim = 0.8, shadow = 0.45 } = {}) {
  const k = backdrop.width / fullW;
  const lw = Math.min(6, Math.max(1.2, Math.min(w, h) * 0.018));
  if (shadow) {
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${shadow})`;
    ctx.shadowBlur = Math.min(w, h) * 0.35;
    ctx.shadowOffsetY = Math.min(w, h) * 0.08;
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const sw = w * (1 - refract);
  const sh = h * (1 - refract);
  ctx.drawImage(backdrop, (x + (w - sw) / 2) * k, (y + (h - sh) / 2) * k, sw * k, sh * k, x, y, w, h);
  ctx.fillStyle = `rgba(255,255,255,${tint})`;
  ctx.fillRect(x, y, w, h);
  const sheen = ctx.createLinearGradient(0, y, 0, y + h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(0.4, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.06)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  // refraction band: light bends at the glass edge, so the inner rim glows
  roundRect(ctx, x, y, w, h, r);
  ctx.lineWidth = lw * 5;
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.stroke();
  ctx.restore();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, `rgba(255,255,255,${rim})`);
  g.addColorStop(0.28, 'rgba(255,255,255,0.14)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.06)');
  g.addColorStop(1, `rgba(255,255,255,${rim * 0.6})`);
  roundRect(ctx, x + lw / 2, y + lw / 2, w - lw, h - lw, Math.max(0, r - lw / 2));
  ctx.lineWidth = lw;
  ctx.strokeStyle = g;
  ctx.stroke();
}

/** iOS 26 lock-screen style glass numerals: refracted wallpaper inside the glyphs + rim light. */
function liquidGlassText(ctx, backdrop, text, x, y, size, font, letterSpacing = '0px') {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const layer = makeCanvas(W, H);
  const l = layer.getContext('2d');
  l.font = font;
  l.textAlign = 'center';
  l.textBaseline = 'alphabetic';
  try {
    l.letterSpacing = letterSpacing;
  } catch {}
  l.fillStyle = '#fff';
  l.fillText(text, x, y);
  l.globalCompositeOperation = 'source-in';
  const k = backdrop.width / W;
  const cy = y - size * 0.36;
  const mag = 0.86; // the glass magnifies what's behind it
  const sw = W * mag;
  const sh = H * mag;
  l.drawImage(backdrop, (x - x * mag) * k, (cy - cy * mag) * k, sw * k, sh * k, 0, 0, W, H);
  // from here on, paint *over* the glyphs without changing their shape
  l.globalCompositeOperation = 'source-atop';
  l.fillStyle = 'rgba(255,255,255,0.64)';
  l.fillRect(0, 0, W, H);
  const sheen = l.createLinearGradient(0, y - size * 0.75, 0, y);
  sheen.addColorStop(0, 'rgba(255,255,255,0.35)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.12)');
  l.fillStyle = sheen;
  l.fillRect(0, 0, W, H);
  l.globalCompositeOperation = 'source-atop';
  const rim = l.createLinearGradient(x - size, y - size * 0.75, x + size, y);
  rim.addColorStop(0, 'rgba(255,255,255,1)');
  rim.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  rim.addColorStop(1, 'rgba(255,255,255,0.9)');
  l.lineWidth = size * 0.028;
  l.strokeStyle = rim;
  l.strokeText(text, x, y);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = size * 0.16;
  ctx.shadowOffsetY = size * 0.03;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

// ───────── MacBook screen ─────────

export class MacScreen {
  /**
   * The panel is painted at native resolution, and the window is painted straight from the
   * DOM at its on-panel size, so text stays as crisp as a photo of a real display.
   * Styled after macOS Tahoe: transparent menu bar, Liquid Glass dock and icons.
   */
  constructor({ aspect = 1.52, height = 2234 } = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.height = height;
    this.canvas.width = Math.round(height * aspect);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingQuality = 'high';
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false; // glTF UV convention
    this.texture.anisotropy = 16;
    this.texture.center.set(0.5, 0.5); // so the wake-up zoom scales from the middle
    // The wallpaper is deterministic (seeded), so it's redrawn straight into the panel on each
    // draw instead of keeping a second full-size copy in memory (~39 MB at 4K). Only the small
    // blurred version the Liquid Glass needs is kept.
    this.wallpaperOpts = { seed: 21, planetY: 1.62, planetR: 0.82, cx: 0.62 };
    this.wallBlur = blurredWallpaper(this.canvas.width, this.canvas.height, this.wallpaperOpts, 22);
    this.windowSource = null; // { root, cssW, cssH }: the window is painted from the DOM when drawn
    this.windowUV = { u0: 0.1, v0: 0.1, u1: 0.9, v1: 0.9 };
    this.showWindow = true;
  }

  get menuHeight() {
    return Math.round(this.canvas.height * 0.026);
  }

  /** Window corner radius in panel pixels (Tahoe windows are rounder). */
  get radiusPx() {
    return this.canvas.height * 0.016;
  }

  /** Fit a window with the viewport's aspect ratio onto the desktop. */
  layoutWindow(viewAspect) {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const menuH = this.menuHeight;
    const dockSpace = H * 0.11;
    const availH = H - menuH - dockSpace - H * 0.05;
    const availW = W * 0.86;
    let wh = availH;
    let ww = wh * viewAspect;
    if (ww > availW) {
      ww = availW;
      wh = ww / viewAspect;
    }
    ww = Math.round(ww);
    wh = Math.round(wh);
    const x = Math.round((W - ww) / 2);
    const y = Math.round(menuH + H * 0.025 + (availH - wh) / 2);
    this.windowPx = { x, y, w: ww, h: wh };
    this.windowUV = { u0: x / W, v0: y / H, u1: (x + ww) / W, v1: (y + wh) / H };
  }

  /** Lay out the window for this viewport; draw() paints the portfolio into it at panel resolution. */
  paintWindow(root, cssW, cssH) {
    this.layoutWindow(cssW / cssH);
    this.windowSource = { root, cssW, cssH };
  }

  draw() {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    paintSpaceWallpaper(ctx, W, H, this.wallpaperOpts);

    // window: painted from the live DOM into a temporary canvas, composited, then released
    const src = this.showWindow && this.windowSource && this.windowPx ? this.windowSource : null;
    const img = src ? paintPortfolioWindow(document.createElement('canvas'), src.root, src.cssW, src.cssH, this.windowPx.w / src.cssW) : null;
    if (img?.width && img.height) {
      const { x, y, w, h } = this.windowPx;
      const r = this.radiusPx;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = H * 0.05;
      ctx.shadowOffsetY = H * 0.016;
      roundRect(ctx, x, y, w, h, r);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
      ctx.save();
      roundRect(ctx, x, y, w, h, r);
      ctx.clip();
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();
      // glass window edge: brighter along the top, like Tahoe's lit rim
      const lw = Math.max(1, H * 0.0009);
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(255,255,255,0.42)');
      g.addColorStop(0.15, 'rgba(255,255,255,0.16)');
      g.addColorStop(1, 'rgba(255,255,255,0.1)');
      roundRect(ctx, x + lw / 2, y + lw / 2, w - lw, h - lw, r);
      ctx.strokeStyle = g;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    if (img) img.width = img.height = 0; // release the temporary window image (~28 MB)

    this.#menuBar();
    this.#dock();
    this.texture.needsUpdate = true;
  }

  /** Tahoe's menu bar is fully transparent: just type over the wallpaper. */
  #menuBar() {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const mh = this.menuHeight;
    const fs = mh * 0.5;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = mh * 0.35;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(mh * 0.85, mh / 2, fs * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'left';
    let mx = mh * 1.65;
    ctx.fillText(site.name, mx, mh / 2);
    mx += ctx.measureText(site.name).width + fs * 1.6;
    ctx.font = `500 ${fs}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const item of ['File', 'Edit', 'View', 'Window', 'Help']) {
      ctx.fillText(item, mx, mh / 2);
      mx += ctx.measureText(item).width + fs * 1.5;
    }
    // status items: wifi, battery, clock
    ctx.textAlign = 'right';
    const now = new Date();
    const clock =
      now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) +
      '  ' +
      now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    let rx = W - mh * 0.85;
    ctx.fillText(clock, rx, mh / 2);
    rx -= ctx.measureText(clock).width + fs * 1.4;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = fs * 0.09;
    const bw = fs * 1.5;
    const bh = fs * 0.72;
    roundRect(ctx, rx - bw, mh / 2 - bh / 2, bw, bh, bh * 0.3);
    ctx.stroke();
    roundRect(ctx, rx - bw + fs * 0.14, mh / 2 - bh / 2 + fs * 0.14, (bw - fs * 0.28) * 0.8, bh - fs * 0.28, bh * 0.18);
    ctx.fill();
    rx -= bw + fs * 1.1;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(rx - fs * 0.5, mh / 2 + fs * 0.38, fs * (0.25 + i * 0.25), Math.PI * 1.25, Math.PI * 1.75);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Liquid Glass dock with glass app icons. */
  #dock() {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const glyphs = ['folder', 'globe', 'term', 'code', 'mail', 'note', 'me'];
    const is = H * 0.058;
    const gap = is * 0.26;
    const dw = glyphs.length * is + (glyphs.length + 1) * gap;
    const dh = is + gap * 2;
    const dx = (W - dw) / 2;
    const dy = H - dh - H * 0.014;
    liquidGlass(ctx, this.wallBlur, W, dx, dy, dw, dh, dh * 0.42, { tint: 0.08, refract: 0.14, rim: 0.85 });
    glyphs.forEach((g, i) => {
      const ix = dx + gap + i * (is + gap);
      const iy = dy + gap;
      const me = g === 'me';
      liquidGlass(ctx, this.wallBlur, W, ix, iy, is, is, is * 0.28, {
        tint: me ? 0.78 : 0.14,
        refract: 0.18,
        rim: me ? 0.9 : 0.7,
        shadow: 0.3,
      });
      this.#glyph(g, ix, iy, is, me);
      if (me && !this.showWindow) {
        // "running app" indicator while the window is out
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ix + is / 2, dy + dh - gap * 0.4, is * 0.035, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  #glyph(kind, x, y, s, light) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x + s / 2, y + s / 2);
    ctx.strokeStyle = light ? '#111' : 'rgba(255,255,255,0.95)';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = s * 0.055;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (!light) {
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = s * 0.06;
    }
    const k = s * 0.22;
    ctx.beginPath();
    switch (kind) {
      case 'folder':
        ctx.roundRect(-k * 1.3, -k * 0.8, k * 2.6, k * 1.8, k * 0.2);
        ctx.moveTo(-k * 1.3, -k * 0.35);
        ctx.lineTo(k * 1.3, -k * 0.35);
        break;
      case 'globe':
        ctx.arc(0, 0, k * 1.2, 0, Math.PI * 2);
        ctx.moveTo(-k * 1.2, 0);
        ctx.lineTo(k * 1.2, 0);
        ctx.ellipse(0, 0, k * 0.5, k * 1.2, 0, 0, Math.PI * 2);
        break;
      case 'term':
        ctx.moveTo(-k * 1.1, -k * 0.6);
        ctx.lineTo(-k * 0.3, 0);
        ctx.lineTo(-k * 1.1, k * 0.6);
        ctx.moveTo(0, k * 0.7);
        ctx.lineTo(k * 1.1, k * 0.7);
        break;
      case 'code':
        ctx.moveTo(-k * 0.5, -k * 0.8);
        ctx.lineTo(-k * 1.2, 0);
        ctx.lineTo(-k * 0.5, k * 0.8);
        ctx.moveTo(k * 0.5, -k * 0.8);
        ctx.lineTo(k * 1.2, 0);
        ctx.lineTo(k * 0.5, k * 0.8);
        ctx.moveTo(k * 0.25, -k);
        ctx.lineTo(-k * 0.25, k);
        break;
      case 'mail':
        ctx.roundRect(-k * 1.3, -k * 0.85, k * 2.6, k * 1.7, k * 0.2);
        ctx.moveTo(-k * 1.3, -k * 0.75);
        ctx.lineTo(0, k * 0.2);
        ctx.lineTo(k * 1.3, -k * 0.75);
        break;
      case 'note':
        ctx.moveTo(-k, -k * 0.6);
        ctx.lineTo(k, -k * 0.6);
        ctx.moveTo(-k, 0);
        ctx.lineTo(k, 0);
        ctx.moveTo(-k, k * 0.6);
        ctx.lineTo(k * 0.3, k * 0.6);
        break;
      case 'me':
        ctx.font = `700 ${s * 0.36}px "Space Grotesk", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initialsOf(site.name), 0, s * 0.02);
        break;
    }
    ctx.stroke();
    ctx.restore();
  }
}

// ───────── iPhone lock screen (iOS 26) ─────────

export class PhoneScreen {
  // ~iPhone 18 Pro panel resolution
  constructor({ aspect = 0.4608, height = 2622 } = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.height = height;
    this.canvas.width = Math.round(height * aspect);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingQuality = 'high';
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false;
    this.texture.anisotropy = 16;
    this.texture.center.set(0.5, 0.5);
    // redrawn on each draw instead of kept as a second full-size copy (see MacScreen)
    this.wallpaperOpts = { seed: 5, planetY: 1.18, planetR: 0.62, cx: 0.5 };
    this.wallBlur = blurredWallpaper(this.canvas.width, this.canvas.height, this.wallpaperOpts, 16);
    this.lastMinute = -1;

    // The notification card. The portfolio "app" opens out of it, so its geometry, a snapshot
    // of how it looks, and its average colour are exposed for the transition.
    const W = this.canvas.width;
    const H = this.canvas.height;
    this.cardPx = { x: W * 0.06, y: H * 0.6, w: W * 0.88, h: H * 0.088, r: W * 0.07 };
    const c = this.cardPx;
    this.cardUV = { u0: c.x / W, v0: c.y / H, u1: (c.x + c.w) / W, v1: (c.y + c.h) / H };
    this.cardRadiusFrac = c.r / c.w; // corner radius as a fraction of the card's width
    this.cardCanvas = makeCanvas(c.w, c.h);
    this.cardColor = [0.2, 0.2, 0.2]; // sRGB 0..1, measured on draw
    this.showCard = true;
  }

  draw(force = false) {
    const now = new Date();
    if (!force && now.getMinutes() === this.lastMinute) return;
    this.lastMinute = now.getMinutes();
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const hm = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, '');
    paintSpaceWallpaper(ctx, W, H, this.wallpaperOpts);

    // status bar
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${W * 0.044}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const sy = H * 0.038;
    ctx.fillText(hm, W * 0.12, sy);
    // cellular bars, wifi, battery
    let bx = W * 0.64;
    for (let i = 0; i < 4; i++) {
      const bh = W * (0.012 + i * 0.007);
      roundRect(ctx, bx + i * W * 0.016, sy + W * 0.017 - bh, W * 0.011, bh, W * 0.003);
      ctx.fill();
    }
    bx += W * 0.09;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = W * 0.0065;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(bx + W * 0.02, sy + W * 0.014, W * (0.007 + i * 0.008), Math.PI * 1.25, Math.PI * 1.75);
      ctx.stroke();
    }
    bx += W * 0.06;
    ctx.lineWidth = W * 0.004;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    roundRect(ctx, bx, sy - W * 0.016, W * 0.068, W * 0.032, W * 0.01);
    ctx.stroke();
    roundRect(ctx, bx + W * 0.005, sy - W * 0.011, W * 0.046, W * 0.022, W * 0.006);
    ctx.fill();
    ctx.restore();

    // date (above the clock, as on iOS 26)
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `600 ${W * 0.058}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = W * 0.02;
    ctx.fillText(now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), W / 2, H * 0.128);
    ctx.restore();

    // the big Liquid Glass clock
    const size = W * 0.36;
    liquidGlassText(ctx, this.wallBlur, hm, W / 2, H * 0.315, size, `700 ${size}px "Space Grotesk", Inter, sans-serif`, `${-W * 0.01}px`);

    // notification card (hidden while the app is lifting out of it)
    if (this.showCard) this.#drawCard();

    this.#drawFooter();
    this.texture.needsUpdate = true;
  }

  #drawCard() {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const { x: cx, y: cy, w: cw, h: ch, r } = this.cardPx;
    liquidGlass(ctx, this.wallBlur, W, cx, cy, cw, ch, r, { tint: 0.12, refract: 0.1, rim: 0.8 });
    const ic = ch * 0.58;
    const ix = cx + ch * 0.22;
    liquidGlass(ctx, this.wallBlur, W, ix, cy + (ch - ic) / 2, ic, ic, ic * 0.28, { tint: 0.85, refract: 0.1, rim: 0.9, shadow: 0.25 });
    ctx.fillStyle = '#111';
    ctx.font = `700 ${ic * 0.42}px "Space Grotesk", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialsOf(site.name), ix + ic / 2, cy + ch / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const tx = ix + ic + W * 0.04;
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${W * 0.04}px Inter, sans-serif`;
    ctx.fillText(site.domain, tx, cy + ch * 0.43);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `400 ${W * 0.036}px Inter, sans-serif`;
    ctx.fillText('Tap to open my portfolio', tx, cy + ch * 0.73);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `400 ${W * 0.032}px Inter, sans-serif`;
    ctx.fillText('now', cx + cw - ch * 0.25, cy + ch * 0.43);

    // snapshot + the card's base colour (sampled from an empty area on its right)
    const sctx = this.cardCanvas.getContext('2d');
    sctx.clearRect(0, 0, this.cardCanvas.width, this.cardCanvas.height);
    sctx.drawImage(canvas, cx, cy, cw, ch, 0, 0, this.cardCanvas.width, this.cardCanvas.height);
    const d = ctx.getImageData(Math.round(cx + cw * 0.86), Math.round(cy + ch * 0.6), 8, 8).data;
    let rr = 0;
    let gg = 0;
    let bb = 0;
    for (let i = 0; i < d.length; i += 4) {
      rr += d[i];
      gg += d[i + 1];
      bb += d[i + 2];
    }
    const n = d.length / 4;
    this.cardColor = [rr / n / 255, gg / n / 255, bb / n / 255];
  }

  #drawFooter() {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    // flashlight + camera: glass buttons
    for (const side of [-1, 1]) {
      const r = W * 0.078;
      const x = W / 2 + side * W * 0.33;
      const y = H * 0.9;
      liquidGlass(ctx, this.wallBlur, W, x - r, y - r, r * 2, r * 2, r, { tint: 0.12, refract: 0.16, rim: 0.85, shadow: 0.3 });
      ctx.save();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = W * 0.008;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (side < 0) {
        ctx.roundRect(x - r * 0.16, y - r * 0.42, r * 0.32, r * 0.84, r * 0.08);
        ctx.moveTo(x - r * 0.16, y - r * 0.12);
        ctx.lineTo(x + r * 0.16, y - r * 0.12);
      } else {
        ctx.roundRect(x - r * 0.44, y - r * 0.28, r * 0.88, r * 0.6, r * 0.12);
        ctx.moveTo(x + r * 0.15, y + r * 0.02);
        ctx.arc(x, y + r * 0.02, r * 0.15, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();
    }
    // home indicator
    roundRect(ctx, W * 0.33, H * 0.972, W * 0.34, H * 0.0055, H * 0.003);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }
}
