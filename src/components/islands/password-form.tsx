import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { authClient } from "../../lib/session";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

export default function PasswordForm() {
  const token = useRef<string | null>(null);
  const [state, setState] = useState<"loading" | "invalid" | "ready" | "saving" | "done">("loading");
  const [mismatch, setMismatch] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("account-link", { detail: (value: string | null) => {
      token.current = value;
      setState(value ? "ready" : "invalid");
    } }));
  }, []);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.current || state !== "ready") return;
    const fields = new FormData(event.currentTarget);
    if (fields.get("password") !== fields.get("repeat")) {
      setError("");
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setState("saving");
    setError("");
    try {
      await authClient.resetPassword(token.current, String(fields.get("password")));
      token.current = null;
      setState("done");
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.code === "invalid_link") {
        token.current = null;
        setError("This link has expired or already been used.");
        setState("invalid");
        return;
      }
      setError(cause instanceof Error ? cause.message : "Please try again.");
      setState("ready");
    }
  }

  if (state === "loading") return <p role="status">Checking your link…</p>;
  if (state === "invalid") return (
    <Notice.Root tone="error">
      {error || "Open the complete link from your email."}{" "}
      <a className="focus-ring font-medium underline underline-offset-sm" href="/contact">Ask support for a new link</a>
    </Notice.Root>
  );
  if (state === "done") return <p role="status">Your password is saved. <a className="focus-ring font-medium underline underline-offset-sm" href="/sign-in">Sign in</a></p>;
  return (
    <form method="post" onSubmit={submit} className="flex flex-col gap-lg">
      <Field.Root label="New password" hint="Use at least 8 characters." required>
        <Field.Input type="password" name="password" autoComplete="new-password" required minLength={8} disabled={state === "saving"} onChange={() => setMismatch(false)} />
      </Field.Root>
      <Field.Root label="Confirm password" error={mismatch ? "The passwords must match." : undefined} required>
        <Field.Input type="password" name="repeat" autoComplete="new-password" required minLength={8} disabled={state === "saving"} onChange={() => setMismatch(false)} />
      </Field.Root>
      {error && <Notice.Root tone="error">{error}</Notice.Root>}
      <Button.Root type="submit" loading={state === "saving"}>Save password</Button.Root>
    </form>
  );
}
