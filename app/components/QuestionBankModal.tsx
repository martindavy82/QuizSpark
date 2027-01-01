import { useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Download,
  Pencil,
  Plus,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";

import {
  buildQuestionBankBackupExport,
  isTrueFalse,
  questionProblems,
  visibleChoices,
  type BankQuestion,
} from "../lib/quiz";
import { TrueFalseToggle } from "./TrueFalseToggle";
import { downloadJsonFile } from "../lib/sound.client";
import { Action, Button, SettingsCogButton } from "./quizspark-ui";
import { useQuizSettings } from "./SettingsModal";

export function QuestionBankModal({
  bank,
  onBankChange,
  onAddToQuiz,
  onNotice,
  onClose,
}: {
  bank: BankQuestion[];
  onBankChange: (next: BankQuestion[]) => void;
  onAddToQuiz: (item: BankQuestion) => void;
  onNotice: (notice: { ok: boolean; text: string }) => void;
  onClose: () => void;
}) {
  const { openSettings } = useQuizSettings();
  const [bankSearch, setBankSearch] = useState("");
  const [bankCategory, setBankCategory] = useState("all");
  const [bankSort, setBankSort] = useState("newest");
  // Ticking True or False clears the correct answer until one is chosen again.
  const [bankEditItem, setBankEditItem] = useState<
    (Omit<BankQuestion, "correctChoiceIndex"> & { correctChoiceIndex: number | null }) | null
  >(null);
  const [bankDeleteTarget, setBankDeleteTarget] = useState<BankQuestion | null>(null);
  const [lastDeleted, setLastDeleted] = useState<BankQuestion | null>(null);
  const [busy, setBusy] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const bankCategories = useMemo(
    () => [
      "all",
      ...Array.from(new Set(bank.map((q) => q.category).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    ],
    [bank],
  );

  const filteredBank = useMemo(() => {
    const term = bankSearch.trim().toLowerCase();
    const filtered = bank.filter(
      (q) =>
        (bankCategory === "all" || q.category === bankCategory) &&
        (!term || `${q.text} ${q.category} ${q.explanation}`.toLowerCase().includes(term)),
    );
    return [...filtered].sort((a, b) =>
      bankSort === "oldest"
        ? new Date(a.savedAt || 0).getTime() - new Date(b.savedAt || 0).getTime()
        : bankSort === "wording"
          ? (a.text || "").localeCompare(b.text || "")
          : bankSort === "category"
            ? (a.category || "").localeCompare(b.category || "") ||
              (a.text || "").localeCompare(b.text || "")
            : new Date(b.savedAt || 0).getTime() - new Date(a.savedAt || 0).getTime(),
    );
  }, [bank, bankSearch, bankCategory, bankSort]);

  const updateBankEditChoice = (index: number, value: string) => {
    setBankEditItem((item) => {
      if (!item) return null;
      const choices: [string, string, string, string] = [...item.choices];
      choices[index] = value;
      return { ...item, choices };
    });
  };

  async function saveEditedBankQuestion() {
    if (!bankEditItem) return;
    const validation = questionProblems(bankEditItem);
    if (validation.length > 0) {
      onNotice({ ok: false, text: `Banked question cannot be saved: ${validation[0]}.` });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/bank/${bankEditItem.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bankEditItem),
      });
      const data = (await res.json()) as { item?: BankQuestion; error?: string };
      if (!res.ok || !data.item) {
        onNotice({ ok: false, text: data.error || "Could not update banked question." });
      } else {
        onBankChange(bank.map((x) => (x.id === data.item!.id ? data.item! : x)));
        setBankEditItem(null);
        onNotice({ ok: true, text: "Banked question updated successfully." });
      }
    } catch {
      onNotice({ ok: false, text: "Network error while saving banked question." });
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteBankQuestion() {
    if (!bankDeleteTarget) return;
    const target = bankDeleteTarget;
    setBusy(true);
    try {
      const res = await fetch(`/api/bank/${target.id}`, { method: "DELETE" });
      if (!res.ok) {
        onNotice({ ok: false, text: "Could not delete banked question." });
      } else {
        onBankChange(bank.filter((x) => x.id !== target.id));
        setLastDeleted(target);
        setBankDeleteTarget(null);
      }
    } catch {
      onNotice({ ok: false, text: "Network error while deleting banked question." });
    } finally {
      setBusy(false);
    }
  }

  async function undoDeleteBankQuestion() {
    if (!lastDeleted) return;
    setBusy(true);
    try {
      const res = await fetch("/api/bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: lastDeleted.text,
          choices: lastDeleted.choices,
          correctChoiceIndex: lastDeleted.correctChoiceIndex,
          category: lastDeleted.category,
          explanation: lastDeleted.explanation,
          savedAt: lastDeleted.savedAt,
        }),
      });
      const data = (await res.json()) as { item?: BankQuestion; error?: string };
      if (res.ok && data.item) {
        onBankChange([data.item, ...bank]);
        setLastDeleted(null);
      } else {
        onNotice({ ok: false, text: data.error || "Could not restore banked question." });
      }
    } catch {
      onNotice({ ok: false, text: "Network error while restoring banked question." });
    } finally {
      setBusy(false);
    }
  }

  function exportQuestionBank() {
    const { payload, filename } = buildQuestionBankBackupExport(bank);
    downloadJsonFile(payload, filename);
    onNotice({
      ok: true,
      text: `Question bank backup saved successfully for ${bank.length} questions.`,
    });
  }

  async function handleRestoreFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const count = Array.isArray(parsed?.questions) ? parsed.questions.length : 0;
      if (
        !window.confirm(
          `Replace your current question bank with ${count} restored questions?`,
        )
      ) {
        return;
      }
      setBusy(true);
      const res = await fetch("/api/bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "restore", data: parsed }),
      });
      const data = (await res.json()) as { bank?: BankQuestion[]; error?: string };
      if (!res.ok || !data.bank) {
        onNotice({ ok: false, text: data.error || "The question bank could not be restored." });
      } else {
        onBankChange(data.bank);
        setBankSearch("");
        setBankCategory("all");
        setLastDeleted(null);
        onNotice({
          ok: true,
          text: `Restored ${data.bank.length} questions to the reusable question bank.`,
        });
      }
    } catch (error) {
      onNotice({
        ok: false,
        text:
          error instanceof SyntaxError
            ? "The selected question-bank backup is not valid JSON."
            : error instanceof Error
              ? error.message
              : "The question bank could not be restored.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 p-5">
      <div className="mx-auto flex h-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-cyan-300/25 bg-slate-900 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 p-5">
          <div>
            <p className="text-sm font-black uppercase tracking-widest text-cyan-300">
              Question bank
            </p>
            <h2 className="text-3xl font-black">Reusable question bank</h2>
            <p className="text-slate-400">
              Copy a saved question into this quiz. The banked original remains unchanged.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={exportQuestionBank}
              className="border-emerald-300/30 bg-emerald-300/10 font-black text-emerald-100"
            >
              <Download className="mr-2 h-4 w-4" />
              Back up bank
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => restoreInputRef.current?.click()}
              className="border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100"
            >
              <Upload className="mr-2 h-4 w-4" />
              Restore bank
            </Button>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreFile}
              className="hidden"
            />
            <SettingsCogButton onClick={openSettings} />
            <button
              type="button"
              onClick={onClose}
              className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl border border-white/10 hover:border-cyan-300/50"
              aria-label="Close question bank"
            >
              <X />
            </button>
          </div>
        </div>

        <div className="border-b border-white/10 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="font-black text-cyan-200">
              {bank.length} {bank.length === 1 ? "question" : "questions"} in the bank
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {lastDeleted && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={undoDeleteBankQuestion}
                  className="border-amber-300/40 bg-amber-300/10 font-black text-amber-200"
                  title="Restore the most recently deleted banked question."
                >
                  <Undo2 className="mr-2 h-4 w-4" />
                  Undo delete
                </Button>
              )}
              <p className="text-sm text-slate-400">Showing {filteredBank.length}</p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-[1fr_230px_220px]">
            <input
              className="editbox w-full"
              placeholder="Search question bank..."
              value={bankSearch}
              onChange={(e) => setBankSearch(e.target.value)}
            />
            <select
              className="editbox"
              value={bankCategory}
              onChange={(e) => setBankCategory(e.target.value)}
            >
              {bankCategories.map((category) => (
                <option key={category} value={category}>
                  {category === "all" ? "All categories" : category}
                </option>
              ))}
            </select>
            <select
              className="editbox"
              value={bankSort}
              onChange={(e) => setBankSort(e.target.value)}
            >
              <option value="newest">Newest saved</option>
              <option value="oldest">Oldest saved</option>
              <option value="wording">Question wording</option>
              <option value="category">Category</option>
            </select>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {filteredBank.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredBank.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-white/10 bg-slate-950/55 p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
                        {item.category || "Uncategorised"}
                      </p>
                      <h3 className="mt-2 text-xl font-black">{item.text}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBankEditItem({ ...item, choices: [...item.choices] })}
                        className="flex cursor-pointer items-center gap-2 rounded-lg border border-cyan-300/20 px-3 py-2 text-cyan-200 hover:bg-cyan-300/10"
                        aria-label="Edit banked question"
                      >
                        <Pencil className="h-4 w-4" />
                        <span className="font-bold">Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBankDeleteTarget(item)}
                        className="cursor-pointer p-1 text-rose-300 hover:text-rose-200"
                        aria-label="Delete banked question"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    {visibleChoices(item.choices).map((choice, i) => (
                      <p
                        key={i}
                        className={`rounded-xl border p-2 text-sm ${
                          i === item.correctChoiceIndex
                            ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-100"
                            : "border-white/10 text-slate-300"
                        }`}
                      >
                        {String.fromCharCode(65 + i)} · {choice}
                      </p>
                    ))}
                  </div>
                  {item.explanation && (
                    <p className="mt-3 text-sm text-slate-400">{item.explanation}</p>
                  )}
                  <Button
                    type="button"
                    onClick={() => onAddToQuiz(item)}
                    className="mt-4 w-full bg-cyan-300 font-black text-slate-950 hover:bg-yellow-300"
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Add to this quiz
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid h-full min-h-60 place-items-center text-center">
              <div>
                <BookOpen className="mx-auto h-12 w-12 text-slate-600" />
                <h3 className="mt-3 text-2xl font-black">No banked questions found</h3>
                <p className="mt-2 text-slate-400">
                  Save a completed question to the bank, or change the search and category filter.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {bankEditItem && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/90 p-5">
          <div className="w-full max-w-4xl rounded-3xl border border-cyan-300/30 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-black uppercase tracking-widest text-cyan-300">
                  Question bank
                </p>
                <h3 className="text-3xl font-black">Edit banked question</h3>
              </div>
              <button
                type="button"
                onClick={() => setBankEditItem(null)}
                className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl border border-white/10"
                aria-label="Close edit dialog"
              >
                <X />
              </button>
            </div>
            <label className="mt-5 block">
              <span className="mb-2 block font-black text-cyan-100">Question wording</span>
              <textarea
                className="editbox w-full text-lg font-bold"
                rows={3}
                placeholder="Type your question here..."
                value={bankEditItem.text}
                onChange={(e) =>
                  setBankEditItem((item) => (item ? { ...item, text: e.target.value } : null))
                }
              />
            </label>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-400">
                {isTrueFalse(bankEditItem.choices)
                  ? "Click A or B to mark whether True or False is correct."
                  : "Enter four possible answers below, then click the letter of the correct answer."}
              </p>
              <TrueFalseToggle
                question={bankEditItem}
                onChange={(patch) =>
                  setBankEditItem((item) => (item ? { ...item, ...patch } : null))
                }
              />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {visibleChoices(bankEditItem.choices).map((choice, i) => (
                <div
                  key={i}
                  className={`flex items-center rounded-xl border p-3 ${
                    bankEditItem.correctChoiceIndex === i
                      ? "border-emerald-300 bg-emerald-300/10"
                      : "border-white/10"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setBankEditItem((item) =>
                        item ? { ...item, correctChoiceIndex: i } : null,
                      )
                    }
                    className="mr-3 grid h-11 w-11 cursor-pointer place-items-center rounded-xl bg-white/10"
                  >
                    {bankEditItem.correctChoiceIndex === i ? (
                      <Check />
                    ) : (
                      String.fromCharCode(65 + i)
                    )}
                  </button>
                  <input
                    className="min-w-0 flex-1 bg-transparent outline-none"
                    value={choice}
                    readOnly={isTrueFalse(bankEditItem.choices)}
                    onChange={(e) => updateBankEditChoice(i, e.target.value)}
                  />
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <label>
                <span className="mb-2 block font-black text-cyan-100">Category</span>
                <input
                  className="editbox w-full"
                  value={bankEditItem.category || ""}
                  onChange={(e) =>
                    setBankEditItem((item) =>
                      item ? { ...item, category: e.target.value } : null,
                    )
                  }
                />
              </label>
              <label>
                <span className="mb-2 block font-black text-cyan-100">Explanation</span>
                <input
                  className="editbox w-full"
                  value={bankEditItem.explanation || ""}
                  onChange={(e) =>
                    setBankEditItem((item) =>
                      item ? { ...item, explanation: e.target.value } : null,
                    )
                  }
                />
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <Action type="button" onClick={() => setBankEditItem(null)}>
                Cancel
              </Action>
              <Button
                type="button"
                disabled={busy}
                onClick={saveEditedBankQuestion}
                className="bg-emerald-300 font-black text-slate-950 hover:bg-yellow-300"
              >
                Save banked question
              </Button>
            </div>
          </div>
        </div>
      )}

      {bankDeleteTarget && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/90 p-5">
          <div className="w-full max-w-lg rounded-3xl border border-rose-300/30 bg-slate-900 p-7 shadow-2xl">
            <Trash2 className="h-12 w-12 text-rose-300" />
            <h3 className="mt-4 text-3xl font-black">Delete banked question?</h3>
            <p className="mt-3 text-slate-300">
              This removes <strong className="text-white">{bankDeleteTarget.text}</strong> from the
              reusable bank. Quizzes already using it will not be changed.
            </p>
            <div className="mt-7 grid grid-cols-2 gap-3">
              <Action type="button" onClick={() => setBankDeleteTarget(null)}>
                Cancel
              </Action>
              <Button
                type="button"
                disabled={busy}
                onClick={confirmDeleteBankQuestion}
                className="bg-rose-400 font-black text-slate-950 hover:bg-rose-300"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Delete from bank
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
