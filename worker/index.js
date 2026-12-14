// Cloudflare Worker: serves the built site (./dist, as static assets) and runs the same API as
// `npm run dev` / Netlify (server/app.js) on /api/*.
// Settings come from Cloudflare (Worker → Settings → Variables and Secrets); see README.md.
import { createApp, configFromEnv } from '../server/app.js';

let app; // created on the first request, when the Worker's settings are available

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      app ??= createApp(configFromEnv(env));
      return app.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
