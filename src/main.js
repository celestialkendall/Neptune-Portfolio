import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { site } from './content.js';
import { Stage } from './stage.js';
import { MacScreen, PhoneScreen, paintPortfolioWindow } from './screens.js';
import { Genie } from './genie.js';
import { buildPortfolio } from './portfolio.js';
import './styles.css';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });
// ───────── always start from the top ─────────
// A refresh, a new visit or coming back with Back/Forward always shows the intro heading.
// The only exception is the return from GitHub sign-in (?auth=…#work), which opens the window.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const returningFromAuth = new URLSearchParams(location.search).has('auth');
const deepLink = returningFromAuth ? location.hash.slice(1) : '';
if (location.hash && !returningFromAuth) history.replaceState(null, '', location.pathname + location.search);
window.scrollTo(0, 0);
// leave at the top too, so nothing is remembered for next time
window.addEventListener('pagehide', () => window.scrollTo(0, 0));
// a page restored from the back/forward cache keeps its old state; start it fresh instead
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ───────── intro text ─────────
document.title = `${site.name} — ${site.role}`;
$('[data-intro-eyebrow]').textContent = site.intro.eyebrow;
$('[data-intro-subtitle]').textContent = site.intro.subtitle;
const titleEl = $('[data-intro-title]');
titleEl.setAttribute('aria-label', site.intro.title);
titleEl.innerHTML = site.intro.title
  .split(' ')
  .map((w) => `<span class="word" aria-hidden="true">${[...w].map((c) => `<span class="char">${esc(c)}</span>`).join('')}</span>`)
  .join(' ');

// ───────── pieces ─────────
const pf = buildPortfolio();
const coarse = matchMedia('(pointer: coarse)').matches;
// The MacBook panel is painted at 4K (3840x2526) on desktop and ~3300x2160 on phones/tablets.
const macScreen = new MacScreen({ height: coarse ? 2160 : 2526 });
const phoneScreen = new PhoneScreen();
const genie = new Genie();
const stage = new Stage($('#stage'), { macScreen, phoneScreen });
stage.overlay = genie;
{
  const aniso = stage.renderer.capabilities.getMaxAnisotropy();
  for (const t of [macScreen.texture, phoneScreen.texture, genie.texture]) t.anisotropy = aniso;
}

// Smooth wheel scrolling (touch stays native). The portfolio window scrolls on its own.
const lenis = new Lenis({
  lerp: 0.085,
  smoothWheel: !reduced,
  prevent: (node) => node.id === 'portfolio',
});
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);
const hint = $('#open-hint');
const cue = $('#scroll-cue');
const intro = $('#intro');

// Both images are painted from the real portfolio DOM (it must be scrolled to the top):
//  • the window on the MacBook, at the panel's native resolution
//  • the genie texture, at the viewport's device-pixel resolution
const windowCanvas = document.createElement('canvas');
/** The transition image is only needed while the window is flying; free it (CPU + GPU) after. */
function releaseGenieTexture() {
  windowCanvas.width = windowCanvas.height = 0;
  genie.texture.dispose();
  genie.cardTexture.dispose();
}
const viewport = () => [window.innerWidth, window.innerHeight];

function paintMacWindow() {
  const [w, h] = viewport();
  if (!w || !h) return; // hidden tab / not laid out yet; the resize handler repaints
  macScreen.paintWindow(pf.root, w, h);
  macScreen.draw();
}

function paintGenieTexture() {
  const [w, h] = viewport();
  if (!w || !h) return;
  const scale = Math.min(Math.min(window.devicePixelRatio || 1, 2), 2880 / Math.max(w, h));
  paintPortfolioWindow(windowCanvas, pf.root, w, h, scale);
  genie.setImage(windowCanvas);
  // the window's corner radius on the Mac, in genie-texture pixels
  genie.radiusAtSource = (macScreen.radiusPx / macScreen.windowPx.h) * windowCanvas.height;
}

/**
 * Hold the devices exactly where they are. Smoothed scrolling may still be catching up to
 * the wheel, so park the scroll position where the animation currently *is* — then nothing
 * drifts during the transition, and nothing jumps when it ends.
 */
function holdPose() {
  if (mainTrigger?.animation) {
    const y = mainTrigger.start + mainTrigger.animation.progress() * (mainTrigger.end - mainTrigger.start);
    lenis.scrollTo(y, { immediate: true, force: true });
  }
  lenis.stop();
  stage.frozen = true; // no hover/pointer changes until the window is back
}

