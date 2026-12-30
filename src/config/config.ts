import {
  existsSync,
  mkdirSync,
  readFileSync,
  unwatchFile,
  watchFile,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { DEFAULT_MIN_CONTEXT_RATIO } from "./constants";

import type {
  AgentConfig,
  FallbackConfig,
  FallbackEntry,
  FallbackModel,
  ResolvedModel,
} from "./types";

interface RawAgentConfig {
  fallback?: FallbackEntry[];
  largeContextModel?: string | false;
  minContextRatio?: number;
}

interface RawConfig {
  enabled?: boolean;
  autoUpdate?: boolean;
  defaultFallback?: FallbackEntry[];
  defaultLargeContextModel?: string | false;
  defaultMinContextRatio?: number;
  agents?: Record<string, RawAgentConfig>;
  cooldownMs?: number;
  maxRetries?: number;
  skipUnavailableModels?: boolean;
  logging?: boolean;
}

const DEFAULT_CONFIG: FallbackConfig = {
  enabled: false,
  autoUpdate: false,
  defaultFallback: [],
  defaultLargeContextModel: false,
  defaultMinContextRatio: DEFAULT_MIN_CONTEXT_RATIO,
  agents: {},
  cooldownMs: 60_000,
  maxRetries: 2,
  skipUnavailableModels: true,
  logging: false,
};

const CONFIG_FILENAME = "fallback.json";
const SEARCH_SUBDIRS = ["config", "plugins", "plugin"];
const SCHEMA_URL =
  "https://raw.githubusercontent.com/HyeokjaeLee/opencode-auto-fallback/main/docs/fallback.schema.json";

function getConfigDir(): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? join(homedir(), "AppData", "Roaming");
    return join(appData, "opencode");
  }
  const xdgConfig = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
  return join(xdgConfig, "opencode");
}

function findConfigFile(): string | null {
  const configDir = getConfigDir();

  const rootPath = join(configDir, CONFIG_FILENAME);
  if (existsSync(rootPath)) {
    return rootPath;
  }

  for (const subdir of SEARCH_SUBDIRS) {
    const subdirPath = join(configDir, subdir, CONFIG_FILENAME);
    if (existsSync(subdirPath)) {
      return subdirPath;
    }
  }

  return null;
}

export function parseModel(model: string | ResolvedModel): ResolvedModel {
  if (typeof model === "object") {
    return model;
  }
  const slashIndex = model.indexOf("/");
  if (slashIndex === -1) {
    return { providerID: model, modelID: model };
  }
  return {
    providerID: model.substring(0, slashIndex),
    modelID: model.substring(slashIndex + 1),
  };
}

export function normalizeAgentName(agent: string): string {
  return agent
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .toLowerCase();
}

function writeDefaultConfig(configDir: string): string | null {
  try {
    mkdirSync(configDir, { recursive: true });
    const configPath = join(configDir, CONFIG_FILENAME);
    const content = JSON.stringify(
      {
        $schema: SCHEMA_URL,
        enabled: DEFAULT_CONFIG.enabled,
        autoUpdate: DEFAULT_CONFIG.autoUpdate,
        defaultFallback: DEFAULT_CONFIG.defaultFallback,
        defaultLargeContextModel: DEFAULT_CONFIG.defaultLargeContextModel,
        defaultMinContextRatio: DEFAULT_CONFIG.defaultMinContextRatio,
        agents: DEFAULT_CONFIG.agents,
        cooldownMs: DEFAULT_CONFIG.cooldownMs,
        maxRetries: DEFAULT_CONFIG.maxRetries,
        skipUnavailableModels: DEFAULT_CONFIG.skipUnavailableModels,
        logging: DEFAULT_CONFIG.logging,
      },
      null,
      2,
    );
    writeFileSync(configPath, `${content}\n`, "utf-8");
    return configPath;
  } catch {
    return null;
  }
}

export function loadConfig(): FallbackConfig {
  const configPath = findConfigFile();

  if (!configPath) {
    lastLoadError = null;
    writeDefaultConfig(getConfigDir());
    return DEFAULT_CONFIG;
  }

  return readConfigAt(configPath);
}

/** Path of the active fallback config file, or null when none exists yet. */
export function getConfigPath(): string | null {
  return findConfigFile();
}

/**
 * Watch the fallback config file and call `onChange` with the reloaded config
 * after every change. Polling (`fs.watchFile`) is used instead of inode-based
 * `fs.watch` so atomic saves (write temp file + rename), common in editors,
 * are still detected. Returns a disposer.
 */
export function watchConfig(
  onChange: (config: FallbackConfig) => void,
  options?: { path?: string; intervalMs?: number; debounceMs?: number },
): () => void {
  const configPath = options?.path ?? findConfigFile();
  if (!configPath) return () => {};

  const intervalMs = options?.intervalMs ?? 500;
  const debounceMs = options?.debounceMs ?? 100;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const listener = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      try {
        // Half-written or invalid JSON keeps the last good config.
        onChange(parseConfigContent(readFileSync(configPath, "utf-8")));
      } catch {
        // Ignore unreadable/unparsable snapshots; the next write retries.
      }
    }, debounceMs);
  };

  // Non-persistent: a config watcher must never keep `opencode run` alive.
  watchFile(configPath, { interval: intervalMs, persistent: false }, listener);

  return () => {
    if (timer) clearTimeout(timer);
    unwatchFile(configPath, listener);
  };
}

/**
 * Replace every field of `target` with the fields of `next`, keeping the same
 * object. V1 hook factories capture the config object in closures, so a reload
 * must mutate it rather than swap the reference. Keys absent from `next`
 * (optional fields such as `defaultFallback`) are removed.
 */
