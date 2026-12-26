import { afterEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  config: {
    enabled: true,
    autoUpdate: false,
    defaultFallback: ["zai/glm-5.1"],
    defaultLargeContextModel: false as const,
    defaultMinContextRatio: 0.1,
    agents: {},
    cooldownMs: 60_000,
    maxRetries: 2,
    logging: false,
  },
  onChange: undefined as ((config: FallbackConfig) => void) | undefined,
  stop: vi.fn(),
}));

vi.mock("@/config/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config/config")>();
  return {
    ...actual,
    loadConfig: vi.fn(() => hoisted.config),
    applyConfigInPlace: vi.fn(actual.applyConfigInPlace),
    watchConfig: vi.fn((cb: (config: FallbackConfig) => void) => {
      hoisted.onChange = cb;
      return hoisted.stop;
    }),
  };
});

import {
  applyConfigInPlace,
  getAgentLargeContextModel,
  getFallbackChain,
  watchConfig,
} from "@/config/config";
import type { FallbackConfig } from "@/config/types";
import { createPlugin } from "@/core/plugin";
import { isRegisteredAgent, setRegisteredAgents } from "@/state/context-state";

import { createMockContext } from "./mocks";

function baseConfig(overrides: Partial<FallbackConfig> = {}): FallbackConfig {
  return {
    enabled: true,
    autoUpdate: false,
    defaultFallback: ["zai/glm-5.1"],
    defaultLargeContextModel: false,
    defaultMinContextRatio: 0.1,
    agents: {},
    cooldownMs: 60_000,
    maxRetries: 2,
    logging: false,
    ...overrides,
  };
}

// The live config object is the first argument of applyConfigInPlace's last call.
function getLiveConfig(): FallbackConfig {
  const calls = vi.mocked(applyConfigInPlace).mock.calls;
  return calls[calls.length - 1][0];
}

afterEach(() => {
  setRegisteredAgents([]);
  hoisted.onChange = undefined;
  hoisted.config.enabled = true;
  vi.mocked(watchConfig).mockClear();
});

describe("applyConfigInPlace", () => {
  it("keeps the object identity and replaces every field", () => {
    const target = baseConfig();
    const next = baseConfig({ cooldownMs: 5_000, defaultFallback: ["a/one"] });
    applyConfigInPlace(target, next);
    expect(target.cooldownMs).toBe(5_000);
    expect(target.defaultFallback).toEqual(["a/one"]);
  });

  it("removes optional keys that the new config no longer has", () => {
    const target = baseConfig();
    const next = baseConfig();
    delete next.defaultFallback;
    applyConfigInPlace(target, next);
    expect("defaultFallback" in target).toBe(false);
  });
});

describe("V1 config hot-reload", () => {
  it("starts a watcher when the plugin is enabled", async () => {
    await createPlugin(createMockContext());
    expect(watchConfig).toHaveBeenCalledTimes(1);
    expect(hoisted.onChange).toBeTypeOf("function");
  });

  it("does not watch when the plugin is disabled", async () => {
    hoisted.config.enabled = false;
    await createPlugin(createMockContext());
    expect(watchConfig).not.toHaveBeenCalled();
  });

  it("does not mutate the object loadConfig returned", async () => {
    await createPlugin(createMockContext());
    hoisted.onChange?.(baseConfig({ cooldownMs: 1_234, defaultFallback: ["b/two"] }));
    expect(hoisted.config.cooldownMs).toBe(60_000);
    expect(hoisted.config.defaultFallback).toEqual(["zai/glm-5.1"]);
  });

  it("re-registers agents from the reloaded config", async () => {
    await createPlugin(createMockContext());
    expect(isRegisteredAgent("coder")).toBe(false);

    hoisted.onChange?.(baseConfig({ agents: { coder: { fallback: ["c/three"] } } }));
    expect(isRegisteredAgent("coder")).toBe(true);

    hoisted.onChange?.(baseConfig());
    expect(isRegisteredAgent("coder")).toBe(false);
  });

  it("the config hook sees the reloaded agents", async () => {
    const hooks = (await createPlugin(createMockContext())) as Record<string, unknown>;
    hoisted.onChange?.(baseConfig({ agents: { reviewer: { fallback: ["d/four"] } } }));

    setRegisteredAgents([]);
    await (hooks.config as (input: object) => Promise<void>)({});
    expect(isRegisteredAgent("reviewer")).toBe(true);
  });

  it("chain lookups on the shared config see the new chain", () => {
    const shared = baseConfig({ agents: { coder: { fallback: ["old/model"] } } });
    applyConfigInPlace(shared, baseConfig({ agents: { coder: { fallback: ["new/model"] } } }));
    expect(getFallbackChain(shared, "coder").map((m) => `${m.providerID}/${m.modelID}`)).toEqual([
      "new/model",
    ]);
  });

  it("keeps a large-context model added after startup inert until restart", async () => {
    await createPlugin(createMockContext());
    hoisted.onChange?.(
      baseConfig({
        defaultLargeContextModel: "big/model",
        agents: { coder: { fallback: ["c/three"], largeContextModel: "big/coder" } },
      }),
    );
    const live = getLiveConfig();
    expect(getAgentLargeContextModel(live, "coder")).toBeNull();
    expect(getAgentLargeContextModel(live, "other")).toBeNull();
    expect(isRegisteredAgent("coder")).toBe(true);
  });

  it("applies large-context changes when the startup config already had one", async () => {
    const agents = { coder: { fallback: ["c/three"] } };
    hoisted.config.defaultLargeContextModel = "big/start" as never;
    hoisted.config.agents = agents;
    try {
      await createPlugin(createMockContext());
      hoisted.onChange?.(baseConfig({ defaultLargeContextModel: "big/next", agents }));
      expect(getAgentLargeContextModel(getLiveConfig(), "coder")).toMatchObject({
        modelID: "next",
      });
    } finally {
      hoisted.config.defaultLargeContextModel = false;
      hoisted.config.agents = {};
    }
  });
});
