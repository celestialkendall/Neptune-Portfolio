// Production server: serves the built site from ./dist plus the /api routes.
//   npm run build && npm start
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp, configFromEnv } from './app.js';

try {
  process.loadEnvFile('.env');
} catch {}

const config = configFromEnv(process.env);
const app = createApp(config);
app.use('/*', serveStatic({ root: './dist' }));
app.get('*', serveStatic({ path: './dist/index.html' }));

const port = Number(process.env.PORT) || 3000;
serve({ fetch: app.fetch, port }, () => {
  console.log(`Portfolio running on http://localhost:${port}`);
  if (!config.username) console.warn('[portfolio] GITHUB_USERNAME is not set; the Work section will use content.js only.');
});
