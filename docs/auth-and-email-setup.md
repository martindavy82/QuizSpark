# Domain, Email & Google Sign-In Setup Guide

This guide documents how **`quizspark.party`**, **Cloudflare Email Routing**, **Resend**, and **Google Sign-In** are wired together for QuizSpark Online — both as a reference for the live production setup and as a recipe if you ever set up a fresh domain or staging environment.

All QuizSpark secrets and environment variables are prefixed with `QUIZSPARK_` so they stay clearly distinguishable from other apps in Cloudflare and your local `.dev.vars`.

---

## 1. Custom Domain & `www` Redirect on Cloudflare

1. **Attach apex domain to the Worker:**
   - Cloudflare Dashboard → **Workers & Pages → `quizspark` → Settings → Domains & Routes → Add → Custom domain** → add **`quizspark.party`**.
   - Cloudflare automatically creates the Worker DNS record and provisions SSL.
2. **Redirect `www.quizspark.party` → `https://quizspark.party` (301):**
   - First add a proxied DNS record so `www` traffic hits Cloudflare's edge (**`quizspark.party` → DNS → Records → Add record**):
     - **Type:** `AAAA`
     - **Name:** `www`
     - **IPv6 address:** `100::` *(Cloudflare's standard dummy address for redirect-only hostnames)*
     - **Proxy status:** **Proxied** (orange cloud **ON**)
   - Then create a Redirect Rule (**Rules → Overview → Redirect Rules → Create rule**) redirecting `www.quizspark.party` → `https://quizspark.party` (`301`).
   - Under **SSL/TLS → Edge Certificates**, enable **Always Use HTTPS**.
3. **Update `wrangler.jsonc` & deploy:**
   - Ensure `QUIZSPARK_BETTER_AUTH_URL` is `"https://quizspark.party"` and run `npm run deploy`.

---

## 2. Google Sign-In (`QUIZSPARK_GOOGLE_CLIENT_ID` & `QUIZSPARK_GOOGLE_CLIENT_SECRET`)

The **"Continue with Google"** button appears automatically on `/login` and `/register` once both secrets are set.

### Step 1 — Create an OAuth Client in Google Cloud Console
1. Open [Google Cloud Console](https://console.cloud.google.com/) and select (or create) the `QuizSpark` project.
2. Go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Branding / Audience**):
   - User type: **External**
   - **App name:** `QuizSpark`
   - **App home page:** `https://quizspark.party`
   - **Privacy policy:** `https://quizspark.party/privacy`
   - **Terms of service:** `https://quizspark.party/terms`
   - **Authorized domains:** `quizspark.party`
   - Confirm only the default basic scopes (`email`, `profile`, `openid`) are requested (avoids heavy scope verification / CASA audits).
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - **Application type:** `Web application`
   - **Authorized JavaScript origins:**
     - `https://quizspark.party`
     - `http://localhost:5173` *(for local development)*
   - **Authorized redirect URIs:**
     - `https://quizspark.party/api/auth/callback/google`
     - `http://localhost:5173/api/auth/callback/google`
4. Copy the **Client ID** and **Client Secret**.

### Step 2 — Save the Secrets in Cloudflare & Local Dev
In `QuizSpark/` (with `. ./.cloudflare.env` loaded or after `npx wrangler login`):

```sh
npx wrangler secret put QUIZSPARK_GOOGLE_CLIENT_ID
npx wrangler secret put QUIZSPARK_GOOGLE_CLIENT_SECRET
```

For local dev, paste the same values into `QuizSpark/.dev.vars`:
```env
QUIZSPARK_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
QUIZSPARK_GOOGLE_CLIENT_SECRET=GOCSPX-...
```

### Step 3 — Brand Verification (Warning-Free Sign-In)
1. Verify **`quizspark.party`** as a **Domain** property in [Google Search Console](https://search.google.com/search-console) using the **same Google account** as Google Cloud Console (add the `TXT` `google-site-verification=...` record on `@` in Cloudflare DNS).
2. Publish the app under **Audience → Publish app** and complete **Brand Verification** under **Branding**.

---

## 3. Outbound Email via Resend (`QUIZSPARK_RESEND_API_KEY`)

QuizSpark sends email verification and password-reset links via [Resend](https://resend.com). When `QUIZSPARK_RESEND_API_KEY` is blank in local dev, links print to the terminal console instead.

1. In [Resend](https://resend.com) → **Domains → Add Domain** → add **`quizspark.party`** (EU/Ireland region) and add the DNS records it provides in Cloudflare DNS (grey cloud / DNS only; Resend places its `MX`/`SPF` on `send.quizspark.party`).
2. Once verified, go to **API Keys → Create API Key** (name: `QuizSpark`, permission: **Sending access**, domain: `quizspark.party`).
3. Upload the key to Cloudflare:
   ```sh
   npx wrangler secret put QUIZSPARK_RESEND_API_KEY
   ```
4. Ensure `wrangler.jsonc` has `"QUIZSPARK_EMAIL_FROM": "QuizSpark <noreply@quizspark.party>"` and no `QUIZSPARK_EMAIL_TEST_TO` override.

*(If testing without a verified domain, Resend's `onboarding@resend.dev` sender can only deliver to your own Resend account email — temporarily set `"QUIZSPARK_EMAIL_TEST_TO": "your-resend-email"` in `wrangler.jsonc` and redeploy.)*

---

## 4. Receiving & Replying to `support@quizspark.party`

### Receiving (Free via Cloudflare Email Routing)
1. Cloudflare Dashboard → **`quizspark.party` → Email → Email Routing → Enable**.
2. Create custom address `support@quizspark.party` forwarding to your chosen inbox, and let Cloudflare add the root `MX` and `TXT` DNS records.
   - This does **not** conflict with Resend because Resend uses the `send.quizspark.party` subdomain.

### Optional: Replying *from* `support@quizspark.party` in Gmail / Google Workspace
1. *(Google Workspace accounts only)* In [admin.google.com](https://admin.google.com) → **Apps → Google Workspace → Gmail → End User Access → Allow per-user outbound gateways**, enable external SMTP sending and click **Save**.
2. In **Gmail → Settings → See all settings → Accounts and Import → Send mail as → Add another email address**:
   - Name: `QuizSpark Support`, Email: `support@quizspark.party` (untick *Treat as an alias*)
   - SMTP server: `smtp.resend.com`, Port: `465` (SSL), Username: `resend`, Password: your Resend API key (`re_...`).
3. Confirm with the verification code forwarded to your inbox via Cloudflare Email Routing.
