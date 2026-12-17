import { createRequestHandler } from "react-router";

import type { AuthEnv } from "../app/lib/auth.server";
import { getAppUser } from "../app/lib/guards.server";
import { getSessionByIdForUser } from "../app/lib/sessions.server";

export { QuizRoom } from "./quiz-room";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

const SESSION_WS_PATTERN = /^\/api\/sessions\/([^/]+)\/ws$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const wsMatch = SESSION_WS_PATTERN.exec(url.pathname);

    if (wsMatch && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const sessionId = decodeURIComponent(wsMatch[1]);
      const rawRole = url.searchParams.get("role");
      const role = rawRole === "stage" ? "stage" : "controller";

      const user = await getAppUser(env as unknown as AuthEnv, request);
      if (!user) {
        return new Response("Authentication required", { status: 401 });
      }

      const session = await getSessionByIdForUser(env.DB, user.id, sessionId);
      if (!session) {
        return new Response("Session not found", { status: 404 });
      }

      const headers = new Headers(request.headers);
      headers.set("x-quizspark-role", role);
      const stub = env.QUIZ_ROOM.get(env.QUIZ_ROOM.idFromName(sessionId));
      return stub.fetch(new Request(request.url, { method: request.method, headers }));
    }

    return requestHandler(request);
  },
} satisfies ExportedHandler<Env>;
