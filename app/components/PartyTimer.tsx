import { useEffect, useState } from "react";

import { getPartyTimeRemainingSeconds } from "../lib/party";

export function usePartyTimeRemaining(
  durationSeconds: number | null,
  questionOpenedAt: number | null,
  pausedAt: number | null = null,
) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (durationSeconds === null || questionOpenedAt === null) {
      setNow(null);
      return;
    }
    if (pausedAt !== null) {
      setNow(pausedAt);
      return;
    }

    const update = () => setNow(Date.now());
    update();
    const intervalId = window.setInterval(update, 250);
    return () => window.clearInterval(intervalId);
  }, [durationSeconds, questionOpenedAt, pausedAt]);

  if (durationSeconds === null || questionOpenedAt === null) return null;
  return getPartyTimeRemainingSeconds(
    durationSeconds,
    questionOpenedAt,
    pausedAt ?? now ?? Date.now(),
  );
}

export function PartyTimerReadout({
  remainingSeconds,
  size = "compact",
}: {
  remainingSeconds: number | null;
  size?: "compact" | "large";
}) {
  if (remainingSeconds === null) return null;

  const urgent = remainingSeconds <= 5;
  const large = size === "large";

  return (
    <div
      role="timer"
      aria-live="off"
      aria-label={
        remainingSeconds === 0
          ? "Time is up"
          : `${remainingSeconds} ${remainingSeconds === 1 ? "second" : "seconds"} remaining`
      }
      className={`inline-flex items-center justify-center gap-2 rounded-xl border font-black tabular-nums ${
        urgent
          ? "border-rose-300/50 bg-rose-300/15 text-rose-200"
          : "border-amber-300/45 bg-amber-300/15 text-amber-200"
      } ${large ? "min-w-32 px-4 py-1.5" : "px-3 py-1"}`}
    >
      <span className={large ? "text-5xl leading-none" : "text-2xl leading-none"}>
        {remainingSeconds}
      </span>
      <span
        className={`uppercase tracking-wide ${
          large ? "text-xs" : "text-[10px]"
        }`}
      >
        {remainingSeconds === 0
          ? "Time's up"
          : remainingSeconds === 1
            ? "second left"
            : "seconds left"}
      </span>
    </div>
  );
}
