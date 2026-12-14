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

/**
 * Production: tell the browser about the 3D models in <head>, so it starts downloading them
 * the moment the HTML arrives instead of after the JavaScript has loaded and run.
 */
function preloadModels() {
  return {
    name: 'preload-models',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        return Object.values(ctx.bundle)
          .filter((f) => f.type === 'asset' && f.fileName.endsWith('.glb'))
          .sort((a, b) => (a.fileName.includes('iphone') ? -1 : 1)) // the small one first
          .map((f) => ({
            tag: 'link',
            attrs: { rel: 'preload', href: `/${f.fileName}`, as: 'fetch', type: 'model/gltf-binary', crossorigin: '' },
            injectTo: 'head-prepend',
          }));
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [portfolioApi(loadEnv(mode, process.cwd(), '')), preloadModels()],
  // three.js alone is ~600 kB minified; one chunk is fine for this site.
  build: { chunkSizeWarningLimit: 1200 },
}));