export function applyConfigInPlace(target: FallbackConfig, next: FallbackConfig): void {
  const record = target as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(key in next)) Reflect.deleteProperty(record, key);
  }
  Object.assign(target, next);
}

let lastLoadError: { path: string; error: string } | null = null;

/**
 * Why the last `loadConfig()` fell back to the disabled default, or null when the file was read.
 * The plugin reports it, so a broken `fallback.json` does not switch the plugin off silently.
 */
export function getConfigLoadError(): { path: string; error: string } | null {
  return lastLoadError;
}

function readConfigAt(configPath: string): FallbackConfig {
  try {
    const config = parseConfigContent(readFileSync(configPath, "utf-8"));
    lastLoadError = null;
    return config;
  } catch (err) {
    lastLoadError = { path: configPath, error: err instanceof Error ? err.message : String(err) };
    return DEFAULT_CONFIG;
  }
}

function parseConfigContent(content: string): FallbackConfig {
  const raw = JSON.parse(content) as RawConfig;

  const agents: Record<string, AgentConfig> = {};
  if (raw.agents) {
    for (const [name, ac] of Object.entries(raw.agents)) {
      agents[name] = {
        fallback: ac.fallback,
        largeContextModel: ac.largeContextModel,
        minContextRatio: ac.minContextRatio,
      };
    }
  }

  return {
    enabled: raw.enabled ?? DEFAULT_CONFIG.enabled,
    autoUpdate: raw.autoUpdate ?? DEFAULT_CONFIG.autoUpdate,
    defaultFallback: raw.defaultFallback ?? DEFAULT_CONFIG.defaultFallback,
    defaultLargeContextModel:
      raw.defaultLargeContextModel ?? DEFAULT_CONFIG.defaultLargeContextModel,
    defaultMinContextRatio: raw.defaultMinContextRatio ?? DEFAULT_CONFIG.defaultMinContextRatio,
    agents,
    cooldownMs: raw.cooldownMs ?? DEFAULT_CONFIG.cooldownMs,
    maxRetries: raw.maxRetries ?? DEFAULT_CONFIG.maxRetries,
    skipUnavailableModels: raw.skipUnavailableModels ?? DEFAULT_CONFIG.skipUnavailableModels,
    logging: raw.logging ?? DEFAULT_CONFIG.logging,
  };
}

function getAgentKey(
  agents: Record<string, AgentConfig>,
  agent: string | undefined,
): string | undefined {
  if (!agent) return undefined;
  const normalizedAgent = normalizeAgentName(agent);
  return Object.keys(agents).find(
    (configuredAgent) => normalizeAgentName(configuredAgent) === normalizedAgent,
  );
}

function resolveEntry(entry: FallbackEntry): FallbackModel {
  if (typeof entry === "string") {
    const parsed = parseModel(entry);
    return { providerID: parsed.providerID, modelID: parsed.modelID };
  }
  const parsed = parseModel(entry.model);
  const result: FallbackModel = { providerID: parsed.providerID, modelID: parsed.modelID };
  if (entry.variant !== undefined) result.variant = entry.variant;
  if (entry.reasoningEffort !== undefined) result.reasoningEffort = entry.reasoningEffort;
  if (entry.temperature !== undefined) result.temperature = entry.temperature;
  if (entry.topP !== undefined) result.topP = entry.topP;
  if (entry.maxTokens !== undefined) result.maxTokens = entry.maxTokens;
  if (entry.thinking !== undefined) result.thinking = entry.thinking;
  return result;
}

export function getFallbackChain(
  config: FallbackConfig,
  agent: string | undefined,
): FallbackModel[] {
  const agentKey = getAgentKey(config.agents, agent);

  if (!agentKey || config.agents[agentKey].fallback === undefined) {
    if (!config.defaultFallback?.length) return [];
    return config.defaultFallback.map(resolveEntry);
  }

  return config.agents[agentKey].fallback.map(resolveEntry);
}

export function getAgentLargeContextModel(
  config: FallbackConfig,
  agent: string | undefined,
): ResolvedModel | null {
  if (agent) {
    const agentKey = getAgentKey(config.agents, agent);
    if (agentKey) {
      const lcm = config.agents[agentKey].largeContextModel;
      if (lcm === false) return null;
      if (lcm !== undefined) return parseModel(lcm);
    }
  }

  if (config.defaultLargeContextModel) {
    return parseModel(config.defaultLargeContextModel);
  }

  return null;
}

export function getAgentMinContextRatio(config: FallbackConfig, agent: string | undefined): number {
  if (agent) {
    const agentKey = getAgentKey(config.agents, agent);
    if (agentKey && config.agents[agentKey].minContextRatio !== undefined) {
      return config.agents[agentKey].minContextRatio;
    }
  }
  return config.defaultMinContextRatio;
}

/** All agents named in the config, including fallback-only agents (normalized names). */
export function getRegisteredAgentNames(config: FallbackConfig): string[] {
  return Object.keys(config.agents).map((name) => normalizeAgentName(name));
}

/**
 * Agents eligible for large-context switching: explicit largeContextModel,
 * inherited defaultLargeContextModel, minus explicit `false` opt-outs.
 */
export function getLargeContextEligibleAgentNames(config: FallbackConfig): string[] {
  return Object.entries(config.agents)
    .filter(([_, ac]) => {
      if (ac.largeContextModel === false) return false;
      return ac.largeContextModel !== undefined || Boolean(config.defaultLargeContextModel);
    })
    .map(([name]) => normalizeAgentName(name));
}