// Per-source transition: the Mac uses the genie; the iPhone opens like an app from its notification.
const TRANSITION = {
  mac: { open: { duration: 1.1, ease: 'power1.inOut' }, close: { duration: 0.95, ease: 'power1.inOut' } },
  phone: { open: { duration: 0.8, ease: 'expo.out' }, close: { duration: 0.7, ease: 'expo.inOut' } },
};

function prepareSource(src) {
  if (src === 'phone') {
    genie.mode = 'app';
    genie.setCard(phoneScreen.cardCanvas, phoneScreen.cardColor);
    genie.cardRadiusFrac = phoneScreen.cardRadiusFrac;
    genie.cornerSource = () => stage.screenQuad('phone', phoneScreen.cardUV);
    // the notification lifts off the lock screen
    phoneScreen.showCard = false;
    phoneScreen.draw(true);
  } else {
    genie.mode = 'genie';
    genie.cornerSource = () => stage.screenQuad('mac');
    macScreen.showWindow = false;
    macScreen.draw();
  }
}

function restoreSource(src) {
  if (src === 'phone') {
    phoneScreen.showCard = true;
    phoneScreen.draw(true);
  } else {
    macScreen.showWindow = true;
    macScreen.draw();
  }
}

// ───────── open / close (genie) ─────────
let mode = 'idle'; // idle | opening | open | closing
let source = 'mac';
let mainTrigger;

const credits = $('#credits');
function setHintVisible() {
  // the model credits belong to the 3D scene: hide them as soon as the portfolio starts opening
  credits.classList.toggle('is-hidden', mode !== 'idle');
  const v = mode === 'idle' ? Math.min(1, stage.state.hint ?? 0) : 0;
  hint.style.opacity = v;
  hint.style.visibility = v > 0.02 ? 'visible' : 'hidden';
}

async function openPortfolio(src = 'mac') {
  if (mode !== 'idle' || !stage.macScreenMesh) return;
  mode = 'opening';
  source = src;
  holdPose();
  document.documentElement.classList.add('is-locked');
  pf.scroll.style.scrollBehavior = 'auto';
  pf.scroll.scrollTop = 0;
  pf.scroll.style.scrollBehavior = '';
  paintGenieTexture();
  prepareSource(src);
  genie.progress = 0;
  genie.visible = true;
  setHintVisible();

  const t = TRANSITION[src].open;
  await gsap.to(genie, { progress: 1, duration: reduced ? 0.01 : t.duration, ease: t.ease });

  pf.root.classList.add('is-open');
  pf.root.inert = false;
  pf.root.setAttribute('aria-hidden', 'false');
  genie.visible = false;
  releaseGenieTexture();
  stage.paused = true;
  mode = 'open';
  pf.root.querySelector('.light')?.focus({ preventScroll: true });
}

/** Open straight to a section (e.g. coming back from GitHub sign-in), skipping the intro. */
function openPortfolioInstant(sectionId) {
  if (mode !== 'idle' || !mainTrigger) return;
  // put the 3D scene in its final pose, so closing the window still genies back into the MacBook
  gsap.killTweensOf(stage.state);
  Object.assign(stage.state, { macIntro: 1, phoneIntro: 1, introCam: 1 });
  lenis.scrollTo(mainTrigger.end - 4, { immediate: true, force: true });
  mainTrigger.animation.progress(1);
  mode = 'open';
  source = 'mac';
  stage.frozen = true;
  lenis.stop();
  document.documentElement.classList.add('is-locked');
  macScreen.showWindow = false;
  macScreen.draw();
  stage.render();
  pf.root.classList.add('is-open');
  pf.root.inert = false;
  pf.root.setAttribute('aria-hidden', 'false');
  stage.paused = true;
  const target = pf.scroll.querySelector(`#${sectionId}`);
  pf.scroll.style.scrollBehavior = 'auto';
  if (target) pf.scroll.scrollTop = target.offsetTop - 44;
  pf.scroll.style.scrollBehavior = '';
  history.replaceState(null, '', location.pathname + location.search);
}

