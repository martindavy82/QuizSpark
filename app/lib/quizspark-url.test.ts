import { describe, expect, it } from "vitest";

import { quizSparkUrl } from "./quizspark-url";

describe("quizSparkUrl", () => {
  it("uses the public host for the production app", () => {
    expect(quizSparkUrl("/sessions/session-1/remote", "https://quizspark.party"))
      .toBe("https://quizspark.party/sessions/session-1/remote");
  });

  it("uses a local development origin for localhost", () => {
    expect(quizSparkUrl("/sessions/session-1/remote", "http://localhost:5173"))
      .toBe("http://localhost:5173/sessions/session-1/remote");
  });

  it("uses a LAN origin for network development", () => {
    expect(quizSparkUrl("/join/ABC123", "http://192.168.1.120:5173"))
      .toBe("http://192.168.1.120:5173/join/ABC123");
  });
});
