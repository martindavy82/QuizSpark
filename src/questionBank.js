const QUESTION_BANK_KEY = "quiz-show-question-bank-v1";

export function loadQuestionBank() {
  try {
    const parsed = JSON.parse(localStorage.getItem(QUESTION_BANK_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQuestionBank(bank) {
  localStorage.setItem(QUESTION_BANK_KEY, JSON.stringify(bank));
  return bank;
}

export function normalizeBankText(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function isLikelyDuplicate(bank, question) {
  const wording = normalizeBankText(question?.text);
  return Boolean(wording) && bank.some(item => normalizeBankText(item.text) === wording);
}

export function makeBankItem(question) {
  return {
    id: `bank-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    text: String(question.text || "").trim(),
    choices: [...question.choices],
    correctChoiceIndex: question.correctChoiceIndex,
    category: String(question.category || "").trim(),
    explanation: String(question.explanation || "").trim(),
    savedAt: new Date().toISOString(),
  };
}