async function closePortfolio() {
  if (mode !== 'open') return;
  mode = 'closing';
  const top = pf.scroll.scrollTop;
  if (top > 2) {
    pf.scroll.style.scrollBehavior = 'auto';
    await gsap.to(pf.scroll, { scrollTop: 0, duration: Math.min(0.9, 0.35 + top / 5000), ease: 'power2.inOut' });
    pf.scroll.style.scrollBehavior = '';
  }
  paintGenieTexture();
  genie.progress = 1;
  genie.visible = true;
  stage.paused = false;
  stage.render(); // draw the full-screen genie frame before the DOM disappears
  pf.root.classList.remove('is-open');
  pf.root.inert = true;
  pf.root.setAttribute('aria-hidden', 'true');

  const t = TRANSITION[source].close;
  await gsap.to(genie, { progress: 0, duration: reduced ? 0.01 : t.duration, ease: t.ease });

  restoreSource(source);
  genie.visible = false;
  releaseGenieTexture();
  document.documentElement.classList.remove('is-locked');
  stage.frozen = false;
  lenis.start();
  // if we got here by scrolling into the open zone, step back just above it
  if (mainTrigger && window.scrollY > mainTrigger.end - 2) {
    lenis.scrollTo(mainTrigger.end - 4, { immediate: true, force: true });
  }
  mode = 'idle';
  setHintVisible();
}

if (import.meta.env.DEV) Object.assign(window, { __stage: stage, __genie: genie, __dbg: { paintMacWindow, paintGenieTexture, openPortfolio, closePortfolio, macScreen, phoneScreen, windowCanvas, lenis, gsap, getMode: () => mode, prepareSource, restoreSource, openPortfolioInstant: (id) => openPortfolioInstant(id) } });

pf.root.querySelectorAll('[data-action="close"]').forEach((b) => b.addEventListener('click', closePortfolio));
pf.root.querySelector('[data-action="top"]').addEventListener('click', () => pf.scroll.scrollTo({ top: 0, behavior: 'smooth' }));
hint.addEventListener('click', () => openPortfolio('mac'));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePortfolio();
});

// ───────── input on the 3D stage ─────────
let down = null;
const canvas = $('#stage');
window.addEventListener('pointermove', (e) => stage.setPointer(e.clientX, e.clientY), { passive: true });
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
});
canvas.addEventListener('pointerup', (e) => {
  if (!down || mode !== 'idle') return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const quick = performance.now() - down.t < 700;
  down = null;
  if (moved > 10 || !quick) return;
  const hit = stage.pick(e.clientX, e.clientY);
  if (hit) openPortfolio(hit);
});
canvas.addEventListener('pointercancel', () => (down = null));

// When the Work section's data or the top bar's GitHub button changes, repaint the window
// shown on the MacBook so it matches what will open.
window.addEventListener('portfolio:changed', () => {
  if (mode === 'idle' && pf.scroll.scrollTop === 0) paintMacWindow();
});

// ───────── resize ─────────
let resizeT;
window.addEventListener('resize', () => {
  stage.resize();
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    pf.paintBg();
    if (mode === 'idle' || mode === 'open') {
      const top = pf.scroll.scrollTop;
      pf.scroll.style.scrollBehavior = 'auto';
      pf.scroll.scrollTop = 0; // the painter reads the hero's layout
      paintMacWindow();
      pf.scroll.scrollTop = top;
      pf.scroll.style.scrollBehavior = '';
    }
  }, 150);
});

// ───────── boot ─────────
const pct = $('#loader-pct');
gsap.ticker.add(() => stage.render());

