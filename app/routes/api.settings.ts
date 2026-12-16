import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.settings";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { saveUserSettings } from "../lib/quizzes.server";

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "PUT" && request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }
  const user = await getAppUser(env as unknown as AuthEnv, request);
  if (!user) return Response.json({ ok: true, persisted: false });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const settings = await saveUserSettings(env.DB, user.id, {
    ...(typeof body.soundEnabled === "boolean" ? { soundEnabled: body.soundEnabled } : {}),
    ...(typeof body.soundVolume === "number" ? { soundVolume: body.soundVolume } : {}),
    ...(typeof body.showWelcome === "boolean" ? { showWelcome: body.showWelcome } : {}),
  });

  return Response.json({ ok: true, persisted: true, settings });
}
