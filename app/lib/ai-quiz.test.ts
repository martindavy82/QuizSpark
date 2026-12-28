import { describe, expect, it } from "vitest";

import {
  getAiQuizMaxTokens,
  parseAiQuizOutput,
  parseAiQuizRequest,
} from "./ai-quiz";

function validOutput(questionCount = 5) {
  return {
    title: "Space Quiz",
    description: "A short quiz about space.",
    questions: Array.from({ length: questionCount }, (_, index) => ({
      category: "Space",
      text: `Question ${index + 1}?`,
      choices: ["Mercury", "Venus", "Earth", "Mars"],
      correctChoiceIndex: 2,
      explanation: "Earth is our home planet.",
    })),
  };
}

describe("AI quiz validation", () => {
  it("accepts valid settings and trims the topic", () => {
    expect(
      parseAiQuizRequest({
        topic: "  Space  ",
        audience: "",
        difficulty: "mixed",
        questionCount: 5,
      }),
    ).toEqual({
      topic: "Space",
      audience: "",
      difficulty: "mixed",
      questionCount: 5,
    });
  });

  it("accepts whole-number question counts from 2 to 20", () => {
    for (const questionCount of [2, 4, 6, 19, 20]) {
      expect(
        parseAiQuizRequest({
          topic: "Space",
          audience: "",
          difficulty: "mixed",
          questionCount,
        }).questionCount,
      ).toBe(questionCount);
    }
  });

  it("rejects invalid topics and question counts", () => {
    expect(() =>
      parseAiQuizRequest({
        topic: "",
        audience: "",
        difficulty: "mixed",
        questionCount: 5,
      }),
    ).toThrow("topic");
    for (const questionCount of [0, 1, 21, 2.5, "6", null]) {
      expect(() =>
        parseAiQuizRequest({
          topic: "Space",
          audience: "",
          difficulty: "mixed",
          questionCount,
        }),
      ).toThrow("between 2 and 20");
    }
  });

  it("allows enough output tokens for 20 concise questions", () => {
    expect(getAiQuizMaxTokens(20)).toBe(4096);
  });

  it("accepts valid structured output and supports the Workers AI response wrapper", () => {
    const quiz = parseAiQuizOutput(
      { response: JSON.stringify(validOutput()) },
      5,
    );
    expect(quiz.title).toBe("Space Quiz");
    expect(quiz.questions).toHaveLength(5);
    expect(quiz.questions[0].correctChoiceIndex).toBe(2);
  });

  it("accepts a complete 20-question draft", () => {
    expect(parseAiQuizOutput(validOutput(20), 20).questions).toHaveLength(20);
  });

  it("rejects the wrong number of questions and duplicate answer choices", () => {
    expect(() => parseAiQuizOutput(validOutput(4), 5)).toThrow("requested number");

    const duplicateChoices = validOutput();
    duplicateChoices.questions[0].choices = ["Earth", "Earth", "Venus", "Mars"];
    expect(() => parseAiQuizOutput(duplicateChoices, 5)).toThrow("distinct answers");
  });
});
