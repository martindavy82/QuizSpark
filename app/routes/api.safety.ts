import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.safety";
import type { AuthEnv } from "../lib/auth.server";
import { sendEmail } from "../lib/email.server";
import { requireApiUser } from "../lib/guards.server";
import { getSharedQuizBySlug } from "../lib/quizzes.server";
import { blockUser, isUserBlocked, reserveSafetySubmission } from "../lib/safety.server";

export async function action({ request }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const user = await requireApiUser(env as unknown as AuthEnv, request);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("intent" in body) || !("slug" in body) || !("reason" in body)) {
    return Response.json({ error: "Please provide a reason." }, { status: 400 });
  }
  const { intent, slug, reason } = body;
  if (
    (intent !== "report" && intent !== "block") ||
    typeof slug !== "string" ||
    typeof reason !== "string" ||
    reason.trim().length === 0 ||
    reason.trim().length > 2000
  ) {
    return Response.json({ error: "Please provide a reason of up to 2,000 characters." }, { status: 400 });
  }

  const quiz = await getSharedQuizBySlug(env.DB, slug);
  if (!quiz) return Response.json({ error: "Shared quiz not found." }, { status: 404 });
  if (quiz.ownerId === user.id) {
    return Response.json({ error: "You cannot report or block yourself." }, { status: 400 });
  }
  if (intent === "block" && await isUserBlocked(env.DB, user.id, quiz.ownerId)) {
    return Response.json({ error: "You have already blocked this user." }, { status: 409 });
  }
  if (!await reserveSafetySubmission(env.DB, user.id)) {
    return Response.json({ error: "Please wait a minute before sending another report or block." }, { status: 429 });
  }

  const emailEnv = env as unknown as AuthEnv;
  const result = await sendEmail({
    apiKey: emailEnv.QUIZSPARK_RESEND_API_KEY,
    from: emailEnv.QUIZSPARK_EMAIL_FROM,
    overrideTo: emailEnv.QUIZSPARK_EMAIL_TEST_TO,
    to: "support@quizspark.party",
    subject: intent === "block" ? "QuizSpark user blocked" : "QuizSpark user report",
    text: [
      `Action: ${intent}`,
      `Reported user: ${quiz.ownerName || "QuizSpark Host"} (${quiz.ownerId})`,
      `Quiz: ${quiz.title}`,
      `Quiz link: https://quizspark.party/share/${encodeURIComponent(slug)}`,
      `Submitted by: ${user.name} (${user.id}, ${user.email})`,
      "",
      "Reason:",
      reason.trim(),
    ].join("\n"),
  });
  if (!result.sent) {
    console.error("Could not send safety notification:", result.reason);
    return Response.json({
      error: "We couldn't notify support, so nothing was submitted. Please try again in a minute or email support@quizspark.party.",
    }, { status: 503 });
  }
  if (intent === "block") await blockUser(env.DB, user.id, quiz.ownerId);
  return Response.json({ ok: true });
}
