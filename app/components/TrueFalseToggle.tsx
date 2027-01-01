import { useRef } from "react";

import { isTrueFalse, TRUE_FALSE_CHOICES, type QuizQuestion } from "../lib/quiz";

type Answers = Pick<QuizQuestion, "choices" | "correctChoiceIndex">;

export function TrueFalseToggle({
  question,
  onChange,
}: {
  question: Answers & { id: string };
  onChange: (patch: Answers) => void;
}) {
  // Lets an accidental tick be undone without losing the four typed answers.
  const remembered = useRef(new Map<string, Answers>());
  const checked = isTrueFalse(question.choices);

  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-white/10 px-4 font-black text-slate-200">
      <input
        type="checkbox"
        className="h-5 w-5 cursor-pointer accent-cyan-300"
        checked={checked}
        onChange={() => {
          if (checked) {
            onChange(
              remembered.current.get(question.id) ?? {
                choices: ["", "", "", ""],
                correctChoiceIndex: null,
              },
            );
            return;
          }
          remembered.current.set(question.id, {
            choices: [...question.choices],
            correctChoiceIndex: question.correctChoiceIndex,
          });
          onChange({ choices: [...TRUE_FALSE_CHOICES], correctChoiceIndex: null });
        }}
      />
      True or False question
    </label>
  );
}
