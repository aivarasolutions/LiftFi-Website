---
name: Vercel production hosting for www.liftfi.io
description: Production domain www.liftfi.io deploys static files from GitHub origin/main to Vercel, so routing and redirects must live in vercel.json as well as server.js.
---
- Production (`https://www.liftfi.io`) is hosted on Vercel and deploys automatically from GitHub `origin/main`, while Replit runs Express (`server.js`) for preview/local serving.
- **Why:** Express `express.static(..., { extensions: ["html"] })` and custom `app.get` redirects only apply on the Replit Express server. Without `vercel.json` (`"cleanUrls": true`, `"trailingSlash": false`, and `redirects`), extensionless routes like `/business-services` return Vercel `404 NOT_FOUND` in production even when they work in Replit preview.
- **How to apply:** Whenever adding clean URL routes or redirects, configure them in both `vercel.json` and `server.js`, keep `vercel.json` in `server.js`'s `BLOCKED_PATHS`, and verify live responses on `https://www.liftfi.io` after pushing to `origin/main`.
- **Lockfile pitfall for Vercel Functions:** `npm install` inside Replit writes `http://package-firewall.replit.local/npm/...` into `package-lock.json`. That internal hostname is unreachable from Vercel build servers and makes Vercel's `npm install` hang and crash when building `api/*.js` functions. After any package install in Replit, rewrite `http://package-firewall.replit.local/npm/` to `https://registry.npmjs.org/` in `package-lock.json` before pushing to `origin/main`.
- **Financial model figures:** production has no database or admin API; `/api/financial-model` is rewritten to the committed `financial-model-data.json`. Admin-panel edits on Replit do not reach www.liftfi.io, so update that file (and the presentation PDF) when figures change.
