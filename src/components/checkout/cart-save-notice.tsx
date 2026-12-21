import { useEffect, useState } from "react";
import { useCart } from "@three-acts/sdk/commerce/react";
import { Notice } from "../ui/notice";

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
    <Notice.Root tone="error" title={conflict ? "Another tab changed your cart" : "This browser could not save your cart"}>
      {conflict
        ? "Use the saved cart to discard conflicting edits on this page. Then review your items."
        : "Leaving this page may lose your changes. Try saving again before you continue."}{" "}
      <button type="button" onClick={retry} disabled={saving} className="focus-ring font-medium underline underline-offset-sm">
        {saving ? "Checking…" : conflict ? "Use saved cart" : "Retry save"}
      </button>
      {failed && <p>Storage is still unavailable. Check your browser’s storage settings.</p>}
    </Notice.Root>
  );
}
