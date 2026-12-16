/**
 * Browser-only audio & local settings helper for QuizSpark.
 * Syncs with localStorage for guests and instant playback; signed-in users
 * also persist settings to D1 via /api/settings.
 */

const SOUND_KEY = "quiz-show-audio-settings-v1";
const DISPLAY_KEY = "quizspark-display-settings-v1";

export type SoundSettings = {
  enabled: boolean;
  volume: number; // 0..1
};

export type DisplaySettings = {
  showWelcome: boolean;
};

const DEFAULT_SOUND: SoundSettings = { enabled: true, volume: 0.65 };
const DEFAULT_DISPLAY: DisplaySettings = { showWelcome: true };

let currentSound: SoundSettings = loadSoundFromStorage();
let audioContext: AudioContext | null = null;

function loadSoundFromStorage(): SoundSettings {
  if (typeof window === "undefined") return { ...DEFAULT_SOUND };
  try {
    const saved = JSON.parse(localStorage.getItem(SOUND_KEY) || "null");
    return {
      enabled: typeof saved?.enabled === "boolean" ? saved.enabled : DEFAULT_SOUND.enabled,
      volume:
        typeof saved?.volume === "number"
          ? Math.min(1, Math.max(0, saved.volume))
          : DEFAULT_SOUND.volume,
    };
  } catch {
    return { ...DEFAULT_SOUND };
  }
}

function saveSoundToStorage(next: SoundSettings) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SOUND_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage quota errors */
  }
}

export function hydrateSettings(opts: { soundEnabled: boolean; soundVolume: number; showWelcome: boolean }) {
  currentSound = {
    enabled: Boolean(opts.soundEnabled),
    volume: Math.min(1, Math.max(0, Number(opts.soundVolume) || 0)),
  };
  saveSoundToStorage(currentSound);
  saveDisplaySettings({ showWelcome: Boolean(opts.showWelcome) });
}

export function getSoundSettings(): SoundSettings {
  if (typeof window !== "undefined") {
    currentSound = loadSoundFromStorage();
  }
  return { ...currentSound };
}

export function setSoundEnabled(enabled: boolean): SoundSettings {
  currentSound = { ...currentSound, enabled: Boolean(enabled) };
  saveSoundToStorage(currentSound);
  if (currentSound.enabled) unlockAudio();
  return { ...currentSound };
}

export function setSoundVolume(volume: number): SoundSettings {
  currentSound = {
    ...currentSound,
    volume: Math.min(1, Math.max(0, Number(volume) || 0)),
  };
  saveSoundToStorage(currentSound);
  return { ...currentSound };
}

export function getDisplaySettings(): DisplaySettings {
  if (typeof window === "undefined") return { ...DEFAULT_DISPLAY };
  try {
    const saved = JSON.parse(localStorage.getItem(DISPLAY_KEY) || "null");
    return {
      showWelcome:
        typeof saved?.showWelcome === "boolean" ? saved.showWelcome : DEFAULT_DISPLAY.showWelcome,
    };
  } catch {
    return { ...DEFAULT_DISPLAY };
  }
}

export function saveDisplaySettings(next: DisplaySettings): DisplaySettings {
  const safe: DisplaySettings = { showWelcome: Boolean(next.showWelcome) };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(DISPLAY_KEY, JSON.stringify(safe));
    } catch {
      /* ignore */
    }
  }
  return safe;
}

export function unlockAudio() {
  if (typeof window === "undefined") return;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return;
  if (!audioContext) audioContext = new AudioContextClass();
  if (audioContext.state === "suspended") {
    audioContext.resume().catch(() => {});
  }
}

const audioFiles = {
  correct: "/sounds/correct.m4a",
  incorrect: "/sounds/wrong.m4a",
  tile: "/sounds/pop.m4a",
  scoring: "/sounds/score.m4a",
} as const;

type SoundName = keyof typeof audioFiles;
const activeAudio = new Map<SoundName, HTMLAudioElement>();

function playAudioFile(name: SoundName) {
  if (typeof window === "undefined" || typeof Audio === "undefined") return;
  if (!currentSound.enabled || currentSound.volume <= 0) return;

  const previous = activeAudio.get(name);
  if (previous) {
    previous.pause();
    previous.currentTime = 0;
  }

  const audio = new Audio(audioFiles[name]);
  audio.preload = "auto";
  audio.volume = Math.min(1, Math.max(0, currentSound.volume));
  activeAudio.set(name, audio);

  const clear = () => {
    if (activeAudio.get(name) === audio) activeAudio.delete(name);
  };
  audio.addEventListener("ended", clear, { once: true });
  audio.addEventListener("error", clear, { once: true });
  audio.play().catch(clear);
}

export function playCorrectSound() {
  playAudioFile("correct");
}

export function playIncorrectSound() {
  playAudioFile("incorrect");
}

export function playScoringSound() {
  playAudioFile("scoring");
}

export function playTileRevealSound() {
  playAudioFile("tile");
}

/** Browser JSON file download helper (replaces Tauri fs/dialog save). */
export function downloadJsonFile(data: unknown, filename: string) {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
