import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.rooms.$code";
import { getActivePartySessionByJoinCode } from "../lib/sessions.server";

export async function loader({ params }: Route.LoaderArgs) {
  const code = params.code ?? "";
  const room = await getActivePartySessionByJoinCode(env.DB, code);
  if (!room) {
    return Response.json(
      { error: "No active quiz room found with that code." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json(
    {
      room: {
        joinCode: room.joinCode,
        quizTitle: room.quizTitle,
        totalQuestions: room.totalQuestions,
        partyConfig: room.partyConfig,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
