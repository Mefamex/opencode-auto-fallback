import { MODEL_LIST_FETCH_TIMEOUT_MS, MODEL_LIST_TTL_MS } from "@/config/constants";
import { formatModelKey } from "@/utils/model";

/** Returns the models OpenCode can currently serve. */
export type ModelLister = () => Promise<ReadonlyArray<{ providerID: string; modelID: string }>>;

let lister: ModelLister | undefined;
let enabled = true;
// null = unknown: never skip a model we have no information about.
let available: Set<string> | null = null;
let fetchedAt = 0;
let inflight: Promise<void> | undefined;

export function registerModelLister(next: ModelLister | undefined): void {
  lister = next;
}

export function setModelAvailabilityEnabled(next: boolean): void {
  enabled = next;
}

/**
 * Refresh the live model list when it is older than the TTL (or `force`).
 * Waits at most `timeoutMs`; a slow fetch keeps running and lands later.
 * Errors and empty lists keep the last good list (fail open).
 */
export async function refreshAvailableModels(options?: {
  force?: boolean;
  timeoutMs?: number;
}): Promise<void> {
  if (!enabled || !lister) return;
  const fresh = available !== null && Date.now() - fetchedAt < MODEL_LIST_TTL_MS;
  if (fresh && !options?.force) return;

  if (!inflight) {
    const list = lister;
    inflight = (async (): Promise<void> => {
      try {
        const models = await list();
        if (models.length > 0) {
          available = new Set(models.map((m) => formatModelKey(m)));
          fetchedAt = Date.now();
        }
      } catch {
        // Keep the last good list; the next fallback retries.
      } finally {
        inflight = undefined;
      }
    })();
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, options?.timeoutMs ?? MODEL_LIST_FETCH_TIMEOUT_MS);
  });
  try {
    await Promise.race([inflight, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** False only when a live list is known and the model is not in it. */
export function isModelAvailable(providerID: string, modelID: string): boolean {
  if (!enabled || available === null) return true;
  return available.has(formatModelKey({ providerID, modelID }));
}

export function resetModelAvailability(): void {
  lister = undefined;
  enabled = true;
  available = null;
  fetchedAt = 0;
  inflight = undefined;
}
