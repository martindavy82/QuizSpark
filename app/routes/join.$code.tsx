import { env } from "cloudflare:workers";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  Check,
  Crown,
  Dices,
  Flame,
  Lock,
  Sparkles,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  XCircle,
  Zap,
} from "lucide-react";

import { PartyTimerReadout, usePartyTimeRemaining } from "../components/PartyTimer";
import type { Route } from "./+types/join.$code";
import {
  generatePlayerName,
  normalizeJoinCode,
  sanitizePlayerName,
  type PartyRoomState,
} from "../lib/party";
import { visibleChoices } from "../lib/quiz";
import type { ClientToRoomMessage, RoomToClientMessage } from "../lib/realtime";
import { getActivePartySessionByJoinCode } from "../lib/sessions.server";
import { Button, H, TooltipButton } from "../components/quizspark-ui";

const CHOICE_STYLES = [
  { letter: "A", badge: "bg-cyan-300 text-slate-950", ring: "border-cyan-300/40 hover:border-cyan-300" },
  { letter: "B", badge: "bg-amber-300 text-slate-950", ring: "border-amber-300/40 hover:border-amber-300" },
  { letter: "C", badge: "bg-emerald-300 text-slate-950", ring: "border-emerald-300/40 hover:border-emerald-300" },
  { letter: "D", badge: "bg-rose-300 text-slate-950", ring: "border-rose-300/40 hover:border-rose-300" },
] as const;

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData?.room
        ? `Join ${loaderData.room.quizTitle} (${loaderData.room.joinCode}) — QuizSpark`
        : "Room Not Found — QuizSpark",
    },
  ];
}

export async function loader({ params }: Route.LoaderArgs) {
  const code = normalizeJoinCode(params.code ?? "");
  const room = await getActivePartySessionByJoinCode(env.DB, code);
  return { code, room };
}

