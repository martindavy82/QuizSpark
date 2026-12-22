import { afterEach, describe, expect, it, vi } from "vitest";

import { getDesktopDownloads, isPhoneOrTablet, shouldShowDesktopDownload } from "./desktop-downloads";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("phone and tablet detection", () => {
  it.each([
    ["iPhone", "iPhone", 5],
    ["iPad", "iPad", 5],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", "MacIntel", 5],
    ["Mozilla/5.0 (Linux; Android 14; Tablet)", "Linux armv8l", 5],
  ])("recognises mobile device %s", (userAgent, platform, maxTouchPoints) => {
    expect(isPhoneOrTablet({ userAgent, platform, maxTouchPoints })).toBe(true);
  });

  it.each([
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", "MacIntel", 0],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Win32", 10],
  ])("keeps the download link for computer %s", (userAgent, platform, maxTouchPoints) => {
    expect(isPhoneOrTablet({ userAgent, platform, maxTouchPoints })).toBe(false);
  });
});

describe("desktop download visibility", () => {
  const computer = {
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)",
    platform: "MacIntel",
    maxTouchPoints: 0,
  };

  it("hides the link in the desktop app but keeps it in a computer browser", () => {
    expect(shouldShowDesktopDownload(computer, { isTauri: true })).toBe(false);
    expect(shouldShowDesktopDownload(computer, {})).toBe(true);
    expect(shouldShowDesktopDownload(computer, { isTauri: false })).toBe(true);
  });

  it("keeps the link hidden on phones and tablets", () => {
    expect(shouldShowDesktopDownload({ ...computer, platform: "iPhone", userAgent: "iPhone" }, {})).toBe(false);
    expect(shouldShowDesktopDownload({ ...computer, maxTouchPoints: 5 }, {})).toBe(false);
  });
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
