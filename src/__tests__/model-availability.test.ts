import { afterEach, describe, expect, it, vi } from "vitest";

import { MODEL_LIST_TTL_MS } from "@/config/constants";
import {
  isModelAvailable,
  refreshAvailableModels,
  registerModelLister,
  resetModelAvailability,
  setModelAvailabilityEnabled,
} from "@/state/model-availability";

afterEach(() => {
  resetModelAvailability();
  vi.useRealTimers();
});

describe("model availability", () => {
  it("treats every model as available before a list is known", () => {
    expect(isModelAvailable("any", "model")).toBe(true);
  });

  it("skips models missing from the live list", async () => {
    registerModelLister(() => Promise.resolve([{ providerID: "a", modelID: "one" }]));
    await refreshAvailableModels();
    expect(isModelAvailable("a", "one")).toBe(true);
    expect(isModelAvailable("a", "gone")).toBe(false);
  });

  it("ignores an empty list (fail open)", async () => {
    registerModelLister(() => Promise.resolve([]));
    await refreshAvailableModels();
    expect(isModelAvailable("a", "gone")).toBe(true);
  });

  it("keeps the last good list when a later fetch fails or is empty", async () => {
    let mode: "ok" | "empty" | "throw" = "ok";
    registerModelLister(() => {
      if (mode === "throw") return Promise.reject(new Error("server down"));
      return Promise.resolve(mode === "ok" ? [{ providerID: "a", modelID: "one" }] : []);
    });
    await refreshAvailableModels();
    mode = "empty";
    await refreshAvailableModels({ force: true });
    expect(isModelAvailable("a", "gone")).toBe(false);
    mode = "throw";
    await refreshAvailableModels({ force: true });
    expect(isModelAvailable("a", "gone")).toBe(false);
  });

  it("does not refetch inside the TTL and refetches after it", async () => {
    vi.useFakeTimers();
    const lister = vi.fn(() => Promise.resolve([{ providerID: "a", modelID: "one" }]));
    registerModelLister(lister);
    await refreshAvailableModels();
    await refreshAvailableModels();
    expect(lister).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(MODEL_LIST_TTL_MS + 1);
    await refreshAvailableModels();
    expect(lister).toHaveBeenCalledTimes(2);
  });

  it("does not wait longer than the timeout for a slow lister", async () => {
    vi.useFakeTimers();
    registerModelLister(() => new Promise(() => {}));
    const done = refreshAvailableModels({ timeoutMs: 100 });
    vi.advanceTimersByTime(100);
    await expect(done).resolves.toBeUndefined();
    expect(isModelAvailable("a", "gone")).toBe(true);
  });

  it("shares one in-flight fetch between concurrent callers", async () => {
    const lister = vi.fn(() => Promise.resolve([{ providerID: "a", modelID: "one" }]));
    registerModelLister(lister);
    await Promise.all([refreshAvailableModels(), refreshAvailableModels()]);
    expect(lister).toHaveBeenCalledTimes(1);
  });

  it("reports every model as available when disabled", async () => {
    registerModelLister(() => Promise.resolve([{ providerID: "a", modelID: "one" }]));
    await refreshAvailableModels();
    setModelAvailabilityEnabled(false);
    expect(isModelAvailable("a", "gone")).toBe(true);
    setModelAvailabilityEnabled(true);
    expect(isModelAvailable("a", "gone")).toBe(false);
  });

  it("does nothing without a registered lister", async () => {
    await refreshAvailableModels();
    expect(isModelAvailable("a", "gone")).toBe(true);
  });
});