function getOrCreatePlayerId(sessionId: string): string {
  const key = `quizspark-party-pid-${sessionId}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing && existing.length >= 6) return existing;
    const fresh =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `p-${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`
        : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, fresh);
    return fresh;
  } catch {
    return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export default function JoinPartyRoom({ loaderData }: Route.ComponentProps) {
  const { room, code } = loaderData;

  const [playerId, setPlayerId] = useState<string>("");
  const [draftName, setDraftName] = useState<string>(() => generatePlayerName());
  const [hasJoined, setHasJoined] = useState(false);
  const [wsStatus, setWsStatus] = useState<"idle" | "connecting" | "open" | "reconnecting">("idle");
  const [partyState, setPartyState] = useState<PartyRoomState | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [kickedMsg, setKickedMsg] = useState<string | null>(null);
  const [blockedNames, setBlockedNames] = useState<string[]>([]);
  const [joinNameError, setJoinNameError] = useState<string | null>(null);
  const [editingLobbyName, setEditingLobbyName] = useState(false);
  const [lobbyNameInput, setLobbyNameInput] = useState("");
  const [pendingVote, setPendingVote] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const joinedNameRef = useRef<string>(draftName);
  joinedNameRef.current = draftName;
  const timerSecondsRemaining = usePartyTimeRemaining(
    partyState?.phase === "voting" ? partyState.config.questionTimerSeconds : null,
    partyState?.questionOpenedAt ?? null,
    partyState?.pausedAt ?? null,
  );

  // Restore playerId and auto-rejoin if this browser was already in this room
  useEffect(() => {
    if (!room || typeof window === "undefined") return;
    const pid = getOrCreatePlayerId(room.sessionId);
    setPlayerId(pid);
    try {
      const savedBlockedRaw = localStorage.getItem(`quizspark-party-blocked-${room.sessionId}`);
      if (savedBlockedRaw) {
        const parsed = JSON.parse(savedBlockedRaw);
        if (Array.isArray(parsed)) {
          setBlockedNames(parsed.filter((x): x is string => typeof x === "string"));
        }
      }
      const savedName = localStorage.getItem(`quizspark-party-name-${room.sessionId}`);
      if (savedName) setDraftName(savedName);
      if (localStorage.getItem(`quizspark-party-joined-${room.sessionId}`) === "1") {
        setHasJoined(true);
      }
    } catch {
      /* ignore storage errors */
    }
  }, [room]);

  // Clear optimistic vote when question changes
  useEffect(() => {
    setPendingVote(null);
  }, [partyState?.questionIndex, partyState?.phase]);

  // Manage live WebSocket connection once the player clicks "Join Game" (or auto-rejoins)
  useEffect(() => {
    if (!room || !hasJoined || !playerId || kickedMsg || typeof window === "undefined") return;

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      setWsStatus(attempt === 0 ? "connecting" : "reconnecting");
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/api/rooms/${encodeURIComponent(room.joinCode)}/ws?playerId=${encodeURIComponent(playerId)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.addEventListener("open", () => {
        attempt = 0;
        setWsStatus("open");
        setErrorMsg(null);
        ws.send(
          JSON.stringify({
            type: "player:join",
            playerId,
            name: joinedNameRef.current,
          } satisfies ClientToRoomMessage),
        );
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" } satisfies ClientToRoomMessage));
          }
        }, 25000);
      });

      ws.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return;
        try {
          const msg = JSON.parse(event.data) as RoomToClientMessage;
          if (msg.type === "room:welcome") {
            if (msg.partyState) setPartyState(msg.partyState);
          } else if (msg.type === "party:state") {
            setPartyState(msg.state);
            setPendingVote((current) =>
              current !== null && msg.state.me?.votedChoiceIndex === current ? null : current,
            );
            setErrorMsg(null);
            if (msg.state.me?.name) {
              setDraftName(msg.state.me.name);
              try {
                localStorage.setItem(`quizspark-party-name-${room.sessionId}`, msg.state.me.name);
              } catch {
                /* ignore */
              }
            }
          } else if (msg.type === "player:kicked") {
            closed = true;
            setKickedMsg(msg.message);
            const removedName = joinedNameRef.current.trim().toLowerCase();
            if (removedName) {
              setBlockedNames((prev) => {
                const next = prev.includes(removedName) ? prev : [...prev, removedName];
                try {
                  localStorage.setItem(
                    `quizspark-party-blocked-${room.sessionId}`,
                    JSON.stringify(next),
                  );
                } catch {
                  /* ignore */
                }
                return next;
              });
            }
            try {
              localStorage.removeItem(`quizspark-party-joined-${room.sessionId}`);
              localStorage.removeItem(`quizspark-party-name-${room.sessionId}`);
            } catch {
              /* ignore */
            }
          } else if (msg.type === "room:error") {
            setErrorMsg(msg.message);
          }
        } catch {
          /* ignore malformed frames */
        }
      });

      ws.addEventListener("close", (ev) => {
        if (wsRef.current === ws) wsRef.current = null;
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (ev.code === 4003) return; // kicked
        if (!closed) {
          setWsStatus("reconnecting");
          const delay = Math.min(5000, 1000 * Math.pow(2, attempt++));
          reconnectTimer = setTimeout(connect, delay);
        }
      });

      ws.addEventListener("error", () => {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      });
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, "Player left");
        } catch {
          /* ignore */
        }
        wsRef.current = null;
      }
    };
  }, [hasJoined, kickedMsg, playerId, room]);

  if (!room) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#07111f] px-4 py-8 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900/85 p-7 text-center">
          <XCircle className="mx-auto h-12 w-12 text-rose-300" />
          <h1 className="mt-4 text-3xl font-black">Room not found</h1>
          <p className="mt-2 text-sm text-slate-300">
            {code
              ? `No active Audience Party room matched code "${code}". It may have ended or been closed by the host.`
              : "That room link is no longer active."}
          </p>
          <div className="mt-6">
            <Link to="/join">
              <Button type="button" className={`h-12 w-full bg-cyan-300 font-black text-slate-950 ${H}`}>
                Try another code
              </Button>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const handleRejoinWithDifferentName = () => {
    const freshName = generatePlayerName([...blockedNames, draftName]);
    setDraftName(freshName);
    joinedNameRef.current = freshName;
    setKickedMsg(null);
    setErrorMsg(null);
    setJoinNameError(null);
    setPartyState(null);
    setHasJoined(false);
    setWsStatus("idle");
  };

  if (kickedMsg) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#07111f] px-4 py-8 text-white">
        <div className="w-full max-w-md rounded-3xl border border-rose-300/35 bg-slate-900/85 p-7 text-center">
          <XCircle className="mx-auto h-12 w-12 text-rose-300" />
          <h1 className="mt-4 text-2xl font-black text-rose-100">Removed from room</h1>
          <p className="mt-2 text-sm text-slate-300">{kickedMsg}</p>
          <div className="mt-6 space-y-3">
            <Button
              type="button"
              onClick={handleRejoinWithDifferentName}
              className={`h-12 w-full bg-emerald-300 font-black text-slate-950 ${H}`}
            >
              <Dices className="mr-2 h-4 w-4" />
              Rejoin with a different name
            </Button>
            <Link to="/join" className="block">
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full border-white/15 font-black text-slate-200 hover:border-cyan-300/50"
              >
                Back to Join
              </Button>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const chosen =
      room.partyConfig.nameMode === "custom"
        ? sanitizePlayerName(draftName, generatePlayerName(blockedNames))
        : draftName;
    if (blockedNames.includes(chosen.trim().toLowerCase())) {
      setJoinNameError("Please choose a different name from the one that was removed.");
      return;
    }
    setJoinNameError(null);
    setErrorMsg(null);
    setDraftName(chosen);
    joinedNameRef.current = chosen;
    try {
      localStorage.setItem(`quizspark-party-joined-${room.sessionId}`, "1");
      localStorage.setItem(`quizspark-party-name-${room.sessionId}`, chosen);
    } catch {
      /* ignore */
    }
    setHasJoined(true);
  };

  const sendMessage = (msg: ClientToRoomMessage) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(msg));
  };

  const submitVote = (choiceIndex: number) => {
    if (
      !partyState ||
      partyState.phase !== "voting" ||
      partyState.paused ||
      wsStatus !== "open" ||
      timerSecondsRemaining === 0
    ) {
      return;
    }
    setPendingVote(choiceIndex);
    sendMessage({ type: "player:vote", choiceIndex });
  };

  /* ── Screen 0: Pre-join frictionless name confirmation card ── */
  if (!hasJoined) {
    const isCustom = room.partyConfig.nameMode === "custom";
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#07111f] px-4 py-8 text-white">
        <div className="w-full max-w-md space-y-5">
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/35 bg-cyan-300/10 px-3.5 py-1 text-xs font-black uppercase tracking-widest text-cyan-200">
              Room {room.joinCode}
            </span>
            <h1 className="mt-3 text-3xl font-black leading-tight text-white">
              {room.quizTitle}
            </h1>
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-300">
              <Zap className="h-3.5 w-3.5 text-amber-300" />
              {room.partyConfig.scoringStyle === "speed"
                ? "Speed bonus enabled (10–20 pts per correct answer)"
                : "Standard points (10 pts per correct answer)"}
            </p>
          </div>

          <form
            onSubmit={handleJoinSubmit}
            className="space-y-5 rounded-3xl border border-white/10 bg-slate-900/85 p-6 shadow-2xl"
          >
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-cyan-300">
                {isCustom ? "Your player name" : "Your assigned name"}
              </p>

              {isCustom ? (
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={24}
                    value={draftName}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      setJoinNameError(null);
                    }}
                    placeholder="Enter your name"
                    className="h-14 min-w-0 flex-1 rounded-2xl border-2 border-cyan-300/40 bg-slate-950/80 px-4 text-xl font-black text-white outline-none focus:border-cyan-300"
                  />
                  <TooltipButton
                    type="button"
                    onClick={() => {
                      setDraftName(generatePlayerName([...blockedNames, draftName]));
                      setJoinNameError(null);
                    }}
                    aria-label="Generate a random name"
                    className="flex h-14 w-14 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-2xl border border-white/15 bg-slate-950/70 text-amber-300 transition hover:border-amber-300 hover:bg-amber-300/15"
                    tooltip="Generate a random name"
                    align="right"
                  >
                    <Dices className="h-6 w-6" />
                  </TooltipButton>
                </div>
              ) : (
                <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl border border-cyan-300/35 bg-slate-950/75 px-4 py-4">
                  <span className="truncate text-2xl font-black text-white">{draftName}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftName(generatePlayerName([...blockedNames, draftName]));
                      setJoinNameError(null);
                    }}
                    className="inline-flex h-10 shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-300/10 px-3 text-xs font-black text-amber-200 transition hover:bg-amber-300 hover:text-slate-950"
                  >
                    <Dices className="h-4 w-4" />
                    New name
                  </button>
                </div>
              )}

              {joinNameError && (
                <p className="mt-2 rounded-xl border border-rose-300/35 bg-rose-400/10 px-3 py-2 text-xs font-bold text-rose-200">
                  {joinNameError}
                </p>
              )}

              <p className="mt-2 text-xs text-slate-400">
                {isCustom
                  ? "Use the fun name above, roll a new one, or type your own (up to 24 chars)."
                  : "Auto-generated names are enabled for this room — tap New name if you want another!"}
              </p>
            </div>

            <Button
              type="submit"
              className={`h-14 w-full touch-manipulation bg-emerald-300 text-lg font-black text-slate-950 ${H}`}
            >
              <Sparkles className="mr-2 h-5 w-5" />
              Join Game
            </Button>
          </form>
        </div>
      </main>
    );
  }

  /* ── Live connected player shell ── */
  const me = partyState?.me ?? null;
  const phase = partyState?.phase ?? "lobby";
  const q = partyState?.currentQuestion ?? null;
  const effectiveVote = pendingVote ?? me?.votedChoiceIndex ?? null;

  return (
    <main className="flex min-h-screen flex-col bg-[#07111f] text-white">
      {/* Compact sticky player header */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#07111f]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-black text-white">
              {me?.name || draftName}
            </p>
            <p className="text-[11px] font-bold text-slate-400">
              Room {room.joinCode} · {me ? `${me.score} pts` : "Connecting…"}
              {me?.rank ? ` · #${me.rank}` : ""}
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black ${
              wsStatus === "open"
                ? "border-emerald-300/40 bg-emerald-300/15 text-emerald-200"
                : "border-amber-300/40 bg-amber-300/15 text-amber-200"
            }`}
          >
            {wsStatus === "open" ? (
              <>
                <Wifi className="h-3.5 w-3.5" /> Live
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5" /> Reconnecting…
              </>
            )}
          </span>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-4 py-5">
        {errorMsg && (
          <div className="space-y-3 rounded-2xl border border-amber-300/40 bg-amber-300/10 p-4 text-center text-sm font-bold text-amber-100">
            <Lock className="mx-auto h-6 w-6 text-amber-300" />
            <p>{errorMsg}</p>
            {!partyState?.me && (
              <Button
                type="button"
                onClick={handleRejoinWithDifferentName}
                className={`h-10 bg-cyan-300 px-4 text-xs font-black text-slate-950 ${H}`}
              >
                Choose a different name
              </Button>
            )}
          </div>
        )}

        {/* Waiting for host to open / init party */}
        {!partyState && !errorMsg && (
          <section className="rounded-3xl border border-white/10 bg-slate-900/85 p-7 text-center">
            <Sparkles className="mx-auto h-10 w-10 animate-pulse text-cyan-300" />
            <h1 className="mt-3 text-2xl font-black">Connecting to room…</h1>
            <p className="mt-2 text-sm text-slate-300">
              Waiting for the host’s screen to sync. Stay on this page!
            </p>
          </section>
        )}

        {/* Phase 1: Lobby */}
        {partyState && phase === "lobby" && (
          <section className="space-y-5 rounded-3xl border border-cyan-300/25 bg-slate-900/85 p-6 text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/35 bg-emerald-300/10 px-4 py-1.5 text-xs font-black uppercase tracking-widest text-emerald-200">
              <Check className="h-3.5 w-3.5" /> You’re in!
            </div>

            <div>
              <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                Playing as
              </p>
              <h1 className="mt-1 text-3xl font-black text-white">{me?.name || draftName}</h1>
            </div>

            {me && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => sendMessage({ type: "player:rename", reroll: true })}
                  className="inline-flex h-10 cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-amber-300/35 bg-amber-300/10 px-3.5 text-xs font-black text-amber-200 transition hover:bg-amber-300 hover:text-slate-950"
                >
                  <Dices className="h-4 w-4" />
                  Reroll name
                </button>
                {partyState.config.nameMode === "custom" && !editingLobbyName && (
                  <button
                    type="button"
                    onClick={() => {
                      setLobbyNameInput(me.name);
                      setEditingLobbyName(true);
                    }}
                    className="inline-flex h-10 cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/60 px-3.5 text-xs font-black text-slate-200 hover:border-cyan-300/50"
                  >
                    Edit name
                  </button>
                )}
              </div>
            )}

            {editingLobbyName && partyState.config.nameMode === "custom" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage({ type: "player:rename", name: lobbyNameInput });
                  setEditingLobbyName(false);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  maxLength={24}
                  value={lobbyNameInput}
                  onChange={(e) => setLobbyNameInput(e.target.value)}
                  className="h-11 min-w-0 flex-1 rounded-xl border border-cyan-300/40 bg-slate-950 px-3 text-base font-black text-white outline-none focus:border-cyan-300"
                />
                <Button type="submit" className={`h-11 bg-cyan-300 px-4 font-black text-slate-950 ${H}`}>
                  Save
                </Button>
              </form>
            )}

            <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
              <p className="inline-flex items-center gap-2 text-base font-black text-cyan-200">
                <Users className="h-5 w-5" />
                {partyState.playerCount} {partyState.playerCount === 1 ? "player" : "players"} in
                lobby
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Look up at the big screen — the quiz starts when the host is ready!
              </p>
            </div>
          </section>
        )}

        {/* Phase 2: Voting Open */}
        {partyState && phase === "voting" && q && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-slate-900/85 p-4">
              <div className="flex items-center justify-between gap-2 text-xs font-black uppercase tracking-wider text-cyan-300">
                <span>{q.category || "Question"}</span>
                <span>
                  Q{partyState.questionIndex + 1} / {partyState.totalQuestions}
                </span>
              </div>
              <h1 className="mt-2 text-xl font-black leading-snug text-white">{q.text}</h1>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/70 px-4 py-2">
              <span className="text-sm font-black text-slate-200">
                {partyState.paused ? "Voting paused" : "Choose your answer"}
              </span>
              {partyState.paused ? (
                <span className="text-xs font-bold text-amber-200">Wait for the host to resume</span>
              ) : timerSecondsRemaining !== null ? (
                <PartyTimerReadout remainingSeconds={timerSecondsRemaining} />
              ) : (
                <span className="text-xs font-bold text-slate-400">
                  Change it until the host closes voting
                </span>
              )}
            </div>

            {effectiveVote !== null && (
              <div className="rounded-2xl border border-cyan-300/40 bg-cyan-300/15 px-4 py-3 text-center">
                <p className="text-base font-black text-cyan-100">
                  Answer {String.fromCharCode(65 + effectiveVote)} selected
                </p>
                <p className="mt-0.5 text-xs text-cyan-200/85">
                  {timerSecondsRemaining !== null
                    ? "Tap another answer to change it before time runs out."
                    : "Tap another answer to change it before the host closes voting."}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3">
              {visibleChoices(q.choices).map((choice, idx) => {
                const st = CHOICE_STYLES[idx];
                const isPicked = effectiveVote === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-pressed={isPicked}
                    disabled={
                      partyState.paused || timerSecondsRemaining === 0 || wsStatus !== "open"
                    }
                    onClick={() => submitVote(idx)}
                    className={`flex min-h-[4.5rem] w-full cursor-pointer touch-manipulation items-center gap-3.5 rounded-2xl border-2 p-4 text-left transition active:scale-[0.98] disabled:cursor-default ${
                      isPicked
                        ? "border-cyan-300 bg-cyan-300/20 text-white shadow-[0_0_24px_rgba(103,232,249,0.22)]"
                        : `bg-slate-900/90 text-white ${st.ring}`
                    }`}
                  >
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl font-black ${st.badge}`}
                    >
                      {st.letter}
                    </span>
                    <span className="text-lg font-black leading-snug">{choice}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Phase 3: Answer Revealed */}
        {partyState && phase === "revealed" && q && (
          <section className="space-y-4">
            <div
              className={`rounded-3xl border-2 p-6 text-center ${
                me?.lastRoundCorrect
                  ? "border-emerald-300/50 bg-emerald-300/15"
                  : "border-rose-300/40 bg-rose-400/10"
              }`}
            >
              {me?.lastRoundCorrect ? (
                <>
                  <Check className="mx-auto h-12 w-12 text-emerald-300" />
                  <h1 className="mt-2 text-3xl font-black text-emerald-100">Correct!</h1>
                  <p className="mt-1 text-xl font-black text-amber-300">
                    +{me.lastRoundPoints ?? 0} pts
                  </p>
                  {me.streak >= 2 && (
                    <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-300/20 px-3 py-1 text-xs font-black text-amber-200">
                      <Flame className="h-3.5 w-3.5" /> {me.streak} in a row!
                    </p>
                  )}
                </>
              ) : (
                <>
                  <XCircle className="mx-auto h-12 w-12 text-rose-300" />
                  <h1 className="mt-2 text-3xl font-black text-rose-100">
                    {me?.votedChoiceIndex === null || me?.votedChoiceIndex === undefined
                      ? "No answer locked in"
                      : "Not quite!"}
                  </h1>
                  {q.correctChoiceIndex !== null && q.correctChoiceIndex !== undefined && (
                    <p className="mt-2 text-sm font-bold text-slate-200">
                      Correct answer:{" "}
                      <span className="font-black text-emerald-300">
                        {String.fromCharCode(65 + q.correctChoiceIndex)} ·{" "}
                        {q.choices[q.correctChoiceIndex]}
                      </span>
                    </p>
                  )}
                </>
              )}

              {me && (
                <p className="mt-4 text-xs font-black uppercase tracking-wider text-slate-300">
                  Total: {me.score} pts
                  {me.rank ? ` · Rank #${me.rank} of ${me.totalPlayers}` : ""}
                </p>
              )}
            </div>

            {q.explanation && (
              <div className="rounded-2xl border border-white/10 bg-slate-900/85 p-4 text-sm leading-relaxed text-slate-200">
                <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
                  Explanation
                </p>
                <p className="mt-1">{q.explanation}</p>
              </div>
            )}

            <p className="text-center text-xs font-bold text-slate-400">
              Waiting for the host to move on…
            </p>
          </section>
        )}

        {/* Phase 4: Mid-game Leaderboard */}
        {partyState && phase === "leaderboard" && (
          <section className="space-y-4 rounded-3xl border border-amber-300/30 bg-slate-900/85 p-5">
            <div className="text-center">
              <Trophy className="mx-auto h-9 w-9 text-amber-300" />
              <h1 className="mt-2 text-2xl font-black text-white">Leaderboard</h1>
              {me && (
                <p className="mt-1 text-sm font-black text-cyan-200">
                  You’re #{me.rank ?? "—"} of {me.totalPlayers} · {me.score} pts
                </p>
              )}
            </div>

            <div className="space-y-2">
              {partyState.leaderboard.slice(0, 6).map((entry) => {
                const isMe = entry.playerId === me?.playerId;
                return (
                  <div
                    key={entry.playerId}
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                      isMe
                        ? "border-cyan-300 bg-cyan-300/15"
                        : "border-white/10 bg-slate-950/60"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="w-7 text-center text-sm font-black text-amber-300">
                        #{entry.rank}
                      </span>
                      <span className="truncate font-black text-white">
                        {entry.name}
                        {isMe ? " (You)" : ""}
                      </span>
                    </div>
                    <span className="shrink-0 font-black text-cyan-200">{entry.score}</span>
                  </div>
                );
              })}
            </div>

            <p className="text-center text-xs font-bold text-slate-400">
              Next question coming up…
            </p>
          </section>
        )}

        {/* Phase 5: Final Podium / Results */}
        {partyState && phase === "results" && (
          <section className="space-y-5 rounded-3xl border border-amber-300/40 bg-slate-900/90 p-6 text-center">
            <Crown className="mx-auto h-12 w-12 text-amber-300" />
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-amber-300">
                Quiz Complete
              </p>
              <h1 className="mt-1 text-3xl font-black text-white">
                {me?.rank === 1
                  ? "You won 1st place!"
                  : me?.rank
                    ? `You finished #${me.rank}!`
                    : "Final Results"}
              </h1>
              {me && (
                <p className="mt-2 text-base font-black text-cyan-200">
                  {me.score} pts · {me.correctCount} / {partyState.totalQuestions} correct
                </p>
              )}
            </div>

            {partyState.leaderboard.length > 0 && (
              <div className="space-y-2 text-left">
                <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                  Top players
                </p>
                {partyState.leaderboard.slice(0, 5).map((entry) => {
                  const isMe = entry.playerId === me?.playerId;
                  return (
                    <div
                      key={entry.playerId}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                        isMe
                          ? "border-cyan-300 bg-cyan-300/15"
                          : entry.rank === 1
                            ? "border-amber-300/45 bg-amber-300/10"
                            : "border-white/10 bg-slate-950/60"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="w-7 text-center text-sm font-black text-amber-300">
                          #{entry.rank}
                        </span>
                        <span className="truncate font-black text-white">
                          {entry.name}
                          {isMe ? " (You)" : ""}
                        </span>
                      </div>
                      <span className="shrink-0 font-black text-cyan-200">{entry.score} pts</span>
                    </div>
                  );
                })}
              </div>
            )}

            <Link to="/join" className="block">
              <Button type="button" className={`h-12 w-full bg-cyan-300 font-black text-slate-950 ${H}`}>
                Join another quiz
              </Button>
            </Link>
          </section>
        )}
      </div>
    </main>
  );
}
