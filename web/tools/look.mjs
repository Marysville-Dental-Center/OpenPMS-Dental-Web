// SPDX-License-Identifier: AGPL-3.0-or-later
// Looks at the pages in a real browser, at the widths of a desk, a small screen and a tablet, with made-up answers. It is the built page, with
// the headers that the web server sends (crates/web-server/src/guard.rs), as some faults show only there:
//   - the security policy forbids nothing that the page needs
//   - nothing scrolls sideways but a wide list in itself
//   - axe finds nothing
//   - the browser keeps nothing but the size of the rows
//   - no error in the browser's console
//   - another window of the same browser follows the selected patient, and one that was opened at a patient stays
//
//   npm run look              CHROME=/path/to/chrome where it isn't found by itself
//   LOOK_PORT=5391 npm run look   beside another one on the same computer
//   LOOK_ONLY=book npm run look   only the pages with this in their address or name; several with commas
//   LOOK_DEV=1 npm run look       the page as `npm run dev` has it: it starts at once, and React says more in the console
//   LOOK_WIDTH=1280 npm run look  only in this width; LOOK_DENSITY=touch only in this density
//   npm run look -- pictures  puts a picture of each page into the folder `pictures`
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request as ask, createServer as createHttp } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { build, createServer } from "vite";
import { collect } from "../dev/world.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pictures = process.argv[2];
/** This one and the three after it. Another one where somebody else looks on the same computer. */
const port = Number(process.env.LOOK_PORT ?? 5291);
const widths = [
  [1280, 800, "comfortable"],
  [1024, 768, "compact"],
  [1024, 768, "touch"],
  [820, 1180, "touch"],
].filter(
  ([width, , density]) =>
    (!process.env.LOOK_WIDTH || Number(process.env.LOOK_WIDTH) === width) &&
    (!process.env.LOOK_DENSITY || process.env.LOOK_DENSITY === density),
);
const only = process.env.LOOK_ONLY ?? "";
const modules = await collect();
const isWanted = (name) => only.split(",").some((one) => name.includes(one));
/** Those of the frame; each module adds its own (`looks` in its made-up/answers.mjs). */
const addresses = [
  ...modules.flatMap((part) => part.looks ?? []),
  "/patients/912/account",
  // Two with long alerts, in the header that all pages of a patient have.
  "/patients/904/account",
  "/patients/905/account",
  "/setup",
  "/tools",
  "/setup/appointments/operatories",
  "/where/claim",
  "/no/such/page",
  "/dev/parts",
  "/dev/grid",
].filter(isWanted);
/** And what opens on a page with a few clicks: { name, address, steps } (`opened` there). */
const opened = modules.flatMap((part) => part.opened ?? []).filter(({ name, address }) => isWanted(name + address));
const sleep = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));
const faults = [];

// ---- Programs ----

const chrome =
  process.env.CHROME ??
  ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].find(
    (name) => spawnSync("which", [name]).status === 0,
  );
if (!chrome) throw new Error("No Chrome or Chromium is installed. Say where it is: CHROME=/path/to/chrome");

const pretend = spawn(process.execPath, [`${root}dev/pretend.mjs`, String(port + 1)], { stdio: "inherit" });
process.env.OPENPMS_SERVER = `http://127.0.0.1:${port + 1}`;
const isDevelopment = process.env.LOOK_DEV === "1";
/** The pages of the kit are in no build. */
const isOfKit = (address) => address.startsWith("/dev/");
const development =
  (isDevelopment || addresses.some(isOfKit)) &&
  (await createServer({
    root,
    server: { host: "127.0.0.1", port: port + 3, strictPort: true },
    logLevel: "error",
  }));
if (development) await development.listen();

/** What the web server says with each page and file, read from its source, so that it is never another policy. */
function headersOfServer() {
  const source = readFileSync(`${root}../crates/web-server/src/guard.rs`, "utf8");
  const policy = /const POLICY: &str = "((?:[^"\\]|\\[\s\S])*)"/.exec(source)?.[1].replace(/\\\r?\n\s*/g, "");
  const always = /const ALWAYS[^=]*= \[([\s\S]*?)\n\];/.exec(source)?.[1] ?? "";
  const headers = [...always.matchAll(/\("([\w-]+)", (?:"([^"]*)"|POLICY)\)/g)].map(([, name, text]) => [
    name,
    text ?? policy,
  ]);
  if (!policy || headers.length < 5)
    throw new Error("The headers of the web server aren't where they were: crates/web-server/src/guard.rs");
  return Object.fromEntries(headers);
}

