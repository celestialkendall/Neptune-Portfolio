// HTML for the GitHub profile header and the project cards. Everything user- or
// GitHub-provided goes through esc().
import { esc, logoHTML, resolveTech, techColor, techForLanguage } from './tech.js';
import { statusHTML } from './status.js';

const fmtNum = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n ?? 0));
const fmtMonth = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const fmtShort = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
const host = (u) => {
  try {
    return new URL(u).host.replace(/^www\./, '');
  } catch {
    return u;
  }
};
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

const ICON = {
  github: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>',
  star: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M8 .25a.75.75 0 01.67.42l1.88 3.81 4.2.61a.75.75 0 01.42 1.28l-3.04 2.96.72 4.19a.75.75 0 01-1.09.79L8 12.33l-3.76 1.98a.75.75 0 01-1.09-.79l.72-4.19L.83 6.37a.75.75 0 01.42-1.28l4.2-.61L7.33.67A.75.75 0 018 .25z"/></svg>',
  fork: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M5 5.37a2.25 2.25 0 10-1.5 0v.88c0 .97.78 1.75 1.75 1.75h1.5v1.63a2.25 2.25 0 101.5 0V8h1.5c.97 0 1.75-.78 1.75-1.75v-.88a2.25 2.25 0 10-1.5 0v.88a.25.25 0 01-.25.25h-4.5a.25.25 0 01-.25-.25v-.88zM4.25 2.5a.75.75 0 110 1.5.75.75 0 010-1.5zm7.5 0a.75.75 0 110 1.5.75.75 0 010-1.5zM8 11.5a.75.75 0 110 1.5.75.75 0 010-1.5z"/></svg>',
  pin: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M4.46 1.25A.75.75 0 015.2.5h5.6a.75.75 0 01.53 1.28L10.5 2.6v3.08l2.6 2.6a.75.75 0 01-.53 1.28H8.75v5.69a.75.75 0 01-1.5 0V9.56H3.43a.75.75 0 01-.53-1.28l2.6-2.6V2.6l-.83-.82a.75.75 0 01-.21-.53z"/></svg>',
  ext: '<svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 10L10 4M5 4h5v5"/></svg>',
  spark: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M8 0l1.9 5.1L15 7l-5.1 1.9L8 14l-1.9-5.1L1 7l5.1-1.9z"/></svg>',
};

export const CATEGORY_LABELS = { game: 'Game', web: 'Web', app: 'App', tool: 'Tool', library: 'Library', other: 'Other' };

// ───────── language bar ─────────

/** [{ tech, name, percent }] → a GitHub-style stacked bar + legend with official logos. */
export function languagesHTML(langs, { legend = 5 } = {}) {
  const list = langs.filter((l) => l.percent > 0);
  if (!list.length) return '';
  const total = list.reduce((a, l) => a + l.percent, 0) || 100;
  const bar = list
    .map((l) => `<span style="width:${((l.percent / total) * 100).toFixed(2)}%;background:${esc(techColor(l.tech))}" title="${esc(l.name)} ${l.percent}%"></span>`)
    .join('');
  const shown = list.slice(0, legend);
  const rest = list.slice(legend).reduce((a, l) => a + l.percent, 0);
  const items = shown
    .map((l) => `<li>${logoHTML(l.tech, 16)}<span>${esc(l.name)}</span><b>${l.percent.toFixed(1)}%</b></li>`)
    .join('');
  const other = rest > 0.05 ? `<li><span class="logo logo--dot"></span><span>Other</span><b>${rest.toFixed(1)}%</b></li>` : '';
  return `<div class="langs"><div class="langs__bar" role="img" aria-label="Language breakdown">${bar}</div><ul class="langs__list">${items}${other}</ul></div>`;
}

// ───────── profile ─────────

