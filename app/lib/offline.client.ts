/**
 * Client-side Service Worker registration and proactive offline quiz caching.
 */

export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* non-fatal if browser blocks SW (e.g. private mode) */
    });
  });
}

/**
 * Proactively warm the Service Worker cache with the user's library & playable
 * quiz pages while online so they open and play seamlessly if Wi-Fi drops.
 */
export function warmOfflineQuizzes(quizIds: string[]) {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !navigator.onLine) {
    return;
  }

  const urls = ["/", "/_root.data", "/explore", "/explore.data", "/api/quizzes", "/api/bank"];
  for (const id of quizIds.slice(0, 20)) {
    const encoded = encodeURIComponent(id);
    urls.push(
      `/quizzes/${encoded}/play`,
      `/quizzes/${encoded}/play.data`,
      `/quizzes/${encoded}/edit`,
      `/quizzes/${encoded}/edit.data`,
    );
  }

  navigator.serviceWorker.ready
    .then((reg) => {
      reg.active?.postMessage({ type: "WARM_OFFLINE_URLS", urls });
    })
    .catch(() => {});
}

/** Clear cached private quiz pages when a user signs out on a shared device. */
export async function clearOfflineUserCache() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage({ type: "CLEAR_USER_CACHE" });
  } catch {
    /* ignore */
  }
}