const kinds = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
};

/** The built page as the web server gives it: a file, or for every other address the page itself. Data comes from the made-up answers. */
async function serveBuilt() {
  const outDir = normalize(mkdtempSync(`${root}node_modules/look-built-`));
  await build({ root, logLevel: "error", build: { outDir, emptyOutDir: true } });
  const headers = headersOfServer();
  const isFile = (path) => {
    try {
      return statSync(path).isFile();
    } catch {
      return false;
    }
  };
  const server = createHttp((request, answer) => {
    const { pathname } = new URL(request.url, "http://localhost");
    if (/^\/(app|api)\//.test(pathname)) {
      const { method, url, headers: sent } = request;
      const passed = ask({ host: "127.0.0.1", port: port + 1, method, path: url, headers: sent }, (given) => {
        answer.writeHead(given.statusCode, given.headers);
        given.pipe(answer);
      });
      passed.on("error", () => answer.destroy());
      answer.on("close", () => passed.destroy());
      request.pipe(passed);
      return;
    }
    const wanted = join(outDir, normalize(decodeURIComponent(pathname)));
    const file = wanted.startsWith(outDir) && isFile(wanted) ? wanted : join(outDir, "index.html");
    answer.writeHead(200, { ...headers, "content-type": kinds[extname(file)] ?? "application/octet-stream" });
    answer.end(readFileSync(file));
  });
  await new Promise((done, fail) => server.once("error", fail).listen(port, "127.0.0.1", done));
  return {
    close: () => {
      server.closeAllConnections();
      server.close();
      rmSync(outDir, { recursive: true, force: true });
    },
  };
}
const built = isDevelopment ? null : await serveBuilt();
const siteOf = (address) => `http://127.0.0.1:${isDevelopment || isOfKit(address) ? port + 3 : port}`;
const site = siteOf("/");

mkdirSync(`${root}node_modules`, { recursive: true });
const folder = mkdtempSync(`${root}node_modules/look-`);
const browser = spawn(
  chrome,
  [
    "--headless=new",
    `--remote-debugging-port=${port + 2}`,
    `--user-data-dir=${folder}`,
    "--no-first-run",
    "--force-device-scale-factor=1",
    // The tooth chart needs WebGL2, which a browser without a graphics card draws by itself only when it is told to.
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function end() {
  const isGone = new Promise((done) => browser.once("exit", done));
  browser.kill();
  pretend.kill();
  if (development) await development.close();
  built?.close();
  // Its last files are written until the end.
  await Promise.race([isGone, sleep(10_000)]);
  await sleep(500);
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    // A computer with much to do. What was found counts all the same.
    console.warn(`${folder} is still there: ${error.code}`);
  }
}

/** A tab of the browser, by the protocol of its developer tools. */
async function tab(address) {
  const answer = await fetch(`http://127.0.0.1:${port + 2}/json/new?${address}`, { method: "PUT" });
  const socket = new WebSocket((await answer.json()).webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = fail;
  });
  let last = 0;
  const waiting = new Map();
  const errors = [];
  socket.onmessage = ({ data }) => {
    const said = JSON.parse(data);
    if (said.id) waiting.get(said.id)?.(said);
    else if (said.method === "Runtime.exceptionThrown")
      errors.push(said.params.exceptionDetails.exception?.description ?? "exception");
    else if (said.method === "Runtime.consoleAPICalled" && said.params.type === "error")
      errors.push(said.params.args.map((one) => one.value).join(" "));
    // What the security policy has stopped. What the server refuses is no fault of the page.
    else if (said.method === "Log.entryAdded" && said.params.entry.source === "security") {
      // A feature that this browser doesn't know is forbidden all the same.
      if (!said.params.entry.text.includes("Unrecognized feature")) errors.push(said.params.entry.text);
    }
  };
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      last += 1;
      setTimeout(fail, 60_000, new Error(`no answer to ${method} ${params.expression?.slice(0, 80) ?? ""}`));
      waiting.set(last, ({ result, error }) => (error ? fail(new Error(`${method}: ${error.message}`)) : done(result)));
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  const run = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  /** Waits until something is true in the page. */
  const until = async (expression) => {
    for (let count = 0; count < 300; count++) {
      if (await run(`Boolean(${expression})`).catch(() => false)) return true;
      await sleep(100);
    }
    faults.push(`${await run("location.pathname")}: waited in vain for ${expression}`);
    return false;
  };
  const size = (width, height) =>
    send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Log.enable");
  return { send, run, until, size, errors };
}