export function profileHTML(p) {
  const langs = p.topLanguages.slice(0, 8).map((l) => ({ tech: techForLanguage(l.name), name: l.name, percent: l.percent }));
  const meta = [
    p.company && `<li><svg viewBox="0 0 16 16" width="14" height="14"><path fill="currentColor" d="M1.75 16A1.75 1.75 0 010 14.25V1.75C0 .78.78 0 1.75 0h8.5C11.22 0 12 .78 12 1.75v12.5c0 .09 0 .17-.02.25h2.27a.25.25 0 00.25-.25V8.29a.25.25 0 00-.11-.2l-1.18-.79a.75.75 0 11.83-1.25l1.18.79c.48.33.78.88.78 1.46v5.95A1.75 1.75 0 0114.25 16h-3.5a.77.77 0 01-.2-.03.77.77 0 01-.2.03h-2.6a.75.75 0 01-.75-.75V13h-2v2.25a.75.75 0 01-.75.75zM3 3.75c0 .41.34.75.75.75h.5a.75.75 0 000-1.5h-.5a.75.75 0 00-.75.75zm0 3c0 .41.34.75.75.75h.5a.75.75 0 000-1.5h-.5a.75.75 0 00-.75.75zm.75 2.25a.75.75 0 000 1.5h.5a.75.75 0 000-1.5zM6 3.75c0 .41.34.75.75.75h.5a.75.75 0 000-1.5h-.5a.75.75 0 00-.75.75zm.75 2.25a.75.75 0 000 1.5h.5a.75.75 0 000-1.5zM6 9.75c0 .41.34.75.75.75h.5a.75.75 0 000-1.5h-.5a.75.75 0 00-.75.75z"/></svg>${esc(p.company)}</li>`,
    p.location && `<li><svg viewBox="0 0 16 16" width="14" height="14"><path fill="currentColor" d="M11.54 1.96L11.53 1.95a5 5 0 00-7.07 0l-.01.01a5 5 0 000 7.07L8 12.6l3.54-3.57a5 5 0 000-7.07zM8 7.75a1.75 1.75 0 110-3.5 1.75 1.75 0 010 3.5zM3.4 10.1L8 14.75l4.6-4.65.01.01-.01-.01c-.46.45-.98.85-1.53 1.18L8 14.39 4.93 11.28A6.5 6.5 0 013.4 10.1z"/></svg>${esc(p.location)}</li>`,
    safeUrl(p.blog.startsWith('http') ? p.blog : p.blog ? `https://${p.blog}` : '') &&
      `<li><svg viewBox="0 0 16 16" width="14" height="14"><path fill="currentColor" d="M7.78 2.72a3.25 3.25 0 014.6 4.6l-1.5 1.5a.75.75 0 01-1.06-1.06l1.5-1.5a1.75 1.75 0 00-2.48-2.48l-1.5 1.5a.75.75 0 01-1.06-1.06zm-2.66 9.1a1.75 1.75 0 01-2.48-2.48l1.5-1.5a.75.75 0 00-1.06-1.06l-1.5 1.5a3.25 3.25 0 004.6 4.6l1.5-1.5a.75.75 0 00-1.06-1.06zm.66-3.1l3-3a.75.75 0 011.06 1.06l-3 3a.75.75 0 01-1.06-1.06z"/></svg><a href="${esc(p.blog.startsWith('http') ? p.blog : `https://${p.blog}`)}" target="_blank" rel="noopener">${esc(host(p.blog.startsWith('http') ? p.blog : `https://${p.blog}`))}</a></li>`,
    p.twitter && `<li><svg viewBox="0 0 16 16" width="14" height="14"><path fill="currentColor" d="M9.33 6.9L14.53 1h-1.23L8.78 6.12 5.17 1H1l5.46 7.77L1 15h1.23l4.77-5.43L10.83 15H15zm-1.69 1.92l-.55-.77L2.68 1.9h1.9l3.55 4.97.55.77 4.62 6.47h-1.9z"/></svg><a href="https://x.com/${esc(p.twitter)}" target="_blank" rel="noopener">@${esc(p.twitter)}</a></li>`,
    `<li><svg viewBox="0 0 16 16" width="14" height="14"><path fill="currentColor" d="M4.75 0a.75.75 0 01.75.75V2h5V.75a.75.75 0 011.5 0V2h1.25c.97 0 1.75.78 1.75 1.75v10.5A1.75 1.75 0 0113.25 16H2.75A1.75 1.75 0 011 14.25V3.75C1 2.78 1.78 2 2.75 2H4V.75A.75.75 0 014.75 0zM2.5 7.5v6.75c0 .14.11.25.25.25h10.5a.25.25 0 00.25-.25V7.5zm10.75-4H2.75a.25.25 0 00-.25.25V6h11V3.75a.25.25 0 00-.25-.25z"/></svg>Member since ${esc(fmtMonth(p.createdAt))}</li>`,
  ]
    .filter(Boolean)
    .join('');
  const stats = [
    ['Repositories', p.publicRepos],
    ['Stars earned', p.totalStars],
    ['Followers', p.followers],
    ['Following', p.following],
    ['Forks', p.totalForks],
  ]
    .map(([k, v]) => `<div class="gh-stat"><b>${fmtNum(v)}</b><span>${k}</span></div>`)
    .join('');
  return `
    <article class="gh-profile glass reveal">
      <div class="gh-profile__head">
        <a class="gh-avatar" href="${esc(p.htmlUrl)}" target="_blank" rel="noopener">
          <img src="${esc(p.avatarUrl)}&s=256" alt="${esc(p.name)}'s GitHub avatar" width="112" height="112" />
        </a>
        <div class="gh-profile__id">
          <h3>${esc(p.name)}${p.hireable ? '<span class="gh-hire">Available for hire</span>' : ''}</h3>
          <a class="gh-login" href="${esc(p.htmlUrl)}" target="_blank" rel="noopener">${ICON.github}@${esc(p.login)}</a>
          ${p.bio ? `<p class="gh-bio">${esc(p.bio)}</p>` : ''}
          <ul class="gh-meta">${meta}</ul>
        </div>
        <a class="btn btn--glass gh-follow" href="${esc(p.htmlUrl)}" target="_blank" rel="noopener">${ICON.github}<span>View on GitHub</span></a>
      </div>
      <div class="gh-stats">${stats}</div>
      ${langs.length ? `<div class="gh-langs"><h4>Most used languages</h4>${languagesHTML(langs, { legend: 8 })}</div>` : ''}
    </article>`;
}

