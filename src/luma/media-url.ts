import paths from "./media-paths.json" with { type: "json" };

export const files: Readonly<Record<string, string>> = paths;

// Both the website and its legacy redirects use the exact object keys issued
// by Source. Never guess a storage path or silently fall back to a local file.
export function mediaUrl(file: string, origin: string) {
  if (!Object.hasOwn(files, file)) throw new Error("Unknown LumaCast image " + file);
  if (!origin) return "data:,"; // An isolated draft can omit its media origin.
  return origin + "/" + files[file];
}
