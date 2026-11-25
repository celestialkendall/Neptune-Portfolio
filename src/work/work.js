// The Work section + the "Connect GitHub" button in the window's top bar.
// Single-owner site: once you connect your GitHub, your profile and repos appear here,
// and signing in again (same button) unlocks edit mode.
import { site } from '../content.js';
import { esc, resolveTech } from './tech.js';
import { buildItems, cardHTML, profileHTML } from './render.js';
import { openEditor } from './editor.js';
import { openSetup } from './setup.js';
import './work.css';

async function api(path, opts = {}) {
  const res = await fetch(path, { credentials: 'same-origin', ...opts });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}
const post = (path, body) =>
  api(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Portfolio': '1' }, body: body ? JSON.stringify(body) : undefined });

const GH_ICON = (size = 16, paint = false) =>
  `<svg ${paint ? 'data-paint="icon"' : ''} viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>`;

const FILTERS = [
  ['all', 'All'],
  ['repo', 'Repositories'],
  ['custom', 'Custom'],
  ...Object.entries({ game: 'Games', web: 'Web', app: 'Apps', tool: 'Tools', library: 'Libraries', other: 'Other' }).map(([k, v]) => [`cat:${k}`, v]),
];

export function initWork(root, { onReveal } = {}) {
  const state = { gh: null, data: null, filter: 'all', editMode: false, error: '', menuOpen: false, offline: false };
  const account = document.querySelector('[data-account]');
  root.innerHTML = `
    <div class="gh-slot" data-slot="profile"><div class="gh-profile glass skeleton"></div></div>
    <div class="owner-bar" data-slot="owner" hidden></div>
    <div class="work-filters" role="tablist" aria-label="Filter projects" data-slot="filters"></div>
    <div class="cards" data-slot="cards">${'<div class="card glass skeleton"></div>'.repeat(4)}</div>
    <p class="work-note" data-slot="note" hidden></p>`;
  const slot = (n) => root.querySelector(`[data-slot="${n}"]`);

  const connected = () => !!state.gh?.owner || state.offline;
  const isOwner = () => !!state.gh?.viewer?.isOwner;
  const items = () => buildItems(state.gh?.repos || [], state.data);

  // ───────── rendering ─────────

  function visibleItems() {
    const all = items().filter((it) => it.visible || state.editMode);
    const f = state.filter;
    if (f === 'repo') return all.filter((it) => it.type === 'repo');
    if (f === 'custom') return all.filter((it) => it.type === 'custom');
    if (f.startsWith('cat:')) return all.filter((it) => it.category === f.slice(4));
    return all;
  }

  function renderFilters() {
    const all = items().filter((it) => it.visible || state.editMode);
    const present = new Set(all.map((it) => it.category).filter(Boolean));
    const show = FILTERS.filter(([k]) => {
      if (k === 'repo') return all.some((it) => it.type === 'repo');
      if (k === 'custom') return all.some((it) => it.type === 'custom');
      if (k.startsWith('cat:')) return present.has(k.slice(4));
      return true;
    });
    slot('filters').innerHTML =
      connected() && show.length > 2
        ? show.map(([k, v]) => `<button type="button" role="tab" aria-selected="${state.filter === k}" class="${state.filter === k ? 'on' : ''}" data-filter="${k}">${esc(v)}</button>`).join('')
        : '';
  }

  function renderCards() {
    const cards = slot('cards');
    if (!connected()) {
      cards.innerHTML = '';
      return;
    }
    const list = visibleItems();
    const add = state.editMode
      ? `<button type="button" class="card card--add glass" data-add-project><span>＋</span><b>Add a project</b><i>Games, apps, anything that isn’t on GitHub</i></button>`
      : '';
    cards.classList.toggle('is-editing', state.editMode);
    cards.innerHTML =
      add + (list.length ? list.map((it) => cardHTML(it, { editMode: state.editMode })).join('') : state.editMode ? '' : '<p class="work-empty">No projects to show yet.</p>');
  }

  function renderProfile() {
    const el = slot('profile');
    if (!connected()) {
      el.innerHTML = `
        <div class="connect glass reveal">
          <div class="connect__icon">${GH_ICON(34)}</div>
          <h3>Connect your GitHub</h3>
          <p>Your profile, stats and repositories will appear here automatically, with the languages each one uses. You can add your own projects too.</p>
          <button type="button" class="btn btn--solid" data-connect>${GH_ICON(16)}<span>Connect GitHub</span></button>
        </div>`;
      return;
    }
    const p = state.gh?.profile;
    el.innerHTML = p ? profileHTML(p) : '';
  }

  function renderOwnerBar() {
    const bar = slot('owner');
    const v = state.gh?.viewer;
    bar.hidden = !v?.isOwner;
    if (!v?.isOwner) return void (bar.innerHTML = '');
    bar.innerHTML = `
      <div class="owner-bar__who">${v.avatarUrl ? `<img src="${esc(v.avatarUrl)}&s=64" alt="" width="28" height="28" />` : ''}<span>Signed in as <b>@${esc(v.login)}</b></span></div>
      <label class="toggle"><input type="checkbox" data-edit-mode ${state.editMode ? 'checked' : ''} /><span></span>Edit mode</label>
      <button type="button" class="btn btn--glass btn--sm" data-add-project>＋ Add project</button>`;
  }

  /** The button in the window's top bar. */
  function renderAccount() {
    if (!account || state.offline) return;
    const v = state.gh?.viewer;
    const owner = state.gh?.owner;
    if (v?.isOwner) {
      account.innerHTML = `
        <button type="button" class="acct-btn acct-btn--me" data-paint="button" data-menu aria-haspopup="menu" aria-expanded="${state.menuOpen}">
          ${v.avatarUrl ? `<img src="${esc(v.avatarUrl)}&s=48" alt="" width="20" height="20" />` : GH_ICON(14, true)}<span>@${esc(v.login)}</span><i aria-hidden="true">▾</i>
        </button>
        <div class="acct-menu glass" role="menu" ${state.menuOpen ? '' : 'hidden'}>
          <a role="menuitem" href="https://github.com/${esc(v.login)}" target="_blank" rel="noopener">${GH_ICON(14)}View GitHub profile</a>
          <button type="button" role="menuitem" data-refresh>↻ Refresh GitHub data</button>
          <label class="toggle acct-menu__toggle"><input type="checkbox" data-edit-mode ${state.editMode ? 'checked' : ''} /><span></span>Edit mode</label>
          <hr />
          <button type="button" role="menuitem" data-logout>Sign out</button>
          ${owner?.locked ? '' : '<button type="button" role="menuitem" class="danger" data-disconnect>Disconnect GitHub…</button>'}
        </div>`;
    } else if (owner) {
      // connected, but you're not signed in on this browser: a quiet icon button to sign back in
      account.innerHTML = `<button type="button" class="acct-btn acct-btn--icon" data-paint="button" data-connect title="Sign in with GitHub" aria-label="Sign in with GitHub">${GH_ICON(15, true)}</button>`;
    } else {
      account.innerHTML = `<button type="button" class="acct-btn" data-paint="button" data-connect>${GH_ICON(14, true)}<span>Connect GitHub</span></button>`;
    }
  }

  function renderNote() {
    slot('note').hidden = !state.error;
    slot('note').textContent = state.error;
  }

  function renderAll() {
    renderProfile();
    renderOwnerBar();
    renderFilters();
    renderCards();
    renderNote();
    renderAccount();
    onReveal?.(root);
    window.dispatchEvent(new Event('portfolio:changed')); // the MacBook's window repaints itself
  }

  // ───────── actions ─────────

  function connect() {
    const auth = state.gh?.auth;
    if (auth?.oauth) location.href = '/api/auth/login';
    else if (auth?.setup) openSetup();
    else toast('GitHub isn’t configured on this server yet (see README).');
  }

  async function load() {
    try {
      state.gh = await api('/api/portfolio');
      state.offline = false;
      state.data = state.gh.data || { repoOverrides: {}, customProjects: [], customStatuses: [] };
      state.error = state.gh.owner && !state.gh.profile ? `Couldn’t load GitHub right now (${state.gh.error}).` : state.gh.stale ? 'Showing cached GitHub data, GitHub is unreachable right now.' : '';
    } catch {
      // no API (e.g. static hosting): fall back to the projects in content.js
      state.offline = true;
      state.gh = { repos: [], viewer: null, owner: null, auth: null };
      state.data = {
        repoOverrides: {},
        customStatuses: [],
        customProjects: site.projects.map((p, i) => ({
          id: `content-${i}`,
          title: p.title,
          description: p.description,
          category: 'other',
          tech: p.tags.map((name) => ({ id: resolveTech({ name })?.id || '', name, percent: null })),
          links: { source: p.url?.startsWith('http') ? p.url : '', demo: '' },
          date: p.year,
          status: null,
        })),
      };
    }
  }

  async function save(next) {
    const res = await api('/api/data', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Portfolio': '1' }, body: JSON.stringify(next) });
    return res.data;
  }

  function edit(key) {
    const item = key ? items().find((it) => it.key === key) : null;
    openEditor({
      item,
      data: state.data,
      save,
      onSaved(saved) {
        state.data = saved;
        renderFilters();
        renderCards();
        toast(item ? 'Saved' : 'Project added');
      },
    });
  }

  function setMenu(open) {
    state.menuOpen = open;
    const menu = account?.querySelector('.acct-menu');
    if (menu) menu.hidden = !open;
    account?.querySelector('[data-menu]')?.setAttribute('aria-expanded', String(open));
  }

  async function onClick(e) {
    const t = e.target;
    if (t.closest('[data-connect]')) return connect();
    if (t.closest('[data-menu]')) return setMenu(!state.menuOpen);
    const f = t.closest('[data-filter]');
    if (f) {
      state.filter = f.dataset.filter;
      renderFilters();
      renderCards();
      return;
    }
    const ed = t.closest('[data-edit]');
    if (ed) return edit(ed.dataset.edit);
    if (t.closest('[data-add-project]')) {
      setMenu(false);
      return edit(null);
    }
    if (t.closest('[data-refresh]')) {
      setMenu(false);
      try {
        await post('/api/github/refresh');
        await load();
        renderAll();
        toast('GitHub data refreshed');
      } catch (err) {
        toast(err.message);
      }
      return;
    }
    if (t.closest('[data-logout]')) {
      await post('/api/auth/logout').catch(() => {});
      state.menuOpen = false;
      state.editMode = false;
      await load();
      renderAll();
      return toast('Signed out');
    }
    if (t.closest('[data-disconnect]')) {
      setMenu(false);
      if (!confirm('Disconnect your GitHub from this site? Your profile and repos will be hidden until you connect again. Your custom projects and edits are kept.')) return;
      try {
        await post('/api/auth/disconnect');
        state.editMode = false;
        await load();
        renderAll();
        toast('GitHub disconnected');
      } catch (err) {
        toast(err.message);
      }
    }
  }
  root.addEventListener('click', onClick);
  account?.addEventListener('click', onClick);
  document.getElementById('portfolio').addEventListener('click', (e) => {
    if (state.menuOpen && !e.target.closest('.titlebar__account')) setMenu(false);
  });
  const onToggle = (e) => {
    if (!e.target.matches('[data-edit-mode]')) return;
    state.editMode = e.target.checked;
    document.querySelectorAll('[data-edit-mode]').forEach((x) => (x.checked = state.editMode));
    renderFilters();
    renderCards();
  };
  root.addEventListener('change', onToggle);
  account?.addEventListener('change', onToggle);

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast glass';
    t.textContent = msg;
    document.getElementById('portfolio').appendChild(t);
    requestAnimationFrame(() => t.classList.add('is-in'));
    setTimeout(() => {
      t.classList.remove('is-in');
      setTimeout(() => t.remove(), 400);
    }, 2800);
  }

  // result of the GitHub redirect (?auth=…)
  const params = new URLSearchParams(location.search);
  const authResult = params.get('auth');
  if (authResult) {
    params.delete('auth');
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
  }

  (async () => {
    await load();
    if (isOwner() && (authResult === 'ok' || authResult === 'connected')) state.editMode = true;
    renderAll();
    const msg = {
      connected: 'GitHub connected. This site is now yours, and edit mode is on.',
      ok: isOwner() ? 'Signed in. Edit mode is on.' : '',
      'not-owner': 'That GitHub account isn’t the one connected to this site.',
      failed: 'GitHub sign-in didn’t complete, please try again.',
    }[authResult];
    if (msg) toast(msg);
    if (authResult === 'setup' && state.gh?.auth?.setup) openSetup();
  })();
}
