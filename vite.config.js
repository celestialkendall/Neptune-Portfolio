import { defineConfig, loadEnv } from 'vite';

/** Runs the /api server inside the Vite dev server, so `npm run dev` is the only command. */
function portfolioApi(env) {
  return {
    name: 'portfolio-api',
    async configureServer(server) {
      const { createApp, configFromEnv } = await import('./server/app.js');
      const { getRequestListener } = await import('@hono/node-server');
      const config = configFromEnv({ ...process.env, ...env }, { dev: true });
      const listener = getRequestListener(createApp(config).fetch);
      server.middlewares.use((req, res, next) => (req.url?.startsWith('/api/') ? listener(req, res) : next()));
      if (!config.username) server.config.logger.warn('[portfolio] Set GITHUB_USERNAME in .env to show your GitHub profile.');
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [portfolioApi(loadEnv(mode, process.cwd(), ''))],
  // three.js alone is ~600 kB minified; one chunk is fine for this site.
  build: { chunkSizeWarningLimit: 1200 },
}));
