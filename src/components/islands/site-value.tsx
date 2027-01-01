import { useSiteData } from "../../lib/use-site-data";
import { useReady } from "../../lib/use-ready";
import { siteCapabilities } from "../../site-capabilities";
import { localPath } from "../../lib/locale";
import ui from "../../text/ui.json";

type Props = {
  label: string;
  name: string;
  source: "member" | "live" | "availability";
  refreshSeconds?: number;
};

const messages = { ...ui.siteValue, "sign-in": ui.siteValue.signIn };

function displayValue(value: unknown) {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return messages.unavailable;
}

/** Only the public label and lookup key travel through the static build.
 * Client-specific islands can use the same hook to interpret structured data. */
export default function SiteValue({ label, name, source, refreshSeconds }: Props) {
  const ready = useReady();
  const state = useSiteData(source === "member" ? "member" : "live", name, refreshSeconds);
  const text = state.status === "ready"
    ? displayValue(source === "availability" ? state.available : state.value)
    : messages[state.status];
  return (
    <div className="flex flex-col gap-2xs text-body text-ink" role="status" aria-atomic="true">
      <span className="text-small font-medium wrap-anywhere">{label}</span>
      {ready && state.status === "sign-in" && siteCapabilities.auth
        ? <a className="link-text" href={localPath(`/sign-in?next=${encodeURIComponent(location.pathname)}`)}>{text}</a>
        : <span className="whitespace-pre-wrap wrap-anywhere">{!ready && state.status === "sign-in" ? messages.loading : text}</span>}
    </div>
  );
}
