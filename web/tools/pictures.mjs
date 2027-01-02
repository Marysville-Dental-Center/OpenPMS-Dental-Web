// SPDX-License-Identifier: AGPL-3.0-or-later
// Makes the pictures of the documents: key pages as they are, filled by the made-up world of dev/ (invented people, 555-01xx, example.com).
// So a picture is made again whenever its page has changed.
//
//   node tools/pictures.mjs                    all of them, into docs/images
//   node tools/pictures.mjs <folder>           somewhere else, to look at first
//   PICTURES_ONLY=chart,era node tools/pictures.mjs    only those with one of these in their name
//
// Each is taken at twice its size, so that it is sharp. Python 3 with Pillow makes the files small (256 colors); without it they stay large.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { collect } from "../dev/world.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const folder = process.argv[2] ?? join(root, "../docs/images");
const port = Number(process.env.LOOK_PORT ?? 5391);
const sleep = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));

/** Presses what has these words; `within` narrows it down. True once it was there. */
const press = (words, within = "body") => `(() => {
  const found = [...document.querySelectorAll(${JSON.stringify(`${within} button, ${within} a, ${within} [role=menuitem], ${within} [role=tab]`)})]
    .find((one) => one.textContent.trim().startsWith(${JSON.stringify(words)}) && one.offsetParent);
  found?.click();
  return Boolean(found);
})()`;
/** Into the field that `which` finds: as somebody types it, and then on to the next field. */
const type = (which, text) => ({ which, text });
/** True once no message of what was done stands at the foot (app/notice.tsx); one that does is closed by its last button, the X. */
const quiet = `(() => {
  const close = [...document.querySelectorAll("[role=status] button")].at(-1);
  close?.click();
  return !close;
})()`;
const desk = [1280, 800];

/** What a module of the made-up world opens under this name (`opened` in its answers.mjs): the address, and the steps to it. */
const worlds = (await collect()).flatMap((part) => part.opened ?? []);
const opened = (name, ...more) => {
  const { address, steps } = worlds.find((one) => one.name === name);
  return { address, steps: [...steps, ...more] };
};
/** name: of the file. steps: what is done on the page first, each tried until it is true, or what is typed. size: a desk if nothing else is said. */
const all = [
  { name: "page-schedule", address: "/appointments/book" },
  { name: "page-schedule-week", address: "/appointments/book?show=week" },
  {
    name: "page-appointment",
    address: "/appointments/book",
    steps: [
      `(() => {
        const found = [...document.querySelectorAll("[data-appointment]")].find((one) => one.textContent.includes("Kira"));
        found?.click();
        return Boolean(found);
      })()`,
      `document.querySelector("[data-panel] dl")`,
    ],
  },
  {
    name: "page-plan-and-book",
    address: "/patients/912/treatment-plan",
    // The button of the group that has no day yet, not the days of the others.
    steps: [
      `(() => {
        const found = [...document.querySelectorAll("main button, main a")].filter((one) => /^Schedule(?!d)/.test(one.textContent.trim()) && one.offsetParent).at(-1);
        found?.click();
        return Boolean(found);
      })()`,
      `document.querySelector("[data-panel]")`,
    ],
  },
  { name: "page-find-a-time", ...opened("Find a time", quiet) },
  { name: "page-print-schedule", ...opened("The book on paper") },
  { name: "page-schedule-copy", address: "/offline" },
  { name: "page-confirmations", address: "/appointments/confirmations" },
  { name: "page-recall", address: "/appointments/recall" },
  { name: "page-worklist", address: "/appointments/worklist" },
  { name: "page-patient-appointments", address: "/patients/912/appointments" },
  { name: "page-family", address: "/patients/912/family" },
  { name: "page-lab-cases", address: "/lab-cases" },
  { name: "page-setup-views", address: "/setup/appointments/appointment-views" },
  { name: "page-patient", address: "/patients/912/overview" },
  { name: "page-chart", address: "/patients/912/chart" },
  { name: "page-perio", address: "/patients/912/perio" },
  { name: "page-treatment-plan", address: "/patients/912/treatment-plan" },
  { name: "page-account", address: "/patients/912/account?from=2026-11-01" },
  { name: "page-payment", address: "/payments/new?patient=912", steps: [type("[data-amount] input", "85.00")] },
  { name: "page-claim", address: "/claims/3102" },
  { name: "page-era", address: "/insurance/eras?era=700" },
  {
    name: "page-prescriptions",
    address: "/patients/912/prescriptions",
    steps: [press("New Rx", "main"), type("[data-panel] [role=combobox], [data-panel] input", "Made-up pills 250 mg")],
  },
  {
    name: "page-images",
    address: "/patients/912/images?mount=912",
    // What waits above the images is put away, and then the message about it.
    steps: [0, 1].flatMap(() => [press("Put away"), `document.querySelector("[role=status] button")`, quiet]),
  },
  { name: "page-xray", address: "/images/912705" },
  { name: "page-forms", address: "/patients/912/forms" },
  { name: "page-tasks", address: "/tasks?show=main&list=101" },
  { name: "page-crm", address: "/crm" },
  { name: "page-communication", address: "/patients/912/communication" },
  { name: "page-report", address: "/reports/production-and-income?View=Annual&from=2026-01-01&to=2026-12-31" },
  { name: "page-graphs", address: "/reports/graphs" },
  { name: "page-setup", address: "/setup" },
  { name: "page-schedule-tablet", address: "/appointments/book", size: [820, 1180], density: "touch" },
  { name: "page-chart-tablet", address: "/patients/912/chart", size: [820, 1180], density: "touch" },
  { name: "page-overview-phone", address: "/patients/912/overview", size: [390, 844], density: "touch" },
];
const only = process.env.PICTURES_ONLY?.split(",");
const wanted = all.filter(({ name }) => !only || only.some((one) => name.includes(one)));

