#!/usr/bin/env bun
/**
 * Reconcile the fallback chains in fallback.json with the live OpenCode model list.
 *
 *   bun scripts/sync-models.ts             # dry run: report removals and new free models
 *   bun scripts/sync-models.ts --write     # drop dead models from every chain
 *   bun scripts/sync-models.ts --write --add-new  # also append new free models to defaultFallback
 *   bun scripts/sync-models.ts --config /path/to/fallback.json
 *
 * The live list comes from the local OpenCode server (`opencode api get /api/model`).
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { FallbackEntry } from "../src/config/types";
import { syncChains, writeBlockers, type AvailableModel } from "../src/tools/chain-sync";

interface RawFallbackFile {
  defaultFallback?: FallbackEntry[];
  agents?: Record<string, { fallback?: FallbackEntry[]; [key: string]: unknown }>;
  [key: string]: unknown;
}

interface LiveModel {
  providerID: string;
  id: string;
  cost?: Array<{ input: number; output: number }>;
}

const args = process.argv.slice(2);
const write = args.includes("--write");
const addNew = args.includes("--add-new");
const configArgIndex = args.indexOf("--config");
const configPath =
  configArgIndex !== -1 && args[configArgIndex + 1]
    ? args[configArgIndex + 1]
    : join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "opencode", "fallback.json");

function loadLiveModels(): AvailableModel[] {
  const output = execFileSync("opencode", ["api", "get", "/api/model"], {
    encoding: "utf-8",
    timeout: 60_000,
  });
  const parsed = JSON.parse(output) as { data?: LiveModel[] } | LiveModel[];
  const models = Array.isArray(parsed) ? parsed : (parsed.data ?? []);
  return models.map((model) => {
    const tiers = model.cost ?? [];
    return {
      providerID: model.providerID,
      id: model.id,
      // Unknown cost is NOT treated as free: only an all-zero, non-empty tier list is.
      free: tiers.length > 0 && tiers.every((tier) => tier.input === 0 && tier.output === 0),
    };
  });
}

function main(): void {
  const raw = JSON.parse(readFileSync(configPath, "utf-8")) as RawFallbackFile;
  const chains: Record<string, FallbackEntry[]> = {};
  if (raw.defaultFallback) chains.defaultFallback = raw.defaultFallback;
  for (const [name, agent] of Object.entries(raw.agents ?? {})) {
    if (agent.fallback) chains[`agents.${name}`] = agent.fallback;
  }

  const available = loadLiveModels();
  if (available.length === 0) {
    throw new Error(
      "Canlı model listesi boş geldi (opencode sunucusu çalışıyor mu?). Hiçbir şey değiştirilmedi.",
    );
  }

  const report = syncChains(chains, available, {
    addNew,
    addTo: "defaultFallback",
    newFreeProvider: "opencode",
  });

  if (report.removed.length === 0 && report.newFree.length === 0) {
    console.log("Zincirler güncel: ölü model yok, kullanılmayan yeni free model yok.");
    return;
  }

  for (const { chain, model } of report.removed) {
    console.log(`- ölü: ${model} (${chain})`);
  }
  for (const model of report.newFree) {
    console.log(`+ yeni free: ${model}`);
  }

  if (!write) {
    console.log("\nKuru çalışma. Uygulamak için: --write (yeni modeller için ayrıca --add-new)");
    return;
  }

  const blockers = writeBlockers(chains, available, report);
  if (blockers.length > 0) {
    throw new Error(`Yazma reddedildi, config değiştirilmedi: ${blockers.join("; ")}`);
  }

  for (const [name, entries] of Object.entries(report.updated)) {
    if (name === "defaultFallback") {
      raw.defaultFallback = entries;
    } else {
      const agentName = name.slice("agents.".length);
      const agent = raw.agents?.[agentName];
      if (agent) agent.fallback = entries;
    }
  }
  const backupPath = `${configPath}.bak-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}`;
  copyFileSync(configPath, backupPath);
  writeFileSync(configPath, `${JSON.stringify(raw, null, 2)}\n`, "utf-8");
  console.log(`\nYazıldı: ${configPath}\nYedek: ${backupPath}`);
}

try {
  main();
} catch (err) {
  console.error(`Hata: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
