import { createApiClient } from "@three-acts/sdk";
import { transportOptions } from "./website-env";

export const { apiFetch } = createApiClient(transportOptions);
