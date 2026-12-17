import { createRequestHandler } from "react-router";

import type { AuthEnv } from "../app/lib/auth.server";
import { getAppUser } from "../app/lib/guards.server";
import {
  getActivePartySessionByJoinCode,
  getSessionByIdForUser,
} from "../app/lib/sessions.server";

export { QuizRoom } from "./quiz-room";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

const SESSION_WS_PATTERN = /^\/api\/sessions\/([^/]+)\/ws$/;
const ROOM_WS_PATTERN = /^\/api\/rooms\/([^/]+)\/ws$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isWsUpgrade = request.headers.get("Upgrade")?.toLowerCase() === "websocket";

    const wsMatch = SESSION_WS_PATTERN.exec(url.pathname);
    if (wsMatch && isWsUpgrade) {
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

    const roomWsMatch = ROOM_WS_PATTERN.exec(url.pathname);
    if (roomWsMatch && isWsUpgrade) {
      const code = decodeURIComponent(roomWsMatch[1]);
      const room = await getActivePartySessionByJoinCode(env.DB, code);
      if (!room) {
        return new Response("Active quiz room not found", { status: 404 });
      }

      const headers = new Headers(request.headers);
      headers.set("x-quizspark-role", "player");
      const playerId = url.searchParams.get("playerId");
      if (playerId && playerId.length <= 80) {
        headers.set("x-quizspark-player-id", playerId);
      }
      const stub = env.QUIZ_ROOM.get(env.QUIZ_ROOM.idFromName(room.sessionId));
      return stub.fetch(new Request(request.url, { method: request.method, headers }));
    }

    return requestHandler(request);
  },
} satisfies ExportedHandler<Env>;
