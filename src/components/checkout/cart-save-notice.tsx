import { useEffect, useState } from "react";
import { useCart } from "@three-acts/sdk/commerce/react";
import { Notice } from "../ui/notice";
import text from "../../text/cart.json";
import common from "../../text/common.json";

/** Member saves have their own recovery action at the signed-in cart boundary. */
export function CartSaveNotice() {
  return import.meta.env?.SITE_READ_ONLY ? null : <BrowserCartSaveNotice />;
}

function BrowserCartSaveNotice() {
  const { persistence, saveTarget, retrySave } = useCart();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const localProblem = persistence !== "saved" && saveTarget === "browser";
  const conflict = persistence === "conflict";
  useEffect(() => {
    if (!localProblem) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [localProblem]);

  if (!localProblem) return null;

  async function retry() {
    setSaving(true);
    setFailed(false);
    try {
      const result = await retrySave();
      setFailed(result.reason === "temporary");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Notice.Root tone="error" title={conflict ? text.save.otherTabTitle : text.save.failedTitle}>
      {conflict ? text.save.otherTab : text.save.failed}{" "}
      <button type="button" onClick={retry} disabled={saving} className="link-text font-medium">
        {saving ? text.save.checking : conflict ? common.cart.useSaved : text.save.retry}
      </button>
      {failed && <p>{text.save.stillFailed}</p>}
    </Notice.Root>
  );
}
