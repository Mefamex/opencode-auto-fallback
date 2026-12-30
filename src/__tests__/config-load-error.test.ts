import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { getConfigLoadError, loadConfig } from "@/config/config";
import { createPlugin } from "@/core/plugin";
import { setupV2 } from "@/v2";

import { createMockContext } from "./mocks";

// Point config and log at a temp dir before the modules read them, so the real
// ~/.config/opencode/fallback.json and the real log file are never touched.
const dirs = vi.hoisted(() => {
  const root = `${process.env.TMPDIR ?? "/tmp"}/fallback-load-error-${process.pid}`;
  const saved = { config: process.env.XDG_CONFIG_HOME, data: process.env.XDG_DATA_HOME };
  process.env.XDG_CONFIG_HOME = `${root}/config`;
  process.env.XDG_DATA_HOME = `${root}/data`;
  return { root, saved };
});

const configDir = join(dirs.root, "config", "opencode");
const logFile = join(dirs.root, "data", "opencode", "log", "fallback.log");

function writeConfig(content: string): void {
  mkdirSync(configDir, { recursive: true });
  writeFileSync(join(configDir, "fallback.json"), content, "utf-8");
}

function readLog(): string {
  try {
    return readFileSync(logFile, "utf-8");
  } catch {
    return "";
  }
}

// The logger creates its directory only once per process, so only the config is reset
// between tests; the log is truncated instead of deleted.
afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
  if (readLog()) writeFileSync(logFile, "", "utf-8");
});

afterAll(() => {
  rmSync(dirs.root, { recursive: true, force: true });
  restoreEnv("XDG_CONFIG_HOME", dirs.saved.config);
  restoreEnv("XDG_DATA_HOME", dirs.saved.data);
});

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) Reflect.deleteProperty(process.env, name);
  else process.env[name] = value;
}

describe("broken fallback.json", () => {
  it("records why the config could not be read and clears it once the file is valid", () => {
    writeConfig('{ "enabled": true, ');
    expect(loadConfig().enabled).toBe(false);
    expect(getConfigLoadError()?.path).toBe(join(configDir, "fallback.json"));

    writeConfig(JSON.stringify({ enabled: true, defaultFallback: ["a/b"] }));
    expect(loadConfig().enabled).toBe(true);
    expect(getConfigLoadError()).toBeNull();
  });

  it("V1: logs a warning even with logging off and shows an error toast", async () => {
    writeConfig('{ "enabled": true, ');
    const showToast = vi.fn().mockResolvedValue(true);
    const context = createMockContext({ showToast });

    expect(await createPlugin(context)).toEqual({});

    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.objectContaining({ variant: "error" }) }),
    );
    expect(readLog()).toContain("fallback.json could not be read");
  });

  it("V2: logs a warning even with logging off", async () => {
    writeConfig('{ "enabled": true, ');
    const hook = vi.fn();
    const cleanup = await setupV2({
      session: { hook, switchModel: vi.fn() },
      event: { subscribe: vi.fn() },
    });

    expect(hook).not.toHaveBeenCalled();
    expect(readLog()).toContain("fallback.json could not be read");
    cleanup();
  });
});
