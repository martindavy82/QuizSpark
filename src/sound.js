const SETTINGS_KEY = "quiz-show-audio-settings-v1";

const DEFAULT_SETTINGS = {
  enabled: true,
  volume: 0.65,
};

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");

    return {
      enabled:
        typeof saved?.enabled === "boolean"
          ? saved.enabled
          : DEFAULT_SETTINGS.enabled,
      volume:
        typeof saved?.volume === "number"
          ? Math.min(1, Math.max(0, saved.volume))
          : DEFAULT_SETTINGS.volume,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let settings = loadSettings();
let audioContext = null;

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // The quiz continues safely even if audio settings cannot be saved.
  }
}

function getAudioContext() {
  if (typeof window === "undefined") return null;

  const AudioContextClass =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) return null;

  if (!audioContext) {
    audioContext = new AudioContextClass();
  }

  if (audioContext.state === "suspended") {
    audioContext.resume().catch(() => {});
  }

  return audioContext;
}

function playTone({
  frequency = 440,
  duration = 0.2,
  delay = 0,
  type = "sine",
  gain = 0.25,
  endFrequency = null,
}) {
  if (!settings.enabled || settings.volume <= 0) return;

  const context = getAudioContext();
  if (!context) return;

  const start = context.currentTime + delay;
  const end = start + duration;

  const oscillator = context.createOscillator();
  const volume = context.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);

  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(1, endFrequency),
      end
    );
  }

  const peak = Math.max(
    0.0001,
    gain * settings.volume
  );

  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(
    peak,
    start + Math.min(0.03, duration / 3)
  );
  volume.gain.exponentialRampToValueAtTime(0.0001, end);

  oscillator.connect(volume);
  volume.connect(context.destination);

  oscillator.start(start);
  oscillator.stop(end + 0.03);
}

export function getSoundSettings() {
  return { ...settings };
}

export function setSoundEnabled(enabled) {
  settings = {
    ...settings,
    enabled: Boolean(enabled),
  };

  saveSettings();

  if (settings.enabled) {
    unlockAudio();
  }

  return getSoundSettings();
}

export function setSoundVolume(volume) {
  settings = {
    ...settings,
    volume: Math.min(1, Math.max(0, Number(volume) || 0)),
  };

  saveSettings();
  return getSoundSettings();
}

export function unlockAudio() {
  const context = getAudioContext();

  if (context?.state === "suspended") {
    context.resume().catch(() => {});
  }
}

const audioFiles = {
  correct: "/sounds/correct.m4a",
  incorrect: "/sounds/wrong.m4a",
  tile: "/sounds/pop.m4a",
  scoring: "/sounds/score.m4a",
};

const activeAudio = new Map();

function playAudioFile(name) {
  if (!settings.enabled || settings.volume <= 0 || typeof Audio === "undefined") {
    return;
  }

  const source = audioFiles[name];
  if (!source) return;

  const previous = activeAudio.get(name);
  if (previous) {
    previous.pause();
    previous.currentTime = 0;
  }

  const audio = new Audio(source);
  audio.preload = "auto";
  audio.volume = Math.min(1, Math.max(0, settings.volume));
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

export function playWinnerFanfare() {
  playAudioFile("correct");
}