const press = (words) => `(() => {
  const found = [...document.querySelectorAll("button, a")].find((one) => one.textContent.trim() === ${JSON.stringify(words)} && one.offsetParent);
  found?.click();
  return Boolean(found);
})()`;
/** What a page promises of its arrangement, where one has a mouse. */
const promises = {
  "/patients/912/chart": [
    `document.querySelector("[aria-label='Enter and plan']").getBoundingClientRect().height <= 330`,
    // The head of the list and four lines of it stand in view, without scrolling the page.
    `(() => {
      const list = document.querySelector("[aria-label='Progress Notes'][role=treegrid]");
      const page = list.closest("section").parentElement;
      return page.scrollHeight <= page.clientHeight + 1 && list.clientHeight >= 5 * 32;
    })()`,
  ],
};
/**
 * What warns somebody of something (`data-alert`) stands there whole, at any size: not cut off at its right, and not by a box around it. Also
 * with a panel beside the page.
 */
const cutAlerts = `(async () => {
  const cut = () =>
    [...document.querySelectorAll("[data-alert]")]
      .filter((one) => one.offsetParent)
      .filter((one) => {
        const own = one.getBoundingClientRect();
        if (one.scrollWidth > one.clientWidth + 1) return true;
        for (let box = one.parentElement; box; box = box.parentElement) {
          const { overflowX, overflowY, textOverflow } = getComputedStyle(box);
          const around = box.getBoundingClientRect();
          if (overflowY !== "visible" && box.scrollTop === 0 && own.top < around.top - 1) return true;
          if (textOverflow === "ellipsis" && box.scrollWidth > box.clientWidth) return true;
          if (overflowX === "hidden" && own.right > around.right + 1) return true;
          if (overflowY === "hidden" && own.bottom > around.bottom + 1) return true;
        }
        return false;
      })
      .map((one) => one.textContent);
  const found = cut();
  const opens = [...document.querySelectorAll("main button")].find(
    (one) => one.offsetParent && ["Show all", "Patient Info"].includes(one.textContent.trim()),
  );
  if (!document.querySelector("[data-alert]") || !opens) return found;
  opens.click();
  await new Promise((done) => setTimeout(done, 400));
  found.push(...cut().map((one) => one + " (beside a panel)"));
  [...document.querySelectorAll("aside button")].find((one) => one.textContent.trim() === "Close")?.click();
  await new Promise((done) => setTimeout(done, 400));
  return found;
})()`;
/**
 * Each row of a list begins where the one before it ends, also when the list becomes narrower and its words take more lines, and back again. A
 * list that has just changed moves its rows a moment later: only what stays wrong is a fault.
 */
