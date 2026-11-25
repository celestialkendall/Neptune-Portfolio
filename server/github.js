// Reads a GitHub account's public profile + repositories (with language breakdowns).
// Results are cached in memory, and every request is conditional (ETag), so unchanged data
// comes back as 304 Not Modified, which doesn't count against GitHub's rate limit.

const API = 'https://api.github.com';

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

export function createGitHub({ username, token, ttlMs }) {
  const etags = new Map(); // url -> { etag, data }
  let cache = null; // { at, value }
  let inflight = null;

  async function gh(path) {
    const url = API + path;
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'portfolio-site',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const prev = etags.get(url);
    if (prev?.etag) headers['If-None-Match'] = prev.etag;
    const res = await fetch(url, { headers });
    if (res.status === 304 && prev) return prev.data;
    if (!res.ok) {
      const err = new Error(`GitHub responded ${res.status} for ${path}`);
      err.status = res.status;
      err.rateLimited = (res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0';
      err.resetAt = Number(res.headers.get('x-ratelimit-reset')) * 1000 || null;
      throw err;
    }
    const data = await res.json();
    const etag = res.headers.get('etag');
    if (etag) etags.set(url, { etag, data });
    return data;
  }

  async function load() {
    const u = encodeURIComponent(username);
    const [user, repos] = await Promise.all([gh(`/users/${u}`), gh(`/users/${u}/repos?per_page=100&type=owner&sort=pushed`)]);
    // language byte counts per repo (GitHub's own breakdown, the same one shown on the repo page)
    const languages = await mapLimit(repos, 6, (r) =>
      gh(`/repos/${encodeURIComponent(r.owner.login)}/${encodeURIComponent(r.name)}/languages`).catch(() => ({})),
    );

    const shapedRepos = repos.map((r, i) => {
      const bytes = languages[i] || {};
      const total = Object.values(bytes).reduce((a, b) => a + b, 0);
      let langs = Object.entries(bytes)
        .sort((a, b) => b[1] - a[1])
        .map(([name, b]) => ({ name, bytes: b, percent: total ? Math.round((b / total) * 1000) / 10 : 0 }));
      if (!langs.length && r.language) langs = [{ name: r.language, bytes: 0, percent: 100 }];
      return {
        name: r.name,
        fullName: r.full_name,
        description: r.description || '',
        htmlUrl: r.html_url,
        homepage: r.homepage || '',
        stars: r.stargazers_count,
        forks: r.forks_count,
        watchers: r.watchers_count,
        openIssues: r.open_issues_count,
        topics: r.topics || [],
        license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : '',
        fork: r.fork,
        archived: r.archived,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        pushedAt: r.pushed_at,
        languages: langs,
      };
    });

    // account-wide language mix (by bytes, across your own non-fork repos)
    const totals = new Map();
    for (const r of shapedRepos) {
      if (r.fork) continue;
      for (const l of r.languages) totals.set(l.name, (totals.get(l.name) || 0) + l.bytes);
    }
    const grand = [...totals.values()].reduce((a, b) => a + b, 0);
    const topLanguages = [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, b]) => ({ name, bytes: b, percent: grand ? Math.round((b / grand) * 1000) / 10 : 0 }));

    const own = shapedRepos.filter((r) => !r.fork);
    return {
      profile: {
        login: user.login,
        name: user.name || user.login,
        avatarUrl: user.avatar_url,
        htmlUrl: user.html_url,
        bio: user.bio || '',
        company: user.company || '',
        location: user.location || '',
        blog: user.blog || '',
        twitter: user.twitter_username || '',
        email: user.email || '',
        hireable: !!user.hireable,
        createdAt: user.created_at,
        publicRepos: user.public_repos,
        publicGists: user.public_gists,
        followers: user.followers,
        following: user.following,
        totalStars: own.reduce((a, r) => a + r.stars, 0),
        totalForks: own.reduce((a, r) => a + r.forks, 0),
        topLanguages,
      },
      repos: shapedRepos,
      fetchedAt: new Date().toISOString(),
    };
  }

  return {
    async get({ force = false } = {}) {
      if (cache && !force && Date.now() - cache.at < ttlMs) return cache.value;
      if (inflight) return inflight;
      inflight = load()
        .then((value) => {
          cache = { at: Date.now(), value };
          return value;
        })
        .catch((err) => {
          if (cache) return { ...cache.value, stale: true }; // serve the last good copy
          throw err;
        })
        .finally(() => {
          inflight = null;
        });
      return inflight;
    },
  };
}
