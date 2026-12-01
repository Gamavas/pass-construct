// Builds dist/gamavas-pass-<version>.c3addon: refreshes the bundled Gamavas script, then zips the
// files addon.json lists (a .c3addon is a zip with addon.json at its root).
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const addonDir = root("addon");

copyFileSync(root("../../apps/www/public/sdk/pass.js"), `${addonDir}/pass.js`);

const addon = await Bun.file(`${addonDir}/addon.json`).json();
const files: string[] = addon["file-list"];
for (const file of files)
  if (!existsSync(`${addonDir}/${file}`))
    throw new Error(`Listed in addon.json but missing: ${file}`);

mkdirSync(root("dist"), { recursive: true });
const out = root(`dist/gamavas-pass-${addon.version}.c3addon`);
rmSync(out, { force: true });
const zip = Bun.spawnSync(["zip", "-X", "-q", out, ...files], { cwd: addonDir, stderr: "inherit" });
if (zip.exitCode !== 0) throw new Error(`zip failed (${zip.exitCode})`);
console.log(`${out.slice(root("").length)}: ${files.length} files`);
