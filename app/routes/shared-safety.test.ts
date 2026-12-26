import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAppUser: vi.fn(),
  listPublicQuizzes: vi.fn(),
  getSharedQuizBySlug: vi.fn(),
  listBlockedUsers: vi.fn(),
  isUserBlocked: vi.fn(),
  getActiveSessionForQuiz: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: { DB: {} } }));
vi.mock("../lib/guards.server", () => ({ getAppUser: mocks.getAppUser }));
vi.mock("../lib/quizzes.server", () => ({
  listPublicQuizzes: mocks.listPublicQuizzes,
  getSharedQuizBySlug: mocks.getSharedQuizBySlug,
}));
vi.mock("../lib/safety.server", () => ({
  listBlockedUsers: mocks.listBlockedUsers,
  isUserBlocked: mocks.isUserBlocked,
}));
vi.mock("../lib/sessions.server", () => ({
  getActiveSessionForQuiz: mocks.getActiveSessionForQuiz,
  getSessionByIdForUser: vi.fn(),
}));

import { loader as explore } from "./explore";
import { loader as detail } from "./share.$slug";
import { loader as play } from "./share.$slug.play";

describe("personal blocks on shared quizzes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAppUser.mockResolvedValue({ id: "reader" });
    mocks.listPublicQuizzes.mockResolvedValue([
      { ownerId: "blocked", id: "hidden" },
      { ownerId: "other", id: "visible" },
    ]);
    mocks.listBlockedUsers.mockResolvedValue([{ id: "blocked", name: "Creator" }]);
    mocks.getSharedQuizBySlug.mockResolvedValue({ id: "hidden", ownerId: "blocked" });
    mocks.isUserBlocked.mockResolvedValue(true);
  });

  it("only hides blocked creators for the signed-in user", async () => {
    const request = new Request("https://quizspark.party/explore");
    const result = await explore({ request } as Parameters<typeof explore>[0]);
    expect(result.quizzes).toEqual([{ ownerId: "other", id: "visible" }]);

    mocks.getAppUser.mockResolvedValue(null);
    const guestResult = await explore({ request } as Parameters<typeof explore>[0]);
    expect(guestResult.quizzes).toHaveLength(2);
  });

  it("does not show blocked shared quizzes through a direct preview or play link", async () => {
    const request = new Request("https://quizspark.party/share/slug");
    const args = { request, params: { slug: "slug" } };
    const attempts = [
      () => detail(args as Parameters<typeof detail>[0]),
      () => play(args as Parameters<typeof play>[0]),
    ];
    for (const attempt of attempts) {
      try {
        await attempt();
        expect.fail("Expected a redirect");
      } catch (error) {
        expect(error).toBeInstanceOf(Response);
        expect((error as Response).headers.get("location")).toBe("/account?blocked=1#blocked-users");
      }
    }
  });
});
