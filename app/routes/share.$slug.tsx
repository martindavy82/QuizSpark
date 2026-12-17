import { env } from "cloudflare:workers";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowLeft, Copy, Download, Play } from "lucide-react";

import type { Route } from "./+types/share.$slug";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { getSharedQuizBySlug } from "../lib/quizzes.server";
import { getActiveSessionForQuiz } from "../lib/sessions.server";
import { buildSingleQuizExport, formatEditedAt, isQuizPlayable, type Quiz } from "../lib/quiz";
import { downloadJsonFile } from "../lib/sound.client";
import {
  Action,
  Button,
  H,
  Header,
  Notice,
  Panel,
  Shell,
  TopBar,
} from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `${loaderData.quiz.title} — QuizSpark` : "Shared Quiz — QuizSpark" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = params.slug;
  if (!slug) throw new Response("Not Found", { status: 404 });
  const quiz = await getSharedQuizBySlug(env.DB, slug);
  if (!quiz) throw new Response("Shared quiz not found", { status: 404 });
  const user = await getAppUser(env as unknown as AuthEnv, request);
  const activeSession = user ? await getActiveSessionForQuiz(env.DB, user.id, quiz.id) : null;
  return { user, quiz, activeSession };
}

export default function SharedQuizDetail({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const { openSettings } = useQuizSettings();
  const { quiz, user, activeSession } = loaderData;
  const [cloning, setCloning] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const playable = isQuizPlayable(quiz);
  const categories = Array.from(new Set(quiz.questions.map((q) => q.category.trim()).filter(Boolean)));

  async function handleCopyToLibrary() {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/share/${quiz.shareSlug}`)}`);
      return;
    }
    setCloning(true);
    try {
      const res = await fetch(`/api/quizzes/${quiz.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "clone" }),
      });
      const data = (await res.json()) as { quiz?: Quiz; error?: string };
      if (res.ok && data.quiz) {
        navigate(`/quizzes/${data.quiz.id}/edit`);
      } else {
        setNotice({ ok: false, text: data.error || "Could not copy quiz." });
      }
    } catch {
      setNotice({ ok: false, text: "Network error copying quiz." });
    } finally {
      setCloning(false);
    }
  }

  function handleExport() {
    const { payload, filename } = buildSingleQuizExport(quiz);
    downloadJsonFile(payload, filename);
    setNotice({ ok: true, text: "Quiz exported as .quiz.json." });
  }

  return (
    <Shell>
      <TopBar user={user} onOpenSettings={openSettings} />

      <div className="mb-5">
        <Link to="/explore">
          <Action type="button">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Shared quizzes
          </Action>
        </Link>
      </div>

      <Header
        title={quiz.title}
        subtitle={`Shared by ${quiz.ownerName || "QuizSpark Host"} · ${quiz.questions.length} questions · ${quiz.playCount} plays · ${quiz.cloneCount} copies`}
      />

      {notice && (
        <Notice ok={notice.ok} onClose={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}

      <Panel>
        <p className="text-lg text-slate-200">{quiz.description || "No description provided."}</p>

        {categories.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <span
                key={cat}
                className="rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-3 py-1 text-sm font-bold text-cyan-200"
              >
                {cat}
              </span>
            ))}
          </div>
        )}

        <div className="grid gap-3 text-sm text-slate-400 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-slate-950/50 p-4">
            <p className="text-xs font-black uppercase text-cyan-300">Default scoring</p>
            <p className="mt-1 font-bold text-white">
              {quiz.scoringMode === "mystery" ? "Mystery tiles" : "Standard (1 pt)"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/50 p-4">
            <p className="text-xs font-black uppercase text-cyan-300">Keep Trying</p>
            <p className="mt-1 font-bold text-white">
              {quiz.wrongMode === "keep" ? "On (decisive finale)" : "Off (one chance)"}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/50 p-4">
            <p className="text-xs font-black uppercase text-cyan-300">Last updated</p>
            <p className="mt-1 font-bold text-white">{formatEditedAt(quiz.editedAt)}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          {activeSession && (
            <Button
              type="button"
              onClick={() =>
                navigate(
                  `/share/${quiz.shareSlug}/play?session=${encodeURIComponent(activeSession.id)}`,
                )
              }
              className={`h-14 bg-emerald-300 px-8 text-lg font-black text-slate-950 ${H}`}
            >
              <Play className="mr-2 h-5 w-5" />
              Resume game ({activeSession.blueScore}–{activeSession.redScore})
            </Button>
          )}
          <Button
            type="button"
            disabled={!playable}
            onClick={() => navigate(`/share/${quiz.shareSlug}/play`)}
            className={`h-14 px-8 text-lg font-black text-slate-950 ${activeSession ? "bg-cyan-300" : "bg-emerald-300"} ${H}`}
          >
            <Play className="mr-2 h-5 w-5" />
            {activeSession ? "New game setup" : "Set up & play"}
          </Button>
          <Action
            type="button"
            disabled={cloning}
            onClick={handleCopyToLibrary}
            className="h-14 px-6 font-black"
          >
            <Copy className="mr-2 h-5 w-5" />
            {cloning ? "Copying…" : user ? "Copy to my library" : "Sign in to copy"}
          </Action>
          <Action type="button" onClick={handleExport} className="h-14 px-6 font-black">
            <Download className="mr-2 h-5 w-5" />
            Export .quiz.json
          </Action>
        </div>
      </Panel>
    </Shell>
  );
}
