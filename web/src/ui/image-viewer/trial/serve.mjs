// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds the trial page and serves it on this computer only, with the security policy of docs/design.md, section 15.
// Alone, to look at it:  node serve.mjs <folder of samples>
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; " +
  "worker-src 'self'; frame-src 'self' blob:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
};

/** The samples in the form that ../pixelForm.ts reads. Packing 0: as they are. 1: differences, lower and upper bytes apart. */
export function pixelForm(sample, raw, packing) {
  const { width, height, bitsAllocated, bitsStored, negative, file } = sample;
  const head = Buffer.alloc(32);
  head.write("OPX1", "ascii");
  head.writeUInt32LE(width, 4);
  head.writeUInt32LE(height, 8);
  head.set([bitsAllocated, bitsStored, negative ? 1 : 2, file.endsWith(".dcm") ? 0 : 1, packing], 12);
  if (file.endsWith(".dcm")) {
    head.writeFloatLE(0.05, 20);
    head.writeFloatLE(0.05, 24);
  }
  const size = bitsAllocated / 8;
  const count = width * height;
  const body = Buffer.alloc(count * size);
  for (let i = 0; i < count; i++) {
    const left = packing && i % width ? raw[i - 1] : 0;
    const value = (raw[i] - left) & 0xffff;
    if (size === 1) body[i] = value;
    else if (!packing) body.writeUInt16LE(value, 2 * i);
    else {
      body[i] = value;
      body[i + count] = value >> 8;
    }
  }
  return Buffer.concat([head, body]);
}

export async function readRaw(folder, name) {
  const bytes = await readFile(join(folder, `${name}.raw`));
  return new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}

/** onDrawn gets what the page sends back: the name, the window or "decoded", and the bytes. */
export async function serve(folder, onDrawn = () => {}) {
  const samples = JSON.parse(await readFile(join(folder, "samples.json"), "utf8"));
  const outDir = join(tmpdir(), `image-viewer-trial-${process.pid}`);
  await build({
    configFile: false,
    root: fileURLToPath(new URL(".", import.meta.url)),
    plugins: [react()],
    logLevel: "warn",
    build: { outDir, emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false }, target: "es2023" },
  });
  const forms = new Map();
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    try {
      if (request.method === "POST" && path.startsWith("/drawn/")) {
        const parts = [];
        for await (const part of request) parts.push(part);
        const [, , name, what] = path.split("/");
        await onDrawn(name, what, Buffer.concat(parts));
        response.writeHead(204).end();
        return;
      }
      if (path.startsWith("/form/")) {
        const name = path.slice(6);
        const sample = samples.find((one) => one.name === name);
        if (!forms.has(name))
          forms.set(name, zlib.gzipSync(pixelForm(sample, await readRaw(folder, name), 1), { level: 1 }));
        const body = forms.get(name);
        response.writeHead(200, {
          "Content-Type": "application/octet-stream",
          "Content-Encoding": "gzip",
          "Content-Length": body.length,
        });
        response.end(body);
        return;
      }
      const inside = normalize(path === "/" ? "/index.html" : path);
      const body = await readFile(
        inside.startsWith("/samples/") ? join(folder, inside.slice(9)) : join(outDir, inside),
      );
      response.writeHead(200, {
        "Content-Type": TYPES[extname(inside)] ?? "application/octet-stream",
        "Content-Security-Policy": POLICY,
        "X-Content-Type-Options": "nosniff",
      });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(process.env.PORT ?? 0, "127.0.0.1", done));
  return { samples, outDir, server, address: `http://127.0.0.1:${server.address().port}/` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { address } = await serve(process.argv[2]);
  console.log(address);
}