const apart = `(async () => {
  // Rows of one height can't do it.
  const grids = [...document.querySelectorAll("[role=treegrid], [role=grid]")].filter((one) => one.offsetParent && one.querySelector("[class*=varied]"));
  const rowsOf = (grid) =>
    [...grid.querySelectorAll("[data-row]")]
      .map((one) => ({ at: Number(one.dataset.row), ...one.getBoundingClientRect().toJSON() }))
      .sort((one, other) => one.at - other.at);
  const found = [];
  const look = async (when) => {
    let before = "";
    let now = [];
    // It is at rest when it is right twice, and the same: one that goes to and fro is right now and then too.
    for (let count = 0; count < 25; count++) {
      await new Promise((done) => setTimeout(done, 80));
      const all = grids.map(rowsOf);
      const places = JSON.stringify(all.map((rows) => rows.map(({ top, height }) => [Math.round(top), Math.round(height)])));
      now = all.flatMap((rows, at) => {
        const row = rows.find((one, index) => rows[index - 1]?.at === one.at - 1 && Math.abs(rows[index - 1].bottom - one.top) > 1.5);
        return row ? [grids[at].ariaLabel + ", row " + row.at] : [];
      });
      if (now.length === 0 && places === before) return;
      before = places;
    }
    found.push(...(now.length > 0 ? now : ["a list that doesn't come to rest"]).map((one) => one + when));
  };
  if (grids.length === 0) return found;
  await look("");
  for (const width of [97, 93, 89, 85, 81, 77, 73, 69, 65, 61, 100]) {
    for (const grid of grids) grid.style.maxWidth = width === 100 ? "" : width + "%";
    await look(", " + width + " percent wide");
  }
  return found;
})()`;
/** In the picture of a paper what warns somebody (`data-whole`) ends within its box. The picture itself may lie further down in a panel. */
const cutOnPaper = `[...document.querySelectorAll("[data-page] [data-whole]")]
  .filter((one) => one.getBoundingClientRect().bottom > one.parentElement.getBoundingClientRect().bottom + 0.5)
  .map((one) => one.textContent)`;
const sideways = `[...document.querySelectorAll("*")]
  .filter((one) => one.scrollWidth > one.clientWidth + 1 && !/grid$/.test(one.role ?? "") && !one.matches("[data-scrolls-sideways]"))
  .filter((one) => one === document.documentElement || ["auto", "scroll"].includes(getComputedStyle(one).overflowX))
  .map((one) => one.tagName + "." + one.className + ": " + one.scrollWidth + " in " + one.clientWidth)`;
const axe = readFileSync(`${root}node_modules/axe-core/axe.min.js`, "utf8");
/** How large a button is can't be measured while a popup lies over a part of it: that one is closed, and then the whole button is there. */
const axeFaults = `axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] }).then(({ violations }) => {
  const popups = [...document.querySelectorAll("[class*=_over_] > *")];
  const isBelow = (one) => {
    const own = one.getBoundingClientRect();
    return popups.some((popup) => {
      const { left, right, top, bottom } = popup.getBoundingClientRect();
      return !popup.contains(one) && own.left < right && own.right > left && own.top < bottom && own.bottom > top;
    });
  };
  return violations.flatMap(({ id, nodes }) =>
    nodes
      .filter(({ target: [found] }) => id !== "target-size" || !isBelow(document.querySelector(found)))
      .map(({ html }) => id + ": " + html.slice(0, 200)),
  );
})`;

/** A patient's popups lie over the upper right of the page. They are looked at once, at the first address. */
const closePopups = `(async () => {
  for (let count = 0; count < 20; count++) {
    const ok = [...document.querySelectorAll("[class*=_over_] button")].find((one) => one.textContent.trim() === "OK");
    ok?.click();
    await new Promise((done) => setTimeout(done, ok || count < 6 ? 100 : 0));
  }
})()`;

/** A panel that still slides in is too wide for the page, and only then. */
const isStill = `document.getAnimations().every((one) => one.playState !== "running" || one.effect?.getTiming().iterations === Infinity)`;

async function check(page, name) {
  await sleep(350);
  await page.until(isStill);
  for (const fault of await page.run(sideways)) faults.push(`${name}: scrolls sideways: ${fault}`);
  for (const fault of await page.run(apart)) faults.push(`${name}: rows lie over each other or apart: ${fault}`);
  await page.run(`typeof axe === "undefined" && (() => { ${axe} })()`);
  for (const fault of await page.run(axeFaults)) faults.push(`${name}: axe: ${fault}`);
  for (const fault of page.errors.splice(0)) faults.push(`${name}: console: ${fault.split("\n", 1)[0]}`);
  const kept = await page.run("JSON.stringify([Object.keys(localStorage), Object.keys(sessionStorage)])");
  if (!/^\[\[("openpms-density")?\],\[\]\]$/.test(kept)) faults.push(`${name}: the browser keeps ${kept}`);
  if (pictures) {
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(`${pictures}/${name.replace(/[^a-z0-9]+/gi, "-")}.png`, Buffer.from(data, "base64"));
  }
}

