# QuizSpark Online

**Live site:** https://quizspark.party

QuizSpark is a team-based quiz creation, sharing, and presentation web application for schools, churches, youth groups, clubs, and events. Originally created by **Martin Davy** as a desktop app (v1.0.3), it was later rebuilt as an online Cloudflare Workers web app. The current source is maintained on the `main` branch.

**Offline guide:** https://quizspark.party/download

**Audience Party guide:** https://quizspark.party/audience-quiz

**Guides:** https://quizspark.party/guides links to instructions for AI quiz creation, Classic quizzes, remote control, Audience Party and offline use.

**Sitemap:** https://quizspark.party/sitemap.xml lists key public pages. Update `public/sitemap.xml` when those pages change; it intentionally excludes individual quizzes and private account pages.

The browser app is the full QuizSpark product; a desktop download is not required. QuizSpark is also available in the [Microsoft Store](https://apps.microsoft.com/detail/9nc08x8nvw86). Some previously cached Classic quiz pages may work offline in the same browser, but offline access is not guaranteed. AI quiz creation, Audience Party, and cloud saving or syncing require an internet connection.

> **Windows installer notice:** The Windows installers for v1.1.15 were removed after Microsoft Defender detected `Trojan:Win32/Wacatac.B!ml`. Microsoft is reviewing the submitted installer. Do not use any saved Windows installer copies while that review is pending. The detection has not been confirmed as a false positive, and the installer has not been cleared. The Microsoft Store app is a separate package.
>
> The universal macOS `.dmg` remains available on the [v1.1.15 GitHub release](https://github.com/martindavy82/QuizSpark/releases/tag/v1.1.15). It is not signed with an Apple Developer certificate, so macOS may show a security warning.

---

## What's Included (V2 Online)

- **Cloud Accounts & Open Self-Signup (Better Auth):** Sign up with email + password (with email verification and password reset) or **Continue with Google**. Google users can also add a custom backup password under **Account → Sign-in methods & password** (`/account#password`) to sign in on shared presenter PCs without logging into Google (Google sign-in keeps working too). New accounts start with an empty library; examples are available in **Shared Quizzes**.
- **Personal Cloud Quiz Library (Cloudflare D1 + Drizzle ORM):** Create, search, sort, edit, duplicate, delete (with undo), and debounced auto-save quizzes to D1.
- **AI Quiz Drafts (Cloudflare Workers AI):** Generate editable private quiz drafts of 2–20 questions from a topic. Disabled by default and controlled by an admin-only site-wide switch; shared daily limits are 50 generation attempts or 500 requested questions across all users. Cloudflare's free Workers AI allowance is account-wide; paid-plan usage beyond it may be billed, and other account workloads share the same allowance.
- **Full Desktop JSON Compatibility:** Import existing QuizSpark `.quiz.json` (v1 & v2), full library backups (`quiz-show-library`), and question-bank backups (`quiz-show-question-bank`), and export back to JSON at any time.
- **Reusable Question Bank:** Cloud-saved per-user bank with duplicate wording protection, category filtering, search, sort, inline editing, undo delete, and JSON backup/restore.
- **Shared & Public Quizzes (`/explore` & `/share/:slug`):** Share any completed quiz as **Unlisted** (anyone with link) or **Public** (listed in the community catalog). Anyone can play shared quizzes directly, and signed-in hosts can copy one into their own library to customise.
- **Reports & Personal Blocks:** Signed-in users can report a shared quiz creator or block them with a required reason. Reports and block notifications are sent to `support@quizspark.party` through Resend; blocked creators' shared quizzes are hidden for that account, and users can unblock them under Account.
- **Full Presenter Stage & Cross-Device Session Tracking:** Two-team Blue vs. Red gameplay, Standard & Mystery tile scoring, balanced score-bag math, 50/50 decisive two-tile finale, Keep Trying / One Chance modes, pause-safe timers, desktop fullscreen presentation, keyboard shortcuts (`A–D`/`1–4`, `Enter`, `U`/`Backspace` Undo, `R` Redo, `Space` Pause), sound effects, persistent **Undo & Redo** without losing running scores, mid-game *Return to edit* / *Return to game*, and D1 session resume from any device.
- **Second-Device Remote Control (`QuizRoom` Durable Object + WebSockets):** Control a live quiz presenting on a laptop/projector from your phone or iPad signed into the same account (`/sessions/:id/remote`, with a scannable **QR code** right inside the Stage's Remote dialog) — supports both Classic 2-Team quizzes and Audience Party rooms, with a responsive 1-column phone layout, 2-column iPad dashboard, and private host answer key & explanation.
- **Audience Party Mode (`/join` & `/join/:code`):** Switch any quiz to **Audience Party** on Game Setup so players join straight from their phones via QR code or a 4-character room code with **zero login**. Features optional 10–60 second question timers (or host-controlled timing with the timer off), changeable answers until voting closes, synchronized countdowns on player, presenter, and remote screens, configurable **Standard (10 pts)** vs. **Speed-Weighted (10–20 pts)** scoring with 5, 10, 15, 20, or 25-second bonus windows, silent gameplay without sound effects or sound controls, presenter pause/replay controls, configurable **Auto-generated safe names** (with 1-tap reroll) vs. **Custom names**, room lock & kick moderation, animated vote distribution bars, live leaderboards, and a final Top 3 podium.
- **Offline Support (Service Worker + PWA Manifest):** Caches static assets and warms the home, explore, and up to 20 library quiz pages while online (`public/sw.js`). The installable app includes shortcuts to join a room or browse shared quizzes where supported. Previously cached Classic quiz pages may be available offline in the same browser; live Audience Party, authentication, and cloud syncing require internet. Offline progress should not be assumed to sync unless a cloud session was established before going offline.
- **Optional Desktop App:** The Tauri desktop app loads the live website, so most interface changes appear after restarting it without installing a new version. Desktop downloads are optional; the website's **Offline guide** explains the limited offline support. Windows installers are currently withheld while Microsoft reviews the Defender alert.
- **Automated Deployment:** GitHub Actions tests, typechecks, applies D1 migrations, and deploys the live web app to Cloudflare Workers when changes are pushed to `main`.
- **Admin Portal (`/admin`):** Review last sign-in, last quiz activity, and quiz-session counts; manage admin roles with self-role and last-admin protection; send persistent in-app account warnings; unpublish or permanently delete public quizzes; and permanently delete user accounts after sending a warning. Account deletion removes the user's quizzes, sessions, saved question bank, settings, and sign-in records.

### Reporting and blocking shared quiz creators

- On a shared quiz card or preview, signed-in users can choose **Report user** or **Block user** and enter a reason. Both actions notify `support@quizspark.party` with the reason, the relevant quiz and the sender's account details; the creator is not notified.
- A personal block hides that creator's shared quizzes from the signed-in user's catalogue, preview and play pages. It does not restrict the creator for anyone else, remove quizzes already copied to the user's library, or guarantee that older pages cached offline are hidden. Users can reverse a block under **Account → Blocked users**.
- Notifications use the configured Resend sender and API key. If sending fails, the user sees an error and a block is not saved. Submissions are limited to one per account per minute. Configure `support@` forwarding and verify delivery after deployment.

---

## Stack

- **Frontend / SSR:** React 19 · React Router v8 (framework mode, SSR) · Vite 8 · Tailwind CSS v4 · Framer Motion · Lucide Icons · TypeScript
- **Cloudflare Platform:** Cloudflare Workers (`@cloudflare/vite-plugin`) · Cloudflare Workers AI · Cloudflare D1 (SQLite) · Cloudflare Durable Objects (`QuizRoom`, SQLite-backed Hibernatable WebSockets)
- **Database & Auth:** Drizzle ORM + Drizzle Kit · Better Auth · Resend (transactional email) · optional Cloudflare Turnstile

---

## Codebase Map (Where Everything Lives)

If you're coming from the v1.0.3 desktop `src/App.jsx` monolith, here's how it has been split up:

```
QuizSpark/
├── wrangler.jsonc              # Cloudflare Worker config, D1 binding, Durable Object & public vars
├── drizzle.config.ts           # Drizzle Kit SQL migration generator config
├── .dev.vars.example           # Template for local secrets (.dev.vars is gitignored)
├── database/
│   └── schema.ts               # Drizzle D1 schema — SINGLE SOURCE OF TRUTH for all tables
├── drizzle/migrations/         # Generated SQL migrations (committed; never hand-edit)
├── workers/
│   ├── app.ts                  # Cloudflare Worker entrypoint (React Router + /api/sessions/:id/ws)
│   └── quiz-room.ts            # QuizRoom Durable Object (WebSocket hub for remote & future Party Mode)
├── public/
│   ├── quizspark-logo.png      # Logo
│   ├── favicon.{ico,png}       # Browser icons
│   └── sounds/*.m4a            # Game audio effects (correct, wrong, pop, score)
├── docs/
│   └── auth-and-email-setup.md # Step-by-step domain, Cloudflare Email Routing, Resend & Google OAuth guide
└── app/
    ├── root.tsx                # HTML document, root loader (user/settings), global SettingsProvider
    ├── routes.ts               # Explicit route table (add new pages/APIs here)
    ├── app.css                 # Tailwind v4 + QuizSpark dark theme & .editbox styles
    ├── components/
    │   ├── QuizStage.tsx       # Setup -> Live Projector Stage -> Results + Stage WebSocket sync
    │   ├── QuestionBankModal.tsx # Reusable Question Bank modal (D1-backed + JSON backup/restore)
    │   ├── SettingsModal.tsx   # Global Settings & About modal (Audio, Display, Account link)
    │   ├── ShareModal.tsx      # Private / Unlisted / Public quiz sharing dialog
    │   ├── AuthShell.tsx       # Shared dark-stage wrapper for auth screens
    │   ├── Turnstile.tsx       # Optional Cloudflare Turnstile widget
    │   └── quizspark-ui.tsx    # Shared UI primitives (Shell, TopBar, Footer, Panel, Button, etc.)
    ├── lib/
    │   ├── quiz.ts             # Pure game/scoring/validation/import-export logic (unit-tested)
    │   ├── quiz.test.ts        # Vitest unit tests for quiz logic & session restoration
    │   ├── realtime.ts         # Shared WebSocket message types, validation & player answer redaction
    │   ├── realtime.test.ts    # Vitest unit tests for realtime protocol
    │   ├── sound.client.ts     # Browser-only audio player, local settings & JSON download helper
    │   ├── db.server.ts        # Drizzle client factory for Cloudflare D1
    │   ├── auth.server.ts      # Better Auth config (email/password, Google OAuth, sample quiz seeding)
    │   ├── auth.client.ts      # Browser Better Auth client
    │   ├── guards.server.ts    # Route/API auth guards (getAppUser, requireUser, requireApiUser, requireAdmin)
    │   ├── quizzes.server.ts   # D1 CRUD for quizzes, questions, sharing, cloning & user settings
    │   ├── bank.server.ts      # D1 CRUD for reusable question bank
    │   ├── sessions.server.ts  # D1 CRUD for persistent active quiz sessions & undo history
    │   ├── email.server.ts     # Resend transactional email helper (console no-op in dev when key unset)
    │   └── turnstile.server.ts # Optional Turnstile server verification
    └── routes/
        ├── home.tsx            # Welcome splash + My Quiz Library + Active Games resume/remote
        ├── explore.tsx         # Public Shared Quizzes catalog
        ├── share.$slug.tsx     # Shared/unlisted quiz overview page
        ├── share.$slug.play.tsx# Play any shared/unlisted quiz
        ├── quizzes.$id.edit.tsx# Quiz Details + Question Editor + auto-save + Question Bank
        ├── quizzes.$id.play.tsx# Play an owned quiz (with D1 session resume & Return to edit)
        ├── sessions.$id.remote.tsx # Mobile second-device remote controller UI
        ├── login.tsx / register.tsx / forgot-password.tsx / reset-password.tsx
        ├── account.tsx         # Display name + set/change password (incl. adding password to Google accounts)
        ├── admin.tsx           # Admin user role management & public quiz moderation
        ├── privacy.tsx / terms.tsx # Legal pages (required for Google OAuth verification)
        └── api.*.ts(x)         # JSON & Better Auth API endpoints
```

---

## Local Development Guide

### 1. Prerequisites
- **Node.js 22+** is required (`wrangler` 4.x fails on Node 20, including during `npm install` because `postinstall` runs `wrangler types`).
  - Check your version with `node -v`.
  - If using `nvm` (macOS/Linux/WSL): `nvm install 22 && nvm use 22`.
  - On Windows: install Node 22 LTS from [nodejs.org](https://nodejs.org/) or use `nvm-windows`.

### 2. First-Time Local Setup
```sh
cd QuizSpark
npm install
cp .dev.vars.example .dev.vars
```

Open `.dev.vars` and set at least `QUIZSPARK_BETTER_AUTH_SECRET` to any long random string (generate one with `openssl rand -base64 32` or any password generator):
```env
QUIZSPARK_BETTER_AUTH_SECRET=paste-a-random-32-byte-string-here
QUIZSPARK_BETTER_AUTH_URL=http://localhost:5173
```
*(You can leave Google, Resend, and Turnstile blank for local development — when `QUIZSPARK_RESEND_API_KEY` is blank, email verification and password-reset links print directly to your terminal so you can click them locally!)*

Now initialise your local SQLite/D1 database and start the dev server:
```sh
npm run db:migrate:local
npm run dev
```

Open **http://localhost:5173**!
- Local D1 and the `QuizRoom` Durable Object are both emulated automatically by Cloudflare's Vite plugin (Miniflare) with zero extra setup.
- **Testing remote control locally:** start a quiz in one browser window, open a second tab/window to `http://localhost:5173`, and click **Remote** on your active game — both tabs sync live over WebSockets.
- **Promoting your local dev account to admin:**
  ```sh
  npx wrangler d1 execute quizspark-db --local \
    --command "UPDATE \"user\" SET role='admin' WHERE email='you@example.com';"
  ```

### 3. Everyday Iteration Commands
```sh
npm run dev                # Start local dev server with HMR + local D1 + local Durable Objects
npm run test               # Run Vitest unit tests (app/lib/*.test.ts)
npm run typecheck          # Regenerate Wrangler & React Router types, then run strict tsc -b
npm run build              # Production client + SSR Cloudflare Worker build
npm run preview            # Preview the production build locally
```

### 4. Making Database Schema Changes
1. Edit [`database/schema.ts`](./database/schema.ts) *(never hand-edit generated SQL files in `drizzle/migrations/`)*.
2. Generate a new SQL migration:
   ```sh
   npm run db:generate
   ```
3. Apply it locally and verify:
   ```sh
   npm run db:migrate:local
   npm run typecheck
   npm run test
   ```
4. Commit both `database/schema.ts` and the newly generated files under `drizzle/migrations/`.
5. Before deploying to production, apply the migration remotely:
   ```sh
   npm run db:migrate:remote
   ```

### 5. Adding New Routes or Server Code
- **Routes are explicit:** register every new page or API route in [`app/routes.ts`](./app/routes.ts) (file-system auto-routing is not used).
- **Server-only code:** suffix server modules with `.server.ts` so Vite never bundles them into client JS; suffix browser-only modules with `.client.ts`.
- **Tests:** put pure-logic unit tests in `app/**/*.test.ts` — Vitest uses [`vitest.config.ts`](./vitest.config.ts) (plain Node env, separate from `vite.config.ts`).

---

## Deploying to Cloudflare (`quizspark.party`)

### 1. Authenticate Wrangler (One-Time Per Machine)
Either sign in interactively:
```sh
npx wrangler login
```
Or, if deploying with a Cloudflare API token, create a gitignored `.cloudflare.env` inside `QuizSpark/` containing `export CLOUDFLARE_ACCOUNT_ID=...` and `export CLOUDFLARE_API_TOKEN=...`, then load it in your shell:
```sh
set -a; . ./.cloudflare.env; set +a
```

### 2. Automatic Deployment & Desktop Builds via GitHub Actions
Every push to `main` triggers the Cloudflare deployment workflow. A separate desktop workflow can build Windows and macOS installers together. Both workflows can also be started manually with **Run workflow**:
- **`.github/workflows/deploy-cloudflare.yml`:** Runs unit tests, typecheck, remote D1 migrations, and deploys to Cloudflare Workers. Requires two GitHub repository secrets (**Settings → Secrets and variables → Actions**):
  - `CLOUDFLARE_API_TOKEN`
  - `CLOUDFLARE_ACCOUNT_ID`
- **`.github/workflows/build-windows.yml`:** Builds Windows (`.exe` / `.msi`) and universal macOS (`.dmg` for Apple Silicon and Intel) Tauri v2 installers in parallel and uploads successful builds as workflow artifacts. It creates or updates the GitHub Release only when **both** platform builds succeed. Manual runs from a branch other than `main` can optionally publish a pre-release. A macOS job can remain queued while GitHub looks for an available hosted Mac runner.
  - **Build triggers and web updates:** Pushes that change `src-tauri/**`, `package.json`, or other files under `app/**` trigger both platform builds. Changes only to `app/components/quizspark-ui.tsx`, `app/components/SettingsModal.tsx`, `app/lib/ai-quiz.ts`, `app/lib/ai-quiz.test.ts`, `app/routes/api.ai-quiz.test.ts`, `app/routes/download.tsx`, `app/routes/home.tsx`, `app/routes/audience-quiz.tsx`, `app/routes/guides.tsx`, `app/routes/guides.$guide.tsx`, `app/routes.ts`, `app/routes/privacy.tsx`, `app/components/QuizStage.tsx`, `app/components/PartyStageView.tsx`, `app/app.css`, `app/lib/quiz.ts`, `app/lib/quiz.test.ts`, `app/components/TrueFalseToggle.tsx`, `app/components/QuestionBankModal.tsx`, `app/routes/quizzes.$id.edit.tsx`, `app/routes/join.$code.tsx`, `app/routes/sessions.$id.remote.tsx`, `app/routes/share.$slug.tsx`, `app/lib/auth.server.ts`, or `app/routes/register.tsx` are currently excluded because the desktop app loads the hosted website at `https://quizspark.party`; workflow-only changes can be tested using **Run workflow**. These hosted-web exclusions are a temporary safeguard while Microsoft reviews the Windows installer.
  - **Current release caution:** A successful desktop build on `main` creates or updates a release and can upload both Windows and macOS installers. Avoid manually starting the workflow on `main` while the Defender review is pending. Restore the hosted-UI exclusions only after the Windows installer is cleared for use.
  - **Versioning:** The workflow uses the exact version in [`package.json`](./package.json) for the Tauri installers and release tag (currently `1.1.15`). It does not automatically add the GitHub Actions run number. When re-running a build for an existing version, successful installers replace the matching assets on that GitHub Release.
  - **How to change the app version:** Edit `"version"` in [`package.json`](./package.json), commit, and push to `main` — you do not need to edit `src-tauri/tauri.conf.json` or `src-tauri/Cargo.toml`.

### 3. Manual Deployment Checklist
After making and testing your changes locally:
```sh
npm run test
npm run typecheck
npm run db:migrate:remote   # only needed if you added a new Drizzle migration
npm run deploy              # runs `rm -rf build && npm run build && wrangler deploy`
```

> **Tip:** `npm run deploy` deliberately deletes `build/` first so newly added or renamed routes never ship stale chunks. When a deploy adds a brand-new route, allow ~20–30 seconds for Cloudflare's edge to finish propagating it.

### 4. Setting Up a Brand-New Cloudflare Environment From Scratch
If you ever deploy QuizSpark to a fresh Cloudflare account or staging Worker:
1. **Create a D1 database:**
   ```sh
   npx wrangler d1 create quizspark-db --location weur
   ```
   Put the returned `database_id` into [`wrangler.jsonc`](./wrangler.jsonc), and update `QUIZSPARK_BETTER_AUTH_URL` and `QUIZSPARK_EMAIL_FROM`.
2. **Upload production secrets** (all prefixed with `QUIZSPARK_` so they stay distinguishable across apps):
   ```sh
   npx wrangler secret put QUIZSPARK_BETTER_AUTH_SECRET    # required (openssl rand -base64 32)
   npx wrangler secret put QUIZSPARK_RESEND_API_KEY        # required for verification, reset and safety emails
   npx wrangler secret put QUIZSPARK_GOOGLE_CLIENT_ID      # optional: enables Google sign-in
   npx wrangler secret put QUIZSPARK_GOOGLE_CLIENT_SECRET  # optional: enables Google sign-in
   npx wrangler secret put QUIZSPARK_TURNSTILE_SECRET_KEY  # optional: enables Turnstile spam check
   ```
   *(If enabling Turnstile, also set `QUIZSPARK_TURNSTILE_SITE_KEY` in `wrangler.jsonc`.)*
3. **Apply remote migrations and deploy:**
   ```sh
   npm run db:migrate:remote
   npm run deploy
   ```
4. **Attach your custom domain, Google OAuth, Resend & `support@` forwarding:** follow [`docs/auth-and-email-setup.md`](./docs/auth-and-email-setup.md).
5. **Bootstrap the first admin** (after signing up on the live site):
   ```sh
   npx wrangler d1 execute quizspark-db --remote \
     --command "UPDATE \"user\" SET role='admin' WHERE email='you@example.com';"
   ```
   Additional admins and public-quiz moderation are then managed in the UI at `/admin`.

---

## Future Improvements

Planned features intentionally deferred past V2:

1. **Image & Media Support for Questions (Cloudflare R2):**
   - Add an R2 bucket binding (`MEDIA`) and `media` table so hosts can attach images or audio clips to questions and explanations, served via a cached `/media/*` Worker route with automatic client-side resizing.
2. **Team-Assigned Audience Battles & Classic Lifelines:**
   - Extend Audience Party with optional Blue/Red team assignment (where each team's accuracy unlocks a Mystery Box tile) or an *"Ask the Audience"* live poll overlay inside Classic 2-Team mode.
3. **Organisation / Group Workspaces & Co-Editing:**
   - Shared folders for schools, churches, or youth teams so multiple leaders can collaborate on a shared quiz library and shared question bank.
4. **Game Run History & Presenter Notes:**
   - Save completed match history (dates, team names, final scores) per quiz, plus richer presenter notes.
5. **More Question Types & Fixed Points Editor:**
   - Expose per-quiz `fixedPoints` in setup, plus True/False, picture round, or quick-fire timer rounds.

---

## Credits

Originally created and designed by **Martin Davy** (QuizSpark v1.0.3).
Contributer: Luke Baxter