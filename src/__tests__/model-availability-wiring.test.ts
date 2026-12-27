import { afterEach, describe, expect, it, vi } from "vitest";

import type { FallbackConfig } from "@/config/types";
import { tryFallbackChain } from "@/core/fallback";
import { createPlugin } from "@/core/plugin";
import { cleanupSession, setRegisteredAgents } from "@/state/context-state";
import { getModelAvailability } from "@/state/model-availability";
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
  return { config, onChange: undefined as ((c: FallbackConfig) => void) | undefined };
});

vi.mock("@/config/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config/config")>();
  return {
    ...actual,
    loadConfig: vi.fn(() => hoisted.config),
    watchConfig: vi.fn((cb: (c: FallbackConfig) => void) => {
      hoisted.onChange = cb;
      return () => {};
    }),
  };
});

const SESSION = "ses_availability";
const noopLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const CHAIN = [
  { providerID: "gone", modelID: "m1" },
  { providerID: "live", modelID: "m2" },
];

interface ModelRef {
  providerID: string;
  id: string;
}

type HookCallback = (event: never) => Promise<void> | void;

function createMockV2Context(models?: Array<ModelRef & { enabled?: boolean }>, directory?: string) {
  const hooks: Record<string, HookCallback> = {};
  const switchModel = vi
    .fn<(input: { sessionID: string; model: ModelRef }) => Promise<void>>()
    .mockResolvedValue(undefined);
  const list = vi.fn<(input?: unknown) => Promise<{ data: typeof models }>>(() =>
    Promise.resolve({ data: models ?? [] }),
  );
  return {
    switchModel,
    list,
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
    ...(models ? { model: { list } } : {}),
    ...(directory ? { location: { directory } } : {}),
  };
}

function switchedTo(ctx: ReturnType<typeof createMockV2Context>): string[] {
  return ctx.switchModel.mock.calls.map(([input]) => `${input.model.providerID}/${input.model.id}`);
}

function promptedModels(prompt: ReturnType<typeof vi.fn>): string[] {
  return prompt.mock.calls
    .map(([input]) => {
      const m = (input as { body?: { model?: { providerID: string; modelID: string } } }).body
        ?.model;
      return m ? `${m.providerID}/${m.modelID}` : undefined;
    })
    .filter((m): m is string => Boolean(m));
}

function providersResponse(models: Record<string, string[]>) {
  return vi.fn(() =>
    Promise.resolve({
      data: {
        providers: Object.entries(models).map(([id, ids]) => ({
          id,
          models: Object.fromEntries(ids.map((m) => [m, { id: m }])),
        })),
        default: {},
      },
    }),
  );
}

afterEach(() => {
  cleanupSession(SESSION);
  removeSession(SESSION);
  setRegisteredAgents([]);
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

  it("asks for the plugin's own location", async () => {
    const ctx = createMockV2Context([{ providerID: "live", id: "m2" }], "/proj/a");
    const cleanup = await setupV2(ctx);
    await ctx.retry("primary/model");
    expect(ctx.list).toHaveBeenCalledWith({ location: { directory: "/proj/a" } });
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

  it("detaches the instance's list on cleanup", async () => {
    const ctx = createMockV2Context([{ providerID: "live", id: "m2" }]);
    const cleanup = await setupV2(ctx);
    expect(getModelAvailability(ctx)).toBeDefined();
    cleanup();
    expect(getModelAvailability(ctx)).toBeUndefined();
  });
});

describe("V1: createPlugin wires client.config.providers()", () => {
  it("refreshes inside tryFallbackChain and skips a missing model", async () => {
    const prompt = vi.fn().mockResolvedValue(undefined);
    const providers = providersResponse({ live: ["m2"] });
    const ctx = createMockContext({ prompt, providers });
    await createPlugin(ctx);

    const ok = await tryFallbackChain(
      SESSION,
      CHAIN,
      "avail",
      { providerID: "primary", modelID: "model" },
      "Test fallback",
      noopLogger,
      ctx,
    );
    expect(ok).toBe(true);
    expect(providers).toHaveBeenCalledTimes(1);
    expect(promptedModels(prompt)).not.toContain("gone/m1");
    expect(promptedModels(prompt)).toContain("live/m2");
  });

  it("keeps lists separate per plugin instance", async () => {
    const promptA = vi.fn().mockResolvedValue(undefined);
    const promptB = vi.fn().mockResolvedValue(undefined);
    const ctxA = createMockContext({
      prompt: promptA,
      providers: providersResponse({ live: ["m2"] }),
    });
    const ctxB = createMockContext({
      prompt: promptB,
      providers: providersResponse({ gone: ["m1"], live: ["m2"] }),
    });
    await createPlugin(ctxA);
    await createPlugin(ctxB);

    const from = { providerID: "primary", modelID: "model" };
    await tryFallbackChain(SESSION, CHAIN, "avail", from, "A", noopLogger, ctxA);
    await tryFallbackChain(SESSION, CHAIN, "avail", from, "B", noopLogger, ctxB);
    expect(promptedModels(promptA)).not.toContain("gone/m1");
    expect(promptedModels(promptB)).toContain("gone/m1");
  });

  it("stops skipping after skipUnavailableModels is turned off by a reload", async () => {
    const prompt = vi.fn().mockResolvedValue(undefined);
    const ctx = createMockContext({ prompt, providers: providersResponse({ live: ["m2"] }) });
    await createPlugin(ctx);
    hoisted.onChange?.({ ...hoisted.config, skipUnavailableModels: false });

    await tryFallbackChain(
      SESSION,
      CHAIN,
      "avail",
      { providerID: "primary", modelID: "model" },
      "Test fallback",
      noopLogger,
      ctx,
    );
    expect(promptedModels(prompt)).toContain("gone/m1");
  });

  it("keeps the chain when the client has no config.providers", async () => {
    const prompt = vi.fn().mockResolvedValue(undefined);
    const ctx = createMockContext({ prompt });
    await createPlugin(ctx);
    await tryFallbackChain(
      SESSION,
      CHAIN,
      "avail",
      { providerID: "primary", modelID: "model" },
      "Test fallback",
      noopLogger,
      ctx,
    );
    expect(promptedModels(prompt)).toContain("gone/m1");
  });
});
