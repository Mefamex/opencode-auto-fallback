import { afterEach, describe, expect, it, vi } from "vitest";

import type { FallbackConfig } from "@/config/types";
import { tryFallbackChain } from "@/core/fallback";
import { cleanupSession } from "@/state/context-state";
import {
  refreshAvailableModels,
  registerModelLister,
  resetModelAvailability,
} from "@/state/model-availability";
import { removeSession } from "@/state/session-state";
import { setupV2 } from "@/v2";

import { createMockContext } from "./mocks";

const hoisted = vi.hoisted(() => {
  const config: FallbackConfig = {
    enabled: true,
    autoUpdate: false,
    defaultFallback: [],
    defaultLargeContextModel: false,
    defaultMinContextRatio: 0.1,
    agents: { avail: { fallback: ["gone/m1", "live/m2", "live/m3"] } },
    cooldownMs: 60000,
    maxRetries: 2,
    logging: false,
  };
  return { config };
});

vi.mock("@/config/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config/config")>();
  return { ...actual, loadConfig: vi.fn(() => hoisted.config), watchConfig: vi.fn(() => () => {}) };
});

const SESSION = "ses_availability";
const noopLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

interface ModelRef {
  providerID: string;
  id: string;
}

type HookCallback = (event: never) => Promise<void> | void;

function createMockV2Context(models?: Array<ModelRef & { enabled?: boolean }>) {
  const hooks: Record<string, HookCallback> = {};
  const switchModel = vi
    .fn<(input: { sessionID: string; model: ModelRef }) => Promise<void>>()
    .mockResolvedValue(undefined);
  return {
    switchModel,
    retry: (model: string) => {
      const [providerID, id] = model.split("/");
      const event = {
        sessionID: SESSION,
        agent: "avail",
        model: { providerID, id },
        error: { type: "provider.error", message: "Free usage limit reached", status: 429 },
        attempt: 1,
        decision: { retry: false } as { retry: false } | { retry: true; delay: number },
      };
      return (hooks.retry as (e: typeof event) => Promise<void>)(event);
    },
    session: {
      hook: vi.fn((name: string, callback: HookCallback) => {
        hooks[name] = callback;
        return Promise.resolve({ dispose: vi.fn() });
      }),
      switchModel,
      prompt: vi.fn().mockResolvedValue(undefined),
    },
    event: {
      subscribe: vi.fn(() => ({
        [Symbol.asyncIterator]: () => ({
          next: () => Promise.resolve({ done: true as const, value: undefined }),
        }),
      })),
    },
    ...(models ? { model: { list: vi.fn(() => Promise.resolve({ data: models })) } } : {}),
  };
}

function switchedTo(ctx: ReturnType<typeof createMockV2Context>): string[] {
  return ctx.switchModel.mock.calls.map(([input]) => `${input.model.providerID}/${input.model.id}`);
}

afterEach(() => {
  cleanupSession(SESSION);
  removeSession(SESSION);
  resetModelAvailability();
  hoisted.config.skipUnavailableModels = undefined;
  vi.restoreAllMocks();
});

describe("V2: skip models missing from ctx.model.list()", () => {
  it("skips a fallback model that is not in the live list", async () => {
    const ctx = createMockV2Context([
      { providerID: "live", id: "m2" },
      { providerID: "live", id: "m3" },
    ]);
    const cleanup = await setupV2(ctx);
    await ctx.retry("primary/model");
    expect(switchedTo(ctx)).toEqual(["live/m2"]);
    cleanup();
  });

  it("treats models with enabled: false as unavailable", async () => {
    const ctx = createMockV2Context([
      { providerID: "gone", id: "m1", enabled: false },
      { providerID: "live", id: "m2" },
    ]);
    const cleanup = await setupV2(ctx);
    await ctx.retry("primary/model");
    expect(switchedTo(ctx)).toEqual(["live/m2"]);
    cleanup();
  });

  it("keeps the whole chain when the host has no model API", async () => {
    const ctx = createMockV2Context();
    const cleanup = await setupV2(ctx);
    await ctx.retry("primary/model");
    expect(switchedTo(ctx)).toEqual(["gone/m1"]);
    cleanup();
  });

  it("keeps the whole chain when skipUnavailableModels is false", async () => {
    hoisted.config.skipUnavailableModels = false;
    const ctx = createMockV2Context([{ providerID: "live", id: "m2" }]);
    const cleanup = await setupV2(ctx);
    await ctx.retry("primary/model");
    expect(switchedTo(ctx)).toEqual(["gone/m1"]);
    cleanup();
  });
});

describe("V1: tryFallbackChain skips models missing from the live list", () => {
  it("does not prompt with an unavailable model", async () => {
    registerModelLister(() => Promise.resolve([{ providerID: "live", modelID: "m2" }]));
    await refreshAvailableModels();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const ok = await tryFallbackChain(
      SESSION,
      [
        { providerID: "gone", modelID: "m1" },
        { providerID: "live", modelID: "m2" },
      ],
      "avail",
      { providerID: "primary", modelID: "model" },
      "Test fallback",
      noopLogger,
      createMockContext({ prompt }),
    );
    expect(ok).toBe(true);
    const models = prompt.mock.calls
      .map(([input]) => (input as { body?: { model?: { modelID: string } } }).body?.model?.modelID)
      .filter(Boolean);
    expect(models).not.toContain("m1");
    expect(models).toContain("m2");
  });
});
