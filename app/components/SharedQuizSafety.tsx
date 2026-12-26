import { useId, useState } from "react";
import { useLocation, useNavigate } from "react-router";

import { Action } from "./quizspark-ui";

type Props = {
  slug: string;
  ownerName: string;
  signedIn: boolean;
  onBlocked: () => void;
};

export function SharedQuizSafety({ slug, ownerName, signedIn, onBlocked }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const reasonId = useId();
  const [intent, setIntent] = useState<"report" | "block" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function start(next: "report" | "block") {
    if (!signedIn) {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    setIntent(next);
    setReason("");
    setMessage(null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!intent || !reason.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/safety", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent, slug, reason }),
      });
      const data: { error?: string } = await response.json();
      if (!response.ok) {
        setMessage({ ok: false, text: data.error || "Could not submit. Please try again." });
      } else if (intent === "block") {
        onBlocked();
      } else {
        setIntent(null);
        setReason("");
        setMessage({ ok: true, text: "Your report was sent to QuizSpark support." });
      }
    } catch {
      setMessage({ ok: false, text: "Could not connect. Please try again or email support@quizspark.party." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-4">
      <div className="flex flex-wrap gap-2">
        <Action type="button" onClick={() => start("report")}>Report user</Action>
        <Action type="button" onClick={() => start("block")}>Block user</Action>
      </div>
      {intent && (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <p className="text-sm text-slate-300">
            {intent === "block"
              ? `Block ${ownerName}? Their shared quizzes will be hidden from your account. You can unblock them in Account.`
              : `Report ${ownerName} to QuizSpark support.`}
            {" "}Your reason, account details and this quiz will be sent to support@quizspark.party.
          </p>
          {intent === "block" && (
            <p className="text-sm text-slate-400">
              Previously copied quizzes and older pages saved for offline use may still be visible.
            </p>
          )}
          <label htmlFor={reasonId} className="block text-sm font-bold text-white">
            Reason (required)
          </label>
          <textarea
            id={reasonId}
            className="editbox w-full"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={2000}
            required
            rows={3}
          />
          <div className="flex gap-2">
            <Action type="submit" disabled={busy || !reason.trim()}>
              {busy ? "Sending…" : intent === "block" ? "Block and notify support" : "Send report"}
            </Action>
            <Action type="button" disabled={busy} onClick={() => setIntent(null)}>Cancel</Action>
          </div>
        </form>
      )}
      {message && (
        <p role="status" className={`mt-3 text-sm ${message.ok ? "text-emerald-200" : "text-rose-200"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
