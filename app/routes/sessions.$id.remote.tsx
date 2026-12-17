import { env } from "cloudflare:workers";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  Eye,
  EyeOff,
  Monitor,
  Pause,
  Play,
  Sparkles,
  Undo2,
  Wifi,
  WifiOff,
} from "lucide-react";

import type { Route } from "./+types/sessions.$id.remote";
import type { AuthEnv } from "../lib/auth.server";
import { requireUser } from "../lib/guards.server";
import { getQuizById } from "../lib/quizzes.server";
import { getSessionByIdForUser } from "../lib/sessions.server";
import { normalizeRestoredSnapshot } from "../lib/quiz";
import type {
  ClientToRoomMessage,
  LiveRoomState,
  RemoteCommand,
  RoomPresence,
  RoomToClientMessage,
} from "../lib/realtime";
import { Action, Button, H, Progress } from "../components/quizspark-ui";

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

  const stageUrl =
    quiz.ownerId === user.id
      ? `/quizzes/${quiz.id}/play?session=${encodeURIComponent(session.id)}`
      : quiz.shareSlug
        ? `/share/${quiz.shareSlug}/play?session=${encodeURIComponent(session.id)}`
        : "/";

  return {
    sessionId: session.id,
    quiz: { id: quiz.id, title: quiz.title },
    stageUrl,
    initialRoomState,
  };
}

