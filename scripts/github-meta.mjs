#!/usr/bin/env node
// Validates radar data files and refreshes GitHub stars and license per item.
//
// Usage:
//   node scripts/github-meta.mjs                 validate and refresh all radar/data/*.json
//   node scripts/github-meta.mjs --check         validate only, no network, no writes
//   node scripts/github-meta.mjs radar/data/human.json  validate and refresh one file
//
// Set GITHUB_TOKEN to raise the API rate limit; otherwise `gh auth token` is
// tried, and requests fall back to unauthenticated (60 per hour).

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { validateRadar } from "../radar/js/radar.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = join(ROOT, "radar", "data");

export function listDataFiles(dir = DATA_DIR) {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json") && !file.endsWith(".schema.json"))
    .map((file) => join(dir, file));
}

export function parseGitHubRepo(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== "github.com" && parsed.hostname !== "www.github.com") return null;
  const [owner, repo] = parsed.pathname.split("/").filter(Boolean);
  if (!owner || !repo) return null;
  return `${owner}/${repo.replace(/\.git$/, "")}`;
}

function inlineObject(value) {
  const fields = Object.entries(value).map(([key, field]) => `${JSON.stringify(key)}: ${JSON.stringify(field)}`);
  return `{ ${fields.join(", ")} }`;
}

function formatItem(item) {
  const lines = Object.entries(item).map(([key, value]) => {
    const rendered = key === "github" ? inlineObject(value) : JSON.stringify(value);
    return `      ${JSON.stringify(key)}: ${rendered}`;
  });
  return `    {\n${lines.join(",\n")}\n    }`;
}

// Matches the hand-written layout: one line per stage or filter, one line per item field.
export function formatRadar(data) {
  const filters = data.filters
    ? [
        '  "filters": [',
        data.filters.map((filter) => `    ${inlineObject(filter)}`).join(",\n"),
        "  ],",
      ]
    : [];
  return [
    "{",
    `  "name": ${JSON.stringify(data.name)},`,
    '  "stages": [',
    data.stages.map((stage) => `    ${inlineObject(stage)}`).join(",\n"),
    "  ],",
    ...filters,
    '  "items": [',
    data.items.map(formatItem).join(",\n"),
    "  ]",
    "}",
    "",
  ].join("\n");
}

function resolveToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}

async function fetchRepo(fullName, token) {
  const response = await fetch(`https://api.github.com/repos/${fullName}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "agentic-engineering-radar-github-meta",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function licenseLabel(license) {
  if (!license) return null;
  return license.spdx_id && license.spdx_id !== "NOASSERTION" ? license.spdx_id : "Other";
}

async function refreshFile(path, { check, token, today }) {
  const label = relative(ROOT, path);
  const data = JSON.parse(readFileSync(path, "utf8"));
  validateRadar(data);
  if (check) {
    console.log(`ok    ${label} (${data.items.length} items)`);
    return 0;
  }

  let failures = 0;
  for (const item of data.items) {
    const fullName = item.url && parseGitHubRepo(item.url);
    if (!fullName) {
      delete item.github;
      continue;
    }
    try {
      const repo = await fetchRepo(fullName, token);
      if (repo.full_name.toLowerCase() !== fullName.toLowerCase()) {
        console.warn(`warn  ${label} ${item.id}: ${fullName} moved to ${repo.full_name}; update the url`);
      }
      if (repo.archived) console.warn(`warn  ${label} ${item.id}: ${repo.full_name} is archived`);
      item.github = { stars: repo.stargazers_count, license: licenseLabel(repo.license), checked: today };
      console.log(`      ${label} ${item.id}: ${repo.stargazers_count} stars, ${item.github.license ?? "no license"}`);
    } catch (error) {
      failures += 1;
      console.error(`error ${label} ${item.id}: ${fullName} ${error.message}; kept previous data`);
    }
  }

  validateRadar(data);
  writeFileSync(path, formatRadar(data));
  return failures;
}

async function main(args) {
  const check = args.includes("--check");
  const files = args.filter((arg) => !arg.startsWith("--")).map((file) => join(process.cwd(), file));
  const targets = files.length ? files : listDataFiles();
  const token = check ? null : resolveToken();
  const today = new Date().toISOString().slice(0, 10);

  let failures = 0;
  for (const path of targets) {
    try {
      failures += await refreshFile(path, { check, token, today });
    } catch (error) {
      failures += 1;
      console.error(`error ${relative(ROOT, path)}: ${error.message}`);
    }
  }
  process.exitCode = failures ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main(process.argv.slice(2));
}
