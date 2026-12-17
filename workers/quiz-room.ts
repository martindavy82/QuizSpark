import { DurableObject } from "cloudflare:workers";

import {
  parseClientMessage,
  redactStateForRole,
  type LiveRoomState,
  type RoomPresence,
  type RoomRole,
  type RoomToClientMessage,
} from "../app/lib/realtime";

const ROOM_STATE_KEY = "roomState";

/**
 * QuizRoom Durable Object — one instance per active quiz session (`idFromName(sessionId)`).
 *
 * Uses Cloudflare's Hibernatable WebSockets API:
 * - Today: syncs the live Stage (computer/projector) with one or more authenticated
 *   host Controllers (mobile remote control) with sub-50ms latency.
 * - Future Party Mode: already structured with role tags ("stage" | "controller" | "player")
 *   and answer redaction so unauthenticated audience/team devices can join via a room code.
 */
export class QuizRoom extends DurableObject<Env> {
  private cachedState: LiveRoomState | null | undefined = undefined;

  private async getRoomState(): Promise<LiveRoomState | null> {
    if (this.cachedState !== undefined) return this.cachedState;
    const stored = await this.ctx.storage.get<LiveRoomState>(ROOM_STATE_KEY);
    this.cachedState = stored ?? null;
    return this.cachedState;
  }

  private getPresence(): RoomPresence {
    return {
      stageCount: this.ctx.getWebSockets("stage").length,
      controllerCount: this.ctx.getWebSockets("controller").length,
      playerCount: this.ctx.getWebSockets("player").length,
    };
  }

  private getSocketRole(ws: WebSocket): RoomRole {
    const tags = this.ctx.getTags(ws);
    if (tags.includes("stage")) return "stage";
    if (tags.includes("player")) return "player";
    return "controller";
  }

  private sendJson(ws: WebSocket, msg: RoomToClientMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket already closing */
    }
  }

  private broadcastPresence() {
    const presence = this.getPresence();
    const payload = JSON.stringify({
      type: "room:presence",
      presence,
    } satisfies RoomToClientMessage);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        /* ignore stale socket */
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const rawRole = request.headers.get("x-quizspark-role");
    const role: RoomRole =
      rawRole === "stage" || rawRole === "controller" || rawRole === "player"
        ? rawRole
        : "controller";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server, [role]);

    const state = await this.getRoomState();
    const presence = this.getPresence();
    this.sendJson(server, {
      type: "room:welcome",
      role,
      presence,
      state: state ? redactStateForRole(state, role) : null,
    });

    this.broadcastPresence();

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== "string") return;
    const parsed = parseClientMessage(message);
    if (!parsed) return;

    if (parsed.type === "ping") {
      this.sendJson(ws, { type: "pong" });
      return;
    }

    const role = this.getSocketRole(ws);

    if (parsed.type === "stage:state") {
      if (role !== "stage") return;
      this.cachedState = parsed.state;
      await this.ctx.storage.put(ROOM_STATE_KEY, parsed.state);

      const presence = this.getPresence();
      for (const target of this.ctx.getWebSockets()) {
        if (target === ws) continue;
        const targetRole = this.getSocketRole(target);
        this.sendJson(target, {
          type: "room:state",
          state: redactStateForRole(parsed.state, targetRole),
          presence,
        });
      }
      return;
    }

    if (parsed.type === "remote:command") {
      // Only authenticated host roles ("controller" or "stage") may issue host commands.
      if (role === "player") {
        this.sendJson(ws, { type: "room:error", message: "Not permitted." });
        return;
      }

      const stages = this.ctx.getWebSockets("stage");
      if (stages.length === 0) {
        this.sendJson(ws, {
          type: "room:error",
          message:
            "No presentation screen is connected yet. Open this session on your presenter computer first.",
        });
        return;
      }

      const encoded = JSON.stringify({
        type: "remote:command",
        command: parsed.command,
      } satisfies RoomToClientMessage);

      for (const stageWs of stages) {
        try {
          stageWs.send(encoded);
        } catch {
          /* ignore */
        }
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      /* already closed */
    }
    this.broadcastPresence();
  }

  async webSocketError(ws: WebSocket) {
    try {
      ws.close(1011, "WebSocket error");
    } catch {
      /* already closed */
    }
    this.broadcastPresence();
  }
}
