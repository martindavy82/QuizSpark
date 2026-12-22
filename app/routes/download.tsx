import { env } from "cloudflare:workers";
import { useEffect, useState } from "react";
import { Download, Laptop, Monitor } from "lucide-react";

import type { Route } from "./+types/download";
import type { AuthEnv } from "../lib/auth.server";
import { desktopReleasesUrl, getDesktopDownloads, type DesktopDownloads } from "../lib/desktop-downloads";
import { getAppUser } from "../lib/guards.server";
import { Card, Header, H, Shell, TopBar } from "../components/quizspark-ui";
import { useQuizSettings } from "../components/SettingsModal";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Download QuizSpark — QuizSpark" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  return { user: await getAppUser(env as unknown as AuthEnv, request) };
}

export default function DownloadPage({ loaderData }: Route.ComponentProps) {
  const { openSettings } = useQuizSettings();
  const [downloads, setDownloads] = useState<DesktopDownloads | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    getDesktopDownloads()
      .then((result) => {
        if (active) setDownloads(result);
      })
      .catch((reason: unknown) => {
        console.error("Could not load desktop downloads:", reason);
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const downloadButton = (url: string | null | undefined, platform: string) =>
    url ? (
      <a
        href={url}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-300 px-5 py-3 font-black text-slate-950 ${H}`}
      >
        <Download className="h-5 w-5" />
        Download for {platform}
      </a>
    ) : (
      <p className="font-bold text-slate-300">
        {error
          ? "Unable to check this download right now."
          : downloads
            ? `The ${platform} installer is not available in the latest release.`
            : "Checking the latest download…"}
      </p>
    );

  return (
    <Shell>
      <TopBar user={loaderData.user} onOpenSettings={openSettings} />
      <Header
        title="Download QuizSpark"
        subtitle="Get the desktop app for your computer, or keep using QuizSpark in your browser."
      />
      <p className="mt-4 text-slate-300">
        Downloads are hosted on GitHub. These installers are for computers, not phones or tablets.
        {downloads && <> Latest release: {downloads.version}.</>}
      </p>

      <div className="mt-6 grid gap-5 md:grid-cols-2">
        <Card className="flex flex-col items-start gap-4 border-white/10 bg-slate-900/85 p-6">
          <Laptop className="h-8 w-8 text-cyan-300" />
          <h2 className="text-2xl font-black">Mac</h2>
          <p className="text-slate-300">For Apple silicon and Intel Macs.</p>
          <div className="rounded-xl border border-amber-300/40 bg-amber-300/10 p-4 text-sm leading-relaxed text-amber-100">
            <strong>Before you download:</strong> Your Mac may warn that Apple cannot verify this
            app. QuizSpark has not been signed with an Apple Developer certificate or checked by
            Apple. Only open downloads you trust. You can use QuizSpark in your browser instead.
          </div>
          {downloadButton(downloads?.mac, "Mac")}
        </Card>

        <Card className="flex flex-col items-start gap-4 border-white/10 bg-slate-900/85 p-6">
          <Monitor className="h-8 w-8 text-cyan-300" />
          <h2 className="text-2xl font-black">Windows</h2>
          <p className="text-slate-300">For 64-bit Windows computers.</p>
          {downloadButton(downloads?.windows, "Windows")}
        </Card>
      </div>

      {(error || (downloads && (!downloads.mac || !downloads.windows))) && (
        <p className="mt-6 text-sm text-slate-300" role="status">
          Please try again later or{" "}
          <a
            href={desktopReleasesUrl}
            className="font-bold text-cyan-300 underline hover:text-yellow-300"
          >
            view the latest release on GitHub
          </a>
          .
        </p>
      )}
    </Shell>
  );
}
