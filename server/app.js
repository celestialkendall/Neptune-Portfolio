// The portfolio API. This is a single-owner site: the first GitHub account to connect becomes
// the owner (or set GITHUB_USERNAME to lock it to one account). The owner's public GitHub
// profile and repositories are what the portfolio shows, and only the owner can edit.
//
//   GET  /api/portfolio         → owner's GitHub profile + repos, saved edits, who's viewing
//   PUT  /api/data              → save edits (owner)
//   POST /api/github/refresh    → re-fetch GitHub now (owner)
//   GET  /api/auth/login        → "Connect GitHub" (GitHub OAuth)
//   GET  /api/auth/callback     → OAuth redirect target; the first connect claims the site
//   POST /api/auth/logout
//   POST /api/auth/disconnect   → un-claim the site (owner)
//   POST /api/setup             → local dev only: save the OAuth app keys into .env
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { createGitHub } from './github.js';
import { createSessions } from './session.js';
import { createFileStorage, createGistStorage, sanitizeData } from './storage.js';

export function configFromEnv(env, { dev = false } = {}) {
  const pick = (k) => (typeof env[k] === 'string' ? env[k].trim() : '');
  let sessionSecret = pick('SESSION_SECRET');
  if (!sessionSecret) {
    // dev: a stable local key so restarts don't sign you out; production: random + a warning
    sessionSecret = dev ? crypto.createHash('sha256').update(`portfolio-dev:${process.cwd()}`).digest('hex') : crypto.randomBytes(32).toString('hex');
    if (!dev) console.warn('[portfolio] SESSION_SECRET is not set; sign-ins will reset when the server restarts.');
  }
  return {
    dev,
    lockedUsername: pick('GITHUB_USERNAME'),
    token: pick('GITHUB_TOKEN'),
    clientId: pick('GITHUB_CLIENT_ID'),
    clientSecret: pick('GITHUB_CLIENT_SECRET'),
    publicUrl: pick('PUBLIC_URL').replace(/\/$/, ''),
    sessionSecret,
    storage: pick('STORAGE') === 'gist' ? 'gist' : 'file',
    dataFile: pick('DATA_FILE') || 'data/portfolio-data.json',
    envFile: path.resolve('.env'),
  };
}

const SESSION_COOKIE = 'pf_session';
const STATE_COOKIE = 'pf_oauth_state';
const WEEK = 7 * 24 * 3600 * 1000;
const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** Set or replace KEY=value lines in a .env file. */
async function writeEnv(file, values) {
  let text = '';
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {}
  const lines = text.split(/\r?\n/);
  for (const [k, v] of Object.entries(values)) {
    const i = lines.findIndex((l) => l.startsWith(`${k}=`));
    if (i >= 0) lines[i] = `${k}=${v}`;
    else lines.push(`${k}=${v}`);
  }
  await fs.writeFile(file, lines.filter((l, i, a) => l || i < a.length - 1).join('\n') + '\n');
}