/**
 * The header of a patient on a phone, for two with long alerts: a warning has the room to be read, or a red button says how many there are.
 * The pages themselves are made for a tablet and more.
 */
async function onPhone(page) {
  await page.size(390, 844);
  for (const number of [904, 905, 912]) {
    await page.send("Page.navigate", { url: `${site}/patients/${number}/account` });
    await page.until(`document.querySelector("[data-alert], section[aria-label=Patient] button[class*=danger]")`);
    await sleep(500);
    const name = `patient ${number} on a phone`;
    for (const words of await page.run(cutAlerts)) faults.push(`${name}: an alert is cut off: ${words}`);
    const narrow = await page.run(`[...document.querySelectorAll("section[aria-label=Patient] [data-alert]")]
      .filter((one) => one.parentElement.getBoundingClientRect().width < 300).map((one) => one.textContent)`);
    for (const words of narrow) faults.push(`${name}: an alert has too little room: ${words}`);
    // A long name ends in dots, but not after a few letters.
    const isCut = await page.run(`(() => {
      const who = document.querySelector("section[aria-label=Patient] strong");
      return who.scrollWidth > who.clientWidth + 1 && who.clientWidth < 140;
    })()`);
    if (isCut) faults.push(`${name}: the name has too little room`);
    if (pictures) {
      const { data } = await page.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(`${pictures}/phone-${number}.png`, Buffer.from(data, "base64"));
    }
  }
}

/**
 * The header of a patient with many alerts on each of their pages, at every width, and with letters twice as large: each alert stands there, and
 * whole. The Chart itself has them beside the teeth.
 */
