import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { KeyRound, Play, Volume2, VolumeX, X } from "lucide-react";

import packageJson from "../../package.json";
import type { UserSettingsData } from "../lib/quiz";
import {
  getDisplaySettings,
  getSoundSettings,
  hydrateSettings,
  playCorrectSound,
  saveDisplaySettings,
  setSoundEnabled,
  setSoundVolume,
  unlockAudio,
} from "../lib/sound.client";
import { Button, H } from "./quizspark-ui";

type SettingsContextValue = {
  soundEnabled: boolean;
  soundVolume: number;
  showWelcome: boolean;
  openSettings: () => void;
  openSettingsWithoutAudio: () => void;
  updateSoundEnabled: (enabled: boolean) => void;
  updateSoundVolume: (volume: number) => void;
  updateShowWelcome: (show: boolean) => void;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useQuizSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useQuizSettings must be used within SettingsProvider");
  return ctx;
}

export function SettingsProvider({
  initialSettings,
  isSignedIn,
  children,
}: {
  initialSettings: UserSettingsData | null;
  isSignedIn: boolean;
  children: ReactNode;
}) {
  const [soundEnabledState, setSoundEnabledState] = useState(
    initialSettings?.soundEnabled ?? true,
  );
  const [soundVolumeState, setSoundVolumeState] = useState(
    initialSettings?.soundVolume ?? 0.65,
  );
  const [showWelcomeState, setShowWelcomeState] = useState(
    initialSettings?.showWelcome ?? true,
  );
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"settings" | "guides" | "about">("settings");
  const [showAudioSettings, setShowAudioSettings] = useState(true);

  useEffect(() => {
    if (initialSettings) {
      hydrateSettings(initialSettings);
      setSoundEnabledState(initialSettings.soundEnabled);
      setSoundVolumeState(initialSettings.soundVolume);
      setShowWelcomeState(initialSettings.showWelcome);
    } else {
      const localSound = getSoundSettings();
      const localDisplay = getDisplaySettings();
      setSoundEnabledState(localSound.enabled);
      setSoundVolumeState(localSound.volume);
      setShowWelcomeState(localDisplay.showWelcome);
    }
  }, [initialSettings]);

  const persistRemote = useCallback(
    (patch: Partial<UserSettingsData>) => {
      if (!isSignedIn) return;
      fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => {});
    },
    [isSignedIn],
  );

  const updateSoundEnabled = useCallback(
    (enabled: boolean) => {
      unlockAudio();
      const updated = setSoundEnabled(enabled);
      setSoundEnabledState(updated.enabled);
      persistRemote({ soundEnabled: updated.enabled });
    },
    [persistRemote],
  );

  const updateSoundVolume = useCallback(
    (volume: number) => {
      const updated = setSoundVolume(volume);
      setSoundVolumeState(updated.volume);
      persistRemote({ soundVolume: updated.volume });
    },
    [persistRemote],
  );

  const updateShowWelcome = useCallback(
    (showWelcome: boolean) => {
      const updated = saveDisplaySettings({ showWelcome });
      setShowWelcomeState(updated.showWelcome);
      persistRemote({ showWelcome: updated.showWelcome });
    },
    [persistRemote],
  );

  const openSettings = useCallback(() => {
    setShowAudioSettings(true);
    setTab("settings");
    setOpen(true);
  }, []);
  const openSettingsWithoutAudio = useCallback(() => {
    setShowAudioSettings(false);
    setTab("settings");
    setOpen(true);
  }, []);

  return (
    <SettingsContext.Provider
      value={{
        soundEnabled: soundEnabledState,
        soundVolume: soundVolumeState,
        showWelcome: showWelcomeState,
        openSettings,
        openSettingsWithoutAudio,
        updateSoundEnabled,
        updateSoundVolume,
        updateShowWelcome,
      }}
    >
      {children}
      {open && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/90 p-5">
          <div
            className="flex max-h-[calc(100dvh-2.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-cyan-300/25 bg-slate-900 text-white shadow-[0_0_70px_rgba(34,211,238,.12)]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-about-title"
          >
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/10 p-5">
              <div>
                <p className="text-sm font-black uppercase tracking-widest text-cyan-300">
                  QuizSpark
                </p>
                <h2 id="settings-about-title" className="text-3xl font-black">
                  Settings &amp; About
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl border border-white/10 transition hover:border-cyan-300/50 hover:bg-cyan-300/10 focus:outline-none focus:ring-4 focus:ring-cyan-300/20"
                aria-label="Close Settings and About"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2 border-b border-white/10 px-5 pt-4">
              <button
                type="button"
                onClick={() => setTab("settings")}
                aria-pressed={tab === "settings"}
                className={`cursor-pointer rounded-t-xl px-5 py-3 font-black transition ${
                  tab === "settings"
                    ? "bg-cyan-300 text-slate-950"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                Settings
              </button>
              <button
                type="button"
                onClick={() => setTab("guides")}
                aria-pressed={tab === "guides"}
                className={`cursor-pointer rounded-t-xl px-5 py-3 font-black transition ${
                  tab === "guides"
                    ? "bg-cyan-300 text-slate-950"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                Guides
              </button>
              <button
                type="button"
                onClick={() => setTab("about")}
                aria-pressed={tab === "about"}
                className={`cursor-pointer rounded-t-xl px-5 py-3 font-black transition ${
                  tab === "about"
                    ? "bg-cyan-300 text-slate-950"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                About
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6">
              {tab === "settings" ? (
                <div className="space-y-6">
                  {showAudioSettings && (
                    <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h3 className="text-xl font-black text-cyan-200">Audio</h3>
                          <p className="mt-1 text-sm text-slate-400">
                            These are the same sound settings used in Game Setup.
                          </p>
                        </div>
                        <Button
                          type="button"
                          onClick={() => updateSoundEnabled(!soundEnabledState)}
                          variant="outline"
                          className={`min-w-44 font-black ${
                            soundEnabledState
                              ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200"
                              : "border-white/15 bg-white/5 text-slate-300"
                          }`}
                        >
                          {soundEnabledState ? (
                            <Volume2 className="mr-2 h-5 w-5" />
                          ) : (
                            <VolumeX className="mr-2 h-5 w-5" />
                          )}
                          {soundEnabledState ? "Sound: On" : "Sound: Off"}
                        </Button>
                      </div>
                      <div className="mt-5 grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                        <label htmlFor="settings-volume" className="font-black text-slate-200">
                          Volume
                        </label>
                        <input
                          id="settings-volume"
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={soundVolumeState}
                          disabled={!soundEnabledState}
                          onChange={(e) => updateSoundVolume(Number(e.target.value))}
                          className="w-full accent-cyan-300 disabled:opacity-35"
                        />
                        <span className="min-w-14 text-right font-black text-cyan-200">
                          {Math.round(soundVolumeState * 100)}%
                        </span>
                      </div>
                      <div className="mt-4 flex justify-end">
                        <Button
                          type="button"
                          disabled={!soundEnabledState || soundVolumeState === 0}
                          onClick={() => {
                            unlockAudio();
                            playCorrectSound();
                          }}
                          variant="outline"
                          className={`border-cyan-300/30 bg-cyan-300/10 font-black text-cyan-100 ${H}`}
                        >
                          <Play className="mr-2 h-4 w-4" />
                          Test sound
                        </Button>
                      </div>
                    </section>
                  )}

                  <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                    <h3 className="text-xl font-black text-cyan-200">Display</h3>
                    <p className="mt-1 text-sm text-slate-400">
                      {isSignedIn
                        ? "Your preferences sync automatically to your account."
                        : "Preferences are remembered in this browser."}
                    </p>
                    <div className="mt-5 space-y-3">
                      <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 p-4">
                        <span>
                          <span className="block font-black text-white">
                            Show QuizSpark welcome screen
                          </span>
                          <span className="mt-1 block text-sm text-slate-400">
                            Plays the animated QuizSpark welcome screen once when you open a new
                            session.
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={showWelcomeState}
                          onChange={(e) => updateShowWelcome(e.target.checked)}
                          className="h-5 w-5 accent-cyan-300"
                        />
                      </label>
                    </div>
                  </section>

                  {isSignedIn && (
                    <section className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h3 className="text-xl font-black text-cyan-200">
                            Account &amp; Password
                          </h3>
                          <p className="mt-1 text-sm text-slate-400">
                            Set a custom password for a Google account or change your sign-in
                            password.
                          </p>
                        </div>
                        <Link
                          to="/account#password"
                          onClick={() => setOpen(false)}
                          className={`inline-flex h-11 items-center gap-2 rounded-xl border border-cyan-300/35 bg-cyan-300/10 px-4 text-sm font-black text-cyan-100 ${H}`}
                        >
                          <KeyRound className="h-4 w-4" />
                          Manage password
                        </Link>
                      </div>
                    </section>
                  )}
                </div>
              ) : tab === "guides" ? (
                <section>
                  <h3 className="text-xl font-black text-cyan-200">QuizSpark guides</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    Guides open in a new tab so you can return to your quiz.
                  </p>
                  <div className="mt-5 grid gap-3">
                    {[
                      { to: "/audience-quiz", title: "Host an Audience Party", description: "Let players join and answer on their phones." },
                      { to: "/guides/ai-quiz", title: "Create a quiz with AI", description: "Make and check an editable quiz draft." },
                      { to: "/guides/classic-quiz", title: "Host a Classic team quiz", description: "Set up a quiz show for two teams." },
                      { to: "/guides/remote-control", title: "Use a second-device remote", description: "Control a live quiz from your phone or tablet." },
                      { to: "/download", title: "Use QuizSpark offline", description: "Learn what may be available without internet." },
                    ].map((guide) => (
                      <Link
                        key={guide.to}
                        to={guide.to}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-xl border border-white/10 bg-slate-950/45 p-4 transition hover:border-cyan-300/50 hover:bg-cyan-300/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                      >
                        <span className="block font-black text-white">{guide.title} ↗</span>
                        <span className="mt-1 block text-sm text-slate-400">{guide.description}</span>
                      </Link>
                    ))}
                  </div>
                </section>
              ) : (
                <div className="grid min-h-80 place-items-center text-center">
                  <div>
                    <img
                      src="/quizspark-logo.png"
                      alt="QuizSpark"
                      className="mx-auto w-full max-w-md"
                    />
                    <p className="mt-5 font-black text-cyan-200">
                      QuizSpark Online · Version {packageJson.version}
                    </p>
                    <div className="mt-8 space-y-1">
                      <p className="text-sm uppercase tracking-widest text-slate-400">
                        Created by
                      </p>
                      <p className="text-2xl font-black text-white">Martin Davy</p>
                    </div>
                    <p className="mt-8 text-slate-400">
                      Built for the web with React Router and Cloudflare Workers
                    </p>
                    <p className="mt-5 text-sm text-slate-500">© Martin Davy</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </SettingsContext.Provider>
  );
}
