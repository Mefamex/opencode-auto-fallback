import {
  MODEL_LIST_FETCH_TIMEOUT_MS,
  MODEL_LIST_MIN_REFRESH_MS,
  MODEL_LIST_STUCK_FETCH_MS,
  MODEL_LIST_TTL_MS,
} from "@/config/constants";
import { formatModelKey } from "@/utils/model";

/** Returns the models OpenCode can currently serve for one plugin instance. */
export type ModelLister = () => Promise<ReadonlyArray<{ providerID: string; modelID: string }>>;

export interface ModelAvailability {
  /** Refresh when older than the TTL (or `force`); waits at most `timeoutMs`. */
  refresh: (options?: { force?: boolean; timeoutMs?: number }) => Promise<void>;
  /** False only when a live list is known and the model is not in it. */
  isAvailable: (providerID: string, modelID: string) => boolean;
  /**
   * Like `isAvailable`, but before reporting a model as missing it forces one
   * refresh when the last attempt is older than MODEL_LIST_MIN_REFRESH_MS, so a
   * provider connected since the last fetch is not skipped.
   */
  check: (providerID: string, modelID: string) => Promise<boolean>;
}

interface Fetch {
  readonly startedAt: number;
  promise: Promise<void>;
}

/**
 * Per-instance live model list. Each V1 `createPlugin` / V2 `setupV2` call owns
 * one, so projects with different providers never share a list.
 * Fail open: an unknown, empty or failed list skips nothing, and the last good
 * list is kept.
 */
export function createModelAvailability(
  lister: ModelLister | undefined,
  isEnabled: () => boolean = () => true,
): ModelAvailability {
  // null = unknown: never skip a model we have no information about.
  let available: Set<string> | null = null;
  let fetchedAt = 0;
  let lastAttemptAt = 0;
  let inflight: Fetch | undefined;

  function startFetch(list: ModelLister): Fetch {
    const entry: Fetch = { startedAt: Date.now(), promise: Promise.resolve() };
    lastAttemptAt = entry.startedAt;
    entry.promise = Promise.resolve()
      .then(list)
      .then(
        (models) => {
          // A newer fetch replaced this one (this one hung): ignore its result.
          if (inflight !== entry || models.length === 0) return;
          available = new Set(models.map((m) => formatModelKey(m)));
          fetchedAt = Date.now();
        },
        () => {
          // Keep the last good list; the next fallback retries.
        },
      )
      .finally(() => {
        if (inflight === entry) inflight = undefined;
      });
    inflight = entry;
    return entry;
  }

  async function refresh(options?: { force?: boolean; timeoutMs?: number }): Promise<void> {
    if (!isEnabled() || !lister) return;
    const fresh = available !== null && Date.now() - fetchedAt < MODEL_LIST_TTL_MS;
    if (fresh && !options?.force) return;

    // A fetch that never settles must not block every later refresh.
    const current =
      inflight && Date.now() - inflight.startedAt < MODEL_LIST_STUCK_FETCH_MS
        ? inflight
        : startFetch(lister);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, options?.timeoutMs ?? MODEL_LIST_FETCH_TIMEOUT_MS);
    });
    try {
      await Promise.race([current.promise, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  function isAvailable(providerID: string, modelID: string): boolean {
    if (!isEnabled() || available === null) return true;
    return available.has(formatModelKey({ providerID, modelID }));
  }

  async function check(providerID: string, modelID: string): Promise<boolean> {
    if (isAvailable(providerID, modelID)) return true;
    if (Date.now() - lastAttemptAt >= MODEL_LIST_MIN_REFRESH_MS) {
      await refresh({ force: true });
    }
    return isAvailable(providerID, modelID);
  }

  return { refresh, isAvailable, check };
}

const byContext = new WeakMap<object, ModelAvailability>();

/** Attach (or with `undefined`, detach) the model list of one plugin instance. */
export function setModelAvailability(
  context: object,
  availability: ModelAvailability | undefined,
): void {
  if (availability) byContext.set(context, availability);
  else byContext.delete(context);
}

/** The instance's model list; an unknown context never skips anything. */
export function getModelAvailability(context: object): ModelAvailability | undefined {
  return byContext.get(context);
}
