import { TECH } from './tech-data.js';
import { LOGOS } from './logo-manifest.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const byId = new Map(TECH.map((t) => [t.id, t]));
const byName = new Map();
for (const t of TECH) {
  byName.set(t.name.toLowerCase(), t);
  for (const a of t.aliases || []) byName.set(a.toLowerCase(), t);
}

export const ENGINES = TECH.filter((t) => t.kind === 'engine');
export const KIND_LABELS = { language: 'Languages', engine: 'Engines', framework: 'Frameworks', tool: 'Tools', platform: 'Platforms' };

/** A stable, pleasant colour for anything GitHub/our registry doesn't have one for. */
function hashColor(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 55% 62%)`;
}

/** Registry entry for a GitHub language name (or a synthesized one). */
export function techForLanguage(name) {
  return byName.get(String(name).toLowerCase()) || { id: '', name, kind: 'language', color: hashColor(name) };
}

/** Resolve a saved {id, name} reference. */
export function resolveTech(ref) {
  if (!ref) return null;
  const t = (ref.id && byId.get(ref.id)) || (ref.name && byName.get(ref.name.toLowerCase()));
  if (t) return t;
  const name = ref.name || ref.id;
  return name ? { id: '', name, kind: 'tool', color: hashColor(name) } : null;
}

export const techColor = (t) => t.color || hashColor(t.name);

export function searchTech(q, kinds) {
  const s = q.trim().toLowerCase();
  return TECH.filter((t) => (!kinds || kinds.includes(t.kind)) && (!s || t.name.toLowerCase().includes(s) || (t.aliases || []).some((a) => a.toLowerCase().includes(s))));
}

/** The official logo (crisp SVG), or a lettered badge when there isn't one. */
export function logoHTML(t, size = 20) {
  if (t?.id && LOGOS.has(t.id)) {
    const cls = ['logo', t.invert && 'logo--invert', t.plate && 'logo--plate'].filter(Boolean).join(' ');
    return `<img class="${cls}" src="/logos/${t.id}.svg" width="${size}" height="${size}" alt="" loading="lazy" decoding="async" />`;
  }
  const name = t?.name || '?';
  const letters = name.replace(/[^A-Za-z0-9+#]/g, '').slice(0, 2) || '?';
  return `<span class="logo logo--badge" style="--c:${esc(techColor(t || { name }))};--s:${size}px" aria-hidden="true">${esc(letters)}</span>`;
}
