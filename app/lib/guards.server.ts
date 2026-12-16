import { redirect } from "react-router";
import { getSessionUser, type AuthEnv } from "./auth.server";

export type AppUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  role: string;
  emailVerified: boolean;
};

export async function getAppUser(env: AuthEnv, request: Request): Promise<AppUser | null> {
  const user = await getSessionUser(env, request);
  return user ? (user as unknown as AppUser) : null;
}

/** Requires a signed-in user (open self-signup: verified email or Google). */
export async function requireUser(env: AuthEnv, request: Request): Promise<AppUser> {
  const user = await getAppUser(env, request);
  if (!user) {
    const url = new URL(request.url);
    const next = `${url.pathname}${url.search}`;
    throw redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  return user;
}

/** Requires a signed-in user for JSON API endpoints (returns 401 instead of redirect). */
export async function requireApiUser(env: AuthEnv, request: Request): Promise<AppUser> {
  const user = await getAppUser(env, request);
  if (!user) {
    throw Response.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  return user;
}

/** Requires an admin user. */
export async function requireAdmin(env: AuthEnv, request: Request): Promise<AppUser> {
  const user = await requireUser(env, request);
  if (user.role !== "admin") throw redirect("/");
  return user;
}
