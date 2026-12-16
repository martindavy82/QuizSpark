import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.bank";
import type { AuthEnv } from "../lib/auth.server";
import { requireApiUser } from "../lib/guards.server";
import { parseQuestionBankBackup } from "../lib/quiz";
import { createBankQuestion, listUserBank, replaceUserBank } from "../lib/bank.server";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireApiUser(env as unknown as AuthEnv, request);
  const bank = await listUserBank(env.DB, user.id);
  return Response.json({ bank });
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

  if (body.intent === "restore") {
    try {
      const items = parseQuestionBankBackup(body.data);
      const bank = await replaceUserBank(env.DB, user.id, items);
      return Response.json({ bank });
    } catch (error) {
      return Response.json(
        { error: error instanceof Error ? error.message : "Restore failed." },
        { status: 400 },
      );
    }
  }

  const rawChoices = Array.isArray(body.choices) ? body.choices : [];
  const res = await createBankQuestion(env.DB, user.id, {
    text: typeof body.text === "string" ? body.text : "",
    choices: [
      typeof rawChoices[0] === "string" ? rawChoices[0] : "",
      typeof rawChoices[1] === "string" ? rawChoices[1] : "",
      typeof rawChoices[2] === "string" ? rawChoices[2] : "",
      typeof rawChoices[3] === "string" ? rawChoices[3] : "",
    ],
    correctChoiceIndex:
      typeof body.correctChoiceIndex === "number" ? body.correctChoiceIndex : null,
    category: typeof body.category === "string" ? body.category : "",
    explanation: typeof body.explanation === "string" ? body.explanation : "",
    savedAt: typeof body.savedAt === "string" ? body.savedAt : undefined,
  });

  if (!res.ok) return Response.json({ error: res.error }, { status: 400 });
  return Response.json({ item: res.item }, { status: 201 });
}
