// Workflow packages: a workflow published with its functions and UIs, so that
// importing it into NEXUS gives a workflow that can run, not only its steps.
//
// A package is a folder under workflows/:
//
//   workflows/<slug>/
//     workflow.md            the workflow document (frontmatter + steps)
//     functions/<name>.yaml  name, description, parameters
//     functions/<name>.cel   the function's CEL script
//     uis/<file>.json        name, description, components, dataModel
//
// The build zips each folder into workflows/<slug>.zip, wrapped in a <slug>/
// folder: the layout tw-web-app's own package export writes and its import
// reads. The zips are committed, not only published, because the import link
// points at raw.githubusercontent.com — the source NEXUS trusts — and the
// Pages build does not reach it. They are written deterministically (sorted
// entries, fixed timestamps), so `npm run build` reproduces them byte for byte
// and the Validate workflow can fail a pull request whose zip is stale.
//
// The checks mirror what NEXUS refuses on import, so a broken package fails
// here rather than in front of the person importing it. NEXUS still checks
// the package itself, including each script with the backend's verifier,
// which this build cannot run.

import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { zipSync } from "fflate";

/** The same bounds NEXUS reads a package with (tw-web-app's PACKAGE_LIMITS). */
const KiB = 1024;
const LIMITS = {
  archiveBytes: 3 * 1024 * KiB,
  documentBytes: 256 * KiB,
  functionYamlBytes: 64 * KiB,
  scriptBytes: 256 * KiB,
  uiBytes: 300 * KiB,
  functions: 50,
  uis: 20,
};

const FUNCTION_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UI_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.json$/;

/**
 * Every entry gets this timestamp, so the same files always zip to the same
 * bytes. A zip stores local time, and fflate reads the Date's local fields, so
 * it is built from local fields too: a fixed instant would zip differently in
 * every time zone, and CI (UTC) would find a zip built elsewhere stale.
 */
const FIXED_MTIME = new Date(2000, 0, 1);

async function listDir(dir) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

async function readLimited(file, limit, label) {
  const { size } = await stat(file);
  if (size > limit) throw new Error(`${label} is larger than ${limit / KiB} KiB.`);
  return readFile(file);
}

/** The folders under workflows/ that hold a workflow.md: the packages. */
export async function packageDirs(workflowsDir) {
  const entries = await listDir(workflowsDir);
  const dirs = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const doc = path.join(workflowsDir, entry.name, "workflow.md");
    try {
      if ((await stat(doc)).isFile()) dirs.push(entry.name);
    } catch {
      // A folder without workflow.md is not a package; it is left alone.
    }
  }
  return dirs.sort();
}

/**
 * Reads and checks one package folder. Returns its files, keyed by their path
 * inside the package, and what the index needs: its function and UI names.
 * Throws with the offending file on the first problem.
 */
