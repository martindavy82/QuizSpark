export function quizSparkUrl(path: string, currentOrigin?: string): string {
  const baseOrigin =
    currentOrigin && isLocalOrLanOrigin(currentOrigin)
      ? currentOrigin
      : "https://quizspark.party";

  return new URL(path, baseOrigin).toString();
}

function isLocalOrLanOrigin(origin: string): boolean {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
      return true;
    }
    return (
      hostname.startsWith("10.") ||
      hostname.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname)
    );
  } catch {
    return false;
  }
}
