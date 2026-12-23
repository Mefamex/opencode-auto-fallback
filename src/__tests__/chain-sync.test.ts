import { describe, expect, it } from "vitest";

import { syncChains, writeBlockers, type AvailableModel } from "@/tools/chain-sync";

const available: AvailableModel[] = [
  { providerID: "opencode", id: "a-free", free: true },
  { providerID: "opencode", id: "b-free", free: true },
  { providerID: "opencode", id: "paid-model", free: false },
];

describe("syncChains", () => {
  it("drops dead models and reports unused free ones", () => {
    const report = syncChains(
      {
        defaultFallback: ["opencode/a-free", "opencode/gone-free"],
        "agents.coder": [{ model: "opencode/paid-model" }],
      },
      available,
    );

    expect(report.removed).toEqual([{ chain: "defaultFallback", model: "opencode/gone-free" }]);
    expect(report.updated.defaultFallback).toEqual(["opencode/a-free"]);
    expect(report.newFree).toEqual(["opencode/b-free"]);
  });

  it("keeps existing paid models the user pinned on purpose", () => {
    const report = syncChains({ defaultFallback: ["opencode/paid-model"] }, available);

    expect(report.removed).toEqual([]);
    expect(report.updated).toEqual({});
  });

  it("appends new free models when addNew is set", () => {
    const report = syncChains({ defaultFallback: ["opencode/a-free"] }, available, {
      addNew: true,
    });

    expect(report.updated.defaultFallback).toEqual(["opencode/a-free", "opencode/b-free"]);
  });

  it("handles object entries with variants", () => {
    const report = syncChains(
      { defaultFallback: [{ model: "opencode/gone-free", variant: "high" }] },
      available,
    );

    expect(report.removed).toEqual([{ chain: "defaultFallback", model: "opencode/gone-free" }]);
    expect(report.updated.defaultFallback).toEqual([]);
  });
});

describe("writeBlockers", () => {
  it("blocks writing when the live model list is empty", () => {
    const chains = { defaultFallback: ["opencode/a-free"] };
    const report = syncChains(chains, []);

    expect(writeBlockers(chains, [], report)).toEqual([
      "live model list is empty",
      "defaultFallback would lose every entry",
    ]);
  });

  it("blocks writing when a chain would lose every entry", () => {
    const chains = {
      defaultFallback: ["opencode/a-free", "opencode/gone-free"],
      "agents.coder": ["opencode/gone-1", "opencode/gone-2"],
    };
    const report = syncChains(chains, available);

    expect(writeBlockers(chains, available, report)).toEqual([
      "agents.coder would lose every entry",
    ]);
  });

  it("allows writing when every chain keeps at least one entry", () => {
    const chains = { defaultFallback: ["opencode/a-free", "opencode/gone-free"] };
    const report = syncChains(chains, available);

    expect(writeBlockers(chains, available, report)).toEqual([]);
  });
});
