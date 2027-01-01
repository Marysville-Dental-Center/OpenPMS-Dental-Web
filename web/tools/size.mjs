// SPDX-License-Identifier: AGPL-3.0-or-later
// How much the browser loads, compressed: at most 250 KB before the frame stands, and 200 KB for each part that comes later
// (docs/design.md, 14). Runs after `vite build`.
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const dist = new URL("../dist/", import.meta.url);
const size = (name) => gzipSync(readFileSync(new URL(name, dist))).length;
const page = readFileSync(new URL("index.html", dist), "utf8");
const names = readdirSync(new URL("assets/", dist)).map((name) => `assets/${name}`);
const first = names.filter((name) => page.includes(name));
// The letters for Latin are needed at once as well.
const letters = names.filter((name) => /latin-wght.*\.woff2$/.test(name));
const later = names.filter((name) => !page.includes(name) && /\.(js|css)$/.test(name));

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} KB`;
const frame = [...first, ...letters].reduce((sum, name) => sum + size(name), 0);
console.log(`The frame: ${kb(frame)} of 250 KB`);
const faults = frame > 250_000 ? ["The frame is larger than 250 KB."] : [];
for (const name of later) {
  console.log(`${name}: ${kb(size(name))} of 200 KB`);
  if (size(name) > 200_000) faults.push(`${name} is larger than 200 KB.`);
}
if (letters.length !== 1) faults.push("The file with the letters is missing.");
if (first.length === 0) faults.push("index.html names no file of assets/.");
for (const fault of faults) console.error(`FAULT: ${fault}`);
process.exit(faults.length > 0 ? 1 : 0);
