const RELEASES_URL = "https://github.com/martindavy82/QuizSpark/releases";
const LATEST_RELEASE_API = "https://api.github.com/repos/martindavy82/QuizSpark/releases/latest";

export const desktopReleasesUrl = `${RELEASES_URL}/latest`;

export type DesktopDownloads = {
  version: string;
  mac: string | null;
  windows: string | null;
};

export function isPhoneOrTablet(
  device: Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints">,
): boolean {
  return (
    /Android|iPhone|iPad|iPod|IEMobile|Windows Phone|Mobile|Silk|Kindle/i.test(device.userAgent) ||
    (device.platform === "MacIntel" && device.maxTouchPoints > 1)
  );
}

export function shouldShowDesktopDownload(
  device: Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints">,
  runtime: object,
): boolean {
  return !("isTauri" in runtime && runtime.isTauri === true) && !isPhoneOrTablet(device);
}

export async function getDesktopDownloads(): Promise<DesktopDownloads> {
  const response = await fetch(LATEST_RELEASE_API, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!response.ok) {
    throw new Error(`Could not check desktop downloads (GitHub returned ${response.status}).`);
  }

  const release: unknown = await response.json();
  if (
    !release ||
    typeof release !== "object" ||
    !("tag_name" in release) ||
    typeof release.tag_name !== "string" ||
    !/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(release.tag_name) ||
    !("assets" in release) ||
    !Array.isArray(release.assets)
  ) {
    throw new Error("GitHub returned an invalid desktop release.");
  }

  const tag = release.tag_name;
  const assets: unknown[] = release.assets;
  const version = tag.slice(1);
  const assetUrl = (name: string) => {
    const available = assets.some(
      (asset: unknown) =>
        asset !== null &&
        typeof asset === "object" &&
        "name" in asset &&
        asset.name === name &&
        "state" in asset &&
        asset.state === "uploaded",
    );
    return available
      ? `${RELEASES_URL}/download/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`
      : null;
  };

  return {
    version,
    mac: assetUrl(`QuizSpark_${version}_universal.dmg`),
    windows: assetUrl(`QuizSpark_${version}_x64-setup.exe`),
  };
}
