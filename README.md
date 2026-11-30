# LifePilot

One calmer place for tasks, bills, documents, reminders, automations and your
calendar. Plain HTML/CSS/JavaScript in front, a single Cloudflare Worker in
back, Cloudflare D1 for records and R2 for uploaded files.

Live example: https://lifepilot-9dp4k1.freebuff.site

---

## 1. Run it on your own computer

Requirements: **Node.js 18 or newer** (which includes `npm`). Nothing else.

Open a terminal in this folder and run:

```bash
npm install
npm run dev
```

Wait until it prints something like `Ready on http://localhost:8787`, then open
that address in your browser. Press `Ctrl+C` in the terminal to stop it.

**No npm? No problem.** This one command downloads nothing permanently:

```bash
npx --yes wrangler@3 dev --port 8787
```

### What happens on first run

- Wrangler creates the local database and file bucket automatically in a
  `.wrangler/` folder. No SQL to run, no migrations.
- The app starts empty. Click **Create an account**, or use the demo entry on
  the sign-in page: `/auth?demo=1`, then **Reset sample data**.
- Data you create stays on your machine until you delete `.wrangler/`.

### Two local gotchas

- Open **http://localhost:8787** or **http://127.0.0.1:8787**. If you reach the
  app through a different hostname, the server's same-origin guard answers
  `Cross-site request blocked.` — that is the security check doing its job.
- Email reminders need a Resend key. Copy `.dev.vars.example` to `.dev.vars` and
  fill in `RESEND_API_KEY`. Without it, in-app reminders still work.

---

## 2. Put it on GitHub

Either way works:

**From a terminal (recommended)**

```bash
git init
git add .
git commit -m "LifePilot"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/lifepilot.git
git push -u origin main
```

**From the GitHub website**

1. Create a new empty repository (no README, no .gitignore).
2. Click **Add file → Upload files**.
3. Drag in **the contents of this folder** — `public/`, `worker.js`,
   `package.json`, `wrangler.toml`, `.gitignore`, `README.md`.
   Upload the *contents*, not the outer folder, so `package.json` sits at the
   top of the repository. Drag the `public` and `css`/`js` subfolders whole;
   GitHub keeps the structure.
4. Commit.

`.gitignore` already keeps `node_modules/`, `.wrangler/` and `.dev.vars` out of
the repo, so no keys or junk get published.

---

## 3. Put it on the internet (Cloudflare, free tier)

The site is a Cloudflare Worker, so Cloudflare is the natural host. One-time
setup:

```bash
npx wrangler login                                  # opens a browser to authorise
npx wrangler d1 create lifepilot-db                 # prints a database_id
npx wrangler r2 bucket create lifepilot-files
```

Copy the `database_id` it printed into `wrangler.toml`, replacing
`00000000-0000-0000-0000-000000000000`, then:

```bash
npx wrangler deploy
```

It prints your live address (`https://lifepilot.<your-subdomain>.workers.dev`).
Update `SITE_URL` in `wrangler.toml` to that address and deploy once more so
email links point to the right place.

For email reminders, add the key as a secret instead of a file:

```bash
npx wrangler secret put RESEND_API_KEY
```

**Automatic deploys from GitHub (optional):** in the Cloudflare dashboard go to
*Workers & Pages → your Worker → Settings → Builds → Connect*, pick the
repository, and set the deploy command to `npx wrangler deploy`. Every push to
`main` then republishes the site.

### Other hosts

Any host that runs a Cloudflare Worker with a static assets directory works;
`wrangler.toml` already describes both. The two bindings the server expects are
`DB` (D1) and `FILES` (R2). A plain static host (GitHub Pages, Netlify) is **not
enough** — the pages would load but there would be no accounts, no database and
no uploads.

---

## What's in the box

```
public/                 the whole front end — no build step
  index.html            landing page
  auth.html             sign in / sign up / demo entry
  app.html              app shell; every screen renders from here
  css/app.css           layout and base styles
  css/theme.css         visual design + motion layer
  js/app.js             router, views, state, motion
  js/modules.js         tasks board, smart calendar
  js/charts.js          ring / bar / line charts as inline SVG
  js/store.js           data layer talking to the server
  js/ai.js              natural-language capture ("pay electricity bill on 12 Dec")
  js/icons.js           inline icons
  js/auth.js            sign-in screen
worker.js               the server: accounts, sessions, D1, R2, email queue
wrangler.toml           hosting config (entry point, assets, DB, bucket)
package.json            npm scripts: dev / deploy
.dev.vars.example       copy to .dev.vars for local email keys
```

### How data is stored

`worker.js` creates its own tables on the first request — `users`, `sessions`,
`records`, `files`, `email_jobs`, `email_status`. Tasks, bills, documents,
reminders, events, logs, approvals and automations are JSON rows in `records`,
each scoped to the signed-in user. Passwords are PBKDF2-SHA256 hashes, sessions
are HTTP-only cookies.

### Behaviour worth knowing

- Nothing is created, changed or moved without your confirmation; automations
  wait for an approval step.
- "Mark paid" on a bill only records that you paid it. LifePilot never moves
  money.
- Every number in Reports is computed from your own records; empty accounts show
  empty states rather than invented data.
- All motion is disabled automatically when your system asks for reduced motion.
