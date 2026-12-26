import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApiUser: vi.fn(),
  getSharedQuizBySlug: vi.fn(),
  sendEmail: vi.fn(),
  reserveSafetySubmission: vi.fn(),
  isUserBlocked: vi.fn(),
  blockUser: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({
  env: { DB: {}, QUIZSPARK_RESEND_API_KEY: "test-key", QUIZSPARK_EMAIL_FROM: "test@example.com" },
}));
vi.mock("../lib/guards.server", () => ({ requireApiUser: mocks.requireApiUser }));
vi.mock("../lib/quizzes.server", () => ({ getSharedQuizBySlug: mocks.getSharedQuizBySlug }));
vi.mock("../lib/email.server", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("../lib/safety.server", () => ({
  reserveSafetySubmission: mocks.reserveSafetySubmission,
  isUserBlocked: mocks.isUserBlocked,
  blockUser: mocks.blockUser,
}));

import { action } from "./api.safety";

function request(body: unknown, origin = "https://quizspark.party") {
  return new Request("https://quizspark.party/api/safety", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

async function submit(body: unknown, origin?: string) {
  return action({ request: request(body, origin) } as Parameters<typeof action>[0]);
}

describe("shared quiz safety endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiUser.mockResolvedValue({ id: "reader", name: "Reader", email: "reader@example.com" });
    mocks.getSharedQuizBySlug.mockResolvedValue({ ownerId: "creator", ownerName: "Creator", title: "Quiz" });
    mocks.reserveSafetySubmission.mockResolvedValue(true);
    mocks.isUserBlocked.mockResolvedValue(false);
    mocks.sendEmail.mockResolvedValue({ sent: true });
  });

  it("sends a report to support without blocking", async () => {
    const result = await submit({ intent: "report", slug: "shared", reason: "Concern" });
    expect(result.status).toBe(200);
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: "support@quizspark.party",
      text: expect.stringContaining("Concern"),
    }));
    expect(mocks.blockUser).not.toHaveBeenCalled();
  });

  it("only blocks the creator for the reporting user after notifying support", async () => {
    const result = await submit({ intent: "block", slug: "shared", reason: "Concern" });
    expect(result.status).toBe(200);
    expect(mocks.blockUser).toHaveBeenCalledWith(expect.anything(), "reader", "creator");
    expect(mocks.sendEmail.mock.invocationCallOrder[0]).toBeLessThan(mocks.blockUser.mock.invocationCallOrder[0]);
  });

  it("does not claim success or block when the notification fails", async () => {
    mocks.sendEmail.mockResolvedValue({ sent: false, reason: "network-error" });
    const result = await submit({ intent: "block", slug: "shared", reason: "Concern" });
    expect(result.status).toBe(503);
    expect(mocks.blockUser).not.toHaveBeenCalled();
    expect(await result.json()).toEqual({
      error: expect.stringContaining("nothing was submitted"),
    });
  });

  it("rejects empty or oversized reasons before sending email", async () => {
    for (const reason of ["   ", "a".repeat(2001)]) {
      expect((await submit({ intent: "report", slug: "shared", reason })).status).toBe(400);
    }
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("refuses cross-origin requests, own quizzes and excessive submissions", async () => {
    const body = { intent: "report", slug: "shared", reason: "Concern" };
    expect((await submit(body, "https://example.com")).status).toBe(403);
    mocks.getSharedQuizBySlug.mockResolvedValueOnce({ ownerId: "reader" });
    expect((await submit(body)).status).toBe(400);
    mocks.reserveSafetySubmission.mockResolvedValue(false);
    expect((await submit(body)).status).toBe(429);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
