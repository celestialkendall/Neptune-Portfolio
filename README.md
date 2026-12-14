# Space Portfolio

A black-and-white space portfolio: a MacBook and iPhone float in, the scroll opens the
MacBook and wakes the iPhone (Liquid Glass UI on both), and the portfolio opens out of the
screen with a macOS genie / iOS app-launch animation. The Work section shows your GitHub
profile and repositories live, plus custom projects you add yourself.

## Run it

```bash
npm install
npm run dev              # http://localhost:5173 — the API runs inside the dev server
```

Production: deploy to Netlify (below), or run `npm run build && npm start` on any Node host
(serves `dist/` + the API on `PORT`, default 3000).

## Connect your GitHub

This is a single-owner site. Open the portfolio and click **Connect GitHub** in the window's
top bar:

1. The first time, a setup dialog walks you through creating a GitHub OAuth app (one click
   opens GitHub with the form pre-filled) and pasting its Client ID + secret. They're saved to
   `.env` for you.
2. You sign in with GitHub. The first account to connect becomes the site's owner; your public
   profile, stats and repositories (with language percentages) then appear in the Work
   section for everyone who visits.
3. Later, the small GitHub icon in the top bar signs you back in. Your avatar menu has
   **Edit mode**, **Refresh GitHub data**, **Sign out** and **Disconnect GitHub**.

To lock the site to one account, set `GITHUB_USERNAME` in `.env`. A `GITHUB_TOKEN` (no scopes
needed) raises GitHub's limit from 60 to 5,000 requests per hour.

### Going live
See **Deploy to Netlify** below.

## Editing

Signed in, turn on **Edit mode** to:
- add custom projects (games, apps…) with an engine (Unity, Unreal, Godot, GameMaker…),
  the languages/tools you used (with optional percentages) and links
- edit any repo: status, category, engine, extra tools, title/description, pin or hide it
- use the preset statuses or make your own with a 1–4 colour gradient

Edits (and who owns the site) are saved to `data/portfolio-data.json` (`STORAGE=file`) or to a
Gist in your GitHub account (`STORAGE=gist`, for hosts without a persistent disk; also set
`GITHUB_USERNAME`).

## Personalising

- Text (name, role, about, experience, skills): `src/content.js`
- Logos: `src/work/tech-data.js` lists every language/engine/tool; run `npm run logos`
  after adding one to copy its official SVG into `public/logos`.
- 3D models: the originals live in `models-src/`. After replacing one, run `npm run models`: it
  writes the losslessly compressed copies the site loads to `src/assets/models/` (lossless WebP
  textures + lossless geometry, checked pixel-for-pixel and triangle-for-triangle).

## Deploy to Netlify (free, with a custom domain)

`netlify.toml` builds the site and runs the API as a Netlify Function
(`netlify/functions/api.mjs`, same code as `server/app.js`). Netlify has no permanent disk, so
edits are saved to a GitHub Gist in your account.

1. Put the project in a GitHub repository (`.env` and `node_modules` are git-ignored).
2. Netlify → **Add new project → Import an existing project → GitHub** → pick the repo.
   Build settings are read from `netlify.toml`.
3. Create a GitHub OAuth app for the live site: https://github.com/settings/applications/new
   - Homepage URL: `https://yourdomain.com`
   - Authorization callback URL: `https://yourdomain.com/api/auth/callback`
4. Netlify → **Site configuration → Environment variables**:

   | Variable | Value |
   |---|---|
   | `GITHUB_USERNAME` | your GitHub username (locks the site to you) |
   | `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | from the OAuth app |
   | `SESSION_SECRET` | a long random string |
   | `PUBLIC_URL` | `https://yourdomain.com` |
   | `STORAGE` | `gist` |
   | `GITHUB_TOKEN` | recommended: a classic token with the **gist** scope |

5. **Deploys → Trigger deploy**, then **Domain management → Add a domain** and follow the DNS
   steps. HTTPS is issued automatically.
6. Open your domain, click the GitHub icon in the portfolio's top bar and sign in.
