import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  aiRun: vi.fn(),
  createQuiz: vi.fn(),
  dbFirst: vi.fn(),
  getAiQuizEnabled: vi.fn(),
  requireApiUser: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    AI: { run: mocks.aiRun },
    DB: {
      prepare: () => ({
        bind: () => ({ first: mocks.dbFirst }),
      }),
    },
  },
}));

vi.mock("../lib/guards.server", () => ({
  requireApiUser: mocks.requireApiUser,
}));

vi.mock("../lib/site-settings.server", () => ({
  getAiQuizEnabled: mocks.getAiQuizEnabled,
}));

vi.mock("../lib/quizzes.server", () => ({
  createQuiz: mocks.createQuiz,
}));

import { action } from "./api.ai-quiz";

function createRequest(questionCount = 5) {
  return new Request("https://quizspark.party/api/ai-quiz", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      topic: "Christmas",
      audience: "Family",
      difficulty: "mixed",
      questionCount,
    }),
  });
}

describe("AI quiz generation endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAiQuizEnabled.mockResolvedValue(true);
    mocks.requireApiUser.mockResolvedValue({ id: "user-1" });
    mocks.dbFirst.mockResolvedValue({ request_count: 1 });
  });

  it("reports an AI service failure without claiming the app quota is exhausted", async () => {
    mocks.aiRun.mockRejectedValue(new Error("service unavailable"));

    const response = await action(
      { request: createRequest() } as Parameters<typeof action>[0],
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error:
        "QuizSpark couldn't reach its AI service just now. This may be a temporary service or account allowance issue. Please try again later.",
    });
  });

  it("reports an unusable AI response separately from a service failure", async () => {
    mocks.aiRun.mockResolvedValue({ response: "not valid JSON" });

    const response = await action(
      { request: createRequest() } as Parameters<typeof action>[0],
    );

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error:
        "The AI returned a quiz QuizSpark couldn't use, so no draft was saved. Please try again later.",
    });
  });

  it("uses the entered topic as the saved quiz title", async () => {
    mocks.aiRun.mockResolvedValue(
      JSON.stringify({
        title: "A festive family quiz",
        description: "A short Christmas quiz.",
        questions: Array.from({ length: 5 }, (_, index) => ({
          category: "Traditions",
          text: `Question ${index + 1}?`,
          choices: ["Option A", "Option B", "Option C", "Option D"],
          correctChoiceIndex: 1,
          explanation: "This is the correct answer.",
        })),
      }),
    );
    mocks.createQuiz.mockResolvedValue({ id: "quiz-1" });

    const response = await action(
      { request: createRequest() } as Parameters<typeof action>[0],
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ quiz: { id: "quiz-1" } });
    expect(mocks.createQuiz).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
      expect.objectContaining({
        title: "Christmas",
        description: "A short Christmas quiz.",
      }),
    );
  });

  it.each([2, 6])("creates a draft with %i requested questions", async (questionCount) => {
    mocks.aiRun.mockResolvedValue(
      JSON.stringify({
        title: "Space quiz",
        description: "A short space quiz.",
        questions: Array.from({ length: questionCount }, (_, index) => ({
          category: "Space",
          text: `Question ${index + 1}?`,
          choices: ["Option A", "Option B", "Option C", "Option D"],
          correctChoiceIndex: 1,
          explanation: "This is the correct answer.",
        })),
      }),
    );
    mocks.createQuiz.mockResolvedValue({ id: "quiz-1" });

    const response = await action(
      { request: createRequest(questionCount) } as Parameters<typeof action>[0],
    );

    expect(response.status).toBe(201);
    expect(mocks.createQuiz).toHaveBeenCalledOnce();
    expect(mocks.createQuiz.mock.calls[0][2].questions).toHaveLength(questionCount);
  });

  it("rejects one question without calling AI", async () => {
    const response = await action(
      { request: createRequest(1) } as Parameters<typeof action>[0],
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Choose between 2 and 20 questions." });
    expect(mocks.aiRun).not.toHaveBeenCalled();
  });
});
