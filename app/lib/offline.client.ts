/**
 * Client-side Service Worker registration and proactive offline quiz caching.
 */

export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* non-fatal if browser blocks SW (e.g. private mode) */
    });
  };
  if (document.readyState === "complete") {
    register();
  } else {
    window.addEventListener("load", register, { once: true });
  }
}

/**
 * Warm a limited set of library and quiz pages while online. Previously cached
 * Classic content may be available offline; live Audience Party still needs internet.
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
