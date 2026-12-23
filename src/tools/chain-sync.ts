import type { FallbackEntry } from "@/config/types";

/** One model entry as reported by the live OpenCode model list. */
export interface AvailableModel {
  providerID: string;
  id: string;
  /** True when every cost tier is zero (free model). */
  free: boolean;
}

export interface ChainSyncReport {
  /** Entries dropped because the model no longer exists. */
  removed: Array<{ chain: string; model: string }>;
  /** Free models available but not used by any chain. */
  newFree: string[];
  /** Chains whose entries changed. */
  updated: Record<string, FallbackEntry[]>;
}

export function modelKeyOf(entry: FallbackEntry): string {
  return typeof entry === "string" ? entry : entry.model;
}

function availableKey(model: AvailableModel): string {
  return `${model.providerID}/${model.id}`;
}

/**
 * Reconcile fallback chains against the live model list:
 * - drops entries whose model no longer exists,
 * - reports free models that no chain uses,
 * - optionally appends those free models to the `addTo` chain.
 */
export function syncChains(
  chains: Record<string, FallbackEntry[]>,
  available: AvailableModel[],
  options?: { addNew?: boolean; addTo?: string; newFreeProvider?: string },
): ChainSyncReport {
  const live = new Set(available.map(availableKey));
  const report: ChainSyncReport = { removed: [], newFree: [], updated: {} };

  for (const [chain, entries] of Object.entries(chains)) {
    const kept = entries.filter((entry) => live.has(modelKeyOf(entry)));
    if (kept.length !== entries.length) {
      for (const entry of entries) {
        if (!live.has(modelKeyOf(entry))) {
          report.removed.push({ chain, model: modelKeyOf(entry) });
        }
      }
      report.updated[chain] = kept;
    }
  }

  const used = new Set(
    Object.values(report.updated).length > 0
      ? Object.keys(chains).flatMap((name) => {
          const after = report.updated[name] ?? chains[name];
          return after.map(modelKeyOf);
        })
      : Object.values(chains).flat().map(modelKeyOf),
  );

  report.newFree = [
    ...new Set(
      available
        .filter(
          (m) =>
            m.free &&
            (options?.newFreeProvider === undefined || m.providerID === options.newFreeProvider) &&
            !used.has(availableKey(m)),
        )
        .map(availableKey),
    ),
  ];

  if (options?.addNew && report.newFree.length > 0) {
    const target = options.addTo ?? "defaultFallback";
    report.updated[target] = withNewFree(report.updated[target] ?? chains[target], report.newFree);
  }

  return report;
}

function withNewFree(base: FallbackEntry[] | undefined, newFree: string[]): FallbackEntry[] {
  const merged: FallbackEntry[] = [...(base ?? [])];
  for (const model of newFree) {
    if (!merged.some((entry) => modelKeyOf(entry) === model)) merged.push(model);
  }
  return merged;
}

/**
 * Reasons not to write a sync result back to the config. An empty or broken
 * live model list would otherwise drop every model from every chain.
 */
export function writeBlockers(
  chains: Record<string, FallbackEntry[]>,
  available: AvailableModel[],
  report: ChainSyncReport,
): string[] {
  const blockers: string[] = [];
  if (available.length === 0) {
    blockers.push("live model list is empty");
  }
  for (const [chain, entries] of Object.entries(report.updated)) {
    const before = chain in chains ? chains[chain].length : 0;
    if (before > 0 && entries.length === 0) {
      blockers.push(`${chain} would lose every entry`);
    }
  }
  return blockers;
}
