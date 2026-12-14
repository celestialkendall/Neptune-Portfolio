// Cloudflare Workers Builds: settings entered under Settings → Build → "Variables and secrets"
// exist only while the site builds. This copies the ones the API needs into worker/build-env.js
// (git-ignored, deployed only inside the Worker), so they also work at runtime. Settings added
// under the Worker's own "Variables and Secrets" still take priority.
import fs from 'node:fs';

const KEYS = ['GITHUB_USERNAME', 'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'GITHUB_TOKEN', 'SESSION_SECRET', 'PUBLIC_URL', 'STORAGE'];
const found = Object.fromEntries(KEYS.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
fs.writeFileSync('worker/build-env.js', `// Generated during the build. Do not commit.\nexport default ${JSON.stringify(found)};\n`);
console.log(`build-env: ${Object.keys(found).length ? Object.keys(found).join(', ') : 'none (fine outside Cloudflare builds)'}`);
