import { and, desc, eq } from "drizzle-orm";

import { getDb, schema } from "./db.server";
import {
  normalizeBankText,
  parseChoicesJson,
  questionProblems,
  uid,
  type BankQuestion,
} from "./quiz";

function mapBankRow(row: typeof schema.bankQuestion.$inferSelect): BankQuestion {
  return {
    id: row.id,
    text: row.text,
    choices: parseChoicesJson(row.choicesJson),
    correctChoiceIndex: row.correctChoiceIndex,
    category: row.category,
    explanation: row.explanation,
    savedAt: row.savedAt,
    editedAt: row.editedAt ?? null,
  };
}

export async function listUserBank(d1: D1Database, ownerId: string): Promise<BankQuestion[]> {
  const db = getDb(d1);
  const rows = await db
    .select()
    .from(schema.bankQuestion)
    .where(eq(schema.bankQuestion.ownerId, ownerId))
    .orderBy(desc(schema.bankQuestion.savedAt));
  return rows.map(mapBankRow);
}

export async function createBankQuestion(
  d1: D1Database,
  ownerId: string,
  input: {
    text: string;
    choices: [string, string, string, string];
    correctChoiceIndex: number | null;
    category?: string;
    explanation?: string;
    savedAt?: string;
  },
): Promise<{ ok: true; item: BankQuestion } | { ok: false; error: string }> {
  const issues = questionProblems(input);
  if (issues.length > 0) {
    return { ok: false, error: `Complete this question before saving it to the bank: ${issues[0]}.` };
  }

  const db = getDb(d1);
  const normalizedText = normalizeBankText(input.text);
  const [dup] = await db
    .select({ id: schema.bankQuestion.id })
    .from(schema.bankQuestion)
    .where(
      and(
        eq(schema.bankQuestion.ownerId, ownerId),
        eq(schema.bankQuestion.normalizedText, normalizedText),
      ),
    )
    .limit(1);
  if (dup) {
    return { ok: false, error: "A question with the same wording is already in the question bank." };
  }

  const now = input.savedAt || new Date().toISOString();
  const id = uid("bank");
  const trimmedChoices: [string, string, string, string] = [
    input.choices[0].trim(),
    input.choices[1].trim(),
    input.choices[2].trim(),
    input.choices[3].trim(),
  ];

  await db.insert(schema.bankQuestion).values({
    id,
    ownerId,
    text: input.text.trim(),
    normalizedText,
    choicesJson: JSON.stringify(trimmedChoices),
    correctChoiceIndex: input.correctChoiceIndex!,
    category: (input.category || "").trim(),
    explanation: (input.explanation || "").trim(),
    savedAt: now,
    editedAt: null,
  });

  const [created] = await db
    .select()
    .from(schema.bankQuestion)
    .where(eq(schema.bankQuestion.id, id))
    .limit(1);
  return { ok: true, item: mapBankRow(created) };
}

export async function updateBankQuestion(
  d1: D1Database,
  ownerId: string,
  id: string,
  input: {
    text: string;
    choices: [string, string, string, string];
    correctChoiceIndex: number | null;
    category?: string;
    explanation?: string;
  },
): Promise<{ ok: true; item: BankQuestion } | { ok: false; error: string }> {
  const issues = questionProblems(input);
  if (issues.length > 0) {
    return { ok: false, error: `Banked question cannot be saved: ${issues[0]}.` };
  }

  const db = getDb(d1);
  const [existing] = await db
    .select()
    .from(schema.bankQuestion)
    .where(and(eq(schema.bankQuestion.id, id), eq(schema.bankQuestion.ownerId, ownerId)))
    .limit(1);
  if (!existing) return { ok: false, error: "Banked question not found." };

  const normalizedText = normalizeBankText(input.text);
  const dups = await db
    .select({ id: schema.bankQuestion.id })
    .from(schema.bankQuestion)
    .where(
      and(
        eq(schema.bankQuestion.ownerId, ownerId),
        eq(schema.bankQuestion.normalizedText, normalizedText),
      ),
    );
  if (dups.some((d) => d.id !== id)) {
    return { ok: false, error: "Another banked question already uses the same wording." };
  }

  const trimmedChoices: [string, string, string, string] = [
    input.choices[0].trim(),
    input.choices[1].trim(),
    input.choices[2].trim(),
    input.choices[3].trim(),
  ];
  const editedAt = new Date().toISOString();

  await db
    .update(schema.bankQuestion)
    .set({
      text: input.text.trim(),
      normalizedText,
      choicesJson: JSON.stringify(trimmedChoices),
      correctChoiceIndex: input.correctChoiceIndex!,
      category: (input.category || "").trim(),
      explanation: (input.explanation || "").trim(),
      editedAt,
    })
    .where(eq(schema.bankQuestion.id, id));

  const [updated] = await db
    .select()
    .from(schema.bankQuestion)
    .where(eq(schema.bankQuestion.id, id))
    .limit(1);
  return { ok: true, item: mapBankRow(updated) };
}

export async function deleteBankQuestion(
  d1: D1Database,
  ownerId: string,
  id: string,
): Promise<boolean> {
  const db = getDb(d1);
  const [existing] = await db
    .select({ id: schema.bankQuestion.id })
    .from(schema.bankQuestion)
    .where(and(eq(schema.bankQuestion.id, id), eq(schema.bankQuestion.ownerId, ownerId)))
    .limit(1);
  if (!existing) return false;
  await db.delete(schema.bankQuestion).where(eq(schema.bankQuestion.id, id));
  return true;
}

export async function replaceUserBank(
  d1: D1Database,
  ownerId: string,
  items: Omit<BankQuestion, "id">[],
): Promise<BankQuestion[]> {
  const db = getDb(d1);
  await db.delete(schema.bankQuestion).where(eq(schema.bankQuestion.ownerId, ownerId));
  if (items.length > 0) {
    const rows = items.map((item) => ({
      id: uid("bank"),
      ownerId,
      text: item.text,
      normalizedText: normalizeBankText(item.text),
      choicesJson: JSON.stringify(item.choices),
      correctChoiceIndex: item.correctChoiceIndex,
      category: item.category,
      explanation: item.explanation,
      savedAt: item.savedAt,
      editedAt: null,
    }));
    for (let i = 0; i < rows.length; i += 10) {
      await db.insert(schema.bankQuestion).values(rows.slice(i, i + 10));
    }
  }
  return listUserBank(d1, ownerId);
}
