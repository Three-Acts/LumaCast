const systems: Record<string, string> = { dmg: "mac", exe: "windows", msi: "windows", appimage: "linux", deb: "linux", rpm: "linux" };

/** What an installer link downloads, or null for any other link. Google's own download event misses .dmg, .AppImage and .deb. */
export function installerDownload(href: string) {
  const [, app, version, file] = /^https:\/\/github\.com\/IT-PSAPE\/LumaCast\/releases\/download\/([a-z]+)-v([\d.]+)\/([^/?#]+)$/.exec(href) ?? [];
  if (!app || !version || !file) return null;
  const extension = file.split(".").at(-1)!.toLowerCase();
  const system = systems[extension] ?? /-(mac|win|linux)\b/.exec(file)?.[1]?.replace(/^win$/, "windows") ?? "other";
  return { file_name: file, file_extension: extension, link_url: href, installer_system: system, app_name: app, installer_version: version };
}
