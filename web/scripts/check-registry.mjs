// Validates web/registry/games.json against the files in the repo.
// Fails (exit 1) on broken entries; only warns about unregistered pages.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
const reg = JSON.parse(readFileSync(join(here, "..", "registry", "games.json"), "utf8"));

const errors = [];
const warnings = [];
const ids = new Set();
const used = new Set();
const cats = Object.keys(reg.categories || {});

for (const [i, g] of (reg.games || []).entries()) {
  const where = `games[${i}] (${g.name || g.id || "?"})`;
  if (!g.id || !/^[a-z0-9-]+$/.test(g.id)) errors.push(`${where}: bad or missing id`);
  if (ids.has(g.id)) errors.push(`${where}: duplicate id "${g.id}"`);
  ids.add(g.id);
  if (!g.name) errors.push(`${where}: missing name`);
  if (!cats.includes(g.category)) errors.push(`${where}: category must be one of ${cats.join(", ")}`);
  const targets = ["file", "path", "url"].filter((k) => g[k]);
  if (targets.length !== 1) {
    errors.push(`${where}: give exactly one of file, path or url`);
    continue;
  }
  if (g.url) continue;
  const rel = g.path || reg.defaultDir + g.file;
  used.add(rel);
  if (!existsSync(join(repoRoot, rel))) errors.push(`${where}: ${rel} does not exist`);
  for (const k of ["icon", "banner"]) {
    if (g[k] && !/^https?:/.test(g[k]) && !existsSync(join(repoRoot, g[k])))
      warnings.push(`${where}: ${k} ${g[k]} does not exist`);
  }
}

const portsDir = join(repoRoot, reg.defaultDir);
if (existsSync(portsDir)) {
  for (const f of readdirSync(portsDir)) {
    if (f.endsWith(".html") && !used.has(reg.defaultDir + f))
      warnings.push(`${reg.defaultDir}${f} is not in the registry`);
  }
}

for (const w of warnings) console.warn(`registry warning: ${w}`);
for (const e of errors) console.error(`registry error: ${e}`);
console.log(`registry: ${ids.size} games, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
