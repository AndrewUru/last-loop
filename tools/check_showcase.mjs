// Counts every <!-- field:name --> block in SHOWCASE.md against the
// submission form's limits. Run: node tools/check_showcase.mjs
import { readFileSync } from "node:fs";

const LIMITS = {
  "use-cases": 255, capability: 1000, models: 500, other: 255, process: 500,
  setup: 500, title: 255, tagline: 255, description: 1000, author: 500,
};

const text = readFileSync(new URL("../SHOWCASE.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
let failed = false;
for (const [, name, body] of text.matchAll(/<!-- field:([\w-]+) -->\n([\s\S]*?)\n<!-- \/field -->/g)) {
  const length = [...body.trim()].length;
  const ok = length <= LIMITS[name];
  failed ||= !ok;
  console.log(`${ok ? "ok " : "TOO LONG"} ${name.padEnd(12)} ${length} / ${LIMITS[name]}`);
}
process.exit(failed ? 1 : 0);
