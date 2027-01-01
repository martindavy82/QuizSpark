import { env } from "cloudflare:workers";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  Check,
  Crown,
  Eye,
  EyeOff,
  Lock,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
  Unlock,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";

import type { Route } from "./+types/sessions.$id.remote";
import { PartyTimerReadout, usePartyTimeRemaining } from "../components/PartyTimer";
import type { AuthEnv } from "../lib/auth.server";
import { requireUser } from "../lib/guards.server";
import { getQuizById } from "../lib/quizzes.server";
import { getSessionByIdForUser } from "../lib/sessions.server";
import { normalizeRestoredSnapshot, visibleChoices } from "../lib/quiz";
import { normalizePartyConfig, type PartyRoomState } from "../lib/party";
import type {
  ClientToRoomMessage,
  LiveRoomState,
  PartyCommand,
  RemoteCommand,
  RoomPresence,
  RoomToClientMessage,
} from "../lib/realtime";
import { Action, Button, H, Progress, TooltipButton } from "../components/quizspark-ui";

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Remote: ${loaderData.quiz.title} — QuizSpark`
        : "Remote Control — QuizSpark",
    },
  ];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(env as unknown as AuthEnv, request);
  const sessionId = params.id;
  if (!sessionId) throw new Response("Not Found", { status: 404 });

  const session = await getSessionByIdForUser(env.DB, user.id, sessionId);
  if (!session) throw new Response("Active session not found", { status: 404 });

  const quiz = await getQuizById(env.DB, session.quizId);
  if (!quiz) throw new Response("Quiz not found", { status: 404 });

  const normalizedSnap = normalizeRestoredSnapshot(
    session.state.snapshot,
    quiz.questions.length,
    session.scoringMode,
  );
  const currentQ = quiz.questions[normalizedSnap.questionIndex] ?? null;

  const initialRoomState: LiveRoomState = {
    sessionId: session.id,
    quizId: quiz.id,
    quizTitle: quiz.title,
    totalQuestions: quiz.questions.length,
    scoringMode: session.scoringMode,
    wrongMode: session.wrongMode,
    paused: false,
    historyCount: session.state.history.length,
    futureCount: session.state.future?.length ?? 0,
    snapshot: normalizedSnap,
    currentQuestion: currentQ
      ? {
          index: normalizedSnap.questionIndex,
          category: currentQ.category,
          text: currentQ.text,
          choices: currentQ.choices,
          correctChoiceIndex: currentQ.correctChoiceIndex,
          explanation: currentQ.explanation,
        }
      : null,
    updatedAt: session.updatedAt,
  };

  return {
    sessionId: session.id,
    playMode: session.playMode,
    joinCode: session.joinCode,
    partyConfig: session.playMode === "party" ? normalizePartyConfig(session.partyConfig) : null,
    quiz: { id: quiz.id, title: quiz.title },
    initialRoomState,
  };
}

export default function SessionRemote({ loaderData }: Route.ComponentProps) {
  const [roomState, setRoomState] = useState<LiveRoomState>(loaderData.initialRoomState);
  const [partyState, setPartyState] = useState<PartyRoomState | null>(null);
  const [wsStatus, setWsStatus] = useState<"connecting" | "open" | "reconnecting">("connecting");
  const [presence, setPresence] = useState<RoomPresence>({
    stageCount: 0,
    controllerCount: 1,
    playerCount: 0,
  });
  const [showHostSpoiler, setShowHostSpoiler] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const timerSecondsRemaining = usePartyTimeRemaining(
    partyState?.phase === "voting" ? partyState.config.questionTimerSeconds : null,
    partyState?.questionOpenedAt ?? null,
    partyState?.pausedAt ?? null,
  );

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      setWsStatus(attempt === 0 ? "connecting" : "reconnecting");
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}/api/sessions/${encodeURIComponent(loaderData.sessionId)}/ws?role=controller`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.addEventListener("open", () => {
        attempt = 0;
        setWsStatus("open");
        setErrorBanner(null);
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
            setPresence(msg.presence);
            if (msg.state) setRoomState(msg.state);
            if (msg.partyState) setPartyState(msg.partyState);
          } else if (msg.type === "room:presence") {
            setPresence(msg.presence);
            if (msg.presence.stageCount > 0) setErrorBanner(null);
          } else if (msg.type === "room:state") {
            setRoomState(msg.state);
            setPresence(msg.presence);
            setErrorBanner(null);
          } else if (msg.type === "party:state") {
            setPartyState(msg.state);
            setPresence(msg.presence);
            setErrorBanner(null);
          } else if (msg.type === "room:error") {
            setErrorBanner(msg.message);
          }
        } catch {
          /* ignore malformed frames */
        }
      });

      ws.addEventListener("close", () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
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
          wsRef.current.close(1000, "Controller unmounted");
        } catch {
          /* ignore */
        }
        wsRef.current = null;
      }
    };
  }, [loaderData.sessionId]);

  const sendCommand = (command: RemoteCommand) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setErrorBanner("Reconnecting to session… please try again in a moment.");
      return;
    }
    setErrorBanner(null);
    ws.send(JSON.stringify({ type: "remote:command", command } satisfies ClientToRoomMessage));
  };

  const sendPartyCommand = (command: PartyCommand) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setErrorBanner("Reconnecting to session… please try again in a moment.");
      return;
    }
    setErrorBanner(null);
    ws.send(JSON.stringify({ type: "party:command", command } satisfies ClientToRoomMessage));
  };

  /* ── Audience Party Mode Remote Control ── */
  if (loaderData.playMode === "party") {
    const ps = partyState;
    const q = ps?.currentQuestion ?? null;
    const isFinal = ps ? ps.questionIndex >= ps.totalQuestions - 1 : false;
    const totalVotes = ps
      ? ps.voteCounts[0] + ps.voteCounts[1] + ps.voteCounts[2] + ps.voteCounts[3]
      : 0;
    const activePlayerBase = ps ? Math.max(ps.connectedPlayerCount, ps.playerCount) : 0;

    return (
      <main className="flex min-h-screen min-h-[100dvh] flex-col bg-[#07111f] text-white">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07111f]/95 px-4 py-3 backdrop-blur md:px-6">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/80 px-3.5 text-sm font-black text-slate-200 transition hover:border-cyan-300/50 hover:bg-yellow-300 hover:text-slate-950"
            >
              <ArrowLeft className="h-4 w-4" />
              Library
            </Link>

            <p className="min-w-0 text-center text-xs font-black uppercase tracking-wide text-emerald-300 md:text-sm">
              Party remote
              <span className="hidden truncate text-xs normal-case tracking-normal text-slate-300 md:block">
                {loaderData.quiz.title} · Party {loaderData.joinCode ?? ""}
              </span>
            </p>

            <span
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-black md:px-3.5 ${
                wsStatus === "open" && ps
                  ? "border-emerald-300/45 bg-emerald-300/15 text-emerald-200"
                  : wsStatus === "open"
                    ? "border-amber-300/45 bg-amber-300/15 text-amber-200"
                    : "border-rose-300/40 bg-rose-300/15 text-rose-200"
              }`}
            >
              {wsStatus === "open" && ps ? (
                <>
                  <Wifi className="h-3.5 w-3.5" /> Room live
                </>
              ) : wsStatus === "open" ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" /> Waiting for stage
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" /> Connecting…
                </>
              )}
            </span>
          </div>
        </header>

        <div className="mx-auto grid w-full max-w-5xl flex-1 gap-4 px-4 py-4 md:grid-cols-[minmax(0,1fr)_320px] md:items-start md:gap-6 md:px-6 md:py-6">
          {/* Primary column */}
          <div className="flex flex-col gap-4">
            {errorBanner && (
              <div className="rounded-2xl border border-rose-300/35 bg-rose-300/10 p-4 text-sm font-bold text-rose-200">
                {errorBanner}
              </div>
            )}

            {!ps ? (
              <section className="rounded-3xl border border-amber-300/35 bg-amber-300/10 p-6 text-center">
                <p className="text-lg font-black text-amber-100">
                  Waiting for presenter screen
                </p>
                <p className="mt-1 text-sm text-amber-200/90">
                  Open this Audience Party session on your presenter computer to initialize room{" "}
                  <span className="font-mono font-black">{loaderData.joinCode}</span>.
                </p>
              </section>
            ) : ps.phase === "lobby" ? (
              <section className="space-y-5 rounded-3xl border border-white/10 bg-slate-900/85 p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-black uppercase tracking-widest text-cyan-300">
                      Audience Lobby
                    </p>
                    <h1 className="mt-1 text-2xl font-black text-white">
                      Room code:{" "}
                      <span className="font-mono tracking-widest text-amber-300">
                        {ps.joinCode}
                      </span>
                    </h1>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-300/10 px-3.5 py-1.5 text-sm font-black text-emerald-200">
                    <Users className="h-4 w-4" />
                    {ps.playerCount} joined
                  </span>
                </div>

                <Button
                  type="button"
                  disabled={wsStatus !== "open"}
                  onClick={() => sendPartyCommand({ action: "startQuiz" })}
                  className={`h-14 w-full touch-manipulation bg-emerald-300 text-lg font-black text-slate-950 ${H}`}
                >
                  <Play className="mr-2 h-5 w-5" />
                  Start Quiz
                </Button>
              </section>
            ) : ps.phase === "voting" || ps.phase === "revealed" ? (
              <section className="space-y-5 rounded-3xl border border-white/10 bg-slate-900/85 p-5 md:p-6">
                {q && (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
                        {q.category || `Question ${ps.questionIndex + 1}`}
                      </p>
                      <span className="rounded-full border border-amber-300/40 bg-amber-300/15 px-3 py-0.5 text-xs font-black text-amber-200">
                        {ps.answeredCount} / {activePlayerBase} answered
                      </span>
                    </div>
                    <h1 className="mt-2 text-xl font-black leading-snug text-white md:text-2xl">
                      {q.text}
                    </h1>
                    {ps.phase === "voting" && timerSecondsRemaining !== null && (
                      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/50 px-3 py-2">
                        <span className="text-xs font-black uppercase tracking-wide text-slate-300">
                          Time remaining
                        </span>
                        <PartyTimerReadout remainingSeconds={timerSecondsRemaining} />
                      </div>
                    )}
                    {ps.phase === "voting" && ps.paused && (
                      <p className="mt-3 rounded-xl border border-amber-300/35 bg-amber-300/10 px-3.5 py-2.5 text-sm font-bold text-amber-100">
                        Voting is paused. Players cannot change answers until you resume.
                      </p>
                    )}
                    {showHostSpoiler && q.explanation && (
                      <p className="mt-3 rounded-xl border border-emerald-300/20 bg-emerald-300/5 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-100 md:text-sm">
                        <span className="font-black uppercase tracking-wider text-emerald-300">
                          Note:{" "}
                        </span>
                        {q.explanation}
                      </p>
                    )}
                  </div>
                )}

                {q && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {visibleChoices(q.choices).map((choice, idx) => {
                      const isCorrect =
                        (ps.phase === "revealed" || showHostSpoiler) &&
                        q.correctChoiceIndex === idx;
                      const count = ps.voteCounts[idx] ?? 0;
                      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                      return (
                        <div
                          key={idx}
                          className={`flex items-center justify-between gap-2 rounded-2xl border p-3.5 ${
                            isCorrect
                              ? "border-emerald-300/55 bg-emerald-300/15 text-emerald-100"
                              : "border-white/10 bg-slate-950/60 text-slate-200"
                          }`}
                        >
                          <span className="text-sm font-black leading-snug md:text-base">
                            <span className="mr-1.5 text-cyan-300">
                              {String.fromCharCode(65 + idx)} ·
                            </span>
                            {choice}
                          </span>
                          <span className="shrink-0 text-right text-xs font-black">
                            {ps.phase === "revealed" ? (
                              <span>
                                {pct}% ({count})
                              </span>
                            ) : isCorrect ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-300/20 px-2 py-0.5 text-emerald-200">
                                <Check className="h-3 w-3" /> Key
                              </span>
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {ps.phase === "voting" ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={wsStatus !== "open" || !ps.canGoBack}
                      onClick={() => sendPartyCommand({ action: "previousQuestion" })}
                      className={`h-14 touch-manipulation border-white/20 font-black text-white ${H}`}
                    >
                      <ArrowLeft className="mr-2 h-4 w-4" />
                      Back
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={wsStatus !== "open"}
                      onClick={() => sendPartyCommand({ action: "togglePause" })}
                      className={`h-14 touch-manipulation border-white/20 font-black text-white ${H}`}
                    >
                      {ps.paused ? (
                        <Play className="mr-2 h-4 w-4" />
                      ) : (
                        <Pause className="mr-2 h-4 w-4" />
                      )}
                      {ps.paused ? "Resume" : "Pause"}
                    </Button>
                    <Button
                      type="button"
                      disabled={wsStatus !== "open" || ps.paused}
                      onClick={() => sendPartyCommand({ action: "closeVoting" })}
                      className={`h-14 touch-manipulation bg-cyan-300 text-lg font-black text-slate-950 md:h-16 md:text-xl ${H}`}
                    >
                      Close voting &amp; reveal
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={wsStatus !== "open" || !ps.canGoBack}
                      onClick={() => sendPartyCommand({ action: "previousQuestion" })}
                      className={`h-14 touch-manipulation border-white/20 font-black text-white ${H}`}
                    >
                      <ArrowLeft className="mr-2 h-4 w-4" />
                      Back
                    </Button>
                    {!isFinal && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={wsStatus !== "open"}
                        onClick={() => sendPartyCommand({ action: "showLeaderboard" })}
                        className={`h-14 touch-manipulation border-amber-300/45 bg-amber-300/15 text-base font-black text-amber-100 ${H}`}
                      >
                        <Trophy className="mr-2 h-5 w-5" />
                        Show Leaderboard
                      </Button>
                    )}
                    <Button
                      type="button"
                      disabled={wsStatus !== "open"}
                      onClick={() =>
                        sendPartyCommand({ action: isFinal ? "finishQuiz" : "nextQuestion" })
                      }
                      className={`h-14 touch-manipulation bg-amber-300 text-base font-black text-slate-950 ${
                        isFinal ? "sm:col-span-2" : ""
                      } ${H}`}
                    >
                      {isFinal ? "Show Final Podium" : "Next Question"}
                    </Button>
                  </div>
                )}
              </section>
            ) : ps.phase === "leaderboard" ? (
              <section className="space-y-4 rounded-3xl border border-amber-300/35 bg-slate-900/85 p-5 md:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h1 className="flex items-center gap-2 text-2xl font-black text-white">
                    <Trophy className="h-6 w-6 text-amber-300" />
                    Leaderboard
                  </h1>
                  <span className="text-xs font-black uppercase tracking-wider text-slate-400">
                    Top {Math.min(6, ps.leaderboard.length)}
                  </span>
                </div>

                <div className="space-y-2">
                  {ps.leaderboard.slice(0, 6).map((e) => (
                    <div
                      key={e.playerId}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 px-3.5 py-2.5"
                    >
                      <span className="truncate font-black">
                        <span className="mr-2 text-amber-300">#{e.rank}</span>
                        {e.name}
                      </span>
                      <span className="shrink-0 font-black text-cyan-200">{e.score} pts</span>
                    </div>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={wsStatus !== "open" || !ps.canGoBack}
                    onClick={() => sendPartyCommand({ action: "previousQuestion" })}
                    className={`h-14 touch-manipulation border-white/20 font-black text-white ${H}`}
                  >
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back
                  </Button>
                  <Button
                    type="button"
                    disabled={wsStatus !== "open"}
                    onClick={() => sendPartyCommand({ action: "nextQuestion" })}
                    className={`h-14 touch-manipulation bg-amber-300 text-lg font-black text-slate-950 ${H}`}
                  >
                    {isFinal ? "Show Final Podium" : "Next Question"}
                  </Button>
                </div>
              </section>
            ) : (
              <section className="space-y-4 rounded-3xl border border-amber-300/40 bg-slate-900/90 p-6 text-center">
                <Crown className="mx-auto h-12 w-12 text-amber-300" />
                <h1 className="text-3xl font-black text-amber-100">
                  {ps.leaderboard[0] ? `${ps.leaderboard[0].name} wins!` : "Quiz complete!"}
                </h1>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={wsStatus !== "open" || !ps.canGoBack}
                    onClick={() => sendPartyCommand({ action: "previousQuestion" })}
                    className={`h-12 border-white/20 font-black text-white ${H}`}
                  >
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back
                  </Button>
                  <Button
                    type="button"
                    onClick={() => sendPartyCommand({ action: "restartParty" })}
                    className={`h-12 bg-emerald-300 font-black text-slate-950 ${H}`}
                  >
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Play again
                  </Button>
                  <Link to="/">
                    <Action type="button" className="h-12 w-full font-black">
                      Back to Library
                    </Action>
                  </Link>
                </div>
              </section>
            )}
          </div>

          {/* Sidebar: Progress, Room Controls & Player Roster */}
          <aside className="flex flex-col gap-4 md:sticky md:top-20">
            <section className="space-y-3 rounded-2xl border border-white/10 bg-slate-900/85 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-black">
                  {ps
                    ? ps.phase === "lobby"
                      ? `Lobby · ${ps.totalQuestions} Qs`
                      : `Question ${ps.questionIndex + 1} of ${ps.totalQuestions}`
                    : `Room ${loaderData.joinCode ?? ""}`}
                </p>
                <button
                  type="button"
                  onClick={() => setShowHostSpoiler((v) => !v)}
                  className="inline-flex h-9 shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/60 px-3 text-xs font-black text-slate-200 hover:border-cyan-300/50"
                >
                  {showHostSpoiler ? (
                    <Eye className="h-3.5 w-3.5 text-emerald-300" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                  )}
                  {showHostSpoiler ? "Key: On" : "Key: Off"}
                </button>
              </div>
              {ps && (
                <Progress
                  value={((ps.questionIndex + 1) / Math.max(1, ps.totalQuestions)) * 100}
                />
              )}
              {ps && (
                <button
                  type="button"
                  onClick={() => sendPartyCommand({ action: "toggleLock" })}
                  className={`flex h-11 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl border text-xs font-black transition ${
                    ps.roomLocked
                      ? "border-amber-300/45 bg-amber-300/15 text-amber-200"
                      : "border-white/15 bg-slate-950/60 text-slate-200 hover:border-cyan-300/50"
                  }`}
                >
                  {ps.roomLocked ? (
                    <>
                      <Lock className="h-3.5 w-3.5" /> Room Locked (tap to unlock)
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5" /> Room Open (tap to lock)
                    </>
                  )}
                </button>
              )}
            </section>

            {ps && (
              <section className="space-y-3 rounded-2xl border border-white/10 bg-slate-900/85 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
                    Players ({ps.players.length})
                  </p>
                  <span className="font-mono text-xs font-black text-amber-300">
                    {ps.joinCode}
                  </span>
                </div>
                {ps.players.length === 0 ? (
                  <p className="text-xs text-slate-400">No players joined yet.</p>
                ) : (
                  <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {ps.players.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2 font-black text-white">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              p.connected ? "bg-emerald-300" : "bg-slate-500"
                            }`}
                          />
                          <span className="truncate">{p.name}</span>
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-bold text-cyan-200">{p.score}</span>
                          <TooltipButton
                            type="button"
                            onClick={() =>
                              sendPartyCommand({ action: "kickPlayer", playerId: p.id })
                            }
                            aria-label={`Remove ${p.name}`}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-300/30 text-rose-200 hover:bg-rose-400 hover:text-slate-950"
                            tooltip={`Remove ${p.name}`}
                            align="right"
                          >
                            <X className="h-3.5 w-3.5" />
                          </TooltipButton>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </aside>
        </div>
      </main>
    );
  }

  /* ── Classic 2-Team Mode Remote Control ── */
  const snap = roomState.snapshot;
  const q = roomState.currentQuestion;
  const stageConnected = wsStatus === "open" && presence.stageCount > 0;
  const finalQuestion = snap.questionIndex === roomState.totalQuestions - 1;
  const winner =
    snap.teams.blue.score === snap.teams.red.score
      ? null
      : snap.teams.blue.score > snap.teams.red.score
        ? snap.teams.blue
        : snap.teams.red;

  const undoDisabled = !stageConnected || roomState.paused || roomState.historyCount <= 0;
  const redoDisabled = !stageConnected || roomState.paused || roomState.futureCount <= 0;

  return (
    <main className="flex min-h-screen min-h-[100dvh] flex-col bg-[#07111f] text-white">
      {/* Clean top bar (no Stage button, spacious for phone & iPad) */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07111f]/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/80 px-3.5 text-sm font-black text-slate-200 transition hover:border-cyan-300/50 hover:bg-yellow-300 hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            Library
          </Link>

          <p className="min-w-0 text-center text-xs font-black uppercase tracking-wide text-cyan-300 md:text-sm">
            Remote control
            <span className="hidden truncate text-xs normal-case tracking-normal text-slate-300 md:block">
              {roomState.quizTitle}
            </span>
          </p>

          <span
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-black md:px-3.5 ${
              stageConnected
                ? "border-emerald-300/45 bg-emerald-300/15 text-emerald-200"
                : wsStatus === "open"
                  ? "border-amber-300/45 bg-amber-300/15 text-amber-200"
                  : "border-rose-300/40 bg-rose-300/15 text-rose-200"
            }`}
          >
            {stageConnected ? (
              <>
                <Wifi className="h-3.5 w-3.5" /> Stage live
              </>
            ) : wsStatus === "open" ? (
              <>
                <WifiOff className="h-3.5 w-3.5" /> Waiting for stage
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5" /> Connecting…
              </>
            )}
          </span>
        </div>
      </header>

      {/* Responsive Phone (1-col) & iPad/Tablet (2-col) workspace */}
      <div className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-3 px-3 py-3 pb-[calc(6rem+env(safe-area-inset-bottom))] md:grid-cols-[minmax(0,1fr)_310px] md:items-start md:gap-6 md:px-6 md:py-6 md:pb-8 lg:grid-cols-[minmax(0,1.25fr)_340px]">
        {/* Primary interactive column (left on iPad, main on phone) */}
        <div className="flex min-w-0 flex-col gap-3 md:gap-4">
          {!stageConnected && wsStatus === "open" && (
            <div className="rounded-2xl border border-amber-300/35 bg-amber-300/10 p-4 text-sm text-amber-100">
              <p className="font-black">Waiting for presentation screen</p>
              <p className="mt-1 text-amber-200/90">
                Open this quiz session on your presenter computer to control it live from this
                device.
              </p>
            </div>
          )}

          {errorBanner && (
            <div className="rounded-2xl border border-rose-300/35 bg-rose-300/10 p-4 text-sm font-bold text-rose-200">
              {errorBanner}
            </div>
          )}

          {roomState.paused && (
            <div className="rounded-2xl border border-cyan-300/40 bg-cyan-300/15 p-5 text-center">
              <p className="text-lg font-black text-cyan-100">Quiz is paused on stage</p>
              <Button
                type="button"
                disabled={!stageConnected}
                onClick={() => sendCommand({ action: "togglePause" })}
                className={`mt-3 h-12 w-full touch-manipulation bg-cyan-300 text-base font-black text-slate-950 ${H}`}
              >
                <Play className="mr-2 h-4 w-4" />
                Resume quiz
              </Button>
            </div>
          )}

          {/* Compact Scoreboard shown above question on phones (< md), moved to right column on iPad (md+) */}
          <section className="grid grid-cols-2 gap-2 md:hidden">
            {([snap.teams.blue, snap.teams.red] as const).map((t) => (
              <RemoteScoreCard
                key={t.id}
                team={t}
                active={snap.activeTeam === t.id && snap.screen === "play"}
              />
            ))}
          </section>

          {/* Results screen state */}
          {snap.screen === "results" ? (
            <section className="rounded-3xl border border-amber-300/40 bg-slate-900/90 p-7 text-center">
              <Sparkles className="mx-auto h-14 w-14 text-amber-300" />
              <h1 className="mt-3 text-4xl font-black text-amber-100">
                {winner ? `${winner.name} wins!` : "It’s a draw!"}
              </h1>
              <p className="mt-2 text-slate-400">Quiz complete.</p>
              <div className="mt-6">
                <Link to="/">
                  <Action type="button" className="h-12 w-full font-black">
                    Back to Quiz library
                  </Action>
                </Link>
              </div>
            </section>
          ) : (
            /* Active Question & Live Controls */
            <section className="min-w-0 space-y-3 rounded-3xl border border-white/10 bg-slate-900/85 p-3 md:space-y-5 md:p-6">
              {q && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
                      {q.category || `Question ${snap.questionIndex + 1}`}
                    </p>
                    <span
                      className={`rounded-full border px-3 py-0.5 text-xs font-black ${
                        snap.activeTeam === "red"
                          ? "border-rose-300/40 bg-rose-400/15 text-rose-200"
                          : "border-cyan-300/40 bg-cyan-300/15 text-cyan-200"
                      }`}
                    >
                      {snap.teams[snap.activeTeam].name} answering
                    </span>
                  </div>
                  <h1 className="mt-2 text-lg font-black leading-snug text-white [overflow-wrap:anywhere] md:text-2xl">
                    {q.text}
                  </h1>
                  {showHostSpoiler && q.explanation && (
                    <p className="mt-2 rounded-xl border border-emerald-300/20 bg-emerald-300/5 px-3 py-2 text-xs leading-relaxed text-emerald-100 [overflow-wrap:anywhere] md:mt-3 md:px-3.5 md:py-2.5 md:text-sm">
                      <span className="font-black uppercase tracking-wider text-emerald-300">
                        Note:{" "}
                      </span>
                      {q.explanation}
                    </p>
                  )}
                </div>
              )}

              {/* Phase: Answering */}
              {snap.phase === "answering" && q && (
                <div className="space-y-3 md:space-y-4">
                  <div className="grid grid-cols-2 gap-2 md:gap-3">
                    {visibleChoices(q.choices).map((choice, i) => {
                      const eliminated = snap.wrongChoices.includes(i);
                      const selected = snap.selectedAnswer === i;
                      const isCorrect = showHostSpoiler && q.correctChoiceIndex === i;
                      return (
                        <button
                          key={i}
                          type="button"
                          disabled={!stageConnected || roomState.paused || eliminated}
                          onClick={() => sendCommand({ action: "selectAnswer", index: i })}
                          className={`flex min-h-12 min-w-0 cursor-pointer touch-manipulation items-center justify-between gap-1 rounded-xl border p-2 text-left text-sm font-black transition [overflow-wrap:anywhere] disabled:cursor-not-allowed disabled:opacity-35 md:min-h-20 md:gap-2 md:rounded-2xl md:p-4 md:text-lg ${
                            selected
                              ? "border-cyan-300 bg-cyan-300/20 text-white ring-2 ring-cyan-300/30"
                              : isCorrect
                                ? "border-emerald-300/45 bg-emerald-300/10 text-emerald-100"
                                : "border-white/15 bg-slate-950/55 text-slate-100 hover:border-cyan-300/40"
                          }`}
                        >
                          <span className="min-w-0 leading-snug">
                            <span className="mr-2 text-cyan-300">
                              {String.fromCharCode(65 + i)} ·
                            </span>
                            {choice}
                          </span>
                          {isCorrect && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-300/20 p-1 text-[11px] font-black text-emerald-200 md:px-2 md:py-0.5">
                              <Check className="h-3 w-3" /> <span className="sr-only md:not-sr-only">Answer</span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <Button
                    type="button"
                    disabled={!stageConnected || roomState.paused || snap.selectedAnswer === null}
                    onClick={() => sendCommand({ action: "checkAnswer" })}
                    className={`h-12 w-full touch-manipulation bg-cyan-300 text-base font-black text-slate-950 md:h-16 md:text-xl ${H}`}
                  >
                    Check answer
                  </Button>
                </div>
              )}

              {/* Phase: Correct transition */}
              {snap.phase === "correct" && (
                <div className="rounded-2xl border border-emerald-300/35 bg-emerald-300/10 p-5 text-center text-lg font-black text-emerald-100">
                  Correct! Moving to{" "}
                  {roomState.scoringMode === "mystery" ? "mystery tiles…" : "scoring…"}
                </div>
              )}

              {/* Phase: Mystery Tile Selection */}
              {snap.phase === "tiles" && (
                <div className="space-y-4">
                  <p className="text-center text-sm font-black uppercase tracking-wider text-amber-200 md:text-base">
                    {snap.tilePhase === "idle"
                      ? "Tap the mystery tile the team chose"
                      : "Revealing mystery points…"}
                  </p>
                  <div className="grid grid-cols-4 gap-3 sm:grid-cols-5">
                    {snap.tiles.map((t) => {
                      const chosen = snap.selectedTileId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={
                            !stageConnected ||
                            roomState.paused ||
                            t.used ||
                            Boolean(snap.selectedTileId) ||
                            snap.tilePhase !== "idle"
                          }
                          onClick={() => sendCommand({ action: "chooseTile", tileId: t.id })}
                          className={`flex h-16 cursor-pointer touch-manipulation items-center justify-center rounded-2xl border text-2xl font-black transition disabled:cursor-not-allowed md:h-20 md:text-3xl ${
                            chosen
                              ? "border-amber-200 bg-amber-300 text-slate-950"
                              : t.used
                                ? "border-white/10 bg-slate-950/30 text-slate-600 opacity-30"
                                : "border-amber-300/40 bg-amber-300/10 text-amber-100 hover:bg-yellow-300 hover:text-slate-950"
                          }`}
                        >
                          {chosen && snap.tilePhase !== "letter"
                            ? `+${t.revealedPoints ?? 0}`
                            : t.used
                              ? "—"
                              : t.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Phase: Incorrect / Scoring */}
              {(snap.phase === "incorrect" || snap.phase === "scoring") && (
                <div className="space-y-4">
                  <div
                    className={`rounded-2xl border p-5 text-center text-lg font-black ${
                      snap.phase === "scoring"
                        ? "border-emerald-300/35 bg-emerald-300/10 text-emerald-100"
                        : "border-rose-300/35 bg-rose-300/10 text-rose-100"
                    }`}
                  >
                    {snap.phase === "scoring"
                      ? `Points scored${snap.pointsWon ? ` (+${snap.pointsWon})` : ""}!`
                      : "Not this time."}
                  </div>
                  {!(snap.phase === "scoring" && finalQuestion) && (
                    <Button
                      type="button"
                      disabled={!stageConnected || roomState.paused || !snap.readyForNext}
                      onClick={() => sendCommand({ action: "nextQuestion" })}
                      className={`h-14 w-full touch-manipulation bg-amber-300 text-lg font-black text-slate-950 md:h-16 md:text-xl ${H}`}
                    >
                      {finalQuestion ? "Show results" : "Next question"}
                    </Button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right sidebar column (iPad/tablet: Scoreboard + Progress + Presenter Controls) */}
        <aside className="flex min-w-0 flex-col gap-4 md:sticky md:top-20">
          {/* Progress & Host Key */}
          <section className="rounded-2xl border border-white/10 bg-slate-900/85 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-black uppercase tracking-wider text-cyan-300 sm:hidden">
                  {roomState.quizTitle}
                </p>
                <p className="text-lg font-black">
                  Question {snap.questionIndex + 1} of {roomState.totalQuestions}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHostSpoiler((v) => !v)}
                className="inline-flex h-10 shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/60 px-3 text-xs font-black text-slate-200 hover:border-cyan-300/50"
              >
                {showHostSpoiler ? (
                  <Eye className="h-3.5 w-3.5 text-emerald-300" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                )}
                {showHostSpoiler ? "Host key: On" : "Host key: Off"}
              </button>
            </div>
            <Progress
              value={((snap.questionIndex + 1) / Math.max(1, roomState.totalQuestions)) * 100}
            />
          </section>

          {/* Desktop/iPad Scoreboard */}
          <section className="hidden grid-cols-2 gap-3 md:grid">
            {([snap.teams.blue, snap.teams.red] as const).map((t) => (
              <RemoteScoreCard
                key={t.id}
                team={t}
                active={snap.activeTeam === t.id && snap.screen === "play"}
              />
            ))}
          </section>

          {/* Desktop/iPad Presenter Controls Panel */}
          <section className="hidden space-y-3 rounded-2xl border border-white/10 bg-slate-900/85 p-4 md:block">
            <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
              Presenter controls
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={undoDisabled}
                onClick={() => sendCommand({ action: "undo" })}
                className="flex h-12 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-amber-300/30 bg-amber-300/10 text-sm font-black text-amber-200 transition hover:bg-amber-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Undo2 className="h-4 w-4" />
                Undo{roomState.historyCount > 0 ? ` (${roomState.historyCount})` : ""}
              </button>
              <button
                type="button"
                disabled={redoDisabled}
                onClick={() => sendCommand({ action: "redo" })}
                className="flex h-12 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-amber-300/30 bg-amber-300/10 text-sm font-black text-amber-200 transition hover:bg-amber-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Redo2 className="h-4 w-4" />
                Redo{roomState.futureCount > 0 ? ` (${roomState.futureCount})` : ""}
              </button>
            </div>
            <button
              type="button"
              disabled={!stageConnected}
              onClick={() => sendCommand({ action: "togglePause" })}
              className="flex h-12 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl border border-cyan-300/30 bg-cyan-300/10 text-sm font-black text-cyan-100 transition hover:bg-cyan-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35"
            >
              {roomState.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              {roomState.paused ? "Resume quiz" : "Pause quiz"}
            </button>
          </section>
        </aside>
      </div>

      {/* Phone-only sticky bottom presenter control bar (< md) */}
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#07111f]/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        <div className="mx-auto grid max-w-2xl grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={undoDisabled}
            onClick={() => sendCommand({ action: "undo" })}
            className="flex h-11 min-w-0 cursor-pointer touch-manipulation items-center justify-center gap-1 rounded-xl border border-amber-300/30 bg-amber-300/10 px-1 text-xs font-black text-amber-200 transition hover:bg-amber-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4 shrink-0" />
            <span className="truncate">Undo</span>
          </button>
          <button
            type="button"
            disabled={redoDisabled}
            onClick={() => sendCommand({ action: "redo" })}
            className="flex h-11 min-w-0 cursor-pointer touch-manipulation items-center justify-center gap-1 rounded-xl border border-amber-300/30 bg-amber-300/10 px-1 text-xs font-black text-amber-200 transition hover:bg-amber-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4 shrink-0" />
            <span className="truncate">Redo</span>
          </button>
          <button
            type="button"
            disabled={!stageConnected}
            onClick={() => sendCommand({ action: "togglePause" })}
            className="flex h-11 min-w-0 cursor-pointer touch-manipulation items-center justify-center gap-1 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-1 text-xs font-black text-cyan-100 transition hover:bg-cyan-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35"
          >
            {roomState.paused ? (
              <Play className="h-4 w-4 shrink-0" />
            ) : (
              <Pause className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate">{roomState.paused ? "Resume" : "Pause"}</span>
          </button>
        </div>
      </footer>
    </main>
  );
}

function RemoteScoreCard({
  team,
  active,
}: {
  team: { id: "blue" | "red"; name: string; score: number };
  active: boolean;
}) {
  const isRed = team.id === "red";
  return (
    <div
      className={`min-w-0 rounded-2xl border p-2 text-center transition md:p-4 ${
        isRed
          ? active
            ? "border-rose-300 bg-rose-400/15 shadow-[inset_0_0_0_2px_rgb(253_164_175)]"
            : "border-rose-300/30 bg-slate-900/80"
          : active
            ? "border-cyan-300 bg-cyan-300/15 shadow-[inset_0_0_0_2px_rgb(103_232_249)]"
            : "border-cyan-300/30 bg-slate-900/80"
      }`}
    >
      <p className={`truncate text-sm font-black ${isRed ? "text-rose-200" : "text-cyan-200"}`}>
        {team.name}
      </p>
      <p className="mt-1 text-2xl font-black md:text-4xl">{team.score}</p>
      {active && (
        <p className="mt-1 text-[11px] font-black uppercase tracking-wider text-amber-200">
          Answering
        </p>
      )}
    </div>
  );
}
