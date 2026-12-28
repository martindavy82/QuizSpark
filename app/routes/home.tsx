import { env } from "cloudflare:workers";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { motion } from "framer-motion";
import {
  Copy,
  Download,
  Globe,
  Link2,
  Lock,
  Pencil,
  Play,
  Plus,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Users,
} from "lucide-react";

import type { Route } from "./+types/home";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { getAiQuizEnabled } from "../lib/site-settings.server";
import { listPublicQuizzes, listUserQuizzes } from "../lib/quizzes.server";
import { listActiveUserSessions } from "../lib/sessions.server";
import {
  buildLibraryBackupExport,
  buildSingleQuizExport,
  formatEditedAt,
  isQuizPlayable,
  type Quiz,
  type QuizSessionSummary,
} from "../lib/quiz";
import {
  AI_QUIZ_DAILY_QUESTION_LIMIT,
  AI_QUIZ_DAILY_REQUEST_LIMIT,
} from "../lib/ai-quiz";
import { downloadJsonFile } from "../lib/sound.client";
import { warmOfflineQuizzes } from "../lib/offline.client";
import {
  Action,
  Button,
  Card,
  CardContent,
  DeleteDialog,
  H,
  Header,
  Notice,
  Primary,
  Shell,
  TopBar,
  Tooltip,
  TooltipButton,
} from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";
import { ShareModal } from "../components/ShareModal";

