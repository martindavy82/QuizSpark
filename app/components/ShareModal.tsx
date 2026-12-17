import { useState } from "react";
import { Check, Copy, Globe, Link2, Lock, X } from "lucide-react";

import { isQuizPlayable, type Quiz, type QuizVisibility } from "../lib/quiz";
import { Action, Button, H } from "./quizspark-ui";

export function ShareModal({
  quiz,
  onClose,
  onUpdated,
}: {
  quiz: Quiz;
  onClose: () => void;
  onUpdated: (updated: Quiz) => void;
}) {
  const [visibility, setVisibility] = useState<QuizVisibility>(quiz.visibility);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const playable = isQuizPlayable(quiz);
  const shareUrl =
    quiz.shareSlug && typeof window !== "undefined"
      ? `${window.location.origin}/share/${quiz.shareSlug}`
      : quiz.shareSlug
        ? `/share/${quiz.shareSlug}`
        : null;

  async function saveVisibility(next: QuizVisibility) {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/quizzes/${quiz.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "share", visibility: next }),
      });
      const data = (await res.json()) as { quiz?: Quiz; error?: string };
      if (!res.ok || !data.quiz) {
        setError(data.error || "Could not update sharing settings.");
      } else {
        setVisibility(data.quiz.visibility);
        onUpdated(data.quiz);
      }
    } catch {
      setError("Network error while updating sharing settings.");
    } finally {
      setSaving(false);
    }
  }

  async function copyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* fallback ignored */
    }
  }

  const options: {
    value: QuizVisibility;
    label: string;
    desc: string;
    icon: typeof Lock;
  }[] = [
    {
      value: "private",
      label: "Private",
      desc: "Only you can view, edit, or play this quiz.",
      icon: Lock,
    },
    {
      value: "unlisted",
      label: "Anyone with link",
      desc: "Hidden from the directory, but anyone with your link can play or copy it.",
      icon: Link2,
    },
    {
      value: "public",
      label: "Public (Shared catalog)",
      desc: "Listed in Shared Quizzes so other hosts can discover, play, and copy it.",
      icon: Globe,
    },
  ];

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/90 p-5">
      <div
        className="w-full max-w-2xl overflow-hidden rounded-3xl border border-cyan-300/25 bg-slate-900 text-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-quiz-title"
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/10 p-5">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-cyan-300">Share quiz</p>
            <h2 id="share-quiz-title" className="mt-1 text-2xl font-black">
              {quiz.title || "Untitled Quiz"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl border border-white/10 hover:border-cyan-300/50"
            aria-label="Close share dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          {!playable && (
            <p className="rounded-xl border border-amber-300/35 bg-amber-300/10 p-4 text-sm font-bold text-amber-200">
              Complete all questions (at least 2) and give this quiz a title before making it
              shared or public.
            </p>
          )}
          {error && (
            <p className="rounded-xl border border-rose-300/30 bg-rose-300/10 p-4 text-sm font-bold text-rose-200">
              {error}
            </p>
          )}

          <div className="space-y-3">
            {options.map((opt) => {
              const Icon = opt.icon;
              const active = visibility === opt.value;
              const disabled = saving || (!playable && opt.value !== "private");
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => saveVisibility(opt.value)}
                  className={`flex w-full cursor-pointer items-start gap-4 rounded-2xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    active
                      ? "border-cyan-300 bg-cyan-300/15"
                      : "border-white/10 bg-slate-950/50 hover:border-cyan-300/40"
                  }`}
                >
                  <span
                    className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                      active ? "bg-cyan-300 text-slate-950" : "bg-white/10 text-cyan-200"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="flex-1">
                    <span className="block font-black text-white">{opt.label}</span>
                    <span className="mt-0.5 block text-sm text-slate-400">{opt.desc}</span>
                  </span>
                  {active && <Check className="mt-1 h-5 w-5 shrink-0 text-cyan-300" />}
                </button>
              );
            })}
          </div>

          {visibility !== "private" && shareUrl && (
            <div className="rounded-2xl border border-emerald-300/30 bg-emerald-300/10 p-4">
              <p className="text-xs font-black uppercase tracking-wider text-emerald-200">
                Shareable link
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="editbox min-w-0 flex-1 py-2 text-sm"
                />
                <Button
                  type="button"
                  onClick={copyLink}
                  className={`h-11 bg-emerald-300 font-black text-slate-950 ${H}`}
                >
                  {copied ? (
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
              <p className="mt-2 text-xs text-slate-300">
                Other hosts can play your quiz directly or clone an editable copy into their own
                library without modifying your original.
              </p>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Action type="button" onClick={onClose}>
              Done
            </Action>
          </div>
        </div>
      </div>
    </div>
  );
}
