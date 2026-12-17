# QuizSpark Online

QuizSpark is a team-based quiz creation, sharing, and presentation web application for schools, churches, youth groups, clubs, and events — originally created by **Martin Davy** and now rebuilt as an online Cloudflare Workers web app.

## What's Included (V1)

- **Cloud Accounts & Open Self-Signup (Better Auth):** Sign up with email + password (with email verification and password reset) or **Continue with Google**. Google users can also add a custom password under **Account → Sign-in methods & password** so they can sign in on presenter computers without logging into Google (while keeping Google sign-in active). Every new account starts with the sample **Assembly Quiz** ready to play.
- **Personal Quiz Library (Cloudflare D1 + Drizzle ORM):** Create, search, sort, edit, duplicate, delete (with undo), and auto-save quizzes to the cloud.
- **Full Desktop JSON Compatibility:** Import existing QuizSpark `.quiz.json` (v1 & v2), full library backups (`quiz-show-library`), and question-bank backups (`quiz-show-question-bank`), and export back to JSON at any time.
- **Reusable Question Bank:** Cloud-saved per-user bank with duplicate wording protection, category filtering, search, sort, inline editing, undo delete, and JSON backup/restore.
- **Shared & Public Quizzes (`/explore` and `/share/:slug`):** Share any completed quiz via an **Unlisted link** or publish it to the **Public Shared Quizzes** catalog. Anyone can play shared quizzes directly, and signed-in hosts can clone an editable copy into their own library.
- **Full Presenter Stage & Cloud Session Tracking:** Two-team Blue vs. Red gameplay, Standard & Mystery tile scoring, balanced score-bag math, 50/50 decisive two-tile finale, Keep Trying / One Chance modes, persistent D1 session tracking (go back with *Prev Q* or *Undo* without losing running scores, and resume an active game from any device), pause-safe timers, keyboard shortcuts (`A–D`/`1–4`, `Enter`, `U`/`Backspace`, `Space`), sound effects, and mid-game *Return to edit* / *Return to game*.
- **Second-Device Remote Control (`QuizRoom` Durable Object + WebSockets):** Control a live presentation running on a computer/projector from your phone or tablet signed into the same account (`/sessions/:id/remote`) — select/check answers, pick mystery tiles, advance questions, undo, pause, and view the host answer key privately in real time. Built on a role-tagged Hibernatable WebSocket Durable Object (`stage` / `controller` / future `player`) ready for Party Mode rooms.
- **Admin Portal (`/admin`):** Manage user roles (with self-demote and last-admin protection) and moderate publicly shared quizzes.

## Stack

React 19 · React Router v8 (framework mode, SSR) · Cloudflare Workers · Cloudflare D1 + Drizzle ORM · Better Auth · Tailwind CSS v4 · Framer Motion · Resend · Cloudflare Turnstile.

## Requirements

- **Node.js 22+** (`wrangler` 4.118+ requires Node 22+, including during `postinstall` which runs `wrangler types`).

## Local Development Setup

```sh
npm install
cp .dev.vars.example .dev.vars   # set QUIZSPARK_BETTER_AUTH_SECRET (e.g. openssl rand -base64 32)
npm run db:migrate:local         # applies drizzle/migrations to local D1
npm run dev                      # http://localhost:5173
```

When `QUIZSPARK_RESEND_API_KEY` is unset in `.dev.vars`, email verification and password-reset links are printed directly to the dev terminal so you can test the full auth flow locally.

## Common Commands

```sh
npm run dev                # start local dev server
npm run test               # run Vitest unit tests (app/lib/quiz.test.ts)
npm run typecheck          # wrangler types && react-router typegen && tsc -b
npm run build              # production SSR + client bundle
npm run deploy             # clean build + wrangler deploy

npm run db:generate        # generate a new SQL migration from database/schema.ts
npm run db:migrate:local   # apply migrations to local D1
npm run db:migrate:remote  # apply migrations to remote Cloudflare D1
```

## Deploying to Cloudflare

1. **Create the D1 database** (one-time):
   ```sh
   npx wrangler d1 create quizspark-db --location weur
   ```
   Copy the returned `database_id` into `wrangler.jsonc` and set `QUIZSPARK_BETTER_AUTH_URL` to your deployed URL (e.g. `https://quizspark.<your-subdomain>.workers.dev` or your custom domain).

2. **Configure secrets** in Cloudflare (all prefixed with `QUIZSPARK_` to keep them distinguishable across apps):
   ```sh
   npx wrangler secret put QUIZSPARK_BETTER_AUTH_SECRET    # required (openssl rand -base64 32)
   npx wrangler secret put QUIZSPARK_RESEND_API_KEY        # optional: enables verification/reset emails
   npx wrangler secret put QUIZSPARK_GOOGLE_CLIENT_ID      # optional: enables Google sign-in
   npx wrangler secret put QUIZSPARK_GOOGLE_CLIENT_SECRET  # optional: enables Google sign-in
   npx wrangler secret put QUIZSPARK_TURNSTILE_SECRET_KEY  # optional: enables Turnstile spam check
   ```
   *(If using Turnstile, also put your public `QUIZSPARK_TURNSTILE_SITE_KEY` in `wrangler.jsonc`.)*

   For Google OAuth, add `<QUIZSPARK_BETTER_AUTH_URL>/api/auth/callback/google` as an Authorized Redirect URI in Google Cloud Console. See [`docs/auth-and-email-setup.md`](./docs/auth-and-email-setup.md) for the full step-by-step Google OAuth and Resend setup guide.

3. **Apply remote migrations and deploy:**
   ```sh
   npm run db:migrate:remote
   npm run deploy
   ```

4. **Bootstrap the first admin** (after registering your account):
   ```sh
   npx wrangler d1 execute quizspark-db --remote \
     --command "UPDATE \"user\" SET role='admin' WHERE email='you@example.com';"
   ```
   Subsequent admins and public-quiz moderation are managed at `/admin`.

## Future Improvements

Planned features intentionally deferred past V1:

1. **Image & Media Support for Questions (Cloudflare R2):**
   - Add an R2 bucket binding (`MEDIA`) and `media` table (mirroring the Holy Trinity media library pattern) so hosts can attach images or audio clips to questions and explanations, served via a cached `/media/*` Worker route with automatic client-side resizing.
2. **Live Audience & Team Party Mode (Expanding `QuizRoom` Durable Objects):**
   - Extend the existing `QuizRoom` Durable Object (already role-tagged with `"player"` + answer redaction) with short join room codes & QR codes so unauthenticated players/teams can join a live party room from their phones to buzz in or vote on multiple-choice answers.
3. **Organisation / Group Workspaces & Co-Editing:**
   - Shared folders for schools, churches, or youth teams so multiple leaders can collaborate on a shared quiz library and shared question bank.
4. **Game Run History & Presenter Notes:**
   - Optionally save past match scores and team names per quiz, plus a dual-screen presenter view showing upcoming questions and explanations privately.
5. **More Question Types & Fixed Points Editor:**
   - Expose per-quiz `fixedPoints` in setup, plus True/False, picture round, or quick-fire timer rounds.

## Credits

Originally created and designed by **Martin Davy** (QuizSpark v1.0.3).
