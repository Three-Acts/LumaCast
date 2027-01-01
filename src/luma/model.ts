import text from "../text/luma.json";
import schema from "./schema.json";
import launch from "./launch.json";
import pages from "./pages.json";
import guides from "./guides.json";

export const repository = "https://github.com/IT-PSAPE/LumaCast";
export const pageSlugs = ["home", "download", "whats-new", "docs", "terms", "privacy", "security"];
export type Guide = (typeof guides)[number];
export const route = (slug: string) => (slug === "home" ? "/" : "/" + slug);
export const day = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
export const lines = (body: string) =>
  body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
export const guidePath = (guide: Guide) => "/docs/" + guide.slug;

export const installPath = "/docs/install";

export function inlineTokens(text: string) {
  const parts = text.split(/(\x60[^\x60]+\x60|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part: string) => {
    const match = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (
      match &&
      /^(?:\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?|https:\/\/github\.com\/IT-PSAPE\/LumaCast\/[\w./-]+)$/.test(
        match[2]!,
      )
    )
      return { href: match[2], text: match[1] };
    if (part.startsWith("\x60")) return { key: part.slice(1, -1) };
    return { text: part };
  });
}

/** What a shortcut such as Mod+Shift+Z is on a Mac and elsewhere. Ctrl means Control on both. */
export function shortcut(keys: string) {
  const parts = keys.length > 1 ? keys.split("+") : [keys];
  const { mod, mac } = text.keys;
  const other = parts.map((key) => (key === "Mod" ? mod : key)).join(" ");
  if (parts.includes("Ctrl") || keys === "Shift") return { mac: other, other };
  const symbols = Object.entries(mac).filter(([key]) => parts.includes(key));
  const rest = parts.filter((key) => !(key in mac));
  return { mac: [symbols.map(([, symbol]) => symbol).join(""), ...rest].filter(Boolean).join(" "), other };
}

type Download = (typeof launch.downloads)[number] & { size?: number; otherSize?: number };
const initial = { ...launch, downloads: launch.downloads as Download[], pages, guides };
type Data = typeof initial;
export const keys = Object.keys(initial) as (keyof Data)[];
export type Input = Record<string, Record<string, unknown>[]>;

// This is the empty site's revision. Once Source publishes, even withdrawing
// every record cannot switch the website back to the launch copy.
export const launchRevision = "196bf9b8-242b-437b-aada-245550691aec";

const installerVersion = (file: string) =>
  /^LumaCast-(\d+\.\d+\.\d+)-[\w.-]+\.(?:dmg|zip|exe|AppImage|deb)$/.exec(file)?.[1];

export function prepare(input: Input, revision?: string) {
  const bootstrap = revision === launchRevision && keys.every((key) => input[key]?.length === 0);
  const data = structuredClone(bootstrap ? initial : input);
  for (const { id, fields } of schema) {
    const key = id.slice(7) as keyof Data;
    const rows: Record<string, unknown>[] = data[key];
    if (!rows?.length) throw new Error("Missing LumaCast content in " + id);
    const seen = new Set();
    for (const row of rows) {
      if (
        typeof row.title !== "string" ||
        !row.title.trim() ||
        typeof row.slug !== "string" ||
        !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(row.slug) ||
        seen.has(row.slug)
      )
        throw new Error("Invalid title or slug in " + id);
      seen.add(row.slug);
      for (const field of fields) {
        const value = row[field.key];
        if (value == null || value === "") {
          if (field.required) throw new Error("Missing " + id + "." + field.key);
          continue;
        }
        const type = field.type === "textarea" || field.type === "text" ? "string" : field.type;
        if (typeof value !== type) throw new Error("Invalid " + id + "." + field.key);
      }
    }
    if (fields.some((field) => field.key === "position"))
      rows.sort((a, b) => Number(a.position) - Number(b.position));
  }
  const content = data as Data;
  const page = (slug: string) => {
    const found = content.pages.find((p) => p.slug === slug);
    if (!found) throw new Error("Missing LumaCast section " + slug);
    return { ...found, summary: found.summary || "", body: found.body || "" };
  };
  pages.forEach((p) => page(p.slug));
  const paths = [...pageSlugs.map(route), ...content.guides.map(guidePath)];
  for (const link of content.links)
    if (!paths.includes(link.path)) throw new Error("Unknown navigation path for " + link.slug);
  const checkTarget = (path: string, owner: string) => {
    if (!paths.includes(path)) throw new Error("Missing link target " + path + " in " + owner);
  };
  checkTarget(installPath, "download");
  for (const { slug, body } of [...content.pages, ...content.guides]) {
    if (!body) continue;
    for (const line of lines(body)) {
      for (const token of inlineTokens(line)) {
        if (token.href?.startsWith("/")) checkTarget(token.href, slug);
      }
    }
  }
  for (const mode of content.modes)
    if (!["show", "stream", "automations"].includes(mode.slug) || lines(mode.features).length !== 4)
      throw new Error("Check the artwork and captions for " + mode.slug);
  const releases = content.releases.sort(
    (a, b) =>
      b.released.localeCompare(a.released) || b.version.localeCompare(a.version, "en", { numeric: true }),
  );
  for (const item of releases)
    if (
      !/^\d+\.\d+\.\d+$/.test(item.version) ||
      !/^\d{4}-\d\d-\d\d$/.test(item.released) ||
      !Number.isFinite(Date.parse(item.released)) ||
      new Date(item.released).toISOString().slice(0, 10) !== item.released
    )
      throw new Error("Invalid release " + item.slug);
  const latest = releases[0]!;
  const downloads = content.downloads.map((installer) => {
    if (!["mac", "windows", "linux"].includes(installer.slug)) throw new Error("Unknown platform");
    // Source sends an empty number as 0. The page then leaves the size out.
    if ([installer.size, installer.otherSize].some((size) => size != null && size < 0))
      throw new Error("Check download sizes for " + installer.slug);
    const version = installerVersion(installer.file);
    if (
      !releases.some((release) => release.version === version) ||
      (installer.alternate && installerVersion(installer.alternate) !== version)
    )
      throw new Error("Check filenames against the releases");
    return { ...installer, version: version! };
  });
  // A release can skip a platform, which then keeps its last installer.
  // No installer from the newest release at all means the filenames were forgotten.
  if (!downloads.some((installer) => installer.version === latest.version))
    throw new Error("Check filenames against the latest release");
  return { ...content, downloads, page, latest, paths, usesLaunchCopy: bootstrap };
}

export function sections(body: string) {
  let index = 0;
  return lines(body).map((line) => {
    if (line.startsWith("## ")) {
      const heading = line.slice(3);
      const id = heading
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      return { heading, id: (id || "section") + "-" + ++index, line };
    }
    return { line };
  });
}
