import { env } from "cloudflare:workers";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowLeft, ArrowRight, Users } from "lucide-react";

import type { Route } from "./+types/join";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { normalizeJoinCode } from "../lib/party";
import { Button, H } from "../components/quizspark-ui";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Join a Live Quiz — QuizSpark" },
    {
      name: "description",
      content: "Enter a 4-character room code to join a live QuizSpark Audience Party.",
    },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getAppUser(env as unknown as AuthEnv, request);
  return { user };
}

export default function JoinCodeEntry({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeJoinCode(code);
    if (cleaned.length < 4) {
      setError("Enter the 4-character room code shown on the presenter screen.");
      return;
    }

    setChecking(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleaned)}`);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "No active quiz room found with that code.");
        setChecking(false);
        return;
      }
      navigate(`/join/${cleaned}`);
    } catch {
      setError("Could not connect. Check your internet connection and try again.");
      setChecking(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#07111f] px-4 py-8 text-white">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-300/10 px-4 py-1.5 text-xs font-black uppercase tracking-widest text-cyan-200 transition hover:bg-cyan-300/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {loaderData.user ? "Back to QuizSpark Library" : "Back to QuizSpark"}
          </Link>
          <h1 className="mt-4 text-4xl font-black tracking-tight text-white">Join a live quiz</h1>
          <p className="mt-2 text-sm text-slate-300">
            Enter the 4-character code from the big screen — no account needed.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/85 p-6 shadow-2xl"
        >
          <div>
            <label
              htmlFor="join-code-input"
              className="block text-xs font-black uppercase tracking-widest text-cyan-300"
            >
              Room code
            </label>
            <input
              id="join-code-input"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={6}
              value={code}
              onChange={(e) => {
                setCode(normalizeJoinCode(e.target.value));
                setError(null);
              }}
              placeholder="K7MP"
              className="mt-2 w-full rounded-2xl border-2 border-cyan-300/40 bg-slate-950/80 px-4 py-4 text-center font-mono text-4xl font-black tracking-[0.35em] text-white uppercase outline-none transition placeholder:text-slate-600 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/30"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-300/35 bg-rose-400/10 px-4 py-3 text-sm font-bold text-rose-200">
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={checking || code.trim().length < 4}
            className={`h-14 w-full touch-manipulation bg-cyan-300 text-lg font-black text-slate-950 ${H}`}
          >
            {checking ? (
              "Finding room…"
            ) : (
              <>
                <Users className="mr-2 h-5 w-5" />
                Join room
                <ArrowRight className="ml-2 h-5 w-5" />
              </>
            )}
          </Button>
        </form>

      </div>
    </main>
  );
}