const chrome =
  process.env.CHROME ??
  ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].find(
    (name) => spawnSync("which", [name]).status === 0,
  );
if (!chrome) throw new Error("No Chrome or Chromium is installed. Say where it is: CHROME=/path/to/chrome");

const pretend = spawn(process.execPath, [`${root}dev/pretend.mjs`, String(port + 1)], { stdio: "inherit" });
process.env.OPENPMS_SERVER = `http://127.0.0.1:${port + 1}`;
const site = await createServer({
  root,
  server: { host: "127.0.0.1", port, strictPort: true, hmr: false },
  logLevel: "error",
});
await site.listen();
const profile = mkdtempSync(`${root}node_modules/pictures-`);
const browser = spawn(
  chrome,
  [
    "--headless=new",
    `--remote-debugging-port=${port + 2}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--hide-scrollbars",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    // The tooth chart needs WebGL2, which a browser without a graphics card draws by itself only when it is told to.
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "about:blank",
  ],
  { stdio: "ignore" },
);

const faults = [];
try {
  mkdirSync(folder, { recursive: true });
  let tab;
  for (let count = 0; count < 150 && !tab; count++) {
    tab = await fetch(`http://127.0.0.1:${port + 2}/json/new?about:blank`, { method: "PUT" }).then(
      (answer) => answer.json(),
      () => sleep(200),
    );
  }
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((done) => {
    socket.onopen = done;
  });
  let last = 0;
  const waiting = new Map();
  let errors = [];
  socket.onmessage = ({ data }) => {
    const said = JSON.parse(data);
    if (said.id) waiting.get(said.id)?.(said.result ?? {});
    else if (said.method === "Runtime.exceptionThrown")
      errors.push(said.params.exceptionDetails.exception?.description ?? "exception");
    // "Leave the page?" after something was typed: yes.
    else if (said.method === "Page.javascriptDialogOpening") send("Page.handleJavaScriptDialog", { accept: true });
    // A place whose answer is missing shows that it is, and that is no picture for a document.
    else if (said.method === "Network.responseReceived" && said.params.response.status >= 400)
      errors.push(`${said.params.response.status} for ${said.params.response.url.replace(/^http:..[^/]+/, "")}`);
  };
  const send = (method, params = {}) =>
    new Promise((done) => {
      last += 1;
      waiting.set(last, done);
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  const run = async (expression) =>
    (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
  const until = async (expression, name) => {
    for (let count = 0; count < 150; count++) {
      if (await run(`Boolean(${expression})`)) return;
      await sleep(100);
    }
    faults.push(`${name}: waited in vain for ${expression.slice(0, 120)}`);
  };
  const go = async (address) => {
    await send("Page.navigate", { url: `http://127.0.0.1:${port}${address}` });
    await until(
      `location.pathname + location.search === ${JSON.stringify(address)} && document.readyState === "complete"`,
      address,
    );
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await go("/");
  await until(press("Fran Dummy"), "signing in");
  await until(`document.querySelector("main h1") && !document.querySelector("form")`, "signing in");

  for (const { name, address, steps = [], size = desk, density = "comfortable" } of wanted) {
    const [width, height] = size;
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: width < 600 });
    await run(`localStorage.setItem("openpms-density", "${density}")`);
    errors = [];
    await go(address);
    await until(`document.querySelector("main")?.querySelector("h1, h2")`, name);
    await sleep(1500);
    // A patient's popups lie over the page until somebody has read them.
    for (let count = 0; count < 6; count++) {
      await run(
        `[...document.querySelectorAll("[class*=_over_] button")].find((one) => one.textContent.trim() === "OK")?.click()`,
      );
      await sleep(100);
    }
    for (const step of steps) {
      if (step.which) {
        await until(
          `document.querySelector(${JSON.stringify(step.which)})?.focus() ?? document.activeElement?.matches(${JSON.stringify(step.which)})`,
          name,
        );
        await send("Input.insertText", { text: step.text });
        await sleep(300);
        for (const kind of ["keyDown", "keyUp"])
          await send("Input.dispatchKeyEvent", { type: kind, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      } else await until(step, name);
      await sleep(300);
    }
    await until(`!document.querySelector("[aria-busy=true]")`, name);
    await sleep(1200);
    await run("document.activeElement?.blur()");
    for (const error of errors) faults.push(`${name}: ${error.split("\n", 1)[0]}`);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(folder, `${name}.png`), Buffer.from(data, "base64"));
    console.log(name);
  }
} finally {
  browser.kill();
  pretend.kill();
  await site.close();
  await sleep(1500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 });
}
const small = `import sys
from PIL import Image
for path in sys.argv[1:]:
    Image.open(path).convert("RGB").quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)`;
const files = wanted.map(({ name }) => join(folder, `${name}.png`));
if (spawnSync("python3", ["-c", small, ...files], { stdio: "inherit" }).status !== 0)
  console.warn("The files stay large: Pillow isn't there.");
for (const fault of faults) console.error(`FAULT: ${fault}`);
process.exit(faults.length > 0 ? 1 : 0);
