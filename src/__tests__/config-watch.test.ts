import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { watchConfig } from "@/config/config";

const disposers: Array<() => void> = [];

afterEach(() => {
  while (disposers.length) disposers.pop()?.();
});

function makeConfigFile(content: object): string {
  const dir = mkdtempSync(join(tmpdir(), "fallback-watch-"));
  const path = join(dir, "fallback.json");
  writeFileSync(path, JSON.stringify(content), "utf-8");
  return path;
}

async function waitFor(condition: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error("condition not met in time");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe("watchConfig", () => {
  it("reloads the config after the file changes", async () => {
    const path = makeConfigFile({ defaultFallback: ["a/one"] });
    const seen: string[][] = [];
    disposers.push(
      watchConfig(
        (config) =>
          seen.push(
            (config.defaultFallback ?? []).map((e) => (typeof e === "string" ? e : e.model)),
          ),
        {
          path,
          intervalMs: 100,
          debounceMs: 20,
        },
      ),
    );
    // Let the watcher take its initial stat before touching the file.
    await new Promise((resolve) => setTimeout(resolve, 150));

    writeFileSync(path, JSON.stringify({ defaultFallback: ["b/two"] }), "utf-8");

    await waitFor(() => seen.length > 0);
    expect(seen.at(-1)).toEqual(["b/two"]);
  });

  it("stops delivering changes after the disposer runs", async () => {
    const path = makeConfigFile({ defaultFallback: ["a/one"] });
    const seen: string[][] = [];
    const stop = watchConfig(
      (config) =>
        seen.push((config.defaultFallback ?? []).map((e) => (typeof e === "string" ? e : e.model))),
      {
        path,
        intervalMs: 100,
        debounceMs: 20,
      },
    );
    // Let the watcher take its initial stat before touching the file.
    await new Promise((resolve) => setTimeout(resolve, 150));

    writeFileSync(path, JSON.stringify({ defaultFallback: ["b/two"] }), "utf-8");
    await waitFor(() => seen.length > 0);

    stop();
    // Let any notification already queued at disposer time drain first.
    await new Promise((resolve) => setTimeout(resolve, 300));
    const countAfterStop = seen.length;
    writeFileSync(path, JSON.stringify({ defaultFallback: ["c/three"] }), "utf-8");
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(seen.length).toBe(countAfterStop);
  });
});