export async function readPackage(workflowsDir, dir) {
  const root = path.join(workflowsDir, dir);
  const where = (rel) => `workflows/${dir}/${rel}`;
  const files = {};

  for (const entry of await listDir(root)) {
    if (entry.name === ".DS_Store") continue;
    if (entry.isFile() && entry.name === "workflow.md") continue;
    if (entry.isDirectory() && (entry.name === "functions" || entry.name === "uis")) continue;
    throw new Error(`${where(entry.name)}: a package holds only workflow.md, functions/ and uis/.`);
  }

  files["workflow.md"] = await readLimited(path.join(root, "workflow.md"), LIMITS.documentBytes, where("workflow.md"));

  // ─── Functions ───────────────────────────────────────────────────────────
  const yamls = new Set();
  const cels = new Set();
  for (const entry of await listDir(path.join(root, "functions"))) {
    if (entry.name === ".DS_Store") continue;
    const match = /^(.+)\.(yaml|cel)$/.exec(entry.name);
    if (!entry.isFile() || !match) {
      throw new Error(`${where(`functions/${entry.name}`)}: only <name>.yaml and <name>.cel files belong in functions/.`);
    }
    if (!FUNCTION_NAME.test(match[1])) {
      throw new Error(`${where(`functions/${entry.name}`)}: "${match[1]}" is not a valid function name (lowercase letters, digits and hyphens).`);
    }
    (match[2] === "yaml" ? yamls : cels).add(match[1]);
  }

  const functions = [...new Set([...yamls, ...cels])].sort();
  if (functions.length > LIMITS.functions) throw new Error(`workflows/${dir}: more than ${LIMITS.functions} functions.`);

  for (const name of functions) {
    if (!yamls.has(name)) throw new Error(`${where(`functions/${name}.cel`)}: has no functions/${name}.yaml next to it.`);
    if (!cels.has(name)) throw new Error(`${where(`functions/${name}.yaml`)}: has no functions/${name}.cel script.`);

    const yaml = await readLimited(path.join(root, "functions", `${name}.yaml`), LIMITS.functionYamlBytes, where(`functions/${name}.yaml`));
    const declared = /^name:\s*["']?([^"'\s#]+)/m.exec(yaml.toString("utf8"));
    if (declared && declared[1] !== name) {
      throw new Error(`${where(`functions/${name}.yaml`)}: its name "${declared[1]}" does not match the file name.`);
    }

    const script = await readLimited(path.join(root, "functions", `${name}.cel`), LIMITS.scriptBytes, where(`functions/${name}.cel`));
    if (!script.toString("utf8").trim()) throw new Error(`${where(`functions/${name}.cel`)}: the script is empty.`);

    files[`functions/${name}.yaml`] = yaml;
    files[`functions/${name}.cel`] = script;
  }

  // ─── UIs ─────────────────────────────────────────────────────────────────
  const uis = [];
  const uiEntries = (await listDir(path.join(root, "uis"))).filter((e) => e.name !== ".DS_Store");
  if (uiEntries.length > LIMITS.uis) throw new Error(`workflows/${dir}: more than ${LIMITS.uis} UIs.`);

  for (const entry of uiEntries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile() || !UI_FILE.test(entry.name)) {
      throw new Error(`${where(`uis/${entry.name}`)}: only <name>.json files (letters, digits, ".", "_", "-") belong in uis/.`);
    }
    const raw = await readLimited(path.join(root, "uis", entry.name), LIMITS.uiBytes, where(`uis/${entry.name}`));
    let ui;
    try {
      ui = JSON.parse(raw.toString("utf8"));
    } catch (err) {
      throw new Error(`${where(`uis/${entry.name}`)}: not valid JSON (${err.message}).`);
    }
    if (!ui || typeof ui !== "object" || typeof ui.name !== "string" || !ui.name.trim() || !Array.isArray(ui.components)) {
      throw new Error(`${where(`uis/${entry.name}`)}: needs a "name" and a "components" list.`);
    }
    files[`uis/${entry.name}`] = raw;
    uis.push(ui.name.trim());
  }

  return { files, functions, uis };
}

/**
 * The package's zip, wrapped in a <slug>/ folder. Entries are added in sorted
 * order with a fixed timestamp, so identical files give identical bytes.
 */
export function zipPackage(slug, files) {
  const entries = {};
  for (const rel of Object.keys(files).sort()) {
    entries[`${slug}/${rel}`] = [new Uint8Array(files[rel]), { mtime: FIXED_MTIME }];
  }
  const zip = zipSync(entries, { level: 9 });
  if (zip.byteLength > LIMITS.archiveBytes) {
    throw new Error(`workflows/${slug}.zip would be larger than ${LIMITS.archiveBytes / (1024 * KiB)} MiB, which NEXUS refuses.`);
  }
  return zip;
}

/** Writes workflows/<slug>.zip, only when its bytes changed, so a build leaves an unchanged package untouched. */
export async function writePackageZip(workflowsDir, slug, zip) {
  const file = path.join(workflowsDir, `${slug}.zip`);
  try {
    const current = await readFile(file);
    if (Buffer.compare(current, Buffer.from(zip)) === 0) return false;
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  await writeFile(file, zip);
  return true;
}
