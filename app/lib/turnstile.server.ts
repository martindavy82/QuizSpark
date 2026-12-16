/**
 * Cloudflare Turnstile server-side verification.
 * Gracefully no-ops when TURNSTILE_SECRET_KEY is blank so local dev and
 * deployments without Turnstile keep working seamlessly.
 */
type TurnstileEnv = Record<string, string | undefined>;

const SITE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function turnstileConfig(env: TurnstileEnv) {
  return {
    siteKey: env.QUIZSPARK_TURNSTILE_SITE_KEY || "",
    secretKey: env.QUIZSPARK_TURNSTILE_SECRET_KEY || "",
  };
}

export async function verifyTurnstile(
  env: TurnstileEnv,
  token: string,
  request?: Request,
): Promise<boolean> {
  const { secretKey } = turnstileConfig(env);
  if (!secretKey) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams();
    body.set("secret", secretKey);
    body.set("response", token);
    const ip = request?.headers.get("CF-Connecting-IP");
    if (ip) body.set("remoteip", ip);
    const res = await fetch(SITE_VERIFY_URL, { method: "POST", body });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
