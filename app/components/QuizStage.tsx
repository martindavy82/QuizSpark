import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { motion } from "framer-motion";
import QRCode from "qrcode";
import {
  ArrowLeft,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Gift,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Smartphone,
  Sparkles,
  Target,
  Trash2,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from "lucide-react";

import {
  DEFAULT_PARTY_CONFIG,
  normalizePartyConfig,
  PARTY_QUESTION_TIMER_PRESETS,
  PARTY_SPEED_WINDOW_PRESETS,
  type PartyConfig,
  type PartyNameMode,
  type PartyScoringStyle,
  type PlayMode,
} from "../lib/party";
import {
  GAME_TIMES,
  chooseBalancedOrdinaryScore,
  computeFinaleTileValues,
  formatEditedAt,
  isQuizPlayable,
  makeTiles,
  normalizeRestoredSnapshot,
  shuffle,
  type GameSnapshot,
  type MysteryTile,
  type PersistedSessionState,
  type PlayPhase,
  type Quiz,
  type QuizSessionData,
  type ScoringMode,
  type StageScreen,
  type StarterTeam,
  type TeamId,
  type TeamState,
  type TeamsMap,
  type TilePhase,
  isTrueFalse,
  visibleChoices,
  type WrongMode,
} from "../lib/quiz";
import type {
  ClientToRoomMessage,
  LiveRoomState,
  RemoteCommand,
  RoomToClientMessage,
} from "../lib/realtime";
import {
  playCorrectSound,
  playIncorrectSound,
  playScoringSound,
  playTileRevealSound,
  unlockAudio,
} from "../lib/sound.client";
import {
  Action,
  Button,
  Choice,
  FullscreenToggle,
  H,
  Header,
  Message,
  Panel,
  Primary,
  Progress,
  SettingsCogButton,
  Shell,
  TooltipButton,
} from "./quizspark-ui";
import { PartyStageView } from "./PartyStageView";
import { useQuizSettings } from "./SettingsModal";
import { quizSparkUrl } from "../lib/quizspark-url";

type ManagedTimer = {
  callback: () => void;
  remainingMs: number;
  startedAt: number;
  handle: ReturnType<typeof setTimeout> | null;
};

type LocalSessionRecord = {
  starter: StarterTeam;
  scoringMode: ScoringMode;
  wrongMode: WrongMode;
  state: PersistedSessionState;
  updatedAt: string;
};

function localSessionKey(quizId: string) {
  return `quizspark-active-session-v1-${quizId}`;
}

export function QuizStage({
  quiz,
  canEdit,
  isSignedIn,
  initialActiveSession,
  autoResume = false,
  backTo,
  backLabel,
}: {
  quiz: Quiz;
  canEdit: boolean;
  isSignedIn: boolean;
  initialActiveSession: QuizSessionData | null;
  autoResume?: boolean;
  backTo: string;
  backLabel: string;
}) {
  const navigate = useNavigate();
  const {
    soundEnabled,
    soundVolume,
    openSettings,
    updateSoundEnabled,
    updateSoundVolume,
  } = useQuizSettings();

  const [activeSessionBanner, setActiveSessionBanner] = useState<QuizSessionData | null>(
    initialActiveSession,
  );
  const [localGuestSession, setLocalGuestSession] = useState<LocalSessionRecord | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(
    autoResume && initialActiveSession ? initialActiveSession.id : null,
  );
  const [syncState, setSyncState] = useState<"idle" | "syncing" | "saved" | "offline" | "error">("idle");
  const [controllerCount, setControllerCount] = useState(0);
  const [remoteModalOpen, setRemoteModalOpen] = useState(false);
  const [copiedRemoteUrl, setCopiedRemoteUrl] = useState(false);
  const [remoteQrDataUrl, setRemoteQrDataUrl] = useState<string | null>(null);

  const [screen, setScreen] = useState<StageScreen>("setup");
  const [playMode, setPlayMode] = useState<PlayMode>(
    autoResume && initialActiveSession?.playMode === "party" ? "party" : "classic",
  );
  const [partyConfig, setPartyConfig] = useState<PartyConfig>(
    autoResume && initialActiveSession?.partyConfig
      ? normalizePartyConfig(initialActiveSession.partyConfig)
      : { ...DEFAULT_PARTY_CONFIG },
  );
  const [partyJoinCode, setPartyJoinCode] = useState<string | null>(
    autoResume && initialActiveSession?.joinCode ? initialActiveSession.joinCode : null,
  );
  const [startingParty, setStartingParty] = useState(false);
  const [partyStartError, setPartyStartError] = useState<string | null>(null);
  const [starter, setStarter] = useState<StarterTeam>(quiz.starter);
  const [scoringMode, setScoringMode] = useState<ScoringMode>(quiz.scoringMode);
  const [wrongMode, setWrongMode] = useState<WrongMode>(quiz.wrongMode);
  const [teams, setTeams] = useState<TeamsMap>({
    blue: { id: "blue", name: "Blue Team", score: 0 },
    red: { id: "red", name: "Red Team", score: 0 },
  });
  const [activeTeam, setActiveTeam] = useState<TeamId>("blue");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [phase, setPhase] = useState<PlayPhase>("answering");
  const [wrongChoices, setWrongChoices] = useState<number[]>([]);
  const [wrongFlash, setWrongFlash] = useState<number | null>(null);
  const [tiles, setTiles] = useState<MysteryTile[]>(() => makeTiles(quiz.questions.length));
  const [finaleTileValues, setFinaleTileValues] = useState<Record<string, number>>({});
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [tilePhase, setTilePhase] = useState<TilePhase>("idle");
  const [pointsWon, setPointsWon] = useState<number | null>(null);
  const [celebratingTeam, setCelebratingTeam] = useState<TeamId | null>(null);
  const [readyForNext, setReadyForNext] = useState(false);
  const [history, setHistory] = useState<GameSnapshot[]>([]);
  const [future, setFuture] = useState<GameSnapshot[]>([]);
  const [paused, setPaused] = useState(false);

  const scoreBagRef = useRef<number[]>(shuffle([1, 2, 3, 4, 5, 6]));
  const timersRef = useRef<ManagedTimer[]>([]);
  const pausedRef = useRef(false);
  const hydratedRef = useRef(false);
  const stageWsRef = useRef<WebSocket | null>(null);
  const latestRoomStateRef = useRef<LiveRoomState | null>(null);
  const remoteCommandRef = useRef<(cmd: RemoteCommand) => void>(() => {});
  const latestPayloadRef = useRef<{
    sessionId: string | null;
    screen: StageScreen;
    starter: StarterTeam;
    scoringMode: ScoringMode;
    wrongMode: WrongMode;
    state: PersistedSessionState;
  } | null>(null);

  const quizReady = isQuizPlayable(quiz);
  const questions = quiz.questions;
  const question = questions[questionIndex];
  const finalQuestion = questionIndex === questions.length - 1;
  const fixedPoints = quiz.fixedPoints || 1;

  const winner =
    teams.blue.score === teams.red.score
      ? null
      : teams.blue.score > teams.red.score
        ? teams.blue
        : teams.red;

  const maximum = Math.max(
    1,
    teams.blue.score,
    teams.red.score,
    scoringMode === "standard" ? questions.length * fixedPoints : questions.length * 6,
  );

  const availableScores = scoringMode === "mystery" ? [1, 2, 3, 4, 5, 6] : [];
  const displayScores =
    finalQuestion && scoringMode === "mystery" && Object.keys(finaleTileValues).length === 2
      ? Object.values(finaleTileValues).sort((a, b) => a - b)
      : availableScores;

  /* ── Pause-aware timer manager ── */
  const clearGameTimers = useCallback(() => {
    for (const t of timersRef.current) {
      if (t.handle !== null) clearTimeout(t.handle);
    }
    timersRef.current = [];
  }, []);

  const scheduleGameTimeout = useCallback((callback: () => void, delay: number) => {
    const entry: ManagedTimer = {
      callback,
      remainingMs: delay,
      startedAt: Date.now(),
      handle: null,
    };
    const arm = () => {
      entry.startedAt = Date.now();
      entry.handle = setTimeout(() => {
        timersRef.current = timersRef.current.filter((item) => item !== entry);
        entry.callback();
      }, entry.remainingMs);
    };
    timersRef.current.push(entry);
    if (!pausedRef.current) arm();
  }, []);

  const setPausedState = useCallback((nextOrUpdater: boolean | ((prev: boolean) => boolean)) => {
    setPaused((prev) => {
      const next = typeof nextOrUpdater === "function" ? nextOrUpdater(prev) : nextOrUpdater;
      if (next === prev) return prev;
      pausedRef.current = next;
      const now = Date.now();
      if (next) {
        for (const t of timersRef.current) {
          if (t.handle !== null) {
            clearTimeout(t.handle);
            t.handle = null;
            t.remainingMs = Math.max(0, t.remainingMs - (now - t.startedAt));
          }
        }
      } else {
        for (const t of [...timersRef.current]) {
          if (t.handle === null) {
            t.startedAt = now;
            t.handle = setTimeout(() => {
              timersRef.current = timersRef.current.filter((item) => item !== t);
              t.callback();
            }, t.remainingMs);
          }
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    return () => clearGameTimers();
  }, [clearGameTimers]);

  /* ── Snapshot & Restore helpers ── */
  const captureGameSnapshot = useCallback(
    (overrides: Partial<GameSnapshot> = {}): GameSnapshot => ({
      screen,
      teams: {
        blue: { ...teams.blue },
        red: { ...teams.red },
      },
      activeTeam,
      questionIndex,
      selectedAnswer,
      phase,
      wrongChoices: [...wrongChoices],
      wrongFlash,
      tiles: tiles.map((tile) => ({ ...tile })),
      finaleTileValues: { ...finaleTileValues },
      selectedTileId,
      tilePhase,
      pointsWon,
      celebratingTeam,
      readyForNext,
      scoreBag: [...scoreBagRef.current],
      ...overrides,
    }),
    [
      activeTeam,
      celebratingTeam,
      finaleTileValues,
      phase,
      pointsWon,
      questionIndex,
      readyForNext,
      screen,
      selectedAnswer,
      selectedTileId,
      teams.blue,
      teams.red,
      tilePhase,
      tiles,
      wrongChoices,
      wrongFlash,
    ],
  );

  const pushGameSnapshot = () => {
    const snapshot = captureGameSnapshot();
    setHistory((items) => [...items.slice(-79), snapshot]);
    setFuture([]);
  };

  const restoreGameSnapshot = useCallback(
    (snapshot: GameSnapshot, opts?: { allowResults?: boolean }) => {
      clearGameTimers();
      const targetScreen =
        snapshot.screen === "results" && !opts?.allowResults ? "play" : snapshot.screen;
      setScreen(targetScreen === "setup" ? "play" : targetScreen);
      setTeams({
        blue: { ...snapshot.teams.blue },
        red: { ...snapshot.teams.red },
      });
      setActiveTeam(snapshot.activeTeam);
      setQuestionIndex(Math.min(snapshot.questionIndex, Math.max(0, questions.length - 1)));
      setSelectedAnswer(snapshot.selectedAnswer);
      setPhase(snapshot.phase);
      setWrongChoices([...snapshot.wrongChoices]);
      setWrongFlash(snapshot.wrongFlash);
      setTiles(snapshot.tiles.map((tile) => ({ ...tile })));
      setFinaleTileValues({ ...snapshot.finaleTileValues });
      setSelectedTileId(snapshot.selectedTileId);
      setTilePhase(snapshot.tilePhase);
      setPointsWon(snapshot.pointsWon);
      setCelebratingTeam(snapshot.celebratingTeam);
      setReadyForNext(snapshot.readyForNext);
      scoreBagRef.current = [...snapshot.scoreBag];
    },
    [clearGameTimers, questions.length],
  );

  const resumeFromSessionData = useCallback(
    (sess: QuizSessionData) => {
      setSessionId(sess.id);
      if (sess.playMode === "party" && sess.joinCode) {
        setPlayMode("party");
        setPartyJoinCode(sess.joinCode);
        setPartyConfig(normalizePartyConfig(sess.partyConfig));
        setScreen("play");
        setSyncState("saved");
        if (typeof window !== "undefined") {
          const url = new URL(window.location.href);
          url.searchParams.set("session", sess.id);
          url.searchParams.delete("resume");
          window.history.replaceState({}, "", url.toString());
        }
        return;
      }

      const normalized = normalizeRestoredSnapshot(
        sess.state.snapshot,
        questions.length,
        sess.scoringMode,
      );
      setPlayMode("classic");
      setPartyJoinCode(null);
      setStarter(sess.starter);
      setScoringMode(sess.scoringMode);
      setWrongMode(sess.wrongMode);
      setHistory(sess.state.history || []);
      setFuture(sess.state.future || []);
      restoreGameSnapshot(normalized, { allowResults: sess.status === "completed" });
      setPausedState(false);
      setSyncState("saved");
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("session", sess.id);
        url.searchParams.delete("resume");
        window.history.replaceState({}, "", url.toString());
      }
    },
    [questions.length, restoreGameSnapshot, setPausedState],
  );

  const resumeFromLocalGuest = useCallback(
    (rec: LocalSessionRecord) => {
      const normalized = normalizeRestoredSnapshot(
        rec.state.snapshot,
        questions.length,
        rec.scoringMode,
      );
      setStarter(rec.starter);
      setScoringMode(rec.scoringMode);
      setWrongMode(rec.wrongMode);
      setHistory(rec.state.history || []);
      setFuture(rec.state.future || []);
      restoreGameSnapshot(normalized);
      setPausedState(false);
    },
    [questions.length, restoreGameSnapshot, setPausedState],
  );

  /* ── Auto-resume from D1 session or check guest localStorage on mount ── */
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    if (autoResume && initialActiveSession) {
      resumeFromSessionData(initialActiveSession);
      return;
    }

    if (!isSignedIn && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(localSessionKey(quiz.id));
        if (raw) {
          const parsed = JSON.parse(raw) as LocalSessionRecord;
          if (parsed?.state?.snapshot && parsed.state.snapshot.screen === "play") {
            setLocalGuestSession(parsed);
            if (autoResume) resumeFromLocalGuest(parsed);
          }
        }
      } catch {
        /* ignore corrupt local session */
      }
    }
  }, [
    autoResume,
    initialActiveSession,
    isSignedIn,
    quiz.id,
    resumeFromLocalGuest,
    resumeFromSessionData,
  ]);

  /* ── Sync live state to D1 (signed-in) and localStorage (guest) ── */
  const currentSnapshot = captureGameSnapshot();
  latestPayloadRef.current = {
    sessionId,
    screen,
    starter,
    scoringMode,
    wrongMode,
    state: {
      snapshot: currentSnapshot,
      history,
      future,
    },
  };

  const flushSessionSync = useCallback(
    (opts?: { keepalive?: boolean; overrideScreen?: StageScreen }) => {
      const payload = latestPayloadRef.current;
      if (!payload) return;
      const effectiveScreen = opts?.overrideScreen ?? payload.screen;
      if (effectiveScreen === "setup") return;

      const snapshotToSave: GameSnapshot = {
        ...payload.state.snapshot,
        screen: effectiveScreen,
      };
      const stateToSave: PersistedSessionState = {
        snapshot: snapshotToSave,
        history: payload.state.history,
        future: payload.state.future,
      };

      // Always mirror active session locally so offline refreshes/reconnects never lose scores
      if (typeof window !== "undefined") {
        try {
          if (effectiveScreen === "results") {
            localStorage.removeItem(localSessionKey(quiz.id));
          } else {
            const rec: LocalSessionRecord = {
              starter: payload.starter,
              scoringMode: payload.scoringMode,
              wrongMode: payload.wrongMode,
              state: stateToSave,
              updatedAt: new Date().toISOString(),
            };
            localStorage.setItem(localSessionKey(quiz.id), JSON.stringify(rec));
          }
        } catch {
          /* ignore storage errors */
        }
      }

      if (!isSignedIn || !payload.sessionId) return;

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (!opts?.keepalive) setSyncState("offline");
        return;
      }

      const status = effectiveScreen === "results" ? "completed" : "active";
      if (!opts?.keepalive) setSyncState("syncing");
      fetch(`/api/sessions/${payload.sessionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        keepalive: Boolean(opts?.keepalive),
        body: JSON.stringify({
          status,
          totalQuestions: questions.length,
          state: stateToSave,
        }),
      })
        .then((res) => {
          if (!opts?.keepalive) setSyncState(res.ok ? "saved" : "error");
        })
        .catch(() => {
          if (!opts?.keepalive) {
            setSyncState(
              typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error",
            );
          }
        });
    },
    [isSignedIn, questions.length, quiz.id],
  );

  // Debounced auto-sync whenever live Classic play or results state changes
  useEffect(() => {
    if (screen === "setup" || playMode === "party") return;
    if (isSignedIn && !sessionId) return;
    const delay = screen === "results" ? 0 : 250;
    const t = setTimeout(() => {
      flushSessionSync();
    }, delay);
    return () => clearTimeout(t);
  }, [
    activeTeam,
    finaleTileValues,
    flushSessionSync,
    future,
    history,
    isSignedIn,
    phase,
    pointsWon,
    questionIndex,
    readyForNext,
    screen,
    selectedAnswer,
    selectedTileId,
    sessionId,
    teams,
    tilePhase,
    tiles,
    wrongChoices,
  ]);

  // Flush with keepalive on tab hide/close, and re-sync when connection comes back online
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        flushSessionSync({ keepalive: true });
      }
    };
    const onPageHide = () => flushSessionSync({ keepalive: true });
    const onOnline = () => flushSessionSync();
    const onOffline = () => setSyncState("offline");
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flushSessionSync]);

  /* ── Persist setup option tweaks for owned quizzes ── */
  const persistSetupOption = (
    patch: Partial<{ starter: StarterTeam; scoringMode: ScoringMode; wrongMode: WrongMode }>,
  ) => {
    if (!canEdit) return;
    fetch(`/api/quizzes/${quiz.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }).catch(() => {});
  };

  const resetTurn = () => {
    setSelectedAnswer(null);
    setPhase("answering");
    setWrongChoices([]);
    setWrongFlash(null);
    setSelectedTileId(null);
    setTilePhase("idle");
    setPointsWon(null);
    setCelebratingTeam(null);
    setReadyForNext(false);
  };

  const startGame = async () => {
    unlockAudio();
    const firstTeam: TeamId =
      starter === "random" ? (Math.random() < 0.5 ? "blue" : "red") : starter;
    const freshTeams: TeamsMap = {
      blue: { id: "blue", name: teams.blue.name.trim() || "Blue Team", score: 0 },
      red: { id: "red", name: teams.red.name.trim() || "Red Team", score: 0 },
    };
    const freshTiles = makeTiles(questions.length);
    const freshBag = shuffle([1, 2, 3, 4, 5, 6]);

    scoreBagRef.current = freshBag;
    clearGameTimers();
    setTeams(freshTeams);
    setActiveTeam(firstTeam);
    setQuestionIndex(0);
    setTiles(freshTiles);
    setFinaleTileValues({});
    setHistory([]);
    setFuture([]);
    setPausedState(false);
    resetTurn();
    setActiveSessionBanner(null);
    setLocalGuestSession(null);

    const initialSnapshot: GameSnapshot = {
      screen: "play",
      teams: freshTeams,
      activeTeam: firstTeam,
      questionIndex: 0,
      selectedAnswer: null,
      phase: "answering",
      wrongChoices: [],
      wrongFlash: null,
      tiles: freshTiles,
      finaleTileValues: {},
      selectedTileId: null,
      tilePhase: "idle",
      pointsWon: null,
      celebratingTeam: null,
      readyForNext: false,
      scoreBag: freshBag,
    };

    if (playMode === "party") {
      if (!isSignedIn) {
        setPartyStartError("Sign in to host a live Audience Party room.");
        return;
      }
      setPartyStartError(null);
      setStartingParty(true);
      setSyncState("syncing");
      try {
        const res = await fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            quizId: quiz.id,
            playMode: "party",
            partyConfig,
            starter,
            scoringMode,
            wrongMode,
            blueTeamName: freshTeams.blue.name,
            redTeamName: freshTeams.red.name,
            activeTeam: firstTeam,
            state: { snapshot: initialSnapshot, history: [], future: [] },
          }),
        });
        const data = (await res.json()) as { session?: QuizSessionData; error?: string };
        if (res.ok && data.session && data.session.joinCode) {
          setSessionId(data.session.id);
          setPartyJoinCode(data.session.joinCode);
          setSyncState("saved");
          setScreen("play");
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.set("session", data.session.id);
            url.searchParams.delete("resume");
            window.history.replaceState({}, "", url.toString());
          }
        } else {
          setSyncState("error");
          setPartyStartError(data.error || "Could not start Audience Party room.");
        }
      } catch {
        setSyncState("error");
        setPartyStartError("Could not reach the server. Check your connection and try again.");
      } finally {
        setStartingParty(false);
      }
      return;
    }

    setPartyJoinCode(null);
    if (typeof window !== "undefined") window.scrollTo(0, 0);
    setScreen("play");

    if (isSignedIn) {
      setSyncState("syncing");
      try {
        const res = await fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            quizId: quiz.id,
            starter,
            scoringMode,
            wrongMode,
            blueTeamName: freshTeams.blue.name,
            redTeamName: freshTeams.red.name,
            activeTeam: firstTeam,
            state: { snapshot: initialSnapshot, history: [], future: [] },
          }),
        });
        const data = (await res.json()) as { session?: QuizSessionData };
        if (res.ok && data.session) {
          setSessionId(data.session.id);
          setSyncState("saved");
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.set("session", data.session.id);
            url.searchParams.delete("resume");
            window.history.replaceState({}, "", url.toString());
          }
        } else {
          setSyncState("error");
        }
      } catch {
        setSyncState("error");
      }
    } else {
      fetch(`/api/quizzes/${quiz.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "record-play" }),
      }).catch(() => {});
    }
  };

  const discardActiveSession = async () => {
    if (activeSessionBanner) {
      await fetch(`/api/sessions/${activeSessionBanner.id}`, { method: "DELETE" }).catch(
        () => {},
      );
      setActiveSessionBanner(null);
      setSessionId(null);
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem(localSessionKey(quiz.id));
      setLocalGuestSession(null);
    }
  };

  const suspendAndReturnToEdit = () => {
    clearGameTimers();
    setPausedState(true);
    flushSessionSync({ keepalive: true });
    const query = new URLSearchParams({ q: String(questionIndex), returnToGame: "1" });
    if (sessionId) query.set("session", sessionId);
    navigate(`/quizzes/${quiz.id}/edit?${query.toString()}`);
  };

  const awardPoints = (points: number, beforeScoreSnapshot?: GameSnapshot) => {
    const snapshot = beforeScoreSnapshot || captureGameSnapshot();
    setHistory((items) => {
      const previous = items.at(-1);
      const sameVisibleState =
        previous &&
        previous.questionIndex === snapshot.questionIndex &&
        previous.activeTeam === snapshot.activeTeam &&
        previous.phase === snapshot.phase &&
        previous.selectedAnswer === snapshot.selectedAnswer &&
        previous.selectedTileId === snapshot.selectedTileId &&
        previous.tilePhase === snapshot.tilePhase &&
        previous.teams.blue.score === snapshot.teams.blue.score &&
        previous.teams.red.score === snapshot.teams.red.score;
      return sameVisibleState ? items : [...items.slice(-79), snapshot];
    });
    const id = activeTeam;
    setPointsWon(points);
    setCelebratingTeam(id);
    scheduleGameTimeout(() => {
      playScoringSound();
      setTeams((a) => ({
        ...a,
        [id]: { ...a[id], score: a[id].score + points },
      }));
    }, GAME_TIMES.score);
    scheduleGameTimeout(() => {
      setCelebratingTeam(null);
      setReadyForNext(true);
    }, GAME_TIMES.finish);
    if (finalQuestion) {
      scheduleGameTimeout(() => setScreen("results"), GAME_TIMES.score + 5000);
    }
  };

  const selectAnswer = (index: number) => {
    if (
      phase !== "answering" ||
      wrongFlash !== null ||
      wrongChoices.includes(index) ||
      selectedAnswer === index ||
      (question && index >= visibleChoices(question.choices).length)
    ) {
      return;
    }
    pushGameSnapshot();
    setSelectedAnswer(index);
  };

  const checkAnswer = () => {
    if (
      paused ||
      selectedAnswer === null ||
      phase !== "answering" ||
      wrongFlash !== null ||
      !question
    ) {
      return;
    }
    pushGameSnapshot();
    const correct = selectedAnswer === question.correctChoiceIndex;
    if (!correct) playIncorrectSound();
    else playCorrectSound();

    if (!correct && wrongMode === "keep") {
      const wrong = selectedAnswer;
      setWrongFlash(wrong);
      scheduleGameTimeout(() => {
        setWrongChoices((a) => [...a, wrong]);
        setWrongFlash(null);
        setSelectedAnswer(null);
      }, GAME_TIMES.wrong);
      return;
    }

    if (!correct) {
      setPhase("incorrect");
      setReadyForNext(true);
      return;
    }

    setPhase("correct");
    scheduleGameTimeout(() => {
      if (scoringMode === "mystery") {
        setPhase("tiles");
      } else {
        setPhase("scoring");
        awardPoints(
          fixedPoints,
          captureGameSnapshot({
            phase: "correct",
            readyForNext: false,
            pointsWon: null,
            celebratingTeam: null,
          }),
        );
      }
    }, GAME_TIMES.correct);
  };

  const chooseTile = (tile: MysteryTile) => {
    if (tile.used || selectedTileId || tilePhase !== "idle") return;
    pushGameSnapshot();

    let points: number;
    if (finalQuestion && Number.isFinite(finaleTileValues[tile.id])) {
      points = finaleTileValues[tile.id];
    } else {
      const otherTeam: TeamId = activeTeam === "blue" ? "red" : "blue";
      const result = chooseBalancedOrdinaryScore({
        activeScore: teams[activeTeam].score,
        otherScore: teams[otherTeam].score,
        questionIndex,
        totalQuestions: questions.length,
        scoreBag: scoreBagRef.current,
      });
      points = result.score;
      scoreBagRef.current = result.nextBag;
    }

    playTileRevealSound();
    setSelectedTileId(tile.id);
    setTilePhase("letter");
    setTiles((a) =>
      a.map((t) => (t.id === tile.id ? { ...t, used: true, revealedPoints: points } : t)),
    );

    scheduleGameTimeout(() => setTilePhase("points"), GAME_TIMES.letter);
    scheduleGameTimeout(() => {
      setTilePhase("scoring");
      setPhase("scoring");
      const revealedTiles = tiles.map((item) =>
        item.id === tile.id ? { ...item, used: true, revealedPoints: points } : { ...item },
      );
      awardPoints(
        points,
        captureGameSnapshot({
          phase: "tiles",
          selectedTileId: tile.id,
          tilePhase: "points",
          tiles: revealedTiles,
          pointsWon: null,
          celebratingTeam: null,
          readyForNext: false,
        }),
      );
    }, GAME_TIMES.letter + GAME_TIMES.points);
  };

  const nextQuestion = () => {
    if (!readyForNext) return;
    pushGameSnapshot();
    if (finalQuestion) {
      setScreen("results");
      return;
    }

    const next = questionIndex + 1;
    const nextTeam: TeamId = activeTeam === "blue" ? "red" : "blue";

    if (next === questions.length - 1 && scoringMode === "mystery" && wrongMode === "keep") {
      const mapping = computeFinaleTileValues({
        leaderScore: teams[activeTeam].score,
        trailingScore: teams[nextTeam].score,
        availableTileIds: tiles.filter((t) => !t.used).map((t) => t.id),
      });
      setFinaleTileValues(mapping);
    }

    setActiveTeam(nextTeam);
    setQuestionIndex(next);
    resetTurn();
  };

  const undo = () => {
    const snapshot = history.at(-1);
    if (!snapshot) return;
    const current = captureGameSnapshot();
    setFuture((items) => [...items.slice(-79), current]);
    restoreGameSnapshot(snapshot);
    setHistory((items) => items.slice(0, -1));
  };

  const redo = () => {
    const snapshot = future.at(-1);
    if (!snapshot) return;
    const current = captureGameSnapshot();
    setHistory((items) => [...items.slice(-79), current]);
    restoreGameSnapshot(snapshot);
    setFuture((items) => items.slice(0, -1));
  };

  /* ── Generate QR code when the Remote Control modal is opened ── */
  useEffect(() => {
    if (!remoteModalOpen || !sessionId || typeof window === "undefined") return;
    const url = quizSparkUrl(
      `/sessions/${sessionId}/remote`,
      window.location.origin,
    );
    let cancelled = false;
    QRCode.toDataURL(url, {
      width: 220,
      margin: 2,
      color: { dark: "#07111f", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (!cancelled) setRemoteQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setRemoteQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [remoteModalOpen, sessionId]);

  /* ── Clean ref-backed keyboard listener ── */
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (screen !== "play" || playMode === "party" || e.repeat) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.closest('[role="dialog"]'))
    ) {
      return;
    }
    const k = String(e.key || "").toUpperCase();
    if (k === " ") {
      e.preventDefault();
      setPausedState((v) => !v);
      return;
    }
    if (paused) return;
    if (phase === "tiles" && tilePhase === "idle") {
      const t = tiles.find((x) => x.label === k && !x.used);
      if (t) {
        chooseTile(t);
        return;
      }
    }
    if (k === "U" || k === "BACKSPACE") {
      e.preventDefault();
      undo();
      return;
    }
    if (k === "R" || ((e.ctrlKey || e.metaKey) && k === "Y")) {
      e.preventDefault();
      redo();
      return;
    }
    if (phase === "answering") {
      const i = /^[A-D]$/.test(k)
        ? k.charCodeAt(0) - 65
        : /^[1-4]$/.test(k)
          ? Number(k) - 1
          : null;
      if (i !== null) selectAnswer(i);
    }
    if (k === "ENTER") {
      e.preventDefault();
      if (phase === "answering") checkAnswer();
      else if (readyForNext) nextQuestion();
    }
  };

  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandlerRef.current(e);
    document.addEventListener("keydown", listener, true);
    return () => document.removeEventListener("keydown", listener, true);
  }, []);

  /* ── Real-time QuizRoom Durable Object WebSocket (second-device remote control) ── */
  remoteCommandRef.current = (cmd: RemoteCommand) => {
    if (screen !== "play") return;
    if (cmd.action === "togglePause") {
      setPausedState((v) => !v);
      return;
    }
    if (paused) return;
    switch (cmd.action) {
      case "selectAnswer":
        selectAnswer(cmd.index);
        break;
      case "checkAnswer":
        checkAnswer();
        break;
      case "chooseTile": {
        const tile = tiles.find((t) => t.id === cmd.tileId && !t.used);
        if (tile && phase === "tiles" && tilePhase === "idle") {
          chooseTile(tile);
        }
        break;
      }
      case "nextQuestion":
        nextQuestion();
        break;
      case "undo":
        undo();
        break;
      case "redo":
        redo();
        break;
    }
  };

  const liveRoomState: LiveRoomState | null =
    isSignedIn && sessionId && screen !== "setup"
      ? {
          sessionId,
          quizId: quiz.id,
          quizTitle: quiz.title,
          totalQuestions: questions.length,
          scoringMode,
          wrongMode,
          paused,
          historyCount: history.length,
          futureCount: future.length,
          snapshot: currentSnapshot,
          currentQuestion: question
            ? {
                index: questionIndex,
                category: question.category,
                text: question.text,
                choices: question.choices,
                correctChoiceIndex: question.correctChoiceIndex,
                explanation: question.explanation,
              }
            : null,
          updatedAt: new Date().toISOString(),
        }
      : null;

  latestRoomStateRef.current = liveRoomState;

  // Connect WebSocket as "stage" while an authenticated Classic session is active
  useEffect(() => {
    if (
      !isSignedIn ||
      !sessionId ||
      screen === "setup" ||
      playMode === "party" ||
      typeof window === "undefined"
    ) {
      setControllerCount(0);
      return;
    }

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/api/sessions/${encodeURIComponent(sessionId)}/ws?role=stage`;
      const ws = new WebSocket(wsUrl);
      stageWsRef.current = ws;

      ws.addEventListener("open", () => {
        attempt = 0;
        const st = latestRoomStateRef.current;
        if (st) {
          const msg: ClientToRoomMessage = { type: "stage:state", state: st };
          ws.send(JSON.stringify(msg));
        }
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
          if (msg.type === "room:welcome" || msg.type === "room:presence") {
            setControllerCount(msg.presence.controllerCount);
          } else if (msg.type === "remote:command") {
            remoteCommandRef.current(msg.command);
          }
        } catch {
          /* ignore malformed frames */
        }
      });

      ws.addEventListener("close", () => {
        if (stageWsRef.current === ws) stageWsRef.current = null;
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closed) {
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
      if (stageWsRef.current) {
        try {
          stageWsRef.current.close(1000, "Stage unmounted");
        } catch {
          /* ignore */
        }
        stageWsRef.current = null;
      }
      setControllerCount(0);
    };
  }, [isSignedIn, playMode, screen === "setup", sessionId]);

  // Push live state to QuizRoom whenever stage state changes
  useEffect(() => {
    const ws = stageWsRef.current;
    const st = latestRoomStateRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !st) return;
    try {
      ws.send(JSON.stringify({ type: "stage:state", state: st } satisfies ClientToRoomMessage));
    } catch {
      /* ignore transient send error */
    }
  }, [
    activeTeam,
    celebratingTeam,
    finaleTileValues,
    future.length,
    history.length,
    paused,
    phase,
    pointsWon,
    questionIndex,
    readyForNext,
    screen,
    selectedAnswer,
    selectedTileId,
    teams,
    tilePhase,
    tiles,
    wrongChoices,
    wrongFlash,
  ]);

  /* ── Screen 1: Game Setup ── */
  if (screen === "setup") {
    const resumableCloud = activeSessionBanner;
    const resumableGuest = !isSignedIn ? localGuestSession : null;

    return (
      <Shell>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link to={backTo}>
              <Action type="button">
                <ArrowLeft className="mr-2 h-4 w-4" />
                {backLabel}
              </Action>
            </Link>
            {canEdit && (
              <Link to={`/quizzes/${quiz.id}/edit`}>
                <Action type="button">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to edit questions
                </Action>
              </Link>
            )}
          </div>
          <SettingsCogButton onClick={openSettings} />
        </div>

        <Header
          title="Game setup"
          subtitle={`${quiz.title} · ${questions.length} questions${quiz.ownerName && !canEdit ? ` · by ${quiz.ownerName}` : ""}`}
        />

        {(resumableCloud || resumableGuest) && (
          <section className="mt-6 rounded-3xl border-2 border-emerald-300/45 bg-emerald-300/10 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-emerald-300">
                  Active session in progress
                </p>
                {resumableCloud ? (
                  <>
                    <h2 className="mt-1 text-2xl font-black text-white">
                      {resumableCloud.playMode === "party"
                        ? `Audience Party · Code ${resumableCloud.joinCode ?? "LIVE"}`
                        : `${resumableCloud.blueTeamName} ${resumableCloud.blueScore} — ${resumableCloud.redScore} ${resumableCloud.redTeamName}`}
                    </h2>
                    <p className="mt-1 text-sm text-slate-300">
                      Question {resumableCloud.questionIndex + 1} of{" "}
                      {Math.max(questions.length, resumableCloud.totalQuestions)} · Last saved{" "}
                      {formatEditedAt(resumableCloud.updatedAt)} · Synced to your account
                    </p>
                  </>
                ) : (
                  resumableGuest && (
                    <>
                      <h2 className="mt-1 text-2xl font-black text-white">
                        {resumableGuest.state.snapshot.teams.blue.name}{" "}
                        {resumableGuest.state.snapshot.teams.blue.score} —{" "}
                        {resumableGuest.state.snapshot.teams.red.score}{" "}
                        {resumableGuest.state.snapshot.teams.red.name}
                      </h2>
                      <p className="mt-1 text-sm text-slate-300">
                        Question {resumableGuest.state.snapshot.questionIndex + 1} of{" "}
                        {questions.length} · Saved in this browser
                      </p>
                    </>
                  )
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  onClick={() =>
                    resumableCloud
                      ? resumeFromSessionData(resumableCloud)
                      : resumableGuest && resumeFromLocalGuest(resumableGuest)
                  }
                  className={`h-12 bg-emerald-300 px-6 text-base font-black text-slate-950 ${H}`}
                >
                  <Play className="mr-2 h-4 w-4" />
                  Resume game
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={discardActiveSession}
                  className="h-12 border-rose-300/35 text-rose-200 hover:bg-rose-400 hover:text-slate-950"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Discard
                </Button>
              </div>
            </div>
          </section>
        )}

        <Panel>
          <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
            <h3 className="text-lg font-black text-cyan-200">Play mode</h3>
            <p className="mt-1 text-sm text-slate-400">
              Run a classic two-team stage show, or open a live Audience Party room where players
              join from their phones.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setPlayMode("classic");
                  setPartyStartError(null);
                }}
                className={`cursor-pointer rounded-xl border p-4 text-left transition ${
                  playMode === "classic"
                    ? "border-cyan-300 bg-cyan-300/15"
                    : "border-white/10 hover:border-cyan-300/40"
                }`}
              >
                <span className="flex items-center gap-2 font-black text-white">
                  <Sparkles className="h-5 w-5 text-cyan-300" /> Classic (2 Teams)
                </span>
                <span className="mt-2 block text-sm text-slate-400">
                  Blue vs Red turn-based game show with Mystery Letters and Keep Trying.
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlayMode("party");
                  setPartyStartError(null);
                }}
                className={`cursor-pointer rounded-xl border p-4 text-left transition ${
                  playMode === "party"
                    ? "border-emerald-300 bg-emerald-300/15"
                    : "border-white/10 hover:border-emerald-300/40"
                }`}
              >
                <span className="flex items-center gap-2 font-black text-white">
                  <Users className="h-5 w-5 text-emerald-300" /> Audience Party (Live Phones)
                </span>
                <span className="mt-2 block text-sm text-slate-400">
                  Everyone joins via QR or 4-letter code (no login), answers on their phone, and
                  competes on a live host-paced leaderboard.
                </span>
              </button>
            </div>
          </section>

          {playMode === "party" ? (
            <div className="space-y-5">
              {!isSignedIn && (
                <div className="rounded-2xl border border-amber-300/40 bg-amber-300/10 p-4 text-sm text-amber-100">
                  <p className="font-black">Sign in required for Audience Party</p>
                  <p className="mt-1 text-amber-200/90">
                    Hosting a live room requires a free QuizSpark account so your room stays synced
                    across devices.{" "}
                    <Link to="/login" className="font-black text-white underline">
                      Sign in
                    </Link>
                  </p>
                </div>
              )}

              <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                <h3 className="text-lg font-black text-cyan-200">Audience scoring</h3>
                <p className="mt-1 text-sm text-slate-400">
                  With the timer off, you choose when to close voting. A selected timer closes
                  voting automatically when it runs out.
                </p>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPartyConfig((c) => ({ ...c, scoringStyle: "flat" as PartyScoringStyle }))
                    }
                    className={`cursor-pointer rounded-xl border p-4 text-left transition ${
                      partyConfig.scoringStyle === "flat"
                        ? "border-amber-300 bg-amber-300/15"
                        : "border-white/10 hover:border-cyan-300/40"
                    }`}
                  >
                    <span className="flex items-center gap-2 font-black text-white">
                      <Target className="h-5 w-5" /> Standard points
                    </span>
                    <span className="mt-2 block text-sm text-slate-400">
                      Every correct answer scores 10 points — no speed pressure.
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPartyConfig((c) => ({ ...c, scoringStyle: "speed" as PartyScoringStyle }))
                    }
                    className={`cursor-pointer rounded-xl border p-4 text-left transition ${
                      partyConfig.scoringStyle === "speed"
                        ? "border-amber-300 bg-amber-300/15"
                        : "border-white/10 hover:border-cyan-300/40"
                    }`}
                  >
                    <span className="flex items-center gap-2 font-black text-white">
                      <Zap className="h-5 w-5" /> Speed-weighted points
                    </span>
                    <span className="mt-2 block text-sm text-slate-400">
                      10 base points plus up to 10 speed-bonus points for faster answers (late
                      correct answers still earn 10 points).
                    </span>
                  </button>
                </div>

                {partyConfig.scoringStyle === "speed" && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3">
                    <span className="text-sm font-bold text-slate-300">
                      Speed bonus window; points use the time of each player's final answer:
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {PARTY_SPEED_WINDOW_PRESETS.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() =>
                            setPartyConfig((c) => ({ ...c, speedWindowSeconds: sec }))
                          }
                          className={`h-9 cursor-pointer rounded-lg border px-3 text-sm font-black transition ${
                            partyConfig.speedWindowSeconds === sec
                              ? "border-amber-300 bg-amber-300 text-slate-950"
                              : "border-white/15 bg-slate-950/60 text-slate-200 hover:border-cyan-300/50"
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                <h3 className="text-lg font-black text-cyan-200">Question timer</h3>
                <p className="mt-1 text-sm text-slate-400">
                  Players can change their answer until time runs out. With the timer off, they can
                  change it until you close voting.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {[null, ...PARTY_QUESTION_TIMER_PRESETS].map((seconds) => (
                    <button
                      key={seconds ?? "off"}
                      type="button"
                      aria-pressed={partyConfig.questionTimerSeconds === seconds}
                      onClick={() =>
                        setPartyConfig((c) => ({ ...c, questionTimerSeconds: seconds }))
                      }
                      className={`h-10 cursor-pointer rounded-lg border px-4 text-sm font-black transition ${
                        partyConfig.questionTimerSeconds === seconds
                          ? "border-amber-300 bg-amber-300 text-slate-950"
                          : "border-white/15 bg-slate-950/60 text-slate-200 hover:border-cyan-300/50"
                      }`}
                    >
                      {seconds === null ? "Off" : `${seconds}s`}
                    </button>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                <h3 className="text-lg font-black text-cyan-200">Player names</h3>
                <p className="mt-1 text-sm text-slate-400">
                  Choose whether players get instant family-friendly auto-generated names or can
                  type their own.
                </p>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPartyConfig((c) => ({ ...c, nameMode: "auto" as PartyNameMode }))
                    }
                    className={`cursor-pointer rounded-xl border p-4 text-left transition ${
                      partyConfig.nameMode === "auto"
                        ? "border-emerald-300 bg-emerald-300/15"
                        : "border-white/10 hover:border-cyan-300/40"
                    }`}
                  >
                    <span className="font-black text-white">Auto-generated names only</span>
                    <span className="mt-2 block text-sm text-slate-400">
                      Zero typing &amp; guaranteed family-friendly (e.g. Cosmic Otter, Turbo Badger)
                      with a 1-tap reroll button.
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPartyConfig((c) => ({ ...c, nameMode: "custom" as PartyNameMode }))
                    }
                    className={`cursor-pointer rounded-xl border p-4 text-left transition ${
                      partyConfig.nameMode === "custom"
                        ? "border-emerald-300 bg-emerald-300/15"
                        : "border-white/10 hover:border-cyan-300/40"
                    }`}
                  >
                    <span className="font-black text-white">Allow custom names</span>
                    <span className="mt-2 block text-sm text-slate-400">
                      Pre-filled with a fun random name so players can join in one tap or type their
                      own name (you can kick anyone from the lobby).
                    </span>
                  </button>
                </div>
              </section>

              {partyStartError && (
                <div className="rounded-2xl border border-rose-300/40 bg-rose-400/10 p-4 text-sm font-bold text-rose-200">
                  {partyStartError}
                </div>
              )}
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                <h3 className="text-lg font-black text-cyan-200">Team names</h3>
                <p className="mt-1 text-sm text-slate-400">
                  Click or tap a team name below to change it.
                </p>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(["blue", "red"] as const).map((id) => (
                    <input
                      key={id}
                      className={`editbox border ${id === "red" ? "!border-rose-300" : "!border-cyan-300"}`}
                      value={teams[id].name}
                      onChange={(e) =>
                        setTeams((a) => ({
                          ...a,
                          [id]: { ...a[id], name: e.target.value },
                        }))
                      }
                    />
                  ))}
                </div>
              </section>

              <div className="space-y-5">
                <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                  <h3 className="text-lg font-black text-cyan-200">Starting team</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    Choose which team answers first, or let QuizSpark decide randomly.
                  </p>
                  <div className="mt-4 grid gap-3 md:grid-cols-3">
                    <Choice
                      active={starter === "blue"}
                      onClick={() => {
                        setStarter("blue");
                        persistSetupOption({ starter: "blue" });
                      }}
                    >
                      {teams.blue.name || "Blue Team"} starts
                    </Choice>
                    <Choice
                      active={starter === "red"}
                      onClick={() => {
                        setStarter("red");
                        persistSetupOption({ starter: "red" });
                      }}
                    >
                      {teams.red.name || "Red Team"} starts
                    </Choice>
                    <Choice
                      active={starter === "random"}
                      onClick={() => {
                        setStarter("random");
                        persistSetupOption({ starter: "random" });
                      }}
                    >
                      Choose starting team randomly
                    </Choice>
                  </div>
                </section>

                <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                  <h3 className="text-lg font-black text-cyan-200">Scoring</h3>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => {
                        setScoringMode("standard");
                        persistSetupOption({ scoringMode: "standard" });
                      }}
                      className={`cursor-pointer rounded-xl border p-4 text-left transition ${
                        scoringMode === "standard"
                          ? "border-amber-300 bg-amber-300/15"
                          : "border-white/10 hover:border-cyan-300/40"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-black">
                        <Target className="h-5 w-5" /> Standard scoring
                      </span>
                      <span className="mt-2 block text-sm text-slate-400">
                        Each correct answer scores 1 point. No mystery letters.
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScoringMode("mystery");
                        persistSetupOption({ scoringMode: "mystery" });
                      }}
                      className={`cursor-pointer rounded-xl border p-4 text-left transition ${
                        scoringMode === "mystery"
                          ? "border-amber-300 bg-amber-300/15"
                          : "border-white/10 hover:border-cyan-300/40"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-black">
                        <Gift className="h-5 w-5" /> Mystery scoring
                      </span>
                      <span className="mt-2 block text-sm text-slate-400">
                        After a correct answer, the team chooses a letter to reveal a mystery score.
                      </span>
                    </button>
                  </div>
                </section>

                <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="flex items-center gap-2 text-lg font-black text-cyan-200">
                        <RotateCcw className="h-5 w-5" /> Keep Trying
                      </h3>
                      <p className="mt-1 max-w-3xl text-sm text-slate-400">
                        {wrongMode === "keep"
                          ? "Teams continue guessing until the correct answer is found. Mystery games build towards a decisive two-letter finale where the trailing team has an equal chance of winning or losing."
                          : "A wrong answer ends the question immediately and scores no points. In Mystery games, there is no guaranteed finale outcome. The result depends entirely on the scores earned during play."}
                      </p>
                    </div>
                    <Button
                      type="button"
                      onClick={() => {
                        const next: WrongMode = wrongMode === "keep" ? "one" : "keep";
                        setWrongMode(next);
                        persistSetupOption({ wrongMode: next });
                      }}
                      variant="outline"
                      className={`min-w-44 font-black ${
                        wrongMode === "keep"
                          ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200"
                          : "border-white/15 bg-white/5 text-slate-300"
                      }`}
                    >
                      {wrongMode === "keep" ? "Keep Trying: On" : "Keep Trying: Off"}
                    </Button>
                  </div>
                </section>
              </div>
            </>
          )}

          {playMode === "classic" && (
            <div className="rounded-2xl border border-cyan-300/20 bg-slate-950/55 p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-lg font-black text-cyan-200">Sound controls</p>
                  <p className="mt-1 text-sm text-slate-400">
                    Sound is optional, adjustable, and remembered for next time.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => updateSoundEnabled(!soundEnabled)}
                  variant="outline"
                  className={`min-w-44 font-black ${
                    soundEnabled
                      ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200"
                      : "border-white/15 bg-white/5 text-slate-300"
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="mr-2 h-5 w-5" />
                  ) : (
                    <VolumeX className="mr-2 h-5 w-5" />
                  )}
                  {soundEnabled ? "Sound: On" : "Sound: Off"}
                </Button>
              </div>
              <div className="mt-5 grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                <label htmlFor="quiz-volume" className="font-black text-slate-200">
                  Volume
                </label>
                <input
                  id="quiz-volume"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={soundVolume}
                  disabled={!soundEnabled}
                  onChange={(e) => updateSoundVolume(Number(e.target.value))}
                  className="w-full accent-cyan-300 disabled:opacity-35"
                />
                <span className="min-w-14 text-right font-black text-cyan-200">
                  {Math.round(soundVolume * 100)}%
                </span>
              </div>
              <div className="mt-4 flex justify-end">
                <Button
                  type="button"
                  disabled={!soundEnabled || soundVolume === 0}
                  onClick={() => {
                    unlockAudio();
                    playCorrectSound();
                  }}
                  variant="outline"
                  className={`border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100 ${H}`}
                >
                  <Play className="mr-2 h-4 w-4" />
                  Test sound
                </Button>
              </div>
            </div>
          )}

          <Button
            type="button"
            disabled={!quizReady || startingParty || (playMode === "party" && !isSignedIn)}
            onClick={startGame}
            className="h-16 w-full bg-emerald-300 text-xl font-black text-slate-950 hover:bg-yellow-300"
          >
            {startingParty
              ? "Opening Audience Party room…"
              : playMode === "party"
                ? "Open Audience Party lobby"
                : resumableCloud || resumableGuest
                  ? "Start fresh quiz"
                  : "Start quiz"}
          </Button>
        </Panel>
      </Shell>
    );
  }

  /* ── Screen 1b: Audience Party Stage ── */
  if (playMode === "party" && sessionId && partyJoinCode) {
    return (
      <PartyStageView
        quiz={quiz}
        sessionId={sessionId}
        joinCode={partyJoinCode}
        partyConfig={partyConfig}
        backTo={backTo}
        backLabel={backLabel}
        onReturnToSetup={() => {
          setScreen("setup");
        }}
        onSyncSessionProgress={(nextQuestionIndex, completed) => {
          if (!isSignedIn || !sessionId) return;
          const snap = captureGameSnapshot({
            screen: completed ? "results" : "play",
            questionIndex: nextQuestionIndex,
          });
          fetch(`/api/sessions/${sessionId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              status: completed ? "completed" : "active",
              totalQuestions: questions.length,
              state: { snapshot: snap, history: [], future: [] },
            }),
          }).catch(() => {});
        }}
      />
    );
  }

  /* ── Screen 2: Results Celebration ── */
  if (screen === "results") {
    return (
      <>
        <div className="fixed right-6 top-6 z-[60]">
          <SettingsCogButton onClick={openSettings} />
        </div>
        <Results
          teams={teams}
          winner={winner}
          backLabel={backLabel}
          onHome={() => navigate(backTo)}
          onPlayAgain={() => {
            setSessionId(null);
            setScreen("setup");
          }}
        />
      </>
    );
  }

  if (!question) return null;

  /* ── Screen 3: Live Projector Stage ── */
  return (
    <main className="quiz-stage min-h-screen bg-[#07111f] p-3 text-white lg:h-screen lg:min-h-0 lg:overflow-y-auto lg:p-5">
      <div className="quiz-stage-grid grid gap-3 lg:min-h-full lg:grid-rows-[auto_minmax(max-content,1fr)_auto] lg:gap-4">
        <header className="rounded-2xl bg-slate-900/80 p-3 lg:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:justify-between">
            <div>
              <p className="quiz-stage-round font-black text-cyan-300">{question.category}</p>
              <p className="quiz-stage-progress mt-1 text-xl font-black leading-tight text-white lg:text-2xl">
                Question {questionIndex + 1} of {questions.length}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-start gap-2 lg:justify-end lg:gap-3">
              {isSignedIn && sessionId && (
                <TooltipButton
                  type="button"
                  onClick={() => setRemoteModalOpen(true)}
                  className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-black transition ${
                    controllerCount > 0
                      ? "border-emerald-300/50 bg-emerald-300/15 text-emerald-200 hover:bg-emerald-300 hover:text-slate-950"
                      : "border-cyan-300/30 bg-cyan-300/10 text-cyan-100 hover:bg-yellow-300 hover:text-slate-950"
                  }`}
                  tooltip="Control this live quiz from a second device signed into your account"
                  align="right"
                >
                  <Smartphone className="h-4 w-4" />
                  {controllerCount > 0
                    ? `Remote (${controllerCount})`
                    : "Remote"}
                </TooltipButton>
              )}
              {isSignedIn && syncState !== "idle" && (
                <span
                  className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold lg:inline-flex ${
                    syncState === "error"
                      ? "border-rose-300/30 bg-rose-300/10 text-rose-200"
                      : syncState === "offline"
                        ? "border-amber-300/35 bg-amber-300/10 text-amber-200"
                        : syncState === "syncing"
                          ? "border-amber-300/30 bg-amber-300/10 text-amber-200"
                          : "border-emerald-300/25 bg-emerald-300/10 text-emerald-200"
                  }`}
                  title="Your running score and progress are saved locally and synced to your account when online."
                >
                  {syncState === "offline" ? (
                    <CloudOff className="h-3.5 w-3.5" />
                  ) : (
                    <Cloud className="h-3.5 w-3.5" />
                  )}
                  {syncState === "error"
                    ? "Sync error"
                    : syncState === "offline"
                      ? "Offline · saved locally"
                      : syncState === "syncing"
                        ? "Syncing…"
                        : "Session saved"}
                </span>
              )}
              {canEdit ? (
                <Action type="button" onClick={suspendAndReturnToEdit}>
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Return to edit
                </Action>
              ) : (
                <Action
                  type="button"
                  onClick={() => {
                    clearGameTimers();
                    flushSessionSync({ keepalive: true });
                    navigate(backTo);
                  }}
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  {backLabel}
                </Action>
              )}
              <FullscreenToggle />
              <SettingsCogButton
                onClick={() => {
                  setPausedState(true);
                  openSettings();
                }}
              />
            </div>
          </div>
          <Progress value={((questionIndex + 1) / questions.length) * 100} />
        </header>

        <div className="quiz-stage-board grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-[minmax(0,15fr)_minmax(0,70fr)_minmax(0,15fr)] lg:gap-5">
          <div className="quiz-stage-scores col-span-2 grid grid-cols-2 gap-3 lg:contents">
            <div className="lg:col-start-1 lg:row-start-1">
              <Score
                team={teams.blue}
                active={activeTeam === "blue"}
                celebrating={celebratingTeam === "blue"}
                points={pointsWon}
                maximum={maximum}
              />
            </div>
            <div className="lg:col-start-3 lg:row-start-1">
              <Score
                team={teams.red}
                active={activeTeam === "red"}
                celebrating={celebratingTeam === "red"}
                points={pointsWon}
                maximum={maximum}
              />
            </div>
          </div>
          <section className={`quiz-stage-question relative col-span-2 min-h-0 rounded-3xl bg-slate-900/80 p-4 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:p-5 [@media(max-height:850px)]:p-4 [&:has(.mystery-overlay)>:not(.mystery-overlay)]:invisible ${phase === "answering" ? "quiz-stage-answering" : ""}`}>
            <p
              className={`text-center text-xl font-black lg:text-4xl ${
                activeTeam === "red" ? "text-rose-300" : "text-cyan-300"
              }`}
            >
              {teams[activeTeam].name} answering
            </p>
            <h1 className="mb-4 mt-4 text-center text-2xl font-black leading-tight [overflow-wrap:anywhere] lg:mt-4 lg:text-[clamp(2.5rem,3.2vw,4rem)]">
              {question.text}
            </h1>
            {phase === "answering" && (
              <p className="mb-3 text-center text-sm font-bold text-cyan-200 lg:mb-5 lg:text-base">
                Choose an answer: click it or press {isTrueFalse(question.choices) ? "A or B" : "A-D"}.
              </p>
            )}
            <div className="quiz-stage-choices grid grid-cols-2 gap-2 lg:gap-4">
              {visibleChoices(question.choices).map((choice, i) => {
                const wrong = wrongChoices.includes(i);
                const flash = wrongFlash === i;
                const correct = i === question.correctChoiceIndex;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={phase !== "answering" || wrong || wrongFlash !== null}
                    onClick={() => selectAnswer(i)}
                    className={`flex min-h-16 min-w-0 cursor-pointer items-center justify-center gap-2 break-words rounded-xl border p-2 text-base font-black transition [overflow-wrap:anywhere] disabled:cursor-not-allowed lg:min-h-24 lg:p-4 lg:text-[clamp(1.65rem,2.2vw,2.25rem)] [@media(max-height:700px)]:min-h-16 [@media(max-height:850px)]:min-h-20 [@media(max-height:850px)]:p-3 ${
                      selectedAnswer === i ? "border-cyan-300" : "border-white/10"
                    } ${flash ? "bg-rose-400/25" : ""} ${
                      phase === "correct" && correct ? "bg-emerald-300/25" : ""
                    } ${wrong ? "opacity-30" : ""}`}
                  >
                    {String.fromCharCode(65 + i)} · {choice}
                    {flash && <XCircle className="ml-auto" />}
                  </button>
                );
              })}
            </div>

            {phase === "answering" ? (
              <Button
                type="button"
                disabled={selectedAnswer === null}
                onClick={checkAnswer}
                className="mt-4 h-14 w-full bg-cyan-300 text-base font-black text-slate-950 hover:bg-yellow-300 lg:mt-5 lg:h-16 lg:text-xl"
              >
                Check answer or press Enter
              </Button>
            ) : phase === "correct" ? (
              <Message className="quiz-stage-feedback">Correct!</Message>
            ) : phase === "incorrect" ? (
              <>
                <Message className="quiz-stage-feedback">
                  Not this time. The answer is{" "}
                  {question.correctChoiceIndex !== null
                    ? question.choices[question.correctChoiceIndex]
                    : ""}
                  .
                </Message>
                <Button
                  type="button"
                  onClick={nextQuestion}
                  className={`mt-4 h-14 w-full bg-amber-300 text-base font-black text-slate-950 lg:mt-5 lg:h-16 lg:text-xl ${H}`}
                >
                  {finalQuestion ? "Show results or press Enter" : "Next question or press Enter"}
                </Button>
              </>
            ) : phase === "scoring" ? (
              <>
                <p className="quiz-stage-feedback mt-5 rounded-xl border border-white/15 p-4 text-center text-xl font-black text-emerald-100 lg:text-3xl 2xl:text-4xl">
                  Correct! {question.explanation}
                </p>
                {!finalQuestion && (
                  <Button
                    type="button"
                    disabled={!readyForNext}
                    onClick={nextQuestion}
                    className={`mt-4 h-14 w-full bg-amber-300 text-base font-black text-slate-950 lg:mt-5 lg:h-16 lg:text-xl ${H}`}
                  >
                    Next question or press Enter
                  </Button>
                )}
              </>
            ) : null}

            {phase === "tiles" && (
              <TileBoard
                tiles={tiles}
                selected={selectedTileId}
                phase={tilePhase}
                choose={chooseTile}
              />
            )}
          </section>
        </div>

        <footer className="quiz-stage-footer grid gap-3 rounded-xl bg-slate-900/80 px-3 py-3 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center lg:gap-6 lg:px-5 lg:py-0">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-slate-950/45 px-3 py-2 lg:gap-2.5 lg:px-4 lg:py-3">
            <span className="sr-only lg:not-sr-only lg:mr-1 lg:whitespace-nowrap lg:text-sm lg:font-black lg:uppercase lg:tracking-wider lg:text-cyan-200">
              Presenter controls
            </span>
            <button
              type="button"
              disabled={!history.length}
              onClick={undo}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 px-2 py-2 text-sm font-bold transition hover:border-amber-300/40 hover:bg-amber-300/10 disabled:cursor-not-allowed disabled:opacity-35 lg:gap-1.5 lg:px-3"
            >
              <Undo2 className="h-4 w-4" />
              Undo <span className="hidden text-xs text-slate-400 lg:inline">U / Backspace</span>
            </button>
            <button
              type="button"
              disabled={!future.length}
              onClick={redo}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 px-2 py-2 text-sm font-bold transition hover:border-amber-300/40 hover:bg-amber-300/10 disabled:cursor-not-allowed disabled:opacity-35 lg:gap-1.5 lg:px-3"
            >
              <Redo2 className="h-4 w-4" />
              Redo <span className="hidden text-xs text-slate-400 lg:inline">R</span>
            </button>
            <button
              type="button"
              onClick={() => setPausedState((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 px-2 py-2 text-sm font-bold transition hover:border-cyan-300/40 hover:bg-cyan-300/10 lg:gap-1.5 lg:px-3"
            >
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              {paused ? "Resume" : "Pause"} <span className="hidden text-xs text-slate-400 lg:inline">Space</span>
            </button>
          </div>
          <div className="flex min-w-0 flex-col items-center justify-center">
            {scoringMode === "mystery" && phase === "tiles" ? (
              <>
                <span className="mb-2 text-lg font-black uppercase tracking-wider text-amber-100">
                  Each mystery letter may reveal
                </span>
                <div className="flex justify-center gap-2 lg:gap-4">
                  {displayScores.map((score, i) => {
                    const revealedScore = selectedTileId
                      ? tiles.find((tile) => tile.id === selectedTileId)?.revealedPoints
                      : null;
                    const isRevealed = revealedScore === score;
                    return (
                      <motion.span
                        key={`${score}-${i}`}
                        animate={
                          isRevealed
                            ? {
                                scale: [1, 1.22, 1],
                                boxShadow: [
                                  "0 0 0 rgba(251,191,36,0)",
                                  "0 0 34px rgba(251,191,36,.95)",
                                  "0 0 0 rgba(251,191,36,0)",
                                ],
                              }
                            : {
                                scale: 1,
                                boxShadow: "0 0 0 rgba(251,191,36,0)",
                              }
                        }
                        transition={
                          isRevealed ? { duration: 0.8, repeat: 2 } : { duration: 0.2 }
                        }
                        className={`grid h-12 min-w-12 place-items-center rounded-xl border-2 px-2 text-xl font-black lg:h-16 lg:min-w-16 lg:rounded-2xl lg:px-4 lg:text-3xl ${
                          isRevealed
                            ? "border-yellow-200 bg-yellow-300 text-slate-950"
                            : "border-amber-300/50 bg-amber-300/10 text-amber-100"
                        }`}
                      >
                        {score}
                      </motion.span>
                    );
                  })}
                </div>
              </>
            ) : scoringMode === "standard" ? (
              <div className="text-center">
                <span className="block text-xs font-black uppercase tracking-wider text-slate-400 lg:text-sm">
                  Standard scoring
                </span>
                <span className="mt-1 block text-base font-black text-cyan-100 lg:text-lg">
                  Each correct answer scores {fixedPoints} {fixedPoints === 1 ? "point" : "points"}
                </span>
              </div>
            ) : (
              <div aria-hidden="true" />
            )}
          </div>
        </footer>

        {paused && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-[#07111f]/95 p-4 lg:p-6">
            <div className="text-center">
              <Pause className="mx-auto h-12 w-12 text-cyan-300 lg:h-16 lg:w-16" />
              <h1 className="mt-4 text-3xl font-black lg:text-5xl">Quiz paused</h1>
              <button
                type="button"
                onClick={() => setPausedState(false)}
                className="mt-7 cursor-pointer rounded-2xl border-2 border-cyan-300/50 bg-cyan-300 px-5 py-3 text-base font-black text-slate-950 transition hover:bg-yellow-300 lg:px-8 lg:py-4 lg:text-xl"
              >
                Click here to resume or press Space
              </button>
            </div>
          </div>
        )}

        {remoteModalOpen && sessionId && (
          <div className="fixed inset-0 z-[65] grid place-items-center bg-slate-950/90 p-5">
            <div
              className="w-full max-w-xl rounded-3xl border border-cyan-300/30 bg-slate-900 p-6 text-white shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="remote-control-title"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-black uppercase tracking-widest text-cyan-300">
                    Second-device remote
                  </p>
                  <h2 id="remote-control-title" className="mt-1 text-3xl font-black">
                    Control from your phone
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setRemoteModalOpen(false)}
                  className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl border border-white/10 hover:border-cyan-300/50"
                  aria-label="Close remote control info"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 grid gap-4 rounded-2xl border border-white/10 bg-slate-950/55 p-5 sm:grid-cols-[auto_1fr] sm:items-center">
                {remoteQrDataUrl && (
                  <div className="mx-auto rounded-2xl bg-white p-3 shadow-lg">
                    <img
                      src={remoteQrDataUrl}
                      alt="QR code to open QuizSpark Remote Control"
                      className="h-44 w-44 block"
                    />
                  </div>
                )}
                <div className="text-sm text-slate-300">
                  <p className="font-black text-white">
                    {controllerCount > 0
                      ? `${controllerCount} remote ${controllerCount === 1 ? "device is" : "devices are"} connected live.`
                      : "Scan with your phone or iPad camera"}
                  </p>
                  <p className="mt-2 leading-relaxed text-slate-400">
                    Scan this QR code on a phone or iPad signed into the same QuizSpark account (or
                    tap <strong className="text-cyan-200">Remote</strong> on your active game in the
                    Quiz Library) to control this presentation live.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <input
                  readOnly
                  value={
                    typeof window !== "undefined"
                      ? quizSparkUrl(
                          `/sessions/${sessionId}/remote`,
                          window.location.origin,
                        )
                      : `/sessions/${sessionId}/remote`
                  }
                  onFocus={(e) => e.currentTarget.select()}
                  className="editbox min-w-0 flex-1 py-2 text-sm"
                />
                <Button
                  type="button"
                  onClick={async () => {
                    const url =
                      typeof window !== "undefined"
                        ? quizSparkUrl(
                            `/sessions/${sessionId}/remote`,
                            window.location.origin,
                          )
                        : `/sessions/${sessionId}/remote`;
                    try {
                      await navigator.clipboard.writeText(url);
                      setCopiedRemoteUrl(true);
                      setTimeout(() => setCopiedRemoteUrl(false), 2000);
                    } catch {
                      /* ignore */
                    }
                  }}
                  className={`h-11 bg-cyan-300 font-black text-slate-950 ${H}`}
                >
                  {copiedRemoteUrl ? (
                    <>
                      <Check className="mr-1.5 h-4 w-4" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1.5 h-4 w-4" /> Copy link
                    </>
                  )}
                </Button>
              </div>

              <div className="mt-6 flex justify-end">
                <Action type="button" onClick={() => setRemoteModalOpen(false)}>
                  Done
                </Action>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function Results({
  teams,
  winner,
  backLabel,
  onHome,
  onPlayAgain,
}: {
  teams: TeamsMap;
  winner: TeamState | null;
  backLabel: string;
  onHome: () => void;
  onPlayAgain: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        onHome();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [onHome]);

  return (
    <main className="quiz-results relative min-h-screen overflow-y-auto bg-[#050b16] p-3 text-white lg:p-6">
      <div className="pointer-events-none absolute inset-0">
        {Array.from({ length: 28 }, (_, i) => (
          <motion.span
            key={i}
            className={`absolute rounded-full ${
              i % 3 === 0 ? "bg-amber-300" : i % 3 === 1 ? "bg-cyan-300" : "bg-rose-300"
            }`}
            style={{
              left: `${(i * 37) % 100}%`,
              top: `${(i * 53) % 100}%`,
              width: 6 + (i % 5) * 3,
              height: 6 + (i % 5) * 3,
            }}
            animate={{
              opacity: [0, 1, 0],
              scale: [0, 1.8, 0.3],
              y: [0, -35 - (i % 4) * 18],
            }}
            transition={{
              duration: 2.2 + (i % 5) * 0.25,
              delay: (i % 9) * 0.16,
              repeat: Infinity,
            }}
          />
        ))}
      </div>
      <div className="relative z-10 grid min-h-[calc(100vh-1.5rem)] place-items-center lg:min-h-[calc(100vh-3rem)]">
        <motion.div
          initial={{ opacity: 0, scale: 0.72 }}
          animate={{ opacity: 1, scale: 1 }}
          className="quiz-results-card w-full max-w-5xl rounded-3xl border border-amber-300/35 bg-slate-900/90 p-4 text-center shadow-[0_0_90px_rgba(251,191,36,.22)] lg:rounded-[2.5rem] lg:p-8"
        >
          <Sparkles className="mx-auto h-12 w-12 text-amber-300 lg:h-20 lg:w-20" />
          <motion.h1
            animate={{ scale: [1, 1.045, 1] }}
            transition={{ duration: 1.7, repeat: Infinity }}
            className="mt-4 break-words text-4xl font-black text-amber-100 lg:text-7xl"
          >
            {winner ? `${winner.name} wins!` : "It’s a draw!"}
          </motion.h1>
          <div className="mt-5 grid grid-cols-2 gap-3 lg:mt-9 lg:gap-6">
            {[teams.blue, teams.red].map((t) => (
              <div
                key={t.id}
                className={`rounded-2xl border-2 p-3 lg:rounded-3xl lg:p-7 ${
                  winner?.id === t.id
                    ? "border-amber-300 bg-amber-300/10"
                    : t.id === "red"
                      ? "border-rose-300/35"
                      : "border-cyan-300/35"
                }`}
              >
                <p
                  className={`quiz-results-name truncate text-sm font-black lg:text-3xl ${
                    t.id === "red" ? "text-rose-200" : "text-cyan-200"
                  }`}
                >
                  {t.name}
                </p>
                <p className="quiz-results-score mt-2 text-4xl font-black lg:text-8xl">{t.score}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-col justify-center gap-3 lg:mt-9 lg:flex-row lg:gap-4">
            <Action type="button" onClick={onPlayAgain} className="h-14 px-4 text-base font-black lg:px-7 lg:text-lg">
              <RotateCcw className="mr-2 h-5 w-5" />
              Play again
            </Action>
            <Primary type="button" className="w-full lg:w-auto" onClick={onHome}>
              {backLabel} or press Enter
            </Primary>
          </div>
        </motion.div>
      </div>
    </main>
  );
}

function TileBoard({
  tiles,
  selected,
  phase,
  choose,
}: {
  tiles: MysteryTile[];
  selected: string | null;
  phase: TilePhase;
  choose: (tile: MysteryTile) => void;
}) {
  const chosen = tiles.find((t) => t.id === selected);
  return (
    <div className="mystery-overlay absolute inset-0 z-40 flex flex-col rounded-3xl bg-[#03070d] p-3 lg:p-7">
      <h2 className="mystery-title text-center text-2xl font-black lg:text-4xl">
        {phase === "idle"
          ? "Choose a mystery tile"
          : phase === "letter"
            ? "You chose…"
            : "Points won!"}
      </h2>
      {phase === "idle" && (
        <p className="mt-2 text-center text-sm font-bold text-cyan-200 lg:mt-3 lg:text-lg">
          Choose a letter: click it or press the matching letter key
        </p>
      )}
      <div
        className={`mt-3 grid min-h-0 flex-1 auto-rows-fr gap-2 lg:mt-4 lg:gap-3 ${
          tiles.length > 16 ? "grid-cols-5" : tiles.length > 9 ? "grid-cols-4" : "grid-cols-3"
        }`}
      >
        {tiles.map((t) => (
          <motion.button
            key={t.id}
            type="button"
            disabled={t.used || Boolean(selected)}
            onClick={() => choose(t)}
            animate={t.id === selected ? { scale: 1.1 } : { scale: 1 }}
            className={`mystery-tile h-full min-h-0 cursor-pointer rounded-xl border border-white/15 text-2xl font-black disabled:cursor-not-allowed lg:text-4xl ${
              t.id === selected ? "bg-amber-300 text-slate-950" : t.used ? "opacity-20" : ""
            }`}
          >
            {t.id === selected
              ? phase === "letter"
                ? t.label
                : `+${t.revealedPoints ?? 0}`
              : t.used
                ? "Used"
                : t.label}
          </motion.button>
        ))}
      </div>
      {phase === "points" && (
        <p className="mt-2 text-center text-5xl font-black lg:mt-3 lg:text-7xl">
          +{chosen?.revealedPoints ?? 0}
        </p>
      )}
    </div>
  );
}

function Score({
  team,
  active,
  celebrating,
  points,
  maximum,
}: {
  team: TeamState;
  active: boolean;
  celebrating: boolean;
  points: number | null;
  maximum: number;
}) {
  const fill = Math.sqrt(Math.min(team.score / maximum, 1)) * 100;
  const isRed = team.id === "red";
  return (
    <motion.div
      animate={celebrating ? { scale: [1, 1.03, 1] } : { scale: 1 }}
      className={`relative min-w-0 overflow-hidden rounded-2xl border bg-slate-900/80 p-2 text-center transition-all duration-200 lg:h-full lg:rounded-3xl lg:p-5 [@media(max-height:850px)]:h-auto ${
        isRed ? "border-rose-300" : "border-cyan-300"
      } ${
        active
          ? isRed
            ? "border-4 shadow-[0_0_16px_rgba(253,164,175,0.4)]"
            : "border-4 shadow-[0_0_16px_rgba(103,232,249,0.4)]"
          : ""
      }`}
    >
      <h2 className="truncate text-base font-black lg:whitespace-normal lg:break-words lg:text-4xl lg:[overflow-wrap:anywhere]">{team.name}</h2>
      <motion.div
        animate={{ height: `${fill}%` }}
        transition={{ duration: 3 }}
        className={`absolute inset-x-0 bottom-0 ${isRed ? "bg-rose-400/30" : "bg-cyan-300/25"}`}
      />
      <p className="relative z-10 mt-2 text-3xl font-black lg:mt-24 lg:text-7xl 2xl:mt-32 2xl:text-8xl">{team.score}</p>
      {celebrating && <p className="relative z-10 text-2xl font-black lg:text-5xl">+{points}</p>}
    </motion.div>
  );
}
