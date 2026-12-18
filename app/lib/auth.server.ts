import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { captcha } from "better-auth/plugins";
import { and, eq } from "drizzle-orm";

import { getDb, schema } from "./db.server";
import { sendEmail } from "./email.server";
import { seedSampleQuizForUser } from "./quizzes.server";

export type AuthEnv = Record<string, string | undefined> & { DB: D1Database };

/**
 * Better Auth config for QuizSpark Online.
 * Open self-signup: anyone who verifies their email (or signs in with Google)
 * gets immediate access to create, play, and share quizzes.
 */
function createAuthInstance(env: AuthEnv) {
  const db = getDb(env.DB);
  const baseURL = env.QUIZSPARK_BETTER_AUTH_URL || "http://localhost:5173";
  const apiKey = env.QUIZSPARK_RESEND_API_KEY;

  const socialProviders: Record<string, unknown> = {};
  if (env.QUIZSPARK_GOOGLE_CLIENT_ID && env.QUIZSPARK_GOOGLE_CLIENT_SECRET) {
    socialProviders.google = {
      clientId: env.QUIZSPARK_GOOGLE_CLIENT_ID,
      clientSecret: env.QUIZSPARK_GOOGLE_CLIENT_SECRET,
    };
  }

  const plugins: ReturnType<typeof captcha>[] = [];
  if (env.QUIZSPARK_TURNSTILE_SECRET_KEY) {
    plugins.push(
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: env.QUIZSPARK_TURNSTILE_SECRET_KEY,
        endpoints: ["/sign-in/email", "/request-password-reset"],
      }),
    );
  }

  return betterAuth({
    baseURL,
    secret: env.QUIZSPARK_BETTER_AUTH_SECRET || "dev-only-insecure-secret-change-me",
    trustedOrigins: [baseURL],
    plugins,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      sendResetPassword: async ({ user, url }) => {
        const creds = await db
          .select({ id: schema.account.id })
          .from(schema.account)
          .where(
            and(eq(schema.account.userId, user.id), eq(schema.account.providerId, "credential")),
          )
          .limit(1);
        if (creds.length === 0) return;
        await sendEmail({
          apiKey,
          from: env.QUIZSPARK_EMAIL_FROM,
          overrideTo: env.QUIZSPARK_EMAIL_TEST_TO,
          to: user.email,
          subject: "Reset your QuizSpark password",
          text: `Reset your QuizSpark password using this link:\n\n${url}\n\nIf you didn't request this, you can safely ignore this email.`,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail({
          apiKey,
          from: env.QUIZSPARK_EMAIL_FROM,
          overrideTo: env.QUIZSPARK_EMAIL_TEST_TO,
          to: user.email,
          subject: "Confirm your email — QuizSpark",
          text: `Welcome to QuizSpark! Confirm your email address to start creating and presenting quizzes:\n\n${url}`,
        });
      },
    },
    socialProviders,
    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "user", input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (u: { id: string }) => {
            // Give every new user the classic starter "Assembly Quiz" so they can
            // try QuizSpark immediately. Never fail sign-up if seeding errors.
            try {
              await seedSampleQuizForUser(env.DB, u.id);
            } catch {
              /* non-fatal */
            }
          },
        },
      },
      session: {
        create: {
          after: async (createdSession: { userId: string }) => {
            const lastSignInAt = new Date().toISOString();
            await db
              .insert(schema.userActivity)
              .values({ userId: createdSession.userId, lastSignInAt })
              .onConflictDoUpdate({
                target: schema.userActivity.userId,
                set: { lastSignInAt },
              });
          },
        },
      },
    },
  });
}

let cached: { db: D1Database; auth: ReturnType<typeof createAuthInstance> } | null = null;

export function getAuth(env: AuthEnv) {
  if (cached && cached.db === env.DB) return cached.auth;
  const auth = createAuthInstance(env);
  cached = { db: env.DB, auth };
  return auth;
}

export function enabledSocialProviders(env: AuthEnv) {
  return { google: !!(env.QUIZSPARK_GOOGLE_CLIENT_ID && env.QUIZSPARK_GOOGLE_CLIENT_SECRET) };
}

export async function getSessionUser(env: AuthEnv, request: Request) {
  const session = await getAuth(env).api.getSession({ headers: request.headers });
  return session?.user ?? null;
}
