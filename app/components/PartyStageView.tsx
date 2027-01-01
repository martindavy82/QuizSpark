import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { motion } from "framer-motion";
import QRCode from "qrcode";
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Flame,
  Lock,
  Pause,
  Play,
  QrCode,
  Redo2,
  RotateCcw,
  Smartphone,
  Sparkles,
  Trophy,
  Unlock,
  Undo2,
  Users,
  Wifi,
  WifiOff,
  X,
  Zap,
} from "lucide-react";

import type { PartyConfig, PartyRoomState } from "../lib/party";
import { visibleChoices, type Quiz } from "../lib/quiz";
import type {
  ClientToRoomMessage,
  PartyCommand,
  PartyInitPayload,
  RoomToClientMessage,
} from "../lib/realtime";
import {
  Action,
  Button,
  FullscreenToggle,
  H,
  Progress,
  SettingsCogButton,
  TooltipButton,
} from "./quizspark-ui";
import { PartyTimerReadout, usePartyTimeRemaining } from "./PartyTimer";
import { useQuizSettings } from "./SettingsModal";
import { quizSparkUrl } from "../lib/quizspark-url";

const CHOICE_BADGES = [
  "bg-cyan-300 text-slate-950",
  "bg-amber-300 text-slate-950",
  "bg-emerald-300 text-slate-950",
  "bg-rose-300 text-slate-950",
] as const;

const CHOICE_BARS = [
  "bg-cyan-300/35",
  "bg-amber-300/35",
  "bg-emerald-300/35",
  "bg-rose-300/35",
] as const;

