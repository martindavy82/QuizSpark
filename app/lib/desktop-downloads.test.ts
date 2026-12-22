import { afterEach, describe, expect, it, vi } from "vitest";

import { getDesktopDownloads } from "./desktop-downloads";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("desktop downloads", () => {
  it("finds the uploaded installers for the latest release", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      tag_name: "v1.2.3",
      assets: [
        { name: "QuizSpark_1.2.3_universal.dmg", state: "uploaded" },
        { name: "QuizSpark_1.2.3_x64-setup.exe", state: "uploaded" },
      ],
    }))));

    expect(await getDesktopDownloads()).toEqual({
      version: "1.2.3",
      mac: "https://github.com/martindavy82/QuizSpark/releases/download/v1.2.3/QuizSpark_1.2.3_universal.dmg",
      windows: "https://github.com/martindavy82/QuizSpark/releases/download/v1.2.3/QuizSpark_1.2.3_x64-setup.exe",
    });
  });

  it("does not offer missing, unfinished, or older installers", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      tag_name: "v1.2.4",
      assets: [
        { name: "QuizSpark_1.2.3_universal.dmg", state: "uploaded" },
        { name: "QuizSpark_1.2.4_x64-setup.exe", state: "starter" },
      ],
    }))));

    expect(await getDesktopDownloads()).toEqual({
      version: "1.2.4",
      mac: null,
      windows: null,
    });
  });

  it("reports GitHub errors and malformed release data", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ tag_name: "../bad", assets: [] }))));

    await expect(getDesktopDownloads()).rejects.toThrow("403");
    await expect(getDesktopDownloads()).rejects.toThrow("invalid desktop release");
  });
});