export default function SessionRemote({ loaderData }: Route.ComponentProps) {
  const [roomState, setRoomState] = useState<LiveRoomState>(loaderData.initialRoomState);
  const [wsStatus, setWsStatus] = useState<"connecting" | "open" | "reconnecting">("connecting");
  const [presence, setPresence] = useState<RoomPresence>({
    stageCount: 0,
    controllerCount: 1,
    playerCount: 0,
  });
  const [showHostSpoiler, setShowHostSpoiler] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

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
          } else if (msg.type === "room:presence") {
            setPresence(msg.presence);
            if (msg.presence.stageCount > 0) setErrorBanner(null);
          } else if (msg.type === "room:state") {
            setRoomState(msg.state);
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

  return (
    <main className="flex min-h-screen flex-col bg-[#07111f] text-white">
      {/* Compact mobile header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07111f]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs font-black text-slate-200 hover:border-cyan-300/50"
          >
            <ArrowLeft className="h-4 w-4" />
            Library
          </Link>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black ${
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

            <Link
              to={loaderData.stageUrl}
              title="Open full presentation stage on this device"
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-3 py-2 text-xs font-black text-cyan-200 hover:bg-yellow-300 hover:text-slate-950"
            >
              <Monitor className="h-3.5 w-3.5" />
              Stage
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-4 pb-28">
        {/* Quiz title & progress */}
        <section className="rounded-2xl border border-white/10 bg-slate-900/85 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-black uppercase tracking-wider text-cyan-300">
                {roomState.quizTitle}
              </p>
              <p className="mt-0.5 text-lg font-black">
                Question {snap.questionIndex + 1} of {roomState.totalQuestions}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHostSpoiler((v) => !v)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-xs font-black text-slate-200 hover:border-cyan-300/50"
            >
              {showHostSpoiler ? <Eye className="h-3.5 w-3.5 text-emerald-300" /> : <EyeOff className="h-3.5 w-3.5 text-slate-400" />}
              {showHostSpoiler ? "Host key: On" : "Host key: Off"}
            </button>
          </div>
          <Progress value={((snap.questionIndex + 1) / Math.max(1, roomState.totalQuestions)) * 100} />
        </section>

        {/* Live Scoreboard */}
        <section className="grid grid-cols-2 gap-3">
          {([snap.teams.blue, snap.teams.red] as const).map((t) => {
            const isRed = t.id === "red";
            const active = snap.activeTeam === t.id && snap.screen === "play";
            return (
              <div
                key={t.id}
                className={`rounded-2xl border p-4 text-center transition ${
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
                  {t.name}
                </p>
                <p className="mt-1 text-4xl font-black">{t.score}</p>
                {active && (
                  <p className="mt-1 text-[11px] font-black uppercase tracking-wider text-amber-200">
                    Answering
                  </p>
                )}
              </div>
            );
          })}
        </section>

        {!stageConnected && wsStatus === "open" && (
          <div className="rounded-2xl border border-amber-300/35 bg-amber-300/10 p-4 text-sm text-amber-100">
            <p className="font-black">Waiting for presentation screen</p>
            <p className="mt-1 text-amber-200/90">
              Open this quiz session on your presenter computer to control it live from here, or tap{" "}
              <Link to={loaderData.stageUrl} className="font-black underline">
                Open Stage
              </Link>{" "}
              to present from this device.
            </p>
          </div>
        )}

        {errorBanner && (
          <div className="rounded-2xl border border-rose-300/35 bg-rose-300/10 p-4 text-sm font-bold text-rose-200">
            {errorBanner}
          </div>
        )}

        {roomState.paused && (
          <div className="rounded-2xl border border-cyan-300/40 bg-cyan-300/15 p-4 text-center">
            <p className="text-lg font-black text-cyan-100">Quiz is paused on stage</p>
            <Button
              type="button"
              disabled={!stageConnected}
              onClick={() => sendCommand({ action: "togglePause" })}
              className={`mt-3 h-12 w-full bg-cyan-300 font-black text-slate-950 ${H}`}
            >
              <Play className="mr-2 h-4 w-4" />
              Resume quiz
            </Button>
          </div>
        )}

        {/* Results screen state */}
        {snap.screen === "results" ? (
          <section className="rounded-3xl border border-amber-300/40 bg-slate-900/90 p-6 text-center">
            <Sparkles className="mx-auto h-12 w-12 text-amber-300" />
            <h1 className="mt-3 text-3xl font-black text-amber-100">
              {winner ? `${winner.name} wins!` : "It’s a draw!"}
            </h1>
            <p className="mt-2 text-sm text-slate-400">Quiz complete.</p>
            <div className="mt-5">
              <Link to="/">
                <Action type="button" className="w-full h-12 font-black">
                  Back to Quiz library
                </Action>
              </Link>
            </div>
          </section>
        ) : (
          /* Active question & contextual controls */
          <section className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/85 p-5">
            {q && (
              <div>
                {q.category && (
                  <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
                    {q.category}
                  </p>
                )}
                <h1 className="mt-1 text-xl font-black leading-snug text-white">{q.text}</h1>
                {showHostSpoiler && q.explanation && (
                  <p className="mt-2 rounded-xl border border-emerald-300/20 bg-emerald-300/5 px-3 py-2 text-xs text-emerald-100">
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
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {q.choices.map((choice, i) => {
                    const eliminated = snap.wrongChoices.includes(i);
                    const selected = snap.selectedAnswer === i;
                    const isCorrect = showHostSpoiler && q.correctChoiceIndex === i;
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={!stageConnected || roomState.paused || eliminated}
                        onClick={() => sendCommand({ action: "selectAnswer", index: i })}
                        className={`flex min-h-14 cursor-pointer items-center justify-between gap-2 rounded-xl border p-3.5 text-left text-base font-black transition disabled:cursor-not-allowed disabled:opacity-35 ${
                          selected
                            ? "border-cyan-300 bg-cyan-300/20 text-white"
                            : isCorrect
                              ? "border-emerald-300/45 bg-emerald-300/10 text-emerald-100"
                              : "border-white/15 bg-slate-950/50 text-slate-100 hover:border-cyan-300/40"
                        }`}
                      >
                        <span>
                          <span className="mr-2 text-cyan-300">{String.fromCharCode(65 + i)} ·</span>
                          {choice}
                        </span>
                        {isCorrect && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-300/20 px-2 py-0.5 text-[11px] font-black text-emerald-200">
                            <Check className="h-3 w-3" /> Answer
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
                  className={`h-14 w-full bg-cyan-300 text-lg font-black text-slate-950 ${H}`}
                >
                  Check answer
                </Button>
              </div>
            )}

            {/* Phase: Correct transition */}
            {snap.phase === "correct" && (
              <div className="rounded-2xl border border-emerald-300/35 bg-emerald-300/10 p-4 text-center font-black text-emerald-100">
                Correct! Moving to {roomState.scoringMode === "mystery" ? "mystery tiles…" : "scoring…"}
              </div>
            )}

            {/* Phase: Mystery Tile Selection */}
            {snap.phase === "tiles" && (
              <div className="space-y-3">
                <p className="text-center text-sm font-black uppercase tracking-wider text-amber-200">
                  {snap.tilePhase === "idle"
                    ? "Tap the mystery tile the team chose"
                    : "Revealing mystery points…"}
                </p>
                <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-5">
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
                        className={`flex h-14 cursor-pointer items-center justify-center rounded-xl border text-xl font-black transition disabled:cursor-not-allowed ${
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
              <div className="space-y-3">
                <div
                  className={`rounded-2xl border p-4 text-center font-black ${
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
                    className={`h-14 w-full bg-amber-300 text-lg font-black text-slate-950 ${H}`}
                  >
                    {finalQuestion ? "Show results" : "Next question"}
                  </Button>
                )}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Sticky bottom presenter control bar */}
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#07111f]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto grid max-w-2xl grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={!stageConnected || roomState.paused || snap.questionIndex <= 0}
            onClick={() => sendCommand({ action: "prevQuestion" })}
            className="flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-900 font-black text-white transition hover:border-cyan-300/50 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
            Prev Q
          </button>
          <button
            type="button"
            disabled={!stageConnected || roomState.paused || roomState.historyCount <= 0}
            onClick={() => sendCommand({ action: "undo" })}
            className="flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300/30 bg-amber-300/10 font-black text-amber-200 transition hover:bg-amber-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
            Undo{roomState.historyCount > 0 ? ` (${roomState.historyCount})` : ""}
          </button>
          <button
            type="button"
            disabled={!stageConnected}
            onClick={() => sendCommand({ action: "togglePause" })}
            className="flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100 transition hover:bg-cyan-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35"
          >
            {roomState.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            {roomState.paused ? "Resume" : "Pause"}
          </button>
        </div>
      </footer>
    </main>
  );
}