const WELCOME_SEEN_KEY = "quizspark-welcome-seen-session";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "QuizSpark | Free AI Quiz Maker & Live Quiz Games" },
    {
      name: "description",
      content:
        "Create quizzes with AI, host team quiz shows or let audiences join from their phones. Free quiz games for schools, churches, parties and events.",
    },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getAppUser(env as unknown as AuthEnv, request);
  if (user) {
    const [library, activeSessions, aiEnabled] = await Promise.all([
      listUserQuizzes(env.DB, user.id),
      listActiveUserSessions(env.DB, user.id),
      getAiQuizEnabled(env.DB),
    ]);
    return {
      user,
      aiEnabled,
      library,
      activeSessions,
      featuredPublic: [] as Awaited<ReturnType<typeof listPublicQuizzes>>,
    };
  }
  const featuredPublic = (await listPublicQuizzes(env.DB)).slice(0, 6);
  return {
    user: null,
    aiEnabled: false,
    library: [] as Quiz[],
    activeSessions: [] as QuizSessionSummary[],
    featuredPublic,
  };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const { showWelcome, openSettings } = useQuizSettings();
  const [showingWelcome, setShowingWelcome] = useState(false);

  const [library, setLibrary] = useState<Quiz[]>(loaderData.library);
  const [activeSessions, setActiveSessions] = useState<QuizSessionSummary[]>(
    loaderData.activeSessions,
  );
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("edited-desc");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Quiz | null>(null);
  const [lastDeleted, setLastDeleted] = useState<Quiz | null>(null);
  const [shareTarget, setShareTarget] = useState<Quiz | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [aiTopic, setAiTopic] = useState("");
  const [aiAudience, setAiAudience] = useState("");
  const [aiDifficulty, setAiDifficulty] = useState<"easy" | "mixed" | "challenging">("mixed");
  const [aiQuestionCount, setAiQuestionCount] = useState("5");
  const [aiError, setAiError] = useState<string | null>(null);

  const importRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLibrary(loaderData.library);
    setActiveSessions(loaderData.activeSessions);
  }, [loaderData.library, loaderData.activeSessions]);

  // Proactively cache the user's quizzes in the Service Worker for offline playback
  useEffect(() => {
    if (!loaderData.user || library.length === 0) return;
    warmOfflineQuizzes(library.map((q) => q.id));
  }, [loaderData.user, library]);

  useEffect(() => {
    if (!showWelcome || typeof window === "undefined") return;
    if (sessionStorage.getItem(WELCOME_SEEN_KEY)) return;
    sessionStorage.setItem(WELCOME_SEEN_KEY, "1");
    setShowingWelcome(true);
    const timer = setTimeout(() => setShowingWelcome(false), 4000);
    return () => clearTimeout(timer);
  }, [showWelcome]);

  const visibleLibrary = useMemo(() => {
    const term = search.trim().toLowerCase();
    return library
      .filter((q) => !term || `${q.title} ${q.description || ""}`.toLowerCase().includes(term))
      .sort((a, b) =>
        sort === "name-asc"
          ? a.title.localeCompare(b.title)
          : sort === "name-desc"
            ? b.title.localeCompare(a.title)
            : sort === "questions-desc"
              ? b.questions.length - a.questions.length
              : sort === "questions-asc"
                ? a.questions.length - b.questions.length
                : sort === "edited-asc"
                  ? new Date(a.editedAt).getTime() - new Date(b.editedAt).getTime()
                  : new Date(b.editedAt).getTime() - new Date(a.editedAt).getTime(),
      );
  }, [library, search, sort]);

  /* ── Animated 4-second welcome splash ── */
  if (showingWelcome) {
    return (
      <main
        onClick={() => setShowingWelcome(false)}
        className="relative grid min-h-screen cursor-pointer place-items-center overflow-hidden bg-[#071a3a] p-8"
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(14,165,233,.18),transparent_58%)]" />
        <motion.img
          src="/quizspark-logo.png"
          alt="QuizSpark"
          initial={{ scale: 0.08, opacity: 0, filter: "blur(18px)" }}
          animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
          transition={{ delay: 1, duration: 3, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full max-w-4xl select-none drop-shadow-[0_0_42px_rgba(56,189,248,.28)]"
        />
      </main>
    );
  }

  /* ── Guest landing view (not signed in) ── */
  if (!loaderData.user) {
    return (
      <Shell wide>
        <TopBar user={null} onOpenSettings={openSettings} />

        <section className="rounded-3xl border border-cyan-300/20 bg-slate-900/85 p-8 text-center shadow-[0_0_80px_rgba(34,211,238,.08)] sm:p-12">
          <img
            src="/quizspark-logo.png"
            alt="QuizSpark"
            className="mx-auto w-full max-w-md select-none drop-shadow-[0_0_32px_rgba(56,189,248,.25)]"
          />
          <h1 className="mt-5 text-3xl font-black text-cyan-300 sm:text-4xl">QuizSpark</h1>
          <p className="mx-auto mt-3 max-w-2xl text-xl text-slate-300">
            Create and host interactive quiz shows — your way. Play classic two-team quizzes or run
            an Audience Party, where players join from their phones. Present from the stage or
            control the show from a second device.
          </p>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-400">
            Create a free account to save quizzes and your question bank, resume games across
            devices, and share quizzes with other hosts.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Link to="/register">
              <Primary type="button">
                <Sparkles className="mr-2 h-5 w-5" />
                Create free account
              </Primary>
            </Link>
            <Link to="/login">
              <Action type="button" className="h-14 px-7 text-lg font-black">
                Sign in
              </Action>
            </Link>
            <Link to="/join">
              <Button
                type="button"
                className={`h-14 bg-emerald-300 px-7 text-lg font-black text-slate-950 ${H}`}
              >
                <Users className="mr-2 h-5 w-5" />
                Join live room
              </Button>
            </Link>
            <Link to="/explore">
              <Action type="button" className="h-14 px-7 text-lg font-black">
                <Globe className="mr-2 h-5 w-5" />
                Browse shared quizzes
              </Action>
            </Link>
          </div>
        </section>

        <section className="mt-10" aria-labelledby="features-heading">
          <h2 id="features-heading" className="text-center text-3xl font-black">
            Make a quiz your way
          </h2>
          <div className="mt-5 grid gap-5 md:grid-cols-3">
            <Card className="border-white/10 bg-slate-900/85 p-6">
              <Sparkles className="h-8 w-8 text-cyan-300" aria-hidden="true" />
              <h3 className="mt-4 text-xl font-black">Create with AI</h3>
              <p className="mt-2 text-slate-300">
                Give AI a topic to create an editable quiz draft. Check the questions and answers
                before playing or sharing. A free account is required; availability and daily limits apply.
              </p>
            </Card>
            <Card className="border-white/10 bg-slate-900/85 p-6">
              <Users className="h-8 w-8 text-emerald-300" aria-hidden="true" />
              <h3 className="mt-4 text-xl font-black">Play with your audience</h3>
              <p className="mt-2 text-slate-300">
                Host a live Audience Party and let players join and answer from their phones.
                Players don’t need an account.
              </p>
              <Link to="/audience-quiz" className="mt-4 inline-block font-black text-cyan-300 hover:text-yellow-300">
                How to host an audience quiz →
              </Link>
            </Card>
            <Card className="border-white/10 bg-slate-900/85 p-6">
              <Play className="h-8 w-8 text-amber-300" aria-hidden="true" />
              <h3 className="mt-4 text-xl font-black">Host a team quiz show</h3>
              <p className="mt-2 text-slate-300">
                Bring two teams together for a Classic quiz show, presented from your screen
                or controlled from a second device.
              </p>
            </Card>
          </div>
        </section>

        {loaderData.featuredPublic.length > 0 && (
          <section className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-cyan-300">
                  Community catalog
                </p>
                <h2 className="mt-1 text-3xl font-black">Play a shared quiz right now</h2>
              </div>
              <Link
                to="/explore"
                className="font-black text-cyan-300 transition hover:text-yellow-300"
              >
                View all shared quizzes →
              </Link>
            </div>
            <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {loaderData.featuredPublic.map((q) => (
                <Card key={q.id} className="border-white/10 bg-slate-900/85 text-white">
                  <CardContent className="p-6">
                    <p className="text-xs font-black uppercase text-cyan-300">
                      Shared by {q.authorName}
                    </p>
                    <h3 className="mt-2 text-2xl font-black">{q.title}</h3>
                    <p className="mt-2 min-h-12 text-slate-400">
                      {q.description || "No description provided."}
                    </p>
                    <div className="mt-5 flex justify-between text-sm font-bold text-slate-300">
                      <span>{q.questionCount} questions</span>
                      <span>{q.playCount} plays</span>
                    </div>
                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <Link to={`/share/${q.shareSlug}`}>
                        <Action type="button" className="w-full">
                          Details
                        </Action>
                      </Link>
                      <Link to={`/share/${q.shareSlug}/play`}>
                        <Button
                          type="button"
                          className={`w-full bg-emerald-300 font-black text-slate-950 ${H}`}
                        >
                          <Play className="mr-2 h-4 w-4" />
                          Play
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}
      </Shell>
    );
  }

  /* ── Signed-in user actions ── */
  async function handleNewQuiz() {
    setBusy(true);
    try {
      const res = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "create" }),
      });
      const data = (await res.json()) as { quiz?: Quiz; error?: string };
      if (res.ok && data.quiz) {
        navigate(`/quizzes/${data.quiz.id}/edit?tab=details`);
      } else {
        setNotice({ ok: false, text: data.error || "Could not create a new quiz." });
      }
    } catch {
      setNotice({ ok: false, text: "Network error creating quiz." });
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateAiQuiz() {
    setBusy(true);
    setAiError(null);
    try {
      const res = await fetch("/api/ai-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: aiTopic,
          audience: aiAudience,
          difficulty: aiDifficulty,
          questionCount: Number(aiQuestionCount),
        }),
      });
      const data = (await res.json()) as { quiz?: Quiz; error?: string };
      if (res.ok && data.quiz) {
        setAiDialogOpen(false);
        navigate(`/quizzes/${data.quiz.id}/edit`);
      } else {
        setAiError(data.error || "Could not create an AI quiz draft.");
      }
    } catch {
      setAiError("Network error creating the AI quiz draft.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicateQuiz(q: Quiz) {
    setBusy(true);
    try {
      const res = await fetch(`/api/quizzes/${q.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "duplicate" }),
      });
      const data = (await res.json()) as { quiz?: Quiz; error?: string };
      if (res.ok && data.quiz) {
        setLibrary((items) => [data.quiz!, ...items]);
        setNotice({ ok: true, text: `Duplicated “${q.title}”.` });
      } else {
        setNotice({ ok: false, text: data.error || "Could not duplicate quiz." });
      }
    } catch {
      setNotice({ ok: false, text: "Network error duplicating quiz." });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusy(true);
    try {
      const res = await fetch(`/api/quizzes/${target.id}`, { method: "DELETE" });
      if (res.ok) {
        setLibrary((items) => items.filter((x) => x.id !== target.id));
        setLastDeleted(target);
        setDeleteTarget(null);
      } else {
        setNotice({ ok: false, text: "Could not delete quiz." });
      }
    } catch {
      setNotice({ ok: false, text: "Network error deleting quiz." });
    } finally {
      setBusy(false);
    }
  }

  async function handleUndoDelete() {
    if (!lastDeleted) return;
    setBusy(true);
    try {
      const res = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "restore-single", quiz: lastDeleted }),
      });
      const data = (await res.json()) as { quiz?: Quiz; error?: string };
      if (res.ok && data.quiz) {
        setLibrary((items) => [data.quiz!, ...items]);
        setLastDeleted(null);
      } else {
        setNotice({ ok: false, text: data.error || "Could not restore deleted quiz." });
      }
    } catch {
      setNotice({ ok: false, text: "Network error restoring quiz." });
    } finally {
      setBusy(false);
    }
  }

  function handleExportQuiz(q: Quiz) {
    const { filename, payload, incompleteCount } = buildSingleQuizExport(q);
    downloadJsonFile(payload, filename);
    setNotice({
      ok: true,
      text: incompleteCount
        ? `Draft saved with ${incompleteCount} incomplete ${incompleteCount === 1 ? "question" : "questions"} preserved.`
        : "Quiz saved successfully.",
    });
  }

  function handleExportLibrary() {
    const { filename, payload } = buildLibraryBackupExport(library);
    downloadJsonFile(payload, filename);
    setNotice({
      ok: true,
      text: `Backup saved successfully for ${library.length} quizzes.`,
    });
  }

  async function handleImportQuiz(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text());
      const res = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "import", data: parsed }),
      });
      const data = (await res.json()) as {
        quiz?: Quiz;
        incompleteCount?: number;
        error?: string;
      };
      if (!res.ok || !data.quiz) {
        setNotice({ ok: false, text: data.error || "Import failed." });
      } else {
        setLibrary((items) => [data.quiz!, ...items]);
        const incomplete = data.incompleteCount ?? 0;
        setNotice({
          ok: true,
          text: incomplete
            ? `Imported draft “${data.quiz.title}”. ${incomplete} incomplete ${incomplete === 1 ? "question was" : "questions were"} preserved. Complete them before playing.`
            : `Imported “${data.quiz.title}”.`,
        });
      }
    } catch (error) {
      setNotice({
        ok: false,
        text: error instanceof Error ? error.message : "Could not import quiz file.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreLibrary(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const count = Array.isArray(parsed?.quizzes) ? parsed.quizzes.length : 0;
      if (
        !window.confirm(
          `Replace your current cloud library with ${count} quizzes from this backup?`,
        )
      ) {
        return;
      }
      setBusy(true);
      const res = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "restore-library", data: parsed }),
      });
      const data = (await res.json()) as { quizzes?: Quiz[]; error?: string };
      if (!res.ok || !data.quizzes) {
        setNotice({ ok: false, text: data.error || "Restore failed." });
      } else {
        setLibrary(data.quizzes);
        setLastDeleted(null);
        setNotice({ ok: true, text: `Restored ${data.quizzes.length} quizzes.` });
      }
    } catch (error) {
      setNotice({
        ok: false,
        text: error instanceof Error ? error.message : "Could not restore library backup.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAbandonSession(sessionId: string) {
    const res = await fetch(`/api/sessions/${sessionId}`, { method: "DELETE" });
    if (res.ok) {
      setActiveSessions((items) => items.filter((s) => s.id !== sessionId));
    }
  }

  function sessionResumeUrl(s: QuizSessionSummary) {
    if (loaderData.user && s.quizOwnerId === loaderData.user.id) {
      return `/quizzes/${s.quizId}/play?session=${encodeURIComponent(s.id)}`;
    }
    if (s.quizShareSlug) {
      return `/share/${s.quizShareSlug}/play?session=${encodeURIComponent(s.id)}`;
    }
    return `/quizzes/${s.quizId}/play?session=${encodeURIComponent(s.id)}`;
  }

  const activeSessionByQuizId = new Map(activeSessions.map((s) => [s.quizId, s]));

  /* ── Signed-in Quiz Library ── */
  return (
    <Shell wide>
      <TopBar user={loaderData.user} onOpenSettings={openSettings} />

      <Header
        title="Quiz library"
        subtitle="Create, find, sort, edit, share, import, export or play any saved quiz."
      />

      <p className="mt-3 max-w-3xl rounded-xl border border-cyan-300/20 bg-cyan-300/5 px-4 py-3 text-sm text-cyan-100">
        Your library is saved online to your QuizSpark account. Sign in on the web or desktop to
        access it.
      </p>

      {activeSessions.length > 0 && (
        <section className="mt-6 rounded-3xl border-2 border-emerald-300/35 bg-emerald-300/10 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-emerald-300">
                Active {activeSessions.length === 1 ? "game" : "games"} in progress
              </p>
              <p className="mt-1 text-sm text-slate-300">
                Synced to your account — resume right where you left off from any device.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {activeSessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-slate-950/60 p-4"
              >
                <div>
                  <h3 className="text-lg font-black text-white">{s.quizTitle}</h3>
                  {s.playMode === "party" ? (
                    <p className="mt-0.5 text-sm font-black text-emerald-300">
                      Audience Party · Code{" "}
                      <span className="font-mono tracking-widest text-amber-300">
                        {s.joinCode ?? "LIVE"}
                      </span>
                    </p>
                  ) : (
                    <p className="mt-0.5 text-sm font-bold text-cyan-200">
                      {s.blueTeamName} {s.blueScore} — {s.redScore} {s.redTeamName}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-slate-400">
                    Question {s.questionIndex + 1} of {s.totalQuestions} · Saved{" "}
                    {formatEditedAt(s.updatedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={sessionResumeUrl(s)}>
                    <Button
                      type="button"
                      className={`h-10 bg-emerald-300 font-black text-slate-950 ${H}`}
                    >
                      <Play className="mr-1.5 h-4 w-4" />
                      Resume stage
                    </Button>
                  </Link>
                  <Tooltip
                    tooltip="Use your phone or iPad to control this game while it is being presented."
                    align="right"
                  >
                    <Link
                      to={`/sessions/${encodeURIComponent(s.id)}/remote`}
                      className={`inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/10 bg-transparent px-4 py-2 font-bold text-white ${H}`}
                    >
                      <Smartphone className="mr-1.5 h-4 w-4" />
                      Remote
                    </Link>
                  </Tooltip>
                  <TooltipButton
                    type="button"
                    onClick={() => handleAbandonSession(s.id)}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-md border border-rose-300/30 bg-transparent px-3 py-2 text-sm font-bold text-rose-200 transition hover:bg-rose-400 hover:text-slate-950"
                    aria-label="End this game"
                    tooltip="End this game and remove its saved progress. The quiz itself will stay in your library."
                    align="right"
                  >
                    <Trash2 className="h-4 w-4 shrink-0" />
                    End this game
                  </TooltipButton>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <input
          className="editbox min-w-[220px] flex-1"
          placeholder="Search quizzes…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="editbox w-full sm:w-[210px]"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="edited-desc">Recently edited</option>
          <option value="edited-asc">Least recently edited</option>
          <option value="name-asc">Name: A to Z</option>
          <option value="name-desc">Name: Z to A</option>
          <option value="questions-desc">Most questions</option>
          <option value="questions-asc">Fewest questions</option>
        </select>
        <Action type="button" disabled={busy} onClick={() => importRef.current?.click()}>
          <Upload className="mr-2 h-4 w-4" />
          Import quiz
        </Action>
        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportQuiz}
          className="hidden"
        />
        <Primary type="button" className="w-56" disabled={busy} onClick={handleNewQuiz}>
          <Plus className="mr-2" />
          Create new quiz
        </Primary>
        {loaderData.aiEnabled && (
          <Button
            type="button"
            disabled={busy}
            onClick={() => setAiDialogOpen(true)}
            className="h-14 w-56 bg-amber-400 px-7 text-lg font-black text-slate-950 hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/30"
          >
            <Sparkles className="mr-2 h-6 w-6" />
            Create with AI
          </Button>
        )}
      </div>

      {notice && (
        <Notice ok={notice.ok} onClose={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-cyan-300/15 bg-slate-900/60 p-4">
        <span className="mr-auto font-black text-cyan-200">Library backup and restore</span>
        <Tooltip
          tooltip="Download a backup file of your whole quiz library to this computer."
          align="left"
        >
          <Action type="button" onClick={handleExportLibrary}>
            <Download className="mr-2 h-4 w-4" />
            Back up library
          </Action>
        </Tooltip>
        <Tooltip
          tooltip="Choose a backup file from your computer to replace your current online library."
          align="right"
        >
          <Action type="button" disabled={busy} onClick={() => restoreRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" />
            Restore library
          </Action>
        </Tooltip>
        <input
          ref={restoreRef}
          type="file"
          accept=".json,application/json"
          onChange={handleRestoreLibrary}
          className="hidden"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-slate-400">
          {visibleLibrary.length} of {library.length} quizzes
        </p>
        {lastDeleted && (
          <Button
            type="button"
            disabled={busy}
            onClick={handleUndoDelete}
            variant="outline"
            className="border-amber-300/40 bg-amber-300/10 font-black text-amber-200"
          >
            <Undo2 className="mr-2 h-4 w-4" />
            Undo delete: {lastDeleted.title}
          </Button>
        )}
      </div>

      {visibleLibrary.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-white/10 bg-slate-900/70 p-10 text-center">
          <h2 className="text-2xl font-black">
            {library.length === 0 ? "Your quiz library is empty" : "No matching quizzes"}
          </h2>
          <p className="mt-2 text-slate-400">
            {library.length === 0
              ? "Create a new quiz, import an existing .quiz.json file, or copy one from Shared Quizzes."
              : "Try a different search term."}
          </p>
          {library.length === 0 && (
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Primary type="button" className="w-56" onClick={handleNewQuiz}>
                <Plus className="mr-2 h-5 w-5" />
                Create new quiz
              </Primary>
              {loaderData.aiEnabled && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => setAiDialogOpen(true)}
                  className="h-14 w-56 bg-amber-400 px-7 text-lg font-black text-slate-950 hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/30"
                >
                  <Sparkles className="mr-2 h-6 w-6" />
                  Create with AI
                </Button>
              )}
              <Link to="/explore">
                <Action type="button" className="h-14 px-6 font-black">
                  <Globe className="mr-2 h-4 w-4" />
                  Browse shared quizzes
                </Action>
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {visibleLibrary.map((q) => {
            const playable = isQuizPlayable(q);
            return (
              <Card key={q.id} className="border-white/10 bg-slate-900/85 text-white">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-black uppercase text-cyan-300">Saved quiz</p>
                    <VisibilityBadge visibility={q.visibility} />
                  </div>
                  <h2 className="mt-2 text-2xl font-black">{q.title}</h2>
                  <p className="mt-2 min-h-12 text-slate-400">
                    {q.description || "No description yet."}
                  </p>
                  <div className="mt-5 flex justify-between text-sm font-bold">
                    <span>{q.questions.length} questions</span>
                    <span>{formatEditedAt(q.editedAt)}</span>
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <Link to={`/quizzes/${q.id}/edit`}>
                      <Action type="button" className="w-full">
                        <Pencil className="mr-2 h-4 w-4" />
                        Edit quiz
                      </Action>
                    </Link>
                    <Button
                      type="button"
                      disabled={!playable}
                      onClick={() => {
                        const active = activeSessionByQuizId.get(q.id);
                        navigate(
                          active
                            ? `/quizzes/${q.id}/play?session=${encodeURIComponent(active.id)}`
                            : `/quizzes/${q.id}/play`,
                        );
                      }}
                      className={`bg-emerald-300 font-black text-slate-950 ${H}`}
                    >
                      <Play className="mr-2 h-4 w-4" />
                      {activeSessionByQuizId.has(q.id) ? "Resume" : "Play"}
                    </Button>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Action type="button" onClick={() => setShareTarget(q)}>
                      <Share2 className="mr-1 h-4 w-4" />
                      Share
                    </Action>
                    <Action type="button" disabled={busy} onClick={() => handleDuplicateQuiz(q)}>
                      <Copy className="mr-1 h-4 w-4" />
                      Duplicate
                    </Action>
                    <Action type="button" onClick={() => handleExportQuiz(q)}>
                      <Download className="mr-1 h-4 w-4" />
                      Export
                    </Action>
                    <Button
                      type="button"
                      onClick={() => setDeleteTarget(q)}
                      variant="outline"
                      className="border-rose-300/30 text-rose-200 hover:bg-rose-400 hover:text-slate-950"
                    >
                      <Trash2 className="mr-1 h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {deleteTarget && (
        <DeleteDialog
          title="Delete this quiz?"
          itemName={deleteTarget.title}
          cancel={() => setDeleteTarget(null)}
          confirm={handleConfirmDelete}
        />
      )}

      {aiDialogOpen && (
        <div
          className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-950/90 p-5"
          onClick={() => {
            if (!busy) setAiDialogOpen(false);
          }}
        >
          <div
            className="my-auto w-full max-w-xl rounded-3xl border border-cyan-300/25 bg-slate-900 p-6 text-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ai-quiz-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-cyan-300">
                  AI quiz draft
                </p>
                <h2 id="ai-quiz-dialog-title" className="mt-1 text-2xl font-black">
                  What should the quiz be about?
                </h2>
              </div>
              <Action type="button" disabled={busy} onClick={() => setAiDialogOpen(false)}>
                Close
              </Action>
            </div>

            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void handleGenerateAiQuiz();
              }}
            >
              <label className="block text-sm font-bold text-slate-200">
                Topic
                <input
                  autoFocus
                  required
                  maxLength={160}
                  className="editbox mt-2"
                  placeholder="e.g. space exploration, Tudor England, ocean animals"
                  value={aiTopic}
                  onChange={(event) => setAiTopic(event.target.value)}
                />
              </label>

              <label className="block text-sm font-bold text-slate-200">
                Audience (optional)
                <input
                  maxLength={100}
                  className="editbox mt-2"
                  placeholder="e.g. ages 9–11, families, quiz night"
                  value={aiAudience}
                  onChange={(event) => setAiAudience(event.target.value)}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-bold text-slate-200">
                  Difficulty
                  <select
                    className="editbox mt-2"
                    value={aiDifficulty}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === "easy" || value === "mixed" || value === "challenging") {
                        setAiDifficulty(value);
                      }
                    }}
                  >
                    <option value="easy">Gentle</option>
                    <option value="mixed">Mixed</option>
                    <option value="challenging">Challenging</option>
                  </select>
                </label>
                <label className="block text-sm font-bold text-slate-200">
                  Number of questions
                  <input
                    type="number"
                    min={2}
                    max={20}
                    step={1}
                    required
                    className="editbox mt-2"
                    value={aiQuestionCount}
                    onChange={(event) => setAiQuestionCount(event.target.value)}
                  />
                  <span className="mt-1 block text-xs text-slate-400">
                    Choose 2 to 20. Quizzes need at least 2 questions to play.
                  </span>
                </label>
              </div>

              <p className="rounded-xl border border-cyan-300/20 bg-cyan-300/5 p-3 text-sm text-slate-300">
                AI-created quizzes are saved as private drafts. Please check the questions and answers
                before playing or sharing; AI can make mistakes. Daily limit:{" "}
                {AI_QUIZ_DAILY_REQUEST_LIMIT} attempts or {AI_QUIZ_DAILY_QUESTION_LIMIT} requested
                questions, shared across all users.
              </p>

              {aiError && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-300/30 bg-rose-300/10 p-3 text-sm font-bold text-rose-200"
                >
                  {aiError}
                </p>
              )}

              <Primary type="submit" disabled={busy || !aiTopic.trim()} className="w-full">
                <Sparkles className="mr-2 h-4 w-4" />
                {busy ? "Creating your draft…" : "Create private draft"}
              </Primary>
            </form>
          </div>
        </div>
      )}

      {shareTarget && (
        <ShareModal
          quiz={shareTarget}
          onClose={() => setShareTarget(null)}
          onUpdated={(updated) => {
            setLibrary((items) => items.map((x) => (x.id === updated.id ? updated : x)));
            setShareTarget(updated);
          }}
        />
      )}
    </Shell>
  );
}

function VisibilityBadge({ visibility }: { visibility: Quiz["visibility"] }) {
  if (visibility === "public") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/40 bg-emerald-300/10 px-2.5 py-0.5 text-xs font-black text-emerald-200">
        <Globe className="h-3 w-3" /> Public
      </span>
    );
  }
  if (visibility === "unlisted") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-300/10 px-2.5 py-0.5 text-xs font-black text-amber-200">
        <Link2 className="h-3 w-3" /> Link shared
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-bold text-slate-400">
      <Lock className="h-3 w-3" /> Private
    </span>
  );
}