export function createApp(config) {
  const app = new Hono();
  let sessions = createSessions(config.sessionSecret);
  const storage =
    config.storage === 'gist'
      ? createGistStorage({ username: config.lockedUsername, serverToken: config.token })
      : createFileStorage(config.dataFile);

  let gh = { login: '', client: null };
  const githubFor = (login) => {
    if (gh.login.toLowerCase() !== login.toLowerCase()) {
      gh = { login, client: createGitHub({ username: login, token: config.token, ttlMs: config.token ? 10 * 60_000 : 30 * 60_000 }) };
    }
    return gh.client;
  };

  const readData = () => storage.read().catch(() => ({ repoOverrides: {}, customProjects: [], customStatuses: [] }));
  /** The connected owner: GITHUB_USERNAME if set, otherwise whoever claimed the site. */
  const ownerOf = (data) => (config.lockedUsername ? { login: config.lockedUsername, locked: true } : data?.owner?.login ? { ...data.owner, locked: false } : null);
  const oauthReady = () => !!(config.clientId && config.clientSecret);

  const isHttps = (c) => (c.req.header('x-forwarded-proto') || new URL(c.req.url).protocol.replace(':', '')) === 'https';
  const origin = (c) => {
    if (config.publicUrl) return config.publicUrl;
    const u = new URL(c.req.url);
    const proto = c.req.header('x-forwarded-proto') || u.protocol.replace(':', '');
    const host = c.req.header('x-forwarded-host') || c.req.header('host') || u.host;
    return `${proto}://${host}`;
  };
  const viewer = (c, owner) => {
    const s = sessions.open(getCookie(c, SESSION_COOKIE));
    if (!s) return null;
    return { ...s, isOwner: !!owner && s.login.toLowerCase() === owner.login.toLowerCase() };
  };
  const startSession = (c, payload) =>
    setCookie(c, SESSION_COOKIE, sessions.seal({ ...payload, exp: Date.now() + WEEK }), {
      httpOnly: true,
      secure: isHttps(c),
      sameSite: 'Lax',
      path: '/',
      maxAge: WEEK / 1000,
    });
  // a custom header can't be sent cross-site without a CORS preflight, which we never allow
  const sameSite = (c) => c.req.header('x-portfolio') === '1';

  app.get('/api/portfolio', async (c) => {
    c.header('Cache-Control', 'no-store');
    const data = await readData();
    const owner = ownerOf(data);
    const v = viewer(c, owner);
    const { owner: _o, ...publicData } = data || {};
    const base = {
      owner: owner ? { login: owner.login, locked: owner.locked } : null,
      viewer: v ? { login: v.login, avatarUrl: v.avatarUrl || '', isOwner: v.isOwner } : null,
      auth: { oauth: oauthReady(), setup: config.dev && !oauthReady() },
      storage: storage.kind,
      data: publicData,
      profile: null,
      repos: [],
    };
    if (!owner) return c.json(base);
    try {
      return c.json({ ...base, ...(await githubFor(owner.login).get()) });
    } catch (err) {
      return c.json({ ...base, error: err.rateLimited ? 'GitHub rate limit reached, try again shortly' : err.message });
    }
  });

  app.put('/api/data', async (c) => {
    const current = await readData();
    const v = viewer(c, ownerOf(current));
    if (!v?.isOwner) return c.json({ error: 'Only the owner can edit' }, 403);
    if (!sameSite(c)) return c.json({ error: 'Bad request' }, 400);
    if (Number(c.req.header('content-length') || 0) > 512 * 1024) return c.json({ error: 'Too large' }, 413);
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400);
    }
    const clean = sanitizeData(body);
    try {
      await storage.write({ ...clean, owner: current.owner || null }, v.token);
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
    return c.json({ ok: true, data: clean });
  });

  app.post('/api/github/refresh', async (c) => {
    const owner = ownerOf(await readData());
    const v = viewer(c, owner);
    if (!v?.isOwner || !sameSite(c)) return c.json({ error: 'Only the owner can refresh' }, 403);
    try {
      await githubFor(owner.login).get({ force: true });
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err.message }, 502);
    }
  });

  app.get('/api/auth/login', (c) => {
    if (!oauthReady()) return c.redirect('/?auth=setup#work');
    const state = crypto.randomBytes(16).toString('hex');
    setCookie(c, STATE_COOKIE, state, { httpOnly: true, secure: isHttps(c), sameSite: 'Lax', path: '/', maxAge: 600 });
    const scope = config.storage === 'gist' && !config.token ? 'read:user gist' : 'read:user';
    const params = new URLSearchParams({ client_id: config.clientId, redirect_uri: `${origin(c)}/api/auth/callback`, scope, state, allow_signup: 'false' });
    return c.redirect(`https://github.com/login/oauth/authorize?${params}`);
  });

  app.get('/api/auth/callback', async (c) => {
    const { code, state } = c.req.query();
    const expected = getCookie(c, STATE_COOKIE);
    deleteCookie(c, STATE_COOKIE, { path: '/' });
    if (!code || !state || !expected || state !== expected || !oauthReady()) return c.redirect('/?auth=failed#work');
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code, redirect_uri: `${origin(c)}/api/auth/callback` }),
    })
      .then((r) => r.json())
      .catch(() => null);
    if (!tokenRes?.access_token) return c.redirect('/?auth=failed#work');
    const user = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${tokenRes.access_token}`, 'User-Agent': 'portfolio-site', Accept: 'application/vnd.github+json' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!user?.login) return c.redirect('/?auth=failed#work');

    const keepToken = config.storage === 'gist' && !config.token; // only needed to save to your Gist
    const data = await readData();
    const owner = ownerOf(data);
    let result = 'ok';
    if (!owner) {
      // first connect: this account now owns the site
      await storage.write({ ...data, owner: { login: user.login, id: user.id, connectedAt: new Date().toISOString() } }, tokenRes.access_token);
      result = 'connected';
    } else if (owner.login.toLowerCase() !== user.login.toLowerCase()) {
      return c.redirect('/?auth=not-owner#work');
    }
    startSession(c, { login: user.login, avatarUrl: user.avatar_url, ...(keepToken ? { token: tokenRes.access_token } : {}) });
    return c.redirect(`/?auth=${result}#work`);
  });

  app.post('/api/auth/logout', (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  app.post('/api/auth/disconnect', async (c) => {
    const data = await readData();
    const owner = ownerOf(data);
    const v = viewer(c, owner);
    if (!v?.isOwner || !sameSite(c)) return c.json({ error: 'Only the owner can disconnect' }, 403);
    if (owner.locked) return c.json({ error: 'This site is locked to GITHUB_USERNAME in .env' }, 409);
    await storage.write({ ...data, owner: null }, v.token);
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  // Local development only: lets you paste the GitHub OAuth app's keys into the site instead of
  // editing .env by hand. Refuses once configured, outside dev, and from other machines.
  app.post('/api/setup', async (c) => {
    const remote = c.env?.incoming?.socket?.remoteAddress || '';
    if (!config.dev || oauthReady() || !LOCAL.has(remote) || !sameSite(c)) return c.json({ error: 'Setup is only available locally, before GitHub is configured' }, 403);
    const body = await c.req.json().catch(() => ({}));
    const clientId = String(body.clientId || '').trim();
    const clientSecret = String(body.clientSecret || '').trim();
    if (!/^[A-Za-z0-9._-]{16,40}$/.test(clientId)) return c.json({ error: 'That Client ID doesn’t look right (copy it from the OAuth app page).' }, 400);
    if (!/^[A-Za-z0-9_]{30,80}$/.test(clientSecret)) return c.json({ error: 'That Client secret doesn’t look right (use “Generate a new client secret”).' }, 400);
    const sessionSecret = crypto.randomBytes(32).toString('hex');
    await writeEnv(config.envFile, { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret, SESSION_SECRET: sessionSecret });
    Object.assign(config, { clientId, clientSecret, sessionSecret });
    sessions = createSessions(sessionSecret);
    return c.json({ ok: true });
  });

  return app;
}