async function boot() {
  // 1. Start the 3D models right away (the browser is usually already downloading them: see
  //    the preload tags vite.config.js adds to <head>).
  const loadBar = $('#load-bar');
  const setProgress = (p) => {
    const v = Math.round(p * 100);
    pct.textContent = v;
    loadBar.querySelector('b').style.width = `${v}%`;
    loadBar.setAttribute('aria-valuenow', String(v));
  };
  const models = stage.load(setProgress);

  // 2. Show the heading as soon as the fonts are ready (never wait more than 2.5 s for them),
  //    over the starfield, while the models finish in the background. No scrolling until then.
  const fonts = Promise.all([
    document.fonts.load('600 64px "Space Grotesk"'),
    document.fonts.load('700 64px "Space Grotesk"'),
    document.fonts.load('400 16px Inter'),
    document.fonts.load('500 16px Inter'),
    document.fonts.load('600 16px Inter'),
    document.fonts.load('400 12px "JetBrains Mono"'),
  ]).catch(() => {});
  await Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]);
  window.scrollTo(0, 0);
  lenis.scrollTo(0, { immediate: true, force: true });
  lenis.stop();
  $('#loader').classList.add('is-done');
  playTitleIntro();
  performance.mark('portfolio:heading-visible');

  // 3. Models ready: paint the device screens, fly the devices in, unlock scrolling.
  await models;
  await fonts;
  paintMacWindow();
  phoneScreen.draw(true);
  // keep both clocks honest; the big Mac texture is only re-uploaded when the minute changes
  let minute = new Date().getMinutes();
  setInterval(() => {
    phoneScreen.draw();
    const m = new Date().getMinutes();
    if (m !== minute && mode === 'idle') {
      minute = m;
      macScreen.draw();
    }
  }, 5000);

  loadBar.classList.add('is-done');
  playDevicesIntro();
  performance.mark('portfolio:3d-ready');
  buildScroll();
  lenis.start();
  if (['work', 'about', 'experience', 'skills', 'contact'].includes(deepLink)) openPortfolioInstant(deepLink);
}

function playTitleIntro() {
  if (reduced) return;
  const chars = titleEl.querySelectorAll('.char');
  gsap
    .timeline({ delay: 0.15 })
    .from('[data-intro-eyebrow]', { opacity: 0, y: 14, duration: 0.9, ease: 'power3.out' }, 0)
    .from(chars, { yPercent: 115, opacity: 0, filter: 'blur(14px)', duration: 1.2, stagger: 0.04, ease: 'expo.out' }, 0.1)
    .from('[data-intro-subtitle]', { opacity: 0, y: 14, duration: 0.9, ease: 'power3.out' }, 0.55);
}

function playDevicesIntro() {
  if (reduced) {
    Object.assign(stage.state, { macIntro: 1, phoneIntro: 1, introCam: 1 });
    gsap.set(cue, { opacity: 1 });
    return;
  }
  gsap
    .timeline()
    .to(stage.state, { introCam: 1, duration: 3.4, ease: 'power2.out' }, 0)
    .to(stage.state, { macIntro: 1, duration: 2.8, ease: 'power3.out' }, 0.1)
    .to(stage.state, { phoneIntro: 1, duration: 2.8, ease: 'power3.out' }, 0.4)
    .to(cue, { opacity: 1, duration: 1 }, 1.9);
}

function buildScroll() {
  const s = stage.state;
  s.hint = 0;
  const tl = gsap.timeline({ defaults: { ease: 'none' } });
  tl.to(intro, { opacity: 0, y: -90, duration: 0.16, ease: 'power1.in' }, 0)
    .to(s, { travel: 1, duration: 1 }, 0)
    .to(s, { macTurn: 1, duration: 0.42, ease: 'power2.inOut' }, 0.04)
    .to(s, { phoneSpin: 1, duration: 0.5, ease: 'power2.inOut' }, 0.1)
    .to(s, { lid: 1, duration: 0.36, ease: 'power2.inOut' }, 0.24)
    .to(s, { cam: 1, duration: 0.55, ease: 'power2.inOut' }, 0.3)
    .to(s, { phonePower: 1, duration: 0.07, ease: 'power1.out' }, 0.56)
    .to(s, { macPower: 1, duration: 0.12, ease: 'power1.inOut' }, 0.5)
    .to(s, { hint: 1, duration: 0.06 }, 0.9)
    .set({}, {}, 1);

  mainTrigger = ScrollTrigger.create({
    trigger: '#scroll-track',
    start: 'top top',
    end: 'bottom bottom',
    scrub: reduced ? true : 0.8,
    animation: tl,
    onUpdate: (self) => cue.classList.toggle('is-hidden', self.progress > 0.02),
  });

  ScrollTrigger.create({
    trigger: '#open-zone',
    start: 'top 55%',
    onEnter: () => openPortfolio('mac'),
  });

  gsap.ticker.add(() => {
    cue.style.visibility = cue.classList.contains('is-hidden') ? 'hidden' : 'visible';
    setHintVisible();
  });
}

boot().catch((err) => {
  console.error(err);
  pct.parentElement.textContent = 'Could not load the scene.';
});