export function PartyStageView({
  quiz,
  sessionId,
  joinCode,
  partyConfig,
  backTo,
  backLabel,
  onReturnToSetup,
  onSyncSessionProgress,
}: {
  quiz: Quiz;
  sessionId: string;
  joinCode: string;
  partyConfig: PartyConfig;
  backTo: string;
  backLabel: string;
  onReturnToSetup: () => void;
  onSyncSessionProgress: (questionIndex: number, completed: boolean) => void;
}) {
  const { openSettingsWithoutAudio } = useQuizSettings();

  const [partyState, setPartyState] = useState<PartyRoomState | null>(null);
  const [wsStatus, setWsStatus] = useState<"connecting" | "open" | "reconnecting">("connecting");
  const [controllerCount, setControllerCount] = useState(0);
  const [joinQrDataUrl, setJoinQrDataUrl] = useState<string | null>(null);
  const [joinQrError, setJoinQrError] = useState(false);
  const [remoteQrDataUrl, setRemoteQrDataUrl] = useState<string | null>(null);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [remoteModalOpen, setRemoteModalOpen] = useState(false);
  const [copiedJoinUrl, setCopiedJoinUrl] = useState(false);
  const [copiedRemoteUrl, setCopiedRemoteUrl] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const remainingSeconds = usePartyTimeRemaining(
    partyState?.phase === "voting" ? partyState.config.questionTimerSeconds : null,
    partyState?.questionOpenedAt ?? null,
    partyState?.pausedAt ?? null,
  );

  const wsRef = useRef<WebSocket | null>(null);
  const onSyncRef = useRef(onSyncSessionProgress);
  onSyncRef.current = onSyncSessionProgress;

  const origin = typeof window !== "undefined"
    ? quizSparkUrl("/", window.location.origin).replace(/\/$/, "")
    : "https://quizspark.party";
  const joinUrl = quizSparkUrl(`/join/${joinCode}`, typeof window !== "undefined" ? window.location.origin : undefined);
  const remoteUrl = quizSparkUrl(`/sessions/${sessionId}/remote`, typeof window !== "undefined" ? window.location.origin : undefined);

  // Generate QR code for players to join
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    setJoinQrDataUrl(null);
    setJoinQrError(false);
    QRCode.toString(joinUrl, {
      type: "svg",
      margin: 4,
      color: { dark: "#07111f", light: "#ffffff" },
    })
      .then((svg) => {
        if (!cancelled) setJoinQrDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      })
      .catch((error: unknown) => {
        console.error("Could not generate the join QR code:", error);
        if (!cancelled) {
          setJoinQrDataUrl(null);
          setJoinQrError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [joinCode, joinUrl]);

  // Generate QR code for host remote control modal
  useEffect(() => {
    if (!remoteModalOpen || typeof window === "undefined") return;
    let cancelled = false;
    QRCode.toDataURL(remoteUrl, {
      width: 220,
      margin: 2,
      color: { dark: "#07111f", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setRemoteQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setRemoteQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [remoteModalOpen, sessionId, remoteUrl]);

  // Live WebSocket connection as authoritative "stage"
  useEffect(() => {
    if (typeof window === "undefined") return;

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const initPayload: PartyInitPayload = {
      sessionId,
      quizId: quiz.id,
      quizTitle: quiz.title,
      joinCode,
      config: partyConfig,
      questions: quiz.questions.map((q, index) => ({
        index,
        category: q.category,
        text: q.text,
        choices: q.choices,
        correctChoiceIndex: q.correctChoiceIndex,
        explanation: q.explanation,
      })),
    };

    const connect = () => {
      if (closed) return;
      setWsStatus(attempt === 0 ? "connecting" : "reconnecting");
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/api/sessions/${encodeURIComponent(sessionId)}/ws?role=stage`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.addEventListener("open", () => {
        attempt = 0;
        setWsStatus("open");
        ws.send(
          JSON.stringify({ type: "party:init", payload: initPayload } satisfies ClientToRoomMessage),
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
            setControllerCount(msg.presence.controllerCount);
            if (msg.partyState) setPartyState(msg.partyState);
          } else if (msg.type === "room:presence") {
            setControllerCount(msg.presence.controllerCount);
          } else if (msg.type === "party:state") {
            setControllerCount(msg.presence.controllerCount);
            setPartyState(msg.state);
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
          wsRef.current.close(1000, "Party stage unmounted");
        } catch {
          /* ignore */
        }
        wsRef.current = null;
      }
    };
  }, [joinCode, partyConfig, quiz, sessionId]);

  // Keep the durable session progress in sync as the party advances.
  useEffect(() => {
    if (!partyState) return;
    if (partyState.phase !== "lobby") {
      onSyncRef.current(partyState.questionIndex, partyState.phase === "results");
    }
  }, [partyState?.phase, partyState?.questionIndex]);

  // Live elapsed timer display while voting is open (informational for host pacing)
  useEffect(() => {
    if (!partyState || partyState.phase !== "voting" || !partyState.questionOpenedAt) {
      setElapsedSeconds(0);
      return;
    }
    const openedAt = partyState.questionOpenedAt;
    const update = () => {
      const currentTime = partyState.pausedAt ?? Date.now();
      setElapsedSeconds(Math.max(0, Math.floor((currentTime - openedAt) / 1000)));
    };
    update();
    if (partyState.pausedAt !== null) return;
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [partyState?.phase, partyState?.questionOpenedAt, partyState?.pausedAt]);

  const sendCommand = (command: PartyCommand) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "party:command", command } satisfies ClientToRoomMessage));
  };

  // Keyboard shortcut: Enter advances host-paced flow
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (e.repeat || joinModalOpen || remoteModalOpen) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable ||
        target.closest('[role="dialog"]'))
    ) {
      return;
    }

    const key = e.key.toUpperCase();
    if (key === " " && partyState?.phase === "voting") {
      e.preventDefault();
      sendCommand({ action: "togglePause" });
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (key === "U" || key === "BACKSPACE")) {
      e.preventDefault();
      if (partyState?.canGoBack) sendCommand({ action: "undo" });
      return;
    }
    if (
      (!e.ctrlKey && !e.metaKey && !e.altKey && key === "R") ||
      ((e.ctrlKey || e.metaKey) && key === "Y")
    ) {
      e.preventDefault();
      if (partyState?.canRedo) sendCommand({ action: "redo" });
      return;
    }
    if (key === "ENTER" && partyState) {
      e.preventDefault();
      if (partyState.phase === "lobby") sendCommand({ action: "startQuiz" });
      else if (partyState.phase === "voting" && !partyState.paused) {
        sendCommand({ action: "closeVoting" });
      }
      else if (partyState.phase === "revealed") {
        sendCommand({
          action:
            partyState.questionIndex >= partyState.totalQuestions - 1
              ? "finishQuiz"
              : "nextQuestion",
        });
      }
      else if (partyState.phase === "leaderboard") sendCommand({ action: "nextQuestion" });
    }
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyRef.current(e);
    document.addEventListener("keydown", listener, true);
    return () => document.removeEventListener("keydown", listener, true);
  }, []);

  const copyText = async (text: string, which: "join" | "remote") => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "join") {
        setCopiedJoinUrl(true);
        setTimeout(() => setCopiedJoinUrl(false), 2000);
      } else {
        setCopiedRemoteUrl(true);
        setTimeout(() => setCopiedRemoteUrl(false), 2000);
      }
    } catch {
      /* ignore */
    }
  };

  const phase = partyState?.phase ?? "lobby";
  const q = partyState?.currentQuestion ?? null;
  const totalQ = partyState?.totalQuestions ?? quiz.questions.length;
  const qIndex = partyState?.questionIndex ?? 0;
  const isFinalQuestion = qIndex >= totalQ - 1;
  const players = partyState?.players ?? [];
  const leaderboard = partyState?.leaderboard ?? [];
  const canGoBack = partyState?.canGoBack ?? false;
  const canRedo = partyState?.canRedo ?? false;
  const voteCounts = partyState?.voteCounts ?? [0, 0, 0, 0];
  const totalVotes = voteCounts[0] + voteCounts[1] + voteCounts[2] + voteCounts[3];
  const activePlayerBase = Math.max(
    partyState?.connectedPlayerCount ?? 0,
    partyState?.playerCount ?? 0,
  );

  return (
    <main className="party-stage flex min-h-screen flex-col bg-[#07111f] text-white">
      {/* Top Presenter Bar */}
      <header className="border-b border-white/10 bg-[#07111f]/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 xl:max-w-[160rem]">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={onReturnToSetup}
              className={`h-10 border-white/15 bg-slate-900/80 px-3.5 text-sm font-black text-slate-200 ${H}`}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Setup
            </Button>

            {/* Compact persistent room code + QR trigger for latecomers */}
            <TooltipButton
              type="button"
              onClick={() => setJoinModalOpen(true)}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-cyan-300/40 bg-cyan-300/15 px-3.5 text-sm font-black text-cyan-100 transition hover:bg-yellow-300 hover:text-slate-950"
              tooltip="Show the QR code for players to join"
              align="left"
            >
              <QrCode className="h-4 w-4" />
              <span>Join:</span>
              <span className="font-mono text-base tracking-widest">{joinCode}</span>
              <span className="rounded-md bg-slate-950/50 px-2 py-0.5 text-xs">
                {partyState?.playerCount ?? 0} in
              </span>
            </TooltipButton>
          </div>

          <p className="hidden min-w-0 flex-1 truncate px-3 text-center text-sm font-black uppercase tracking-wider text-slate-300 lg:block">
            {quiz.title} · Audience Party
          </p>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <TooltipButton
              type="button"
              onClick={() => sendCommand({ action: "toggleLock" })}
              className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-black transition ${
                partyState?.roomLocked
                  ? "border-amber-300/50 bg-amber-300/15 text-amber-200 hover:bg-amber-300 hover:text-slate-950"
                  : "border-white/15 bg-slate-900/80 text-slate-200 hover:border-cyan-300/50"
              }`}
              tooltip={
                partyState?.roomLocked ? "Unlock the room" : "Lock the room to new players"
              }
              align="right"
            >
              {partyState?.roomLocked ? (
                <>
                  <Lock className="h-3.5 w-3.5" /> Locked
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5" /> Open
                </>
              )}
            </TooltipButton>

            <TooltipButton
              type="button"
              onClick={() => setRemoteModalOpen(true)}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-slate-900/80 px-3 text-xs font-black text-slate-200 transition hover:border-cyan-300/50 hover:bg-yellow-300 hover:text-slate-950"
              tooltip="Control this Audience Party room from another device"
              align="right"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Remote{controllerCount > 0 ? ` (${controllerCount})` : ""}
            </TooltipButton>

            <span
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-black ${
                wsStatus === "open"
                  ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200"
                  : "border-amber-300/40 bg-amber-300/10 text-amber-200"
              }`}
            >
              {wsStatus === "open" ? (
                <>
                  <Wifi className="h-3.5 w-3.5" /> Live
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" /> Syncing…
                </>
              )}
            </span>

            <FullscreenToggle />
            <SettingsCogButton onClick={openSettingsWithoutAudio} />
          </div>
        </div>
      </header>

      {/* Main Stage Area */}
      <div className="party-stage-content mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-4 py-6 sm:px-6 lg:px-8 xl:max-w-[160rem]">
        {/* ── PHASE 1: LOBBY ── */}
        {phase === "lobby" && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
            {/* Left: Big QR + Room Code card */}
            <section className="party-lobby-join flex flex-col items-center rounded-3xl border-2 border-cyan-300/40 bg-slate-900/90 p-6 text-center shadow-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/35 bg-cyan-300/10 px-3.5 py-1 text-xs font-black uppercase tracking-widest text-cyan-200">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                Join on your phone
              </span>

              <div className="party-lobby-qr mt-5 max-w-full rounded-2xl bg-white p-3.5 shadow-xl">
                {joinQrDataUrl ? (
                  <img
                    src={joinQrDataUrl}
                    alt={`QR code to join room ${joinCode}`}
                    className="aspect-square w-56 max-w-full sm:w-64 lg:w-[min(48vh,60rem)]"
                  />
                ) : (
                  <div className="flex aspect-square w-56 max-w-full items-center justify-center text-sm font-bold text-slate-500 sm:w-64 lg:w-[min(48vh,60rem)]" role="status">
                    {joinQrError ? "QR code unavailable. Use the room code below." : "Generating QR…"}
                  </div>
                )}
              </div>

              <p className="party-lobby-instructions mt-5 text-xs font-black uppercase tracking-widest text-slate-400 lg:text-lg">
                Or go to <span className="text-cyan-300">{origin.replace(/^https?:\/\//, "")}/join</span>
              </p>
              <p className="party-lobby-code mt-2 font-mono text-6xl font-black tracking-[0.22em] text-amber-300 lg:text-7xl">
                {joinCode}
              </p>

              <Button
                type="button"
                variant="outline"
                onClick={() => copyText(joinUrl, "join")}
                className="party-lobby-copy mt-4 h-10 border-white/15 bg-slate-950/60 text-xs font-black text-slate-200 hover:border-cyan-300/50"
              >
                {copiedJoinUrl ? (
                  <>
                    <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-300" /> Copied join link!
                  </>
                ) : (
                  <>
                    <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy join link
                  </>
                )}
              </Button>

              <div className="party-lobby-settings mt-5 w-full space-y-1.5 rounded-2xl border border-white/10 bg-slate-950/60 p-3.5 text-left text-xs text-slate-300">
                <p className="flex items-center justify-between">
                  <span className="text-slate-400">Scoring:</span>
                  <span className="font-black text-white">
                    {partyConfig.scoringStyle === "speed"
                      ? `Speed bonus (10–20 pts, ${partyConfig.speedWindowSeconds}s)`
                      : "Standard (10 pts)"}
                  </span>
                </p>
                <p className="flex items-center justify-between">
                  <span className="text-slate-400">Player names:</span>
                  <span className="font-black text-white">
                    {partyConfig.nameMode === "auto"
                      ? "Auto-generated (safe)"
                      : "Custom allowed"}
                  </span>
                </p>
                <p className="flex items-center justify-between">
                  <span className="text-slate-400">Pacing:</span>
                  <span className="font-black text-cyan-200">Host-controlled</span>
                </p>
              </div>
            </section>

            {/* Right: Live Player Roster + Start Button */}
            <section className="flex min-h-[28rem] flex-col justify-between rounded-3xl border border-white/10 bg-slate-900/85 p-6 sm:p-8">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-black uppercase tracking-widest text-cyan-300 2xl:text-lg">
                      Audience Lobby · {totalQ} questions
                    </p>
                    <h1 className="mt-1 text-3xl font-black text-white sm:text-4xl 2xl:text-6xl">
                      {quiz.title}
                    </h1>
                  </div>
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-emerald-300/35 bg-emerald-300/10 px-4 py-2 text-xl font-black text-emerald-200 2xl:text-3xl">
                    <Users className="h-5 w-5" />
                    {players.length} {players.length === 1 ? "player" : "players"}
                  </div>
                </div>

                {players.length === 0 ? (
                  <div className="mt-8 rounded-2xl border border-dashed border-white/15 bg-slate-950/40 p-10 text-center">
                    <Users className="mx-auto h-10 w-10 text-slate-500" />
                    <p className="mt-3 text-xl font-black text-slate-200 2xl:text-3xl">
                      Waiting for players to scan in…
                    </p>
                    <p className="mt-1 text-sm text-slate-400">
                      Players will pop up here instantly as they tap Join Game.
                    </p>
                  </div>
                ) : (
                  <div className="mt-6 flex flex-wrap gap-2.5">
                    {players.map((p) => (
                      <motion.div
                        key={p.id}
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className={`group inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-base font-black 2xl:text-2xl ${
                          p.connected
                            ? "border-cyan-300/35 bg-slate-950/75 text-white"
                            : "border-white/10 bg-slate-950/40 text-slate-400"
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            p.connected ? "bg-emerald-300" : "bg-slate-500"
                          }`}
                        />
                        <span>{p.name}</span>
                        <TooltipButton
                          type="button"
                          onClick={() => sendCommand({ action: "kickPlayer", playerId: p.id })}
                          aria-label={`Remove ${p.name}`}
                          className="ml-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-400 hover:text-slate-950"
                          tooltip={`Remove ${p.name}`}
                          align="right"
                        >
                          <X className="h-3.5 w-3.5" />
                        </TooltipButton>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6">
                <p className="text-sm text-slate-400">
                  Latecomers can still join mid-game using code{" "}
                  <span className="font-mono font-black text-amber-300">{joinCode}</span> unless you
                  lock the room.
                </p>
                <Button
                  type="button"
                  disabled={wsStatus !== "open"}
                  onClick={() => sendCommand({ action: "startQuiz" })}
                  className={`h-14 min-w-52 bg-emerald-300 px-8 text-xl font-black text-slate-950 ${H}`}
                >
                  <Play className="mr-2 h-5 w-5" />
                  Start Quiz
                </Button>
              </div>
            </section>
          </div>
        )}

        {/* ── PHASE 2 & 3: VOTING OPEN & REVEALED ── */}
        {(phase === "voting" || phase === "revealed") && q && (
          <div className={`party-question-layout flex flex-col gap-6 ${phase === "revealed" ? "party-question-revealed" : ""}`}>
            {/* Progress + Status Row */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="party-question-category rounded-xl border border-cyan-300/35 bg-cyan-300/15 px-3.5 py-1 text-sm font-black uppercase tracking-wider text-cyan-200 2xl:text-xl">
                    {q.category || "General"}
                  </span>
                  <span className="party-question-progress text-base font-black text-slate-300 2xl:text-xl">
                    Question {qIndex + 1} of {totalQ}
                  </span>
                </div>

                {phase === "voting" ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-2 rounded-xl border border-amber-300/40 bg-amber-300/15 px-4 py-1.5 text-base font-black text-amber-200 2xl:text-2xl">
                      <Users className="h-4 w-4" />
                      {partyState?.answeredCount ?? 0} / {activePlayerBase} answered
                    </span>
                    {partyState && partyState.config.questionTimerSeconds !== null ? (
                      <PartyTimerReadout remainingSeconds={remainingSeconds} size="large" />
                    ) : (
                      <span className="inline-flex items-baseline gap-2 rounded-xl border border-white/15 bg-slate-900/80 px-4 py-2 text-slate-200">
                        <span className="font-mono text-4xl font-black tabular-nums 2xl:text-5xl">
                          {elapsedSeconds}
                        </span>
                        <span className="text-xs font-black uppercase tracking-wide">
                          sec elapsed
                        </span>
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-300/15 px-4 py-1.5 text-sm font-black text-emerald-200">
                    <Check className="h-4 w-4" /> Voting closed · {totalVotes}{" "}
                    {totalVotes === 1 ? "answer" : "answers"}
                  </span>
                )}
              </div>
              <Progress value={((qIndex + 1) / Math.max(1, totalQ)) * 100} />
            </div>

            {/* Question Card */}
            <section className="party-question-card rounded-3xl border border-white/15 bg-slate-900/90 p-6 sm:p-8 lg:p-10">
              <h1 className="text-3xl font-black leading-tight text-white [overflow-wrap:anywhere] sm:text-4xl lg:text-[clamp(3rem,3.8vw,6rem)]">
                {q.text}
              </h1>

              {/* 4 Choices (matching QuizSpark's large presenter typography) */}
              <div className="party-choices mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
                {visibleChoices(q.choices).map((choice, idx) => {
                  const isCorrect = phase === "revealed" && q.correctChoiceIndex === idx;
                  const count = voteCounts[idx] ?? 0;
                  const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;

                  return (
                    <div
                      key={idx}
                      className={`relative min-w-0 overflow-hidden rounded-2xl border-2 p-5 transition sm:p-6 ${
                        isCorrect
                          ? "border-emerald-300 bg-emerald-300/20 shadow-[0_0_30px_rgba(110,231,183,0.25)]"
                          : phase === "revealed"
                            ? "border-white/10 bg-slate-950/55 opacity-75"
                            : "border-white/15 bg-slate-950/70"
                      }`}
                    >
                      {/* Animated vote distribution fill bar once revealed */}
                      {phase === "revealed" && totalVotes > 0 && (
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.55, ease: "easeOut" }}
                          className={`pointer-events-none absolute inset-y-0 left-0 ${
                            isCorrect ? "bg-emerald-300/25" : CHOICE_BARS[idx]
                          }`}
                        />
                      )}

                      <div className="relative flex items-center justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-4">
                          <span
                            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl font-black ${
                              isCorrect ? "bg-emerald-300 text-slate-950" : CHOICE_BADGES[idx]
                            }`}
                          >
                            {String.fromCharCode(65 + idx)}
                          </span>
                          <span className="party-choice-text min-w-0 text-2xl font-black leading-snug text-white [overflow-wrap:anywhere] sm:text-3xl lg:text-[clamp(2rem,2.4vw,4rem)]">
                            {choice}
                          </span>
                        </div>

                        {phase === "revealed" && (
                          <div className="shrink-0 text-right">
                            <p
                              className={`party-vote-percent text-2xl font-black ${
                                isCorrect ? "text-emerald-200" : "text-slate-200"
                              }`}
                            >
                              {pct}%
                            </p>
                            <p className="party-vote-count text-xs font-bold text-slate-300">
                              {count} {count === 1 ? "vote" : "votes"}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Explanation callout after reveal */}
              {phase === "revealed" && q.explanation && (
                <div className="party-explanation mt-6 rounded-2xl border border-emerald-300/30 bg-emerald-300/10 p-5">
                  <p className="text-xs font-black uppercase tracking-widest text-emerald-300">
                    Explanation
                  </p>
                  <p className="mt-1 text-lg font-bold leading-relaxed text-emerald-50 lg:text-2xl">
                    {q.explanation}
                  </p>
                </div>
              )}
            </section>

            {/* Host Pacing Controls */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              {phase === "voting" ? (
                <>
                  <p className="text-sm font-bold text-slate-400">
                    {partyState?.paused ? (
                      "Voting is paused. Players cannot change answers until you resume."
                    ) : partyConfig.scoringStyle === "speed" ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Zap className="h-4 w-4 text-amber-300" />
                        Speed bonus active ({partyConfig.speedWindowSeconds}s window) · Close
                        voting whenever you’re ready.
                      </span>
                    ) : (
                      "Standard scoring (10 pts) · Close voting whenever you’re ready."
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      disabled={wsStatus !== "open" || partyState?.paused}
                      onClick={() => sendCommand({ action: "closeVoting" })}
                      className={`h-14 bg-cyan-300 px-5 text-base font-black text-slate-950 sm:px-8 sm:text-xl ${H}`}
                    >
                      Close voting & reveal or press Enter
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    {!isFinalQuestion && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={wsStatus !== "open"}
                        onClick={() => sendCommand({ action: "showLeaderboard" })}
                        className={`h-14 border-amber-300/45 bg-amber-300/15 px-6 text-lg font-black text-amber-100 ${H}`}
                      >
                        <Trophy className="mr-2 h-5 w-5" />
                        Show Leaderboard
                      </Button>
                    )}
                    <Button
                      type="button"
                      disabled={wsStatus !== "open"}
                      onClick={() =>
                        sendCommand({ action: isFinalQuestion ? "finishQuiz" : "nextQuestion" })
                      }
                      className={`h-14 bg-amber-300 px-8 text-xl font-black text-slate-950 ${H}`}
                    >
                      {isFinalQuestion
                        ? "Show Final Podium or press Enter"
                        : "Next Question or press Enter"}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ── PHASE 4: LEADERBOARD ── */}
        {phase === "leaderboard" && (
          <section className="party-leaderboard mx-auto w-full max-w-4xl space-y-6 rounded-3xl border border-amber-300/35 bg-slate-900/90 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Trophy className="h-10 w-10 text-amber-300" />
                <div>
                  <p className="text-xs font-black uppercase tracking-widest text-amber-300">
                    After Question {qIndex + 1} of {totalQ}
                  </p>
                  <h1 className="text-3xl font-black text-white sm:text-4xl">Leaderboard</h1>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  disabled={wsStatus !== "open"}
                  onClick={() => sendCommand({ action: "nextQuestion" })}
                  className={`h-14 bg-amber-300 px-8 text-xl font-black text-slate-950 ${H}`}
                >
                  {isFinalQuestion
                    ? "Show Final Podium"
                    : "Next Question or press Enter"}
                </Button>
              </div>
            </div>

            {leaderboard.length === 0 ? (
              <p className="py-10 text-center text-lg font-bold text-slate-400">
                No players in the room yet.
              </p>
            ) : (
              <div className="party-leaderboard-list space-y-3">
                {leaderboard.slice(0, 8).map((entry, idx) => (
                  <motion.div
                    key={entry.playerId}
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    className={`party-leaderboard-row flex min-w-0 items-center justify-between gap-4 rounded-2xl border px-5 py-4 ${
                      entry.rank === 1
                        ? "border-amber-300/60 bg-amber-300/15"
                        : entry.rank === 2
                          ? "border-cyan-300/40 bg-cyan-300/10"
                          : entry.rank === 3
                            ? "border-emerald-300/35 bg-emerald-300/10"
                            : "border-white/10 bg-slate-950/65"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-950/70 text-xl font-black text-amber-300">
                        #{entry.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="party-player-name truncate text-2xl font-black text-white">{entry.name}</p>
                        <div className="mt-0.5 flex items-center gap-3 text-xs font-bold text-slate-300">
                          <span>{entry.correctCount} correct</span>
                          {entry.streak >= 2 && (
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <Flame className="h-3.5 w-3.5" /> {entry.streak} streak
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="party-player-score text-3xl font-black text-cyan-200">{entry.score}</p>
                      {entry.lastRoundPoints > 0 && (
                        <p className="text-xs font-black text-emerald-300">
                          +{entry.lastRoundPoints} this round
                        </p>
                      )}
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ── PHASE 5: FINAL PODIUM / RESULTS ── */}
        {phase === "results" && (
          <section className="party-results mx-auto w-full max-w-5xl space-y-8 rounded-3xl border-2 border-amber-300/45 bg-slate-900/90 p-6 text-center sm:p-10">
            <div>
              <Crown className="mx-auto h-16 w-16 text-amber-300" />
              <p className="mt-2 text-xs font-black uppercase tracking-widest text-amber-300">
                Audience Party Complete
              </p>
              <h1 className="mt-1 text-4xl font-black text-white sm:text-5xl">
                {leaderboard[0] ? `${leaderboard[0].name} wins!` : "Quiz Complete!"}
              </h1>
            </div>

            {/* Top 3 Podium */}
            {leaderboard.length > 0 && (
              <div className="party-podium mx-auto grid max-w-3xl gap-4 sm:grid-cols-3 sm:items-end">
                {/* 2nd place */}
                {leaderboard[1] && (
                  <div className="order-2 rounded-3xl border border-cyan-300/40 bg-cyan-300/10 p-5 sm:order-1">
                    <p className="party-place text-sm font-black uppercase tracking-wider text-cyan-200">
                      2nd Place
                    </p>
                    <p className="party-player-name mt-2 truncate text-2xl font-black text-white">
                      {leaderboard[1].name}
                    </p>
                    <p className="party-player-score mt-1 text-3xl font-black text-cyan-200">
                      {leaderboard[1].score}
                    </p>
                    <p className="mt-1 text-xs font-bold text-slate-300">
                      {leaderboard[1].correctCount} / {totalQ} right
                    </p>
                  </div>
                )}

                {/* 1st place */}
                <div className="order-1 rounded-3xl border-2 border-amber-300 bg-amber-300/15 p-6 shadow-[0_0_40px_rgba(252,211,77,0.2)] sm:order-2 sm:py-8">
                  <p className="party-place text-sm font-black uppercase tracking-wider text-amber-200">
                    1st Place
                  </p>
                  <p className="party-player-name mt-2 truncate text-3xl font-black text-white">
                    {leaderboard[0].name}
                  </p>
                  <p className="party-player-score mt-1 text-4xl font-black text-amber-300">{leaderboard[0].score}</p>
                  <p className="mt-1 text-xs font-bold text-amber-100/80">
                    {leaderboard[0].correctCount} / {totalQ} right
                  </p>
                </div>

                {/* 3rd place */}
                {leaderboard[2] && (
                  <div className="order-3 rounded-3xl border border-emerald-300/35 bg-emerald-300/10 p-5">
                    <p className="party-place text-sm font-black uppercase tracking-wider text-emerald-200">
                      3rd Place
                    </p>
                    <p className="party-player-name mt-2 truncate text-2xl font-black text-white">
                      {leaderboard[2].name}
                    </p>
                    <p className="party-player-score mt-1 text-3xl font-black text-emerald-200">
                      {leaderboard[2].score}
                    </p>
                    <p className="mt-1 text-xs font-bold text-slate-300">
                      {leaderboard[2].correctCount} / {totalQ} right
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Full Standings (4th onwards) */}
            {leaderboard.length > 3 && (
              <div className="party-standings mx-auto max-w-2xl space-y-2 text-left">
                <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                  Full standings
                </p>
                <div className="party-standings-list max-h-60 space-y-2 overflow-y-auto pr-1">
                  {leaderboard.slice(3).map((entry) => (
                    <div
                      key={entry.playerId}
                      className="party-standings-row flex min-w-0 items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 px-4 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="w-8 text-sm font-black text-slate-400">#{entry.rank}</span>
                        <span className="party-standings-name truncate font-black text-white">{entry.name}</span>
                      </div>
                      <span className="shrink-0 font-black text-cyan-200">
                        {entry.score} pts ({entry.correctCount}/{totalQ})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button
                type="button"
                onClick={() => sendCommand({ action: "restartParty" })}
                className={`h-13 bg-emerald-300 px-6 text-lg font-black text-slate-950 ${H}`}
              >
                <RotateCcw className="mr-2 h-5 w-5" />
                Play again (same room)
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onReturnToSetup}
                className="h-13 border-white/20 px-6 text-base font-black text-white"
              >
                Game setup
              </Button>
              <Link to={backTo}>
                <Action type="button" className="h-13 px-6 text-base font-black">
                  {backLabel}
                </Action>
              </Link>
            </div>
          </section>
        )}
      </div>

      {phase !== "lobby" && (
        <footer className="party-stage-footer mt-auto border-t border-white/10 bg-slate-900/80 px-4 py-3 sm:px-6">
          <div className="mx-auto max-w-7xl xl:max-w-[160rem]">
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/10 bg-slate-950/45 px-3 py-2 sm:w-fit sm:px-4">
              <span className="mr-1 whitespace-nowrap text-xs font-black uppercase tracking-wider text-cyan-200 sm:text-sm">
                Presenter controls
              </span>
              <button
                type="button"
                disabled={wsStatus !== "open" || !canGoBack}
                onClick={() => sendCommand({ action: "undo" })}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm font-bold transition hover:border-amber-300/40 hover:bg-amber-300/10 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Undo2 className="h-4 w-4" />
                Undo <span className="text-xs text-slate-400">U / Backspace</span>
              </button>
              <button
                type="button"
                disabled={wsStatus !== "open" || !canRedo}
                onClick={() => sendCommand({ action: "redo" })}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm font-bold transition hover:border-amber-300/40 hover:bg-amber-300/10 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Redo2 className="h-4 w-4" />
                Redo <span className="text-xs text-slate-400">R</span>
              </button>
              <button
                type="button"
                disabled={wsStatus !== "open" || phase !== "voting"}
                onClick={() => sendCommand({ action: "togglePause" })}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm font-bold transition hover:border-cyan-300/40 hover:bg-cyan-300/10 disabled:cursor-not-allowed disabled:opacity-35"
              >
                {partyState?.paused ? (
                  <Play className="h-4 w-4" />
                ) : (
                  <Pause className="h-4 w-4" />
                )}
                {partyState?.paused ? "Resume" : "Pause"}{" "}
                <span className="text-xs text-slate-400">Space</span>
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Latecomer Join QR Modal */}
      {joinModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => setJoinModalOpen(false)}
        >
          <div
            className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-cyan-300/40 bg-[#0b182c] p-6 text-center shadow-2xl lg:max-w-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-black uppercase tracking-widest text-cyan-300">
                Join Audience Party
              </p>
              <button
                type="button"
                onClick={() => setJoinModalOpen(false)}
                aria-label="Close join QR code"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/10 text-slate-300 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto mt-4 inline-block max-w-full rounded-2xl bg-white p-3">
              {joinQrDataUrl ? (
                <img src={joinQrDataUrl} alt={`Join code ${joinCode}`} className="aspect-square w-56 max-w-full lg:w-[min(55vh,40rem)]" />
              ) : (
                <div className="flex aspect-square w-56 max-w-full items-center justify-center text-sm font-bold text-slate-500 lg:w-[min(55vh,40rem)]" role="status">
                  {joinQrError ? "QR code unavailable. Use the room code below." : "Generating QR…"}
                </div>
              )}
            </div>
            <p className="mt-4 font-mono text-5xl font-black tracking-[0.22em] text-amber-300 lg:text-7xl">
              {joinCode}
            </p>
            <p className="mt-2 break-all text-xs text-slate-300 lg:text-lg">{joinUrl}</p>
            <div className="mt-5 flex justify-center gap-2">
              <Button
                type="button"
                onClick={() => copyText(joinUrl, "join")}
                className={`h-11 bg-cyan-300 px-5 font-black text-slate-950 ${H}`}
              >
                {copiedJoinUrl ? "Copied!" : "Copy join link"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Host Remote Control Modal */}
      {remoteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => setRemoteModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-cyan-300/40 bg-[#0b182c] p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-black uppercase tracking-widest text-cyan-300">
                Host Remote Control
              </p>
              <button
                type="button"
                onClick={() => setRemoteModalOpen(false)}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/10 text-slate-300 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-300">
              Scan on your phone or iPad (signed into your QuizSpark account) to pace this Audience
              Party remotely.
            </p>
            <div className="mx-auto mt-4 inline-block rounded-2xl bg-white p-3">
              {remoteQrDataUrl && (
                <img src={remoteQrDataUrl} alt="Host remote QR code" className="h-48 w-48" />
              )}
            </div>
            <p className="mt-3 break-all rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
              {remoteUrl}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <Button
                type="button"
                onClick={() => copyText(remoteUrl, "remote")}
                className={`h-11 bg-cyan-300 px-5 font-black text-slate-950 ${H}`}
              >
                {copiedRemoteUrl ? "Copied!" : "Copy remote link"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
