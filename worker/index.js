// Cloudflare Worker: serves the built site (./dist, as static assets) and runs the same API as
// `npm run dev` / Netlify (server/app.js) on /api/*.
// Settings come from Cloudflare (Worker → Settings → Variables and Secrets); see README.md.
import { createApp, configFromEnv } from '../server/app.js';

let app; // created on the first request, when the Worker's settings are available

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Setup check: which settings this Worker receives (names only, never values).
    if (url.pathname === '/api/_settings') {
      const names = ['GITHUB_USERNAME', 'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'GITHUB_TOKEN', 'SESSION_SECRET', 'PUBLIC_URL', 'STORAGE'];
      return Response.json(Object.fromEntries(names.map((n) => [n, typeof env[n] === 'string' && env[n].length > 0])));
    }
    if (url.pathname.startsWith('/api/')) {
      app ??= createApp(configFromEnv(env));
      return app.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
