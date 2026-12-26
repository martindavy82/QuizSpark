import { env } from "cloudflare:workers";
import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useRevalidator } from "react-router";
import { Copy, Eye, Globe, Play } from "lucide-react";

import type { Route } from "./+types/explore";
import type { AuthEnv } from "../lib/auth.server";
import { getAppUser } from "../lib/guards.server";
import { listPublicQuizzes } from "../lib/quizzes.server";
import { listBlockedUsers } from "../lib/safety.server";
import type { Quiz } from "../lib/quiz";
import {
  Action,
  Button,
  Card,
  CardContent,
  H,
  Header,
  Notice,
  Shell,
  TopBar,
} from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";
import { SharedQuizSafety } from "../components/SharedQuizSafety";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Shared quizzes — QuizSpark" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getAppUser(env as unknown as AuthEnv, request);
  const [allQuizzes, blockedUsers] = await Promise.all([
    listPublicQuizzes(env.DB),
    user ? listBlockedUsers(env.DB, user.id) : [],
  ]);
  const blockedIds = new Set(blockedUsers.map((blocked) => blocked.id));
  const quizzes = allQuizzes.filter((quiz) => !blockedIds.has(quiz.ownerId));
  return { user, quizzes, hasBlockedUsers: blockedIds.size > 0 };
}

export default function Explore({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const revalidator = useRevalidator();
  const { openSettings } = useQuizSettings();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("newest");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    location.state?.blocked ? { ok: true, text: "User blocked. You can unblock them in your account." } : null,
  );
  const [cloningId, setCloningId] = useState<string | null>(null);

  const categories = useMemo(
    () => [
      "all",
      ...Array.from(new Set(loaderData.quizzes.flatMap((q) => q.categories))).sort((a, b) =>
        a.localeCompare(b),
      ),
    ],
    [loaderData.quizzes],
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return loaderData.quizzes
      .filter(
        (q) =>
          (category === "all" || q.categories.includes(category)) &&
          (!term ||
            `${q.title} ${q.description} ${q.authorName} ${q.categories.join(" ")}`
              .toLowerCase()
              .includes(term)),
      )
      .sort((a, b) =>
        sort === "plays"
          ? b.playCount - a.playCount
          : sort === "copies"
            ? b.cloneCount - a.cloneCount
            : sort === "name"
              ? a.title.localeCompare(b.title)
              : sort === "questions"
                ? b.questionCount - a.questionCount
                : new Date(b.publishedAt || b.editedAt).getTime() -
                  new Date(a.publishedAt || a.editedAt).getTime(),
      );
  }, [loaderData.quizzes, search, category, sort]);

  async function handleClone(quizId: string, title: string) {
    if (!loaderData.user) {
      navigate(`/login?next=${encodeURIComponent("/explore")}`);
      return;
    }
    setCloningId(quizId);
    try {
      const res = await fetch(`/api/quizzes/${quizId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "clone" }),
      });
      const data = (await res.json()) as { quiz?: Quiz; error?: string };
      if (res.ok && data.quiz) {
        setNotice({
          ok: true,
          text: `Copied “${title}” into your quiz library! You can edit or play it from My library.`,
        });
      } else {
        setNotice({ ok: false, text: data.error || "Could not copy quiz." });
      }
    } catch {
      setNotice({ ok: false, text: "Network error copying quiz." });
    } finally {
      setCloningId(null);
    }
  }

  return (
    <Shell wide>
      <TopBar user={loaderData.user} onOpenSettings={openSettings} />

      <Header
        title="Shared quizzes"
        subtitle="Play quizzes shared by the QuizSpark community, or copy one into your own library to customise."
      />

      <div className="mt-7 grid gap-3 md:grid-cols-[1fr_220px_220px]">
        <input
          className="editbox"
          placeholder="Search shared quizzes, authors, or categories…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="editbox" value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat === "all" ? "All categories" : cat}
            </option>
          ))}
        </select>
        <select className="editbox" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="newest">Recently shared</option>
          <option value="plays">Most played</option>
          <option value="copies">Most copied</option>
          <option value="questions">Most questions</option>
          <option value="name">Name: A to Z</option>
        </select>
      </div>

      {notice && (
        <Notice ok={notice.ok} onClose={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}

      <p className="mt-4 text-slate-400">
        {visible.length} of {loaderData.quizzes.length} shared quizzes
      </p>

      {visible.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-white/10 bg-slate-900/75 p-10 text-center">
          <Globe className="mx-auto h-12 w-12 text-cyan-300" />
          <h2 className="mt-4 text-2xl font-black">No shared quizzes yet</h2>
          <p className="mt-2 text-slate-400">
            {loaderData.quizzes.length === 0
              ? loaderData.hasBlockedUsers
                ? "There are no shared quizzes to show. Quizzes from creators you have blocked are hidden."
                : "Be the first! Open any completed quiz in your library and click Share to publish it here."
              : "No shared quizzes match your search or category filter."}
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((q) => (
            <Card key={q.id} className="border-white/10 bg-slate-900/85 text-white">
              <CardContent className="p-6">
                <p className="text-xs font-black uppercase text-cyan-300">By {q.authorName}</p>
                <h2 className="mt-2 text-2xl font-black">{q.title}</h2>
                <p className="mt-2 min-h-12 text-slate-400">
                  {q.description || "No description provided."}
                </p>
                {q.categories.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {q.categories.slice(0, 4).map((c) => (
                      <span
                        key={c}
                        className="rounded-md border border-cyan-300/20 bg-cyan-300/10 px-2 py-0.5 text-xs font-bold text-cyan-200"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-5 flex justify-between text-sm font-bold text-slate-300">
                  <span>{q.questionCount} questions</span>
                  <span>
                    {q.playCount} plays · {q.cloneCount} copies
                  </span>
                </div>
                <Link to={`/share/${q.shareSlug}`} className="mt-5 block">
                  <Button
                    type="button"
                    variant="outline"
                    className={`w-full border-cyan-300/30 bg-cyan-300/10 text-cyan-100 ${H}`}
                  >
                    <Eye className="mr-2 h-4 w-4" />
                    Preview questions
                  </Button>
                </Link>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <Button
                    type="button"
                    disabled={cloningId === q.id}
                    onClick={() => handleClone(q.id, q.title)}
                    variant="outline"
                    className={`border-white/10 bg-transparent text-white ${H}`}
                  >
                    <Copy className="mr-2 h-4 w-4" />
                    {cloningId === q.id ? "Copying…" : "Copy to library"}
                  </Button>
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
                {loaderData.user?.id !== q.ownerId && (
                  <SharedQuizSafety
                    slug={q.shareSlug}
                    ownerName={q.authorName}
                    signedIn={Boolean(loaderData.user)}
                    onBlocked={() => {
                      setNotice({ ok: true, text: "User blocked. You can unblock them in your account." });
                      revalidator.revalidate();
                    }}
                  />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </Shell>
  );
}
