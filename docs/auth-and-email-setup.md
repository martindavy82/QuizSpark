# Google Sign-In & Resend Email Setup Guide

This guide walks through obtaining and configuring the `QUIZSPARK_GOOGLE_*` OAuth credentials and `QUIZSPARK_RESEND_API_KEY` for **QuizSpark Online** (`https://quizspark.lukebax.workers.dev`).

All QuizSpark secrets and environment variables are prefixed with `QUIZSPARK_` so they stay clearly distinguishable from other apps in Cloudflare and your local `.dev.vars`.

---

## 1. Google Sign-In (`QUIZSPARK_GOOGLE_CLIENT_ID` & `QUIZSPARK_GOOGLE_CLIENT_SECRET`)

The **"Continue with Google"** button appears automatically on `/login` and `/register` once both secrets are set.

### Step 1 — Create an OAuth Client in Google Cloud Console
1. Open [Google Cloud Console](https://console.cloud.google.com/) and select (or create) a project (e.g. `QuizSpark`).
2. Go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Overview / Branding / Audience** in the newer console):
   - Choose **External** user type.
   - Set **App name** to `QuizSpark`, plus your **User support email** and **Developer contact email**.
   - Confirm only the default basic scopes (`email`, `profile`, `openid`) are used — no sensitive/restricted scopes are needed.
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - **Application type:** `Web application`
   - **Name:** `QuizSpark Web`
   - **Authorized JavaScript origins:**
     - `https://quizspark.lukebax.workers.dev`
     - `http://localhost:5173` *(for local development)*
     - *(Add your custom domain here too if you attach one later, e.g. `https://quizspark.example.com`)*
   - **Authorized redirect URIs:**
     - `https://quizspark.lukebax.workers.dev/api/auth/callback/google`
     - `http://localhost:5173/api/auth/callback/google`
     - *(Add `https://<your-custom-domain>/api/auth/callback/google` if you attach a custom domain later)*
4. Click **Create** and copy the generated **Client ID** and **Client Secret**.

### Step 2 — Save the Secrets in Cloudflare & Local Dev
In `QuizSpark/` (with `. ./.cloudflare.env` loaded):

```sh
npx wrangler secret put QUIZSPARK_GOOGLE_CLIENT_ID
npx wrangler secret put QUIZSPARK_GOOGLE_CLIENT_SECRET
```

For local dev, paste the same values into `QuizSpark/.dev.vars`:
```env
QUIZSPARK_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
QUIZSPARK_GOOGLE_CLIENT_SECRET=GOCSPX-...
```

### Step 3 — Publishing Mode (Testing vs. Production)
A brand-new Google OAuth app starts in **Testing** mode:
- **Level 1 — Testing (immediate):** Only Google accounts explicitly added under **Audience → Test users** (up to 100) can sign in.
- **Level 2 — Published, unverified (works on `*.workers.dev`):** Click **Publish app** under **OAuth consent screen / Audience**. Any Google user can sign in right away (they see a one-time *"Google hasn't verified this app"* → *Advanced → Continue* screen).
- **Level 3 — Published + brand-verified (no warning):** Requires attaching a **custom domain** you own (Google cannot verify `*.workers.dev` via Search Console), verifying it in [Google Search Console](https://search.google.com/search-console), updating `QUIZSPARK_BETTER_AUTH_URL` in `wrangler.jsonc`, adding the custom domain callback URI in Google Cloud Console, and submitting for brand verification.

---

## 2. Transactional Email via Resend (`QUIZSPARK_RESEND_API_KEY`)

QuizSpark sends email verification links (for email/password sign-up) and password-reset links through [Resend](https://resend.com). When `QUIZSPARK_RESEND_API_KEY` is unset in local dev, links print to the terminal console instead.

### Step 1 — Get a Resend API Key
1. Sign in (or create an account) at [resend.com](https://resend.com).
2. Go to **API Keys → Create API Key**:
   - Name: `QuizSpark`
   - Permission: **Sending access** (or **Full access**)
   - Domain: restrict to your verified domain once added (or **All domains** during testing)
3. Copy the key (`re_...`) — it is only shown once.

### Step 2 — Set the Secret in Cloudflare & Local Dev
In `QuizSpark/` (with `. ./.cloudflare.env` loaded):

```sh
npx wrangler secret put QUIZSPARK_RESEND_API_KEY
```

For local dev, add it to `QuizSpark/.dev.vars`:
```env
QUIZSPARK_RESEND_API_KEY=re_...
```

### Step 3 — Sender Domain & Test Redirect Behavior
- **Before verifying a domain in Resend:**
  - Resend's default sender (`onboarding@resend.dev`) can **only deliver to your own Resend account email address** (sending anywhere else returns HTTP `403`).
  - While testing without a verified domain, uncomment `QUIZSPARK_EMAIL_TEST_TO` in `wrangler.jsonc` and set it to your Resend account email, then redeploy (`npm run deploy`). Every outbound email is redirected there with `[test -> original@email]` in the subject.
- **For real users (verified domain):**
  1. In Resend → **Domains → Add Domain**, add your domain (e.g. `yourdomain.com`) and add the SPF/DKIM DNS records in Cloudflare DNS until Resend marks it **Verified**.
  2. In `wrangler.jsonc`, set `"QUIZSPARK_EMAIL_FROM": "QuizSpark <noreply@yourdomain.com>"` and ensure `QUIZSPARK_EMAIL_TEST_TO` is removed/commented out.
  3. Run `npm run deploy` (note: `npm run deploy` cleans `build/` automatically).
