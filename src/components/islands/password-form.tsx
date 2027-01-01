import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { localPath } from "../../lib/locale";
import { platformMessage } from "../../lib/platform-message";
import { authClient } from "../../lib/session";
import { useFieldErrors } from "../../lib/use-ready";
import common from "../../text/common.json";
import text from "../../text/password.json";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

export default function PasswordForm() {
  const token = useRef<string | null>(null);
  const [state, setState] = useState<"loading" | "invalid" | "ready" | "saving" | "done">("loading");
  const form = useRef<HTMLFormElement>(null);
  const [found, setFound] = useState<Record<string, string>>({});
  const { errors, onEdit } = useFieldErrors(form, found, { password: "repeat" });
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
    const password = String(fields.get("password"));
    const invalid = {
      ...(password.length < 8 && { password: common.missing.newPassword }),
      ...(password !== fields.get("repeat") && { repeat: text.mismatch })
    };
    setError("");
    setFound(invalid);
    if (Object.keys(invalid).length) return;
    setState("saving");
    try {
      await authClient.resetPassword(token.current, password);
      token.current = null;
      setState("done");
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.code === "invalid_link") {
        token.current = null;
        setError(text.linkExpired);
        setState("invalid");
        return;
      }
      setError(cause instanceof Error ? cause.message : text.saveError);
      setState("ready");
    }
  }

  if (state === "loading") return <p role="status">{text.checking}</p>;
  if (state === "invalid") {
    // An error means the form was here, so its focus is kept.
    const Message = error ? Notice.Sent : Notice.Root;
    return (
      <Message tone="error">
        {error || text.linkIncomplete}{" "}
        <a className="link-text font-medium" href={localPath("/contact")}>{text.newLink}</a>
      </Message>
    );
  }
  if (state === "done") return <Notice.Sent>{text.saved} <a className="link-text font-medium" href={localPath("/sign-in")}>{common.actions.signIn}</a></Notice.Sent>;
  return (
    <form ref={form} method="post" onSubmit={submit} onChange={onEdit} noValidate className="flex flex-col gap-lg">
      <Field.Root label={text.newPassword} hint={text.newPasswordHint} error={errors.password} required>
        <Field.Input type="password" name="password" autoComplete="new-password" required minLength={8} readOnly={state === "saving"} />
      </Field.Root>
      <Field.Root label={common.fields.confirmPassword} error={errors.repeat} required>
        <Field.Input type="password" name="repeat" autoComplete="new-password" required minLength={8} readOnly={state === "saving"} />
      </Field.Root>
      {error && <Notice.Root tone="error">{platformMessage(error)}</Notice.Root>}
      <Button.Root type="submit" loading={state === "saving"}>{text.save}</Button.Root>
    </form>
  );
}
