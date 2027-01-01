import { createApiClient } from "@three-acts/sdk";
import { formsApiPaths, type CustomFormId, type SubmitFormResponse } from "@three-acts/sdk/forms";
import { withRecording } from "./analytics-events";
import { transportOptions } from "./website-env";

type Scalar = string | number | boolean;
export type CustomFormAnswers = {
  email?: string;
  name?: string;
  /** Up to 40 answers, keyed by the name to show in Source. A list keeps several choices. */
  fields: Record<string, Scalar | Scalar[]>;
  /** The honeypot input. Leave it out of sight and pass its value. */
  website?: string;
};

/**
 * Send a form this site designed itself. The API stores the answers as sent
 * and Source shows them, with nothing to set up first. Create one sender per
 * form on the page: sending the same answers again after a lost response
 * repeats the original request instead of recording a second enquiry.
 */
export function createCustomFormSender(form: CustomFormId, options: Parameters<typeof createApiClient>[0] = transportOptions) {
  const { apiFetch } = createApiClient(options);
  let attempt: { body: string; key: string; pending?: Promise<SubmitFormResponse> } | undefined;

  return (answers: CustomFormAnswers): Promise<SubmitFormResponse> => {
    const body = JSON.stringify({ form, ...answers });
    if (attempt?.body !== body) attempt = { body, key: crypto.randomUUID() };
    const current = attempt;
    return current.pending ??= apiFetch<SubmitFormResponse>(withRecording(formsApiPaths.submit()), {
      method: "POST", credentials: "omit", headers: { "Idempotency-Key": current.key }, body
    }).then((receipt) => {
      if (attempt === current) attempt = undefined;
      return receipt;
    }).finally(() => { current.pending = undefined; });
  };
}