// ───────── projects ─────────

/** Merge GitHub repos + custom projects (with your overrides) into one sorted list. */
export function buildItems(repos, data) {
  const o = data?.repoOverrides || {};
  const items = [];
  for (const r of repos) {
    const ov = o[r.name] || {};
    const visible = r.fork ? ov.shown : !ov.hidden;
    const extra = (ov.tech || []).map(resolveTech).filter(Boolean);
    items.push({
      key: `repo:${r.name}`,
      type: 'repo',
      repo: r,
      visible,
      title: ov.title || r.name,
      description: ov.description || r.description,
      url: r.htmlUrl,
      demo: ov.demo || r.homepage,
      stars: r.stars,
      forks: r.forks,
      license: r.license,
      topics: r.topics,
      archived: r.archived,
      fork: r.fork,
      languages: r.languages.map((l) => ({ tech: techForLanguage(l.name), name: l.name, percent: l.percent })),
      tech: extra,
      engine: ov.engine ? resolveTech(ov.engine) : null,
      category: ov.category || '',
      status: ov.status || (r.archived ? { preset: 'archived' } : null),
      pinned: !!ov.pinned,
      sortDate: r.pushedAt,
      dateLabel: `Updated ${fmtShort(r.pushedAt)}`,
    });
  }
  for (const p of data?.customProjects || []) {
    const resolved = (p.tech || []).map((t) => ({ t: resolveTech(t), percent: t.percent }));
    const withPct = resolved.filter((x) => x.t && x.percent != null && x.percent > 0);
    items.push({
      key: `custom:${p.id}`,
      type: 'custom',
      custom: p,
      visible: true,
      title: p.title,
      description: p.description,
      url: p.links?.source || '',
      demo: p.links?.demo || '',
      image: p.image,
      languages: withPct.map((x) => ({ tech: x.t, name: x.t.name, percent: x.percent })).sort((a, b) => b.percent - a.percent),
      tech: resolved.filter((x) => x.t && !(x.percent > 0)).map((x) => x.t),
      engine: p.engine ? resolveTech(p.engine) : null,
      category: p.category || 'other',
      status: p.status,
      pinned: !!p.pinned,
      sortDate: p.date ? `${p.date}${p.date.length === 4 ? '-12' : ''}-28` : '1970-01-01',
      dateLabel: p.date ? fmtShort(`${p.date}${p.date.length === 4 ? '-06' : ''}-15`) : '',
    });
  }
  return items.sort((a, b) => b.pinned - a.pinned || (b.sortDate > a.sortDate ? 1 : b.sortDate < a.sortDate ? -1 : 0));
}

