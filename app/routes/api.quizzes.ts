import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.quizzes";
import type { AuthEnv } from "../lib/auth.server";
import { requireApiUser } from "../lib/guards.server";
import {
  normalizeImportedQuiz,
  parseLibraryBackupImport,
  parseSingleQuizImport,
  questionProblems,
} from "../lib/quiz";
import {
  createQuiz,
  listUserQuizzes,
  replaceUserLibrary,
  seedSampleQuizForUser,
} from "../lib/quizzes.server";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireApiUser(env as unknown as AuthEnv, request);
  const quizzes = await listUserQuizzes(env.DB, user.id);
  return Response.json({ quizzes });
}

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }
  const user = await requireApiUser(env as unknown as AuthEnv, request);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const intent = String(body.intent ?? "create");

  if (intent === "create") {
    const quiz = await createQuiz(env.DB, user.id);
    return Response.json({ quiz }, { status: 201 });
  }

  if (intent === "seed-sample") {
    const quiz = await seedSampleQuizForUser(env.DB, user.id);
    return Response.json({ quiz }, { status: 201 });
  }

  if (intent === "restore-single") {
    try {
      const normalized = normalizeImportedQuiz(body.quiz);
      const quiz = await createQuiz(env.DB, user.id, normalized);
      return Response.json({ quiz }, { status: 201 });
    } catch (error) {
      return Response.json(
        { error: error instanceof Error ? error.message : "Could not restore quiz." },
        { status: 400 },
      );
    }
  }

  if (intent === "import") {
    try {
      const imported = parseSingleQuizImport(body.data);
      const existing = await listUserQuizzes(env.DB, user.id);
      const base = imported.title;
      let name = base;
      let n = 1;
      while (existing.some((q) => q.title.toLowerCase() === name.toLowerCase())) {
        name = `${base} (imported${n++ === 1 ? "" : ` ${n - 1}`})`;
      }
      const quiz = await createQuiz(env.DB, user.id, { ...imported, title: name });
      const incompleteCount = quiz.questions.filter((q) => questionProblems(q).length > 0).length;
      return Response.json({ quiz, incompleteCount }, { status: 201 });
    } catch (error) {
      return Response.json(
        { error: error instanceof Error ? error.message : "Import failed." },
        { status: 400 },
      );
    }
  }

  if (intent === "restore-library") {
    try {
      const restored = parseLibraryBackupImport(body.data);
      const quizzes = await replaceUserLibrary(env.DB, user.id, restored);
      return Response.json({ quizzes });
    } catch (error) {
      return Response.json(
        { error: error instanceof Error ? error.message : "Restore failed." },
        { status: 400 },
      );
    }
  }

  return Response.json({ error: "Unknown intent." }, { status: 400 });
}
