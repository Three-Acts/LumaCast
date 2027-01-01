const WAITS = [500, 1500, 3000];

/**
 * Ask again when the API doesn't answer. A build reads hundreds of addresses,
 * and one lost connection would otherwise stop the whole website from publishing.
 * For reads during a build only: a visitor's order must never be sent twice.
 */
export function patientFetch(waits: readonly number[] = WAITS): typeof fetch {
  return async (input, init) => {
    for (let attempt = 0; ; attempt += 1) {
      const last = attempt === waits.length;
      try {
        const response = await fetch(input, init);
        if (last || ![502, 503, 504].includes(response.status)) return response;
        await response.body?.cancel();
      } catch (error) {
        if (last || init?.signal?.aborted) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, waits[attempt]));
      init?.signal?.throwIfAborted();
    }
  };
}
