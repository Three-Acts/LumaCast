import messages from "../text/messages.json";
import { fill } from "./text";

/**
 * The website's words for a message from the API or the SDK. `src/text/messages.json` lists them
 * by the exact message they send, and the first that fits wins. Any other shows as it came.
 */
export function platformMessage(message: string, lines: Readonly<Record<string, string>> = messages): string {
  for (const [known, line] of Object.entries(lines)) {
    const pattern = known.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, "(?<$1>.+)");
    const match = new RegExp(`^${pattern}$`).exec(message);
    if (match) return fill(line, match.groups ?? {});
  }
  return message;
}
