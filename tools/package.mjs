// Makes one zip per store in dist/. Chrome and Firefox each reject or warn about the other's manifest keys.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true });

function build(store, change) {
  const folder = join(dist, store);
  mkdirSync(dist, { recursive: true });
  cpSync(join(root, "extension"), folder, { recursive: true, filter: (path) => !path.endsWith(".DS_Store") });
  const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
  change(manifest);
  writeFileSync(join(folder, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const zip = join(dist, `caught-${store}-${manifest.version}.zip`);
  execFileSync("zip", ["-qrX", zip, "."], { cwd: folder });
  console.log(zip);
}

// Edge takes the Chrome file as it is.
build("chrome", (manifest) => {
  delete manifest.background.scripts;
  delete manifest.browser_specific_settings;
});
build("firefox", (manifest) => {
  delete manifest.background.service_worker;
  delete manifest.minimum_chrome_version;
});
