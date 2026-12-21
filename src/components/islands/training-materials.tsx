import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiRequestError } from "@three-acts/sdk";
import { readTrainingResource, type TrainingResource } from "@three-acts/sdk/auth";
import { AuthProvider, useAuth } from "@three-acts/sdk/auth/react";
import { apiFetch } from "../../lib/api-client";
import { authClient } from "../../lib/session";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";

const materials = [
  { id: "lesson", title: "Practice lesson", audience: "Members and mentors", action: "Read lesson", signIn: "Sign in to read" },
  { id: "guide", title: "Exercise sheet", audience: "Mentors only · Text file", action: "Download sheet", signIn: "Sign in to download" }
] as const;

type ReaderState = {
  lesson?: string;
  pending?: TrainingResource;
  issue?: { resource: TrainingResource; message: string; restricted: boolean };
  downloaded?: boolean;
};

function explain(error: unknown, resource: TrainingResource): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 403) return resource === "lesson"
      ? "This account needs membership on this site. If you’ve just joined, try again."
      : "This account needs mentor access on this site. If your access changed, try again.";
    if (error.status === 404) return "Training is unavailable on this site.";
    if (error.status === 503) return "Training is temporarily unavailable. Try again in a moment.";
  }
  return "We couldn’t check your access. Check your connection and try again.";
}

function downloadSheet(text: string) {
  const link = document.createElement("a");
  link.download = "feedback-exercise.txt";
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  link.href = url;
  try {
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function Reader({ token }: { token?: string }) {
  const { user, signOut } = useAuth();
  const [state, setState] = useState<ReaderState>({});
  const [leaving, setLeaving] = useState(false);
  const request = useRef<AbortController | null>(null);

  const read = useCallback(async (resource: TrainingResource) => {
    if (!token || authClient.getAccessToken() !== token || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const current = () => !controller.signal.aborted && authClient.getAccessToken() === token;
    setState(({ lesson }) => ({ lesson, pending: resource }));
    try {
      const text = await readTrainingResource(apiFetch, resource, { signal: controller.signal });
      if (!current()) return;
      if (resource === "lesson") {
        history.replaceState(history.state, "", "#lesson");
        setState({ lesson: text });
      } else {
        downloadSheet(text);
        setState(({ lesson }) => ({ lesson, downloaded: true }));
      }
    } catch (error) {
      if (current()) {
        const status = error instanceof ApiRequestError ? error.status : undefined;
        const issue = { resource, message: explain(error, resource), restricted: status === 403 };
        // Keep the member's place when the server confirms only the file is restricted.
        const fileOnly = resource === "guide" && error instanceof ApiRequestError && error.code === "training_mentor_required";
        const denied = status === 401 || status === 404 || (status === 403 && !fileOnly);
        setState(({ lesson }) => ({ lesson: denied ? undefined : lesson, issue }));
      }
    } finally {
      request.current = null;
    }
  }, [token]);

  useLayoutEffect(() => {
    // Reopen a bookmarked lesson only through a fresh read. A file always needs an explicit click.
    const frame = window.requestAnimationFrame(() => {
      if (!token) return;
      if (location.hash === "#lesson") void read("lesson");
      if (location.hash === "#guide") document.getElementById("training-guide")?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      request.current?.abort();
    };
  }, [read, token]);

  async function leave() {
    if (authClient.getAccessToken() !== token) return;
    request.current?.abort();
    setState({});
    setLeaving(true);
    try {
      await signOut();
    } finally {
      setLeaving(false);
    }
  }

  function activate(resource: TrainingResource) {
    if (resource === "lesson" && state.lesson) {
      history.replaceState(history.state, "", location.pathname + location.search);
      setState({});
    } else {
      void read(resource);
    }
  }

  return (
    <div className="text-body text-ink">
      <p className="sr-only" role="status">
        {state.pending === "guide" ? "Preparing the sheet…" : state.pending === "lesson" ? "Opening the lesson…" : ""}
      </p>
      {materials.map(({ id, title, audience, action, signIn }) => {
        const lesson = id === "lesson";
        const issue = state.issue?.resource === id ? state.issue : undefined;
        const variant = lesson ? "primary" : "secondary";
        return (
          <section key={id} id={id} aria-labelledby={id + "-title"} className="flex flex-col gap-lg border-t border-line py-xl">
            <div className="flex flex-wrap items-center justify-between gap-md">
              <div>
                <h2 id={id + "-title"} className="text-h3 font-medium">{title}</h2>
                <p className="mt-2xs text-small">{audience}</p>
              </div>
              {token ? (
                <Button.Root id={"training-" + id} variant={variant} onClick={() => activate(id)}
                  aria-expanded={lesson ? Boolean(state.lesson) : undefined} focusableWhenDisabled
                  disabled={leaving || Boolean(state.pending)} loading={state.pending === id}>
                  {issue ? "Try again" : lesson && state.lesson ? "Close lesson" : action}
                </Button.Root>
              ) : (
                <Button.Link variant={variant} href={`/sign-in?next=${encodeURIComponent("/training#" + id)}`}>{signIn}</Button.Link>
              )}
            </div>
            {issue && <Notice.Root tone={issue.restricted ? "info" : "error"}>{issue.message}</Notice.Root>}
            {lesson && state.lesson && <p className="max-w-measure wrap-anywhere whitespace-pre-wrap text-lede">{state.lesson}</p>}
            {!lesson && state.downloaded && <p role="status">Download started. Look for feedback-exercise.txt in your downloads.</p>}
          </section>
        );
      })}
      {token && user && (
        <div className="flex flex-wrap items-center justify-between gap-md border-t border-line pt-xl">
          <p className="wrap-anywhere text-small">Signed in as {user.name}</p>
          <Button.Root size="sm" variant="ghost" loading={leaving} onClick={leave}>Sign out</Button.Root>
        </div>
      )}
    </div>
  );
}

function Access() {
  const { status, session } = useAuth();
  const token = status === "authenticated" ? session?.token : undefined;
  return <Reader key={token} token={token} />;
}

export default function TrainingMaterials() {
  const [away, setAway] = useState(false);
  useEffect(() => {
    // Remove the reader before a history snapshot, without disrupting ordinary tab switches.
    const hide = () => flushSync(() => setAway(true));
    const show = () => setAway(false);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
    };
  }, []);
  return away ? null : <AuthProvider client={authClient}><Access /></AuthProvider>;
}
