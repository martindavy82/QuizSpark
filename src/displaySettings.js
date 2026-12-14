const DISPLAY_SETTINGS_KEY = "quizspark-display-settings-v1";

const DEFAULT_DISPLAY_SETTINGS = {
  launchMaximized: true,
  showWelcome: true,
};

export function getDisplaySettings() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(DISPLAY_SETTINGS_KEY) || "null",
    );
    return {
      launchMaximized:
        typeof saved?.launchMaximized === "boolean"
          ? saved.launchMaximized
          : DEFAULT_DISPLAY_SETTINGS.launchMaximized,
      showWelcome:
        typeof saved?.showWelcome === "boolean"
          ? saved.showWelcome
          : DEFAULT_DISPLAY_SETTINGS.showWelcome,
    };
  } catch {
    return { ...DEFAULT_DISPLAY_SETTINGS };
  }
}

export function saveDisplaySettings(settings) {
  const safe = {
    launchMaximized: Boolean(settings.launchMaximized),
    showWelcome: Boolean(settings.showWelcome),
  };
  localStorage.setItem(DISPLAY_SETTINGS_KEY, JSON.stringify(safe));
  return safe;
}
