export interface LatestRequestToken {
  signal: AbortSignal;
  isCurrent: () => boolean;
}

export interface LatestRequestController {
  begin: () => LatestRequestToken;
  cancel: () => void;
}

/**
 * Coordinates overlapping client fetches: starting a new request aborts the
 * previous one, and stale completions can be ignored with isCurrent().
 */
export function createLatestRequest(): LatestRequestController {
  let generation = 0;
  let controller: AbortController | null = null;

  return {
    begin() {
      const current = generation + 1;
      generation = current;
      controller?.abort();
      controller = new AbortController();
      return {
        signal: controller.signal,
        isCurrent: () => current === generation,
      };
    },
    cancel() {
      generation += 1;
      controller?.abort();
      controller = null;
    },
  };
}
