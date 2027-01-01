import { env } from "cloudflare:workers";
import { useState } from "react";
import { Link, redirect, useNavigate } from "react-router";
import { ArrowLeft, Copy, Download, Play } from "lucide-react";

import type { Route } from "./+types/share.$slug";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { getSharedQuizBySlug } from "../lib/quizzes.server";
import { isUserBlocked } from "../lib/safety.server";
import { getActiveSessionForQuiz } from "../lib/sessions.server";
import { buildSingleQuizExport, formatEditedAt, isQuizPlayable, visibleChoices, type Quiz } from "../lib/quiz";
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
import { SharedQuizSafety } from "../components/SharedQuizSafety";

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `${loaderData.quiz.title} — QuizSpark` : "Shared Quiz — QuizSpark" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = params.slug;
  if (!slug) throw new Response("Not Found", { status: 404 });
  const quiz = await getSharedQuizBySlug(env.DB, slug);
  if (!quiz) throw new Response("Shared quiz not found", { status: 404 });
  const user = await getAppUser(env as unknown as AuthEnv, request);
  if (user && await isUserBlocked(env.DB, user.id, quiz.ownerId)) {
    throw redirect("/account?blocked=1#blocked-users");
  }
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

        <div className="text-sm text-slate-400">
          <span className="font-bold text-slate-300">Last updated:</span>{" "}
          {formatEditedAt(quiz.editedAt)}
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
        {user?.id !== quiz.ownerId && quiz.shareSlug && (
          <SharedQuizSafety
            slug={quiz.shareSlug}
            ownerName={quiz.ownerName || "QuizSpark Host"}
            signedIn={Boolean(user)}
            onBlocked={() => navigate("/explore", { state: { blocked: true } })}
          />
        )}
      </Panel>

      <section className="mt-8" aria-labelledby="shared-quiz-questions-title">
        <div>
          <h2 id="shared-quiz-questions-title" className="text-2xl font-black text-white">
            Questions and answers
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            This is a read-only preview. Open each answer to reveal the correct choice and
            explanation.
          </p>
        </div>

        <ol className="mt-5 space-y-4">
          {quiz.questions.map((question, questionIndex) => {
            const correctChoiceIndex = question.correctChoiceIndex;
            const hasCorrectChoice =
              correctChoiceIndex !== null &&
              Number.isInteger(correctChoiceIndex) &&
              correctChoiceIndex >= 0 &&
              correctChoiceIndex < question.choices.length;

            return (
              <li
                key={question.id}
                className="rounded-2xl border border-white/10 bg-slate-900/75 p-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wide text-cyan-300">
                    Question {questionIndex + 1}
                  </span>
                  {question.category.trim() && (
                    <span className="rounded-md border border-white/10 px-2 py-0.5 text-xs text-slate-400">
                      {question.category}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-lg font-bold text-white">{question.text}</p>

                <ol className="mt-4 grid gap-2 sm:grid-cols-2">
                  {visibleChoices(question.choices).map((choice, choiceIndex) => (
                    <li
                      key={`${question.id}-choice-${choiceIndex}`}
                      className="flex gap-2 rounded-xl border border-white/10 bg-slate-950/50 p-3 text-slate-200"
                    >
                      <span className="font-black text-cyan-300">
                        {String.fromCharCode(65 + choiceIndex)}.
                      </span>
                      <span>{choice}</span>
                    </li>
                  ))}
                </ol>

                <details className="mt-4 border-t border-white/10 pt-3">
                  <summary className="cursor-pointer font-bold text-cyan-200 hover:text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300">
                    Show answer
                  </summary>
                  <div className="mt-3 rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-3 text-sm">
                    {hasCorrectChoice ? (
                      <p className="font-bold text-emerald-200">
                        Correct answer: {question.choices[correctChoiceIndex]}
                      </p>
                    ) : (
                      <p className="font-bold text-slate-300">
                        No correct answer has been set for this question.
                      </p>
                    )}
                    {question.explanation && (
                      <p className="mt-2 text-slate-300">{question.explanation}</p>
                    )}
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
      </section>
    </Shell>
  );
}
