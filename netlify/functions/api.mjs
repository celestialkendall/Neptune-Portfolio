// Netlify Function: runs the same API as `npm run dev` / `npm start` (server/app.js) on /api/*.
// Configure it with environment variables in Netlify (Site configuration → Environment variables);
// see README.md → "Deploy to Netlify".
import { createApp, configFromEnv } from '../../server/app.js';

const app = createApp(configFromEnv(process.env));

export default (request) => app.fetch(request);

export const config = { path: '/api/*' };
