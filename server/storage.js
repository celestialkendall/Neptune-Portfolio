// Where your edits live (custom projects, repo overrides, statuses).
//  • 'file' – a JSON file on disk (default; great for a VPS or local use)
//  • 'gist' – a GitHub Gist in your account (for hosts without a persistent disk)
// Everything is validated and clamped here before it's stored.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const PRESET_STATUS_IDS = ['not-started', 'planning', 'in-progress', 'completed', 'delayed', 'on-hold', 'maintained', 'archived', 'cancelled'];
const CATEGORIES = ['game', 'web', 'app', 'tool', 'library', 'other'];
const HEX = /^#[0-9a-f]{6}$/i;

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const bool = (v) => v === true;
const url = (v) => {
  const s = str(v, 500);
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : '';
};
const slug = (v, max = 48) => {
  const s = str(v, max);
  return /^[a-z0-9][a-z0-9._+#-]*$/i.test(s) ? s : '';
};
const num = (v, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
const newId = () => crypto.randomBytes(6).toString('hex');

function status(v) {
  if (!v || typeof v !== 'object') return null;
  if (PRESET_STATUS_IDS.includes(v.preset)) return { preset: v.preset };
  const label = str(v.label, 32);
  if (!label) return null;
  const colors = (Array.isArray(v.colors) ? v.colors : []).filter((c) => HEX.test(c)).slice(0, 4);
  return { label, colors: colors.length ? colors : ['#ffffff'], angle: num(v.angle, 0, 360) ?? 90 };
}

function tech(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 24)
    .map((t) => {
      const id = slug(t?.id);
      const name = str(t?.name, 40);
      if (!id && !name) return null;
      const raw = t?.percent;
      const percent = raw === null || raw === undefined || raw === '' ? null : num(raw, 0, 100);
      return { id: id || '', name: name || '', percent: percent === null ? null : Math.round(percent * 10) / 10 };
    })
    .filter(Boolean);
}

function engine(v) {
  if (!v || typeof v !== 'object') return null;
  const id = slug(v.id, 32);
  const name = str(v.name, 40);
  return id || name ? { id, name } : null;
}

const category = (v) => (CATEGORIES.includes(v) ? v : '');
const date = (v) => (/^\d{4}(-\d{2})?$/.test(v || '') ? v : '');

export function sanitizeData(input) {
  const d = input && typeof input === 'object' ? input : {};
  const repoOverrides = {};
  for (const [name, o] of Object.entries(d.repoOverrides || {}).slice(0, 300)) {
    const key = str(name, 100);
    if (!key || !o || typeof o !== 'object') continue;
    repoOverrides[key] = {
      status: status(o.status),
      hidden: bool(o.hidden),
      shown: bool(o.shown),
      pinned: bool(o.pinned),
      category: category(o.category),
      engine: engine(o.engine),
      tech: tech(o.tech),
      title: str(o.title, 100),
      description: str(o.description, 800),
      demo: url(o.demo),
    };
  }
  const customProjects = (Array.isArray(d.customProjects) ? d.customProjects : [])
    .slice(0, 200)
    .map((p) => {
      const title = str(p?.title, 100);
      if (!title) return null;
      return {
        id: slug(p.id, 24) || newId(),
        title,
        description: str(p.description, 1500),
        category: category(p.category) || 'other',
        engine: engine(p.engine),
        tech: tech(p.tech),
        status: status(p.status),
        links: { demo: url(p.links?.demo), source: url(p.links?.source) },
        image: url(p.image),
        date: date(p.date),
        pinned: bool(p.pinned),
      };
    })
    .filter(Boolean);
  const customStatuses = (Array.isArray(d.customStatuses) ? d.customStatuses : [])
    .slice(0, 24)
    .map((s) => {
      const st = status(s);
      return st && !st.preset ? { id: slug(s.id, 24) || newId(), ...st } : null;
    })
    .filter(Boolean);
  return { version: 1, repoOverrides, customProjects, customStatuses, updatedAt: new Date().toISOString() };
}

const EMPTY = { version: 1, repoOverrides: {}, customProjects: [], customStatuses: [] };

export function createFileStorage(file) {
  const abs = path.resolve(file);
  return {
    kind: 'file',
    async read() {
      try {
        return { ...EMPTY, ...JSON.parse(await fs.readFile(abs, 'utf8')) };
      } catch {
        return { ...EMPTY };
      }
    },
    async write(data) {
      await fs.mkdir(path.dirname(abs), { recursive: true });
      const tmp = abs + '.tmp';
      await fs.writeFile(tmp, JSON.stringify(data, null, 2));
      await fs.rename(tmp, abs);
    },
  };
}

const GIST_FILE = 'portfolio-data.json';

export function createGistStorage({ username, serverToken }) {
  let gistId = null;
  let cache = null; // { at, data }
  const headers = (token) => ({
    Accept: 'application/vnd.github+json',
    'User-Agent': 'portfolio-site',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  async function findGist(token) {
    if (gistId) return gistId;
    const list = token ? 'https://api.github.com/gists?per_page=100' : `https://api.github.com/users/${encodeURIComponent(username)}/gists?per_page=100`;
    const res = await fetch(list, { headers: headers(token) });
    if (!res.ok) return null;
    const gists = await res.json();
    gistId = gists.find((g) => g.files?.[GIST_FILE])?.id || null;
    return gistId;
  }

  return {
    kind: 'gist',
    async read() {
      if (cache && Date.now() - cache.at < 60_000) return cache.data;
      const id = await findGist(serverToken);
      if (!id) return { ...EMPTY };
      const res = await fetch(`https://api.github.com/gists/${id}`, { headers: headers(serverToken) });
      if (!res.ok) return cache?.data || { ...EMPTY };
      const g = await res.json();
      let data = { ...EMPTY };
      try {
        data = { ...EMPTY, ...JSON.parse(g.files[GIST_FILE].content) };
      } catch {}
      cache = { at: Date.now(), data };
      return data;
    },
    /** `token` must have the gist scope (your OAuth sign-in or GITHUB_TOKEN). */
    async write(data, token) {
      const t = token || serverToken;
      if (!t) throw new Error('No token with gist access to save to a Gist');
      const id = await findGist(t);
      const body = JSON.stringify({
        description: 'Portfolio data (custom projects, statuses) — managed by my portfolio site',
        public: true,
        files: { [GIST_FILE]: { content: JSON.stringify(data, null, 2) } },
      });
      const res = await fetch(id ? `https://api.github.com/gists/${id}` : 'https://api.github.com/gists', {
        method: id ? 'PATCH' : 'POST',
        headers: { ...headers(t), 'Content-Type': 'application/json' },
        body,
      });
      if (!res.ok) throw new Error(`Saving the Gist failed (${res.status})`);
      const g = await res.json();
      gistId = g.id;
      cache = { at: Date.now(), data };
    },
  };
}
