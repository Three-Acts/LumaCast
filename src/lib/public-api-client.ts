import { createApiClient } from "@three-acts/sdk";
import { withRecording } from "./analytics-events";
import { transportOptions } from "./website-env";

const client = createApiClient(transportOptions);

/** Every form is sent through here, so each says whether analytics recorded it. */
export const apiFetch: typeof client.apiFetch = (path, init) => client.apiFetch(withRecording(path), init);
