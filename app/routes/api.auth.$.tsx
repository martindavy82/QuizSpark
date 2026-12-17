import { env } from "cloudflare:workers";
import { getAuth, type AuthEnv } from "../lib/auth.server";
import type { Route } from "./+types/api.auth.$";

export async function loader({ request }: Route.LoaderArgs) {
  return getAuth(env as unknown as AuthEnv).handler(request);
}

export async function action({ request }: Route.ActionArgs) {
  return getAuth(env as unknown as AuthEnv).handler(request);
}
