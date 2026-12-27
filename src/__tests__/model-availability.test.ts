import { afterEach, describe, expect, it, vi } from "vitest";

import { parseModel } from "@/config/config";
import {
  MODEL_LIST_MIN_REFRESH_MS,
  MODEL_LIST_STUCK_FETCH_MS,
  MODEL_LIST_TTL_MS,
} from "@/config/constants";
import {
  createModelAvailability,
  getModelAvailability,
  setModelAvailability,
} from "@/state/model-availability";

const ONE = [{ providerID: "a", modelID: "one" }];

afterEach(() => {
  vi.useRealTimers();
});

describe("createModelAvailability", () => {
  it("treats every model as available before a list is known", () => {
    expect(createModelAvailability(undefined).isAvailable("any", "model")).toBe(true);
  });

  it("skips models missing from the live list", async () => {
    const av = createModelAvailability(() => Promise.resolve(ONE));
    await av.refresh();
    expect(av.isAvailable("a", "one")).toBe(true);
    expect(av.isAvailable("a", "gone")).toBe(false);
  });

  it("ignores an empty list (fail open)", async () => {
    const av = createModelAvailability(() => Promise.resolve([]));
    await av.refresh();
    expect(av.isAvailable("a", "gone")).toBe(true);
  });

  it("keeps the last good list when a later fetch fails or is empty", async () => {
    let mode: "ok" | "empty" | "throw" = "ok";
    const av = createModelAvailability(() => {
      if (mode === "throw") return Promise.reject(new Error("server down"));
      return Promise.resolve(mode === "ok" ? ONE : []);
    });
    await av.refresh();
    mode = "empty";
    await av.refresh({ force: true });
    expect(av.isAvailable("a", "gone")).toBe(false);
    mode = "throw";
    await av.refresh({ force: true });
    expect(av.isAvailable("a", "gone")).toBe(false);
  });

  it("survives a lister that throws synchronously", async () => {
    let calls = 0;
    const av = createModelAvailability(() => {
      calls++;
      if (calls === 1) throw new Error("sync boom");
      return Promise.resolve(ONE);
    });
    await av.refresh();
    expect(av.isAvailable("a", "gone")).toBe(true);
    await av.refresh({ force: true });
    expect(av.isAvailable("a", "gone")).toBe(false);
  });

  it("does not refetch inside the TTL and refetches after it", async () => {
    vi.useFakeTimers();
    const lister = vi.fn(() => Promise.resolve(ONE));
    const av = createModelAvailability(lister);
    await av.refresh();
    await av.refresh();
    expect(lister).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(MODEL_LIST_TTL_MS + 1);
    await av.refresh();
    expect(lister).toHaveBeenCalledTimes(2);
  });

  it("does not wait longer than the timeout for a slow lister", async () => {
    vi.useFakeTimers();
    const av = createModelAvailability(() => new Promise(() => {}));
    const done = av.refresh({ timeoutMs: 100 });
    vi.advanceTimersByTime(100);
    await expect(done).resolves.toBeUndefined();
    expect(av.isAvailable("a", "gone")).toBe(true);
  });

  it("abandons a fetch that never settles and ignores its late result", async () => {
    vi.useFakeTimers();
    let resolveFirst: (v: typeof ONE) => void = () => {};
    const lister = vi
      .fn<() => Promise<typeof ONE>>()
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockImplementation(() => Promise.resolve([{ providerID: "b", modelID: "two" }]));
    const av = createModelAvailability(lister);

    const first = av.refresh({ timeoutMs: 10 });
    vi.advanceTimersByTime(10);
    await first;
    // Still hanging but not yet stuck: shared, no second call.
    const again = av.refresh({ timeoutMs: 10 });
    vi.advanceTimersByTime(10);
    await again;
    expect(lister).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(MODEL_LIST_STUCK_FETCH_MS);
    await av.refresh();
    expect(lister).toHaveBeenCalledTimes(2);
    expect(av.isAvailable("b", "two")).toBe(true);

    // The abandoned fetch lands late: its list must not replace the newer one.
    resolveFirst(ONE);
    await Promise.resolve();
    await Promise.resolve();
    expect(av.isAvailable("b", "two")).toBe(true);
    expect(av.isAvailable("a", "one")).toBe(false);
  });

  it("shares one in-flight fetch between concurrent callers", async () => {
    const lister = vi.fn(() => Promise.resolve(ONE));
    const av = createModelAvailability(lister);
    await Promise.all([av.refresh(), av.refresh()]);
    expect(lister).toHaveBeenCalledTimes(1);
  });

  it("reports every model as available when disabled", async () => {
    let enabled = true;
    const av = createModelAvailability(
      () => Promise.resolve(ONE),
      () => enabled,
    );
    await av.refresh();
    enabled = false;
    expect(av.isAvailable("a", "gone")).toBe(true);
    enabled = true;
    expect(av.isAvailable("a", "gone")).toBe(false);
  });

  it("check() refreshes once before skipping when the list is older than the floor", async () => {
    vi.useFakeTimers();
    let models = ONE;
    const lister = vi.fn(() => Promise.resolve(models));
    const av = createModelAvailability(lister);
    await av.refresh();

    // A provider connected since the last fetch.
    models = [...ONE, { providerID: "new", modelID: "m" }];
    await expect(av.check("new", "m")).resolves.toBe(false);
    expect(lister).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(MODEL_LIST_MIN_REFRESH_MS);
    await expect(av.check("new", "m")).resolves.toBe(true);
    expect(lister).toHaveBeenCalledTimes(2);
  });

  it("matches model IDs that contain slashes (OpenRouter style)", async () => {
    const av = createModelAvailability(() =>
      Promise.resolve([{ providerID: "openrouter", modelID: "qwen/qwen3-coder:free" }]),
    );
    await av.refresh();
    const parsed = parseModel("openrouter/qwen/qwen3-coder:free");
    expect(av.isAvailable(parsed.providerID, parsed.modelID)).toBe(true);
    expect(av.isAvailable("openrouter", "qwen/other")).toBe(false);
  });
});

describe("per-instance registry", () => {
  it("keeps one list per context and detaches on demand", async () => {
    const ctxA = {};
    const ctxB = {};
    const a = createModelAvailability(() => Promise.resolve(ONE));
    const b = createModelAvailability(() => Promise.resolve([{ providerID: "b", modelID: "two" }]));
    setModelAvailability(ctxA, a);
    setModelAvailability(ctxB, b);
    await a.refresh();
    await b.refresh();
    expect(getModelAvailability(ctxA)?.isAvailable("b", "two")).toBe(false);
    expect(getModelAvailability(ctxB)?.isAvailable("b", "two")).toBe(true);
    setModelAvailability(ctxA, undefined);
    expect(getModelAvailability(ctxA)).toBeUndefined();
  });
});