async function inHeaders(page) {
  const pages = new Set(
    addresses.flatMap((one) => (/^\/patients\/\d+\//.test(one) ? one.replace(/\d+/, "905").replace(/\?.*/, "") : [])),
  );
  const inHeader = `[...document.querySelectorAll("section[aria-label=Patient] [data-alert]")].map((one) => one.textContent).join()`;
  let all = "";
  for (const address of ["/patients/905/account", ...pages]) {
    if (address.endsWith("/chart")) continue;
    await page.size(1280, 900);
    await page.send("Page.navigate", { url: site + address });
    if (!(await page.until(`location.pathname === "${address}" && ${inHeader}`))) continue;
    all ||= await page.run(inHeader);
    for (const width of [1280, 1024, 820, 390])
      for (const letters of ["", "200%"]) {
        await page.size(width, 900);
        await page.run(`document.documentElement.style.fontSize = "${letters}"`);
        await sleep(150);
        const name = `${address}, ${width}${letters && ", letters of 200 %"}`;
        for (const words of await page.run(cutAlerts.replace("if (!document", "if (true || !document")))
          faults.push(`${name}: an alert is cut off: ${words}`);
        if ((await page.run(inHeader)) !== all) faults.push(`${name}: the header hasn't all alerts`);
        if (pictures && address === "/patients/905/ehr") {
          const { data } = await page.send("Page.captureScreenshot", { format: "png" });
          writeFileSync(`${pictures}/header-${width}${letters && "-200"}.png`, Buffer.from(data, "base64"));
        }
      }
  }
}

async function signIn(page) {
  await page.until(`document.querySelector("main h1") || ${press("Fran Dummy").replace("found?.click();", "")}`);
  await page.run(press("Fran Dummy"));
  await page.until(`document.querySelector("main h1") && !document.querySelector("form")`);
}

async function windows(page) {
  await page.send("Page.navigate", { url: `${site}/patients/912/account` });
  await page.until(`document.querySelector("main h1")`);
  const beside = await tab(`${site}/appointments/book`);
  const staying = await tab(`${site}/patients/920/chart`);
  await staying.until(`document.body.textContent.includes("Stays on this patient")`);
  await beside.until(`document.querySelector("main h1")`);
  await page.run(press("Select Patient"));
  await page.until(`document.querySelector("aside input")`);
  await page.send("Input.insertText", { text: "#931" });
  await page.until(
    `document.querySelectorAll("aside [data-row]").length === 1 && document.querySelector("aside").textContent.includes("1 found")`,
  );
  await page.run(press("Select"));
  await page.until(`location.pathname === "/patients/931/account"`);
  await beside.until(`document.querySelector("nav [href^='/patients/931/']")`);
  if (!(await staying.run(`document.querySelector("[aria-label=Patient]").textContent.includes("#920")`)))
    faults.push("A window that stays went along.");
}

try {
  if (pictures) mkdirSync(pictures, { recursive: true });
  for (let count = 0; count < 300; count++) {
    if (
      await fetch(`http://127.0.0.1:${port + 2}/json`).then(
        () => true,
        () => false,
      )
    )
      break;
    await sleep(200);
  }
  const page = await tab("about:blank");
  for (const [at, [width, height, density]] of widths.entries()) {
    const size = `${width} ${density}`;
    await page.size(width, height);
    if (at === 0) {
      await page.send("Page.navigate", { url: site });
      await page.until(press("Fran Dummy").replace("found?.click();", ""));
      await check(page, `sign in, ${size}`);
      await signIn(page);
    }
    await page.run(`localStorage.setItem("openpms-density", "${density}")`);
    for (const address of addresses) {
      await page.send("Page.navigate", { url: siteOf(address) + address });
      if (isOfKit(address)) {
        // Another origin keeps its own size of the rows. Nobody signs in there; the form for it is one of the parts that it shows.
        await page.until(`document.querySelector("main h1")`);
        await page.run(`localStorage.setItem("openpms-density", "${density}"), location.reload()`);
      }
      await page.until(
        `location.pathname + location.search === "${address}" && document.querySelector("main")?.querySelector("h1, h2")`,
      );
      if (address !== addresses[0]) await page.run(closePopups);
      await check(page, `${address}, ${size}`);
      for (const words of await page.run(cutAlerts)) faults.push(`${address}, ${size}: an alert is cut off: ${words}`);
      if (density !== "touch")
        for (const promise of promises[address] ?? [])
          if (!(await page.run(promise))) faults.push(`${address}, ${size}: not as promised: ${promise}`);
    }
    for (const { name, address, steps } of opened) {
      await page.send("Page.navigate", { url: site + address });
      await page.until(`location.pathname + location.search === "${address}" && document.querySelector("main h1")`);
      // Each is tried until it is true.
      for (const step of steps) await page.until(step);
      await check(page, `${name}, ${size}`);
      for (const words of await page.run(cutOnPaper)) faults.push(`${name}, ${size}: cut off on paper: ${words}`);
    }
    if (width === 820 && (!only || isWanted("on a phone"))) {
      await onPhone(page);
      await page.size(width, height);
    }
    if (width === 820 && (!only || isWanted("/patients/905/"))) {
      await inHeaders(page);
      await page.size(width, height);
    }
    if (only) continue;
    await page.send("Page.navigate", { url: `${site}/appointments/book` });
    await page.until(`(() => {
      const one = document.querySelectorAll("[data-appointment]")[6];
      one?.click();
      return one !== undefined;
    })()`);
    await page.until(`document.querySelector("[data-panel] dl")`);
    await check(page, `One appointment, ${size}`);
    await page.send("Page.navigate", { url: `${site}/patients/912/account` });
    await page.until(press("Select Patient"));
    await page.until(`document.querySelector("aside input")`);
    await page.send("Input.insertText", { text: "samp" });
    await page.until(
      `document.querySelector("aside [data-row]") && /found/.test(document.querySelector("aside").textContent)`,
    );
    await check(page, `Select Patient, ${size}`);
  }

  // Three windows: one that goes along, and one that somebody opened at a patient beside the first.
  if (!only) await windows(page);
} finally {
  await end();
}
for (const fault of faults) console.error(`FAULT: ${fault}`);
console.log(
  `${widths.length} sizes, ${addresses.length + opened.length + (only ? 0 : 2)} pages, ${faults.length} faults`,
);
process.exit(faults.length > 0 ? 1 : 0);
