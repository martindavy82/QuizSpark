import { env } from "cloudflare:workers";

import type { Route } from "./+types/api.bank.$id";
import type { AuthEnv } from "../lib/auth.server";
import { requireApiUser } from "../lib/guards.server";
import { deleteBankQuestion, updateBankQuestion } from "../lib/bank.server";

export async function action({ request, params }: Route.ActionArgs) {
  const id = params.id;
  if (!id) return Response.json({ error: "Missing question ID." }, { status: 400 });
  const user = await requireApiUser(env as unknown as AuthEnv, request);

  if (request.method === "DELETE") {
    const ok = await deleteBankQuestion(env.DB, user.id, id);
    if (!ok) return Response.json({ error: "Banked question not found." }, { status: 404 });
    return Response.json({ ok: true });
  }

  if (request.method === "PUT" || request.method === "PATCH") {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ error: "Invalid JSON payload." }, { status: 400 });
    }
    const rawChoices = Array.isArray(body.choices) ? body.choices : [];
    const res = await updateBankQuestion(env.DB, user.id, id, {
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
    });
    if (!res.ok) return Response.json({ error: res.error }, { status: 400 });
    return Response.json({ item: res.item });
  }

  return Response.json({ error: "Method not allowed." }, { status: 405 });
}