export function cardHTML(it, { editMode }) {
  const source =
    it.type === 'repo'
      ? `<span class="card-src">${ICON.github}${it.fork ? 'Fork' : 'Repository'}</span>`
      : `<span class="card-src card-src--custom">${ICON.spark}${esc(CATEGORY_LABELS[it.category] || 'Project')}</span>`;
  const engine = it.engine
    ? `<div class="card-engine">${logoHTML(it.engine, 18)}<span>Made with <b>${esc(it.engine.name)}</b></span></div>`
    : '';
  const chips = it.tech.length
    ? `<ul class="tech-chips">${it.tech.map((t) => `<li>${logoHTML(t, 16)}<span>${esc(t.name)}</span></li>`).join('')}</ul>`
    : '';
  const topics = it.topics?.length ? `<ul class="topics">${it.topics.slice(0, 5).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
  const links = [
    safeUrl(it.url) && `<a href="${esc(it.url)}" target="_blank" rel="noopener">${it.type === 'repo' ? 'Code' : 'Source'} ${ICON.ext}</a>`,
    safeUrl(it.demo) && `<a href="${esc(it.demo)}" target="_blank" rel="noopener">Live ${ICON.ext}</a>`,
  ]
    .filter(Boolean)
    .join('');
  const counts =
    it.type === 'repo'
      ? `<span title="Stars">${ICON.star}${fmtNum(it.stars)}</span><span title="Forks">${ICON.fork}${fmtNum(it.forks)}</span>${it.license ? `<span>${esc(it.license)}</span>` : ''}`
      : '';
  return `
    <article class="card glass${it.visible ? '' : ' card--hidden'}" data-key="${esc(it.key)}">
      ${it.image ? `<div class="card-cover"><img src="${esc(it.image)}" alt="" loading="lazy" /></div>` : ''}
      <header class="card-top">
        ${source}
        ${it.pinned ? `<span class="card-pin" title="Pinned">${ICON.pin}</span>` : ''}
        <span class="card-date">${esc(it.dateLabel)}</span>
        ${statusHTML(it.status)}
      </header>
      <h3 class="card-title">${esc(it.title)}</h3>
      ${it.description ? `<p class="card-desc">${esc(it.description)}</p>` : ''}
      ${engine}
      ${languagesHTML(it.languages)}
      ${chips}
      ${topics}
      <footer class="card-foot">
        <div class="card-counts">${counts}</div>
        <div class="card-links">${links}</div>
      </footer>
      ${editMode ? `<button class="card-edit" type="button" data-edit="${esc(it.key)}">Edit</button>` : ''}
      ${editMode && !it.visible ? '<span class="card-hidden-tag">Hidden from visitors</span>' : ''}
    </article>`;
}
