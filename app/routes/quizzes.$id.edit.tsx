import { env } from "cloudflare:workers";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  FileText,
  Play,
  Plus,
  Share2,
  Trash2,
  Undo2,
} from "lucide-react";

import type { Route } from "./+types/quizzes.$id.edit";
import type { AuthEnv } from "../lib/auth.server";
import { requireUser } from "../lib/guards.server";
import { getQuizById } from "../lib/quizzes.server";
import { listUserBank } from "../lib/bank.server";
import { getActiveSessionForQuiz } from "../lib/sessions.server";
import {
  blankQuestion,
  isLikelyDuplicate,
  isTrueFalse,
  questionProblems,
  quizPlayabilityProblems,
  uid,
  visibleChoices,
  type BankQuestion,
  type Quiz,
  type QuizQuestion,
} from "../lib/quiz";
import { TrueFalseToggle } from "../components/TrueFalseToggle";
import {
  Action,
  Button,
  Field,
  H,
  Header,
  Notice,
  Panel,
  Primary,
  SettingsCogButton,
  Shell,
} from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";
import { QuestionBankModal } from "../components/QuestionBankModal";
import { ShareModal } from "../components/ShareModal";

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Edit ${loaderData.quiz.title || "Quiz"} — QuizSpark`
        : "Edit quiz — QuizSpark",
    },
  ];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(env as unknown as AuthEnv, request);
  const quizId = params.id;
  if (!quizId) throw new Response("Not Found", { status: 404 });
  const quiz = await getQuizById(env.DB, quizId);
  if (!quiz || quiz.ownerId !== user.id) {
    throw new Response("Quiz not found", { status: 404 });
  }
  const [bank, activeSession] = await Promise.all([
    listUserBank(env.DB, user.id),
    getActiveSessionForQuiz(env.DB, user.id, quiz.id),
  ]);
  return { quiz, bank, activeSession };
}

export default function EditQuiz({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { openSettings } = useQuizSettings();

  const activeSession = loaderData.activeSession;
  const sessionParam = searchParams.get("session") || activeSession?.id || null;
  const returnToGame = searchParams.get("returnToGame") === "1" || Boolean(activeSession);
  const initialTab = searchParams.get("tab") === "details" ? "details" : "editor";
  const initialQuestionIdx = Math.max(
    0,
    Math.min(
      Number(searchParams.get("q") || 0) || 0,
      Math.max(0, loaderData.quiz.questions.length - 1),
    ),
  );

  const [quizMeta, setQuizMeta] = useState<Quiz>(loaderData.quiz);
  const [tab, setTab] = useState<"details" | "editor">(initialTab);
  const [title, setTitle] = useState(loaderData.quiz.title);
  const [description, setDescription] = useState(loaderData.quiz.description);
  const [questions, setQuestions] = useState<QuizQuestion[]>(loaderData.quiz.questions);
  const [editIndex, setEditIndex] = useState(initialQuestionIdx);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [questionDeleteTarget, setQuestionDeleteTarget] = useState<{
    index: number;
    question: QuizQuestion;
  } | null>(null);
  const [lastDeletedQuestion, setLastDeletedQuestion] = useState<{
    index: number;
    question: QuizQuestion;
  } | null>(null);

  const [bank, setBank] = useState<BankQuestion[]>(loaderData.bank);
  const [bankOpen, setBankOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const draggedQuestionIdRef = useRef<string | null>(null);
  const [dragOverQuestionId, setDragOverQuestionId] = useState<string | null>(null);
  const isFirstRender = useRef(true);

  /* ── Debounced 600ms cloud auto-save to D1 ── */
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    setSaveState("saving");
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/quizzes/${quizMeta.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, description, questions }),
        });
        if (!res.ok) {
          setSaveState("error");
          return;
        }
        const data = (await res.json()) as { quiz?: Quiz };
        if (data.quiz) setQuizMeta(data.quiz);
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [title, description, questions, quizMeta.id]);

  const validations = useMemo(() => questions.map(questionProblems), [questions]);
  const complete = validations.filter((x) => x.length === 0).length;
  const playabilityProblems = useMemo(
    () => quizPlayabilityProblems({ title, questions }),
    [title, questions],
  );
  const currentQuizSnapshot: Quiz = { ...quizMeta, title, description, questions };
  const quizReady = playabilityProblems.length === 0;
  const edited = questions[editIndex];

  const moveQuestion = (fromId: string, toId: string) => {
    const from = questions.findIndex((q) => q.id === fromId);
    const to = questions.findIndex((q) => q.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    const selectedId = questions[editIndex]?.id;
    const next = [...questions];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setQuestions(next);
    setEditIndex(next.findIndex((q) => q.id === selectedId));
    setDragOverQuestionId(null);
    draggedQuestionIdRef.current = null;
  };

  const updateQuestion = (index: number, patch: Partial<QuizQuestion>) => {
    setQuestions((list) => list.map((q, n) => (n === index ? { ...q, ...patch } : q)));
  };

  const updateChoice = (choiceIdx: number, value: string) => {
    if (!edited) return;
    const choices: [string, string, string, string] = [...edited.choices];
    choices[choiceIdx] = value;
    updateQuestion(editIndex, { choices });
  };

  const addQuestion = () => {
    setQuestions((list) => [...list, blankQuestion()]);
    setEditIndex(questions.length);
  };

  const duplicateQuestion = (i: number) => {
    const q = questions[i];
    if (!q) return;
    const copy: QuizQuestion = {
      ...q,
      id: uid("q"),
      text: q.text ? `${q.text} (copy)` : "",
      choices: [...q.choices],
    };
    setQuestions((list) => [...list.slice(0, i + 1), copy, ...list.slice(i + 1)]);
    setEditIndex(i + 1);
  };

  const confirmDeleteQuestion = () => {
    if (!questionDeleteTarget) return;
    const deleted = {
      index: questionDeleteTarget.index,
      question: {
        ...questionDeleteTarget.question,
        choices: [...questionDeleteTarget.question.choices] as [string, string, string, string],
      },
    };
    const next = questions.filter((_, n) => n !== deleted.index);
    setQuestions(next);
    setEditIndex(next.length ? Math.min(deleted.index, next.length - 1) : 0);
    setLastDeletedQuestion(deleted);
    setQuestionDeleteTarget(null);
  };

  const undoDeleteQuestion = () => {
    if (!lastDeletedQuestion) return;
    setQuestions((items) => {
      const next = [...items];
      const index = Math.min(lastDeletedQuestion.index, next.length);
      next.splice(index, 0, {
        ...lastDeletedQuestion.question,
        choices: [...lastDeletedQuestion.question.choices] as [string, string, string, string],
      });
      return next;
    });
    setEditIndex(Math.min(lastDeletedQuestion.index, questions.length));
    setLastDeletedQuestion(null);
  };

  async function saveCurrentToBank() {
    if (!edited || questionProblems(edited).length > 0) {
      setNotice({ ok: false, text: "Complete this question before saving it to the bank." });
      return;
    }
    if (isLikelyDuplicate(bank, edited)) {
      setNotice({
        ok: false,
        text: "A question with the same wording is already in the question bank.",
      });
      return;
    }
    try {
      const res = await fetch("/api/bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(edited),
      });
      const data = (await res.json()) as { item?: BankQuestion; error?: string };
      if (!res.ok || !data.item) {
        setNotice({ ok: false, text: data.error || "Could not save question to bank." });
      } else {
        setBank((prev) => [data.item!, ...prev]);
        setNotice({ ok: true, text: "Question saved to the reusable question bank." });
      }
    } catch {
      setNotice({ ok: false, text: "Network error saving to question bank." });
    }
  }

  const addBankQuestionToQuiz = (item: BankQuestion) => {
    const copy: QuizQuestion = {
      id: uid("q"),
      text: item.text,
      choices: [...item.choices],
      correctChoiceIndex: item.correctChoiceIndex,
      category: item.category,
      explanation: item.explanation,
    };
    setQuestions((list) => [...list, copy]);
    setEditIndex(questions.length);
    setBankOpen(false);
    setNotice({ ok: true, text: "Question copied from the bank into this quiz." });
  };

  const topBar = (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/">
          <Action type="button">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Quiz library
          </Action>
        </Link>
        {returnToGame && (
          <Button
            type="button"
            onClick={() =>
              navigate(
                sessionParam
                  ? `/quizzes/${quizMeta.id}/play?session=${encodeURIComponent(sessionParam)}`
                  : `/quizzes/${quizMeta.id}/play?resume=1`,
              )
            }
            className={`bg-emerald-300 font-black text-slate-950 ${H}`}
          >
            <Play className="mr-2 h-4 w-4" />
            {activeSession
              ? `Return to game (${activeSession.blueScore}–${activeSession.redScore})`
              : "Return to game"}
          </Button>
        )}
        <Action
          type="button"
          onClick={() => setTab(tab === "details" ? "editor" : "details")}
        >
          <FileText className="mr-2 h-4 w-4" />
          {tab === "details" ? "Edit questions" : "Quiz details"}
        </Action>
        <Action type="button" onClick={() => setShareOpen(true)}>
          <Share2 className="mr-2 h-4 w-4" />
          Share
        </Action>
      </div>
      <div className="flex items-center gap-3">
        <span
          className={`font-bold ${
            saveState === "error"
              ? "text-rose-300"
              : saveState === "saving"
                ? "text-amber-200"
                : "text-emerald-300"
          }`}
        >
          {saveState === "error" ? "Save failed" : saveState === "saving" ? "Saving…" : "Saved"}
        </span>
        <SettingsCogButton onClick={openSettings} />
      </div>
    </div>
  );

  if (tab === "details") {
    return (
      <Shell>
        {topBar}
        <Header
          title="Quiz details"
          subtitle="Give this quiz a clear title and a short description."
        />
        <Panel>
          <Field label="Quiz title">
            <input
              className="editbox w-full"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Description">
            <textarea
              className="editbox w-full"
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Primary type="button" onClick={() => setTab("editor")}>
            Continue to questions
          </Primary>
        </Panel>
        {shareOpen && (
          <ShareModal
            quiz={currentQuizSnapshot}
            onClose={() => setShareOpen(false)}
            onUpdated={(updated) => setQuizMeta(updated)}
          />
        )}
      </Shell>
    );
  }

  return (
    <Shell wide>
      {topBar}
      <Header
        title={`Question editor: ${title || "Untitled quiz"}`}
        subtitle={`${complete} of ${questions.length} questions complete`}
      />
      {notice && (
        <Notice ok={notice.ok} onClose={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[280px_1fr]">
        <aside className="rounded-3xl bg-slate-900/80 p-3 lg:sticky lg:top-6 lg:max-h-[75vh] lg:self-start lg:overflow-y-auto">
          <p className="mb-3 text-sm font-bold text-cyan-200">
            ↕ Drag questions to change their order
          </p>
          {questions.map((q, i) => (
            <button
              key={q.id}
              type="button"
              draggable
              onDragStart={(e) => {
                draggedQuestionIdRef.current = q.id;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", q.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setDragOverQuestionId(q.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const fromId =
                  draggedQuestionIdRef.current || e.dataTransfer.getData("text/plain");
                moveQuestion(fromId, q.id);
              }}
              onDragEnd={() => {
                draggedQuestionIdRef.current = null;
                setDragOverQuestionId(null);
              }}
              onClick={() => setEditIndex(i)}
              className={`mb-2 w-full cursor-grab rounded-xl border p-3 text-left active:cursor-grabbing ${
                dragOverQuestionId === q.id
                  ? "border-cyan-300 bg-cyan-300/20"
                  : i === editIndex
                    ? "border-cyan-300"
                    : "border-white/10"
              }`}
            >
              <span className="mr-2 text-xl text-cyan-300" aria-hidden="true">
                ⠿
              </span>{" "}
              Question {i + 1}
              <p className="truncate font-bold">{q.text || "Untitled question"}</p>
            </button>
          ))}
          <Button
            type="button"
            onClick={addQuestion}
            className="mt-1 w-full bg-cyan-300/15 font-black text-cyan-100 hover:bg-cyan-300 hover:text-slate-950"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Add question
          </Button>
        </aside>

        <Panel noMargin>
          {edited ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-3xl font-black">Edit question {editIndex + 1}</h2>
                {lastDeletedQuestion && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={undoDeleteQuestion}
                    className="border-amber-300/40 bg-amber-300/10 font-black text-amber-200"
                  >
                    <Undo2 className="mr-2 h-4 w-4" />
                    Undo delete: Question {lastDeletedQuestion.index + 1}
                  </Button>
                )}
              </div>

              <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto]">
                <section className="rounded-2xl border border-cyan-300/15 bg-cyan-300/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-52 flex-1">
                      <p className="font-black text-cyan-200">Question bank</p>
                      <p className="mt-1 text-sm text-slate-300">
                        Save completed questions for reuse, or add a saved question to this quiz.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={saveCurrentToBank}
                        className="border-emerald-300/30 bg-emerald-300/10 font-black text-emerald-100"
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        Save to bank
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setBankOpen(true)}
                        className="border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100"
                      >
                        <BookOpen className="mr-2 h-4 w-4" />
                        Add from bank ({bank.length})
                      </Button>
                    </div>
                  </div>
                </section>

                <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                  <p className="mb-3 font-black text-slate-200">Question actions</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => duplicateQuestion(editIndex)}
                      className="border-white/10 bg-transparent font-black text-white"
                    >
                      <Copy className="mr-2 h-4 w-4" />
                      Duplicate
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setQuestionDeleteTarget({ index: editIndex, question: edited })
                      }
                      className="border-rose-300/30 bg-rose-300/5 font-black text-rose-200"
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </section>
              </div>

              <textarea
                className="editbox w-full text-lg font-bold"
                rows={3}
                placeholder="Type your question here..."
                value={edited.text}
                onChange={(e) => updateQuestion(editIndex, { text: e.target.value })}
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-400">
                  {isTrueFalse(edited.choices)
                    ? "Click A or B to mark whether True or False is correct."
                    : "Enter four possible answers below, then click the letter of the correct answer."}
                </p>
                <TrueFalseToggle
                  question={edited}
                  onChange={(patch) => updateQuestion(editIndex, patch)}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {visibleChoices(edited.choices).map((choice, i) => (
                  <div
                    key={i}
                    className={`flex items-center rounded-xl border p-3 ${
                      edited.correctChoiceIndex === i
                        ? "border-emerald-300 bg-emerald-300/10"
                        : "border-white/10"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => updateQuestion(editIndex, { correctChoiceIndex: i })}
                      className="mr-3 grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-xl bg-white/10 font-black"
                      aria-label={`Mark answer ${String.fromCharCode(65 + i)} as correct`}
                    >
                      {edited.correctChoiceIndex === i ? (
                        <Check />
                      ) : (
                        String.fromCharCode(65 + i)
                      )}
                    </button>
                    <input
                      className="min-w-0 flex-1 bg-transparent outline-none"
                      placeholder={`Answer ${String.fromCharCode(65 + i)}`}
                      value={choice}
                      readOnly={isTrueFalse(edited.choices)}
                      onChange={(e) => updateChoice(i, e.target.value)}
                    />
                  </div>
                ))}
              </div>

              <input
                className="editbox w-full"
                placeholder="Category"
                value={edited.category}
                onChange={(e) => updateQuestion(editIndex, { category: e.target.value })}
              />
              <input
                className="editbox w-full"
                placeholder="Explanation"
                value={edited.explanation}
                onChange={(e) => updateQuestion(editIndex, { explanation: e.target.value })}
              />

              <div>
                <Primary
                  type="button"
                  disabled={!quizReady}
                  onClick={() => navigate(`/quizzes/${quizMeta.id}/play`)}
                >
                  Set up and play
                </Primary>
                {!quizReady && (
                  <div
                    id="playability-problems"
                    role="status"
                    aria-live="polite"
                    className="mt-3 max-h-56 overflow-y-auto rounded-xl border border-amber-300/25 bg-amber-300/10 p-3 text-sm text-amber-100"
                  >
                    <p className="font-black">Fix these before you can play:</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                      {playabilityProblems.map((problem, index) => (
                        <li key={`${index}-${problem}`}>{problem}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="grid min-h-96 place-items-center text-center">
              <div className="max-w-xl">
                <BookOpen className="mx-auto h-14 w-14 text-cyan-300" />
                <h2 className="mt-5 text-3xl font-black">This quiz is an empty draft</h2>
                <p className="mt-3 text-slate-400">
                  Add a new question or restore the most recently deleted one. You can keep saving
                  and editing this draft, but it cannot be played yet.
                </p>
                <div className="mt-7 flex flex-wrap justify-center gap-3">
                  <Primary type="button" onClick={addQuestion}>
                    <Plus className="mr-2 h-5 w-5" />
                    Add question
                  </Primary>
                  {lastDeletedQuestion && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={undoDeleteQuestion}
                      className="border-amber-300/40 bg-amber-300/10 font-black text-amber-200"
                    >
                      <Undo2 className="mr-2 h-4 w-4" />
                      Undo delete
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>

      {questionDeleteTarget && (
        <div className="fixed inset-0 z-[65] grid place-items-center bg-slate-950/90 p-5">
          <div
            className="w-full max-w-lg rounded-3xl border border-rose-300/30 bg-slate-900 p-7 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-question-title"
          >
            <Trash2 className="h-12 w-12 text-rose-300" />
            <h3 id="delete-question-title" className="mt-4 text-3xl font-black">
              Delete this question?
            </h3>
            <p className="mt-3 text-slate-300">
              You are about to delete Question {questionDeleteTarget.index + 1}
              {questionDeleteTarget.question.text.trim() ? (
                <>
                  :{" "}
                  <strong className="text-white">
                    “{questionDeleteTarget.question.text.trim()}”
                  </strong>
                </>
              ) : (
                "."
              )}
            </p>
            <p className="mt-3 text-sm text-slate-400">
              This removes it from the current quiz. Questions already saved in the Question Bank
              are not affected.
            </p>
            <div className="mt-7 grid grid-cols-2 gap-3">
              <Action type="button" onClick={() => setQuestionDeleteTarget(null)}>
                Cancel
              </Action>
              <Button
                type="button"
                onClick={confirmDeleteQuestion}
                className="bg-rose-400 font-black text-slate-950 hover:bg-rose-300"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete question
              </Button>
            </div>
          </div>
        </div>
      )}

      {bankOpen && (
        <QuestionBankModal
          bank={bank}
          onBankChange={setBank}
          onAddToQuiz={addBankQuestionToQuiz}
          onNotice={setNotice}
          onClose={() => setBankOpen(false)}
        />
      )}

      {shareOpen && (
        <ShareModal
          quiz={currentQuizSnapshot}
          onClose={() => setShareOpen(false)}
          onUpdated={(updated) => setQuizMeta(updated)}
        />
      )}
    </Shell>
  );
}
