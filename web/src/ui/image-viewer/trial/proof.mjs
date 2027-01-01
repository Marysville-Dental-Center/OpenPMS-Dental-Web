// SPDX-License-Identifier: AGPL-3.0-or-later
// Parts of this file come from Open Dental (c) Open Dental Software, Inc. and contributors, GPL-2.0-or-later: see asWindowsApp.
//
// Does the browser draw what the Windows app draws, and how fast? Draws the ten images of tools/xray_samples.py in headless
// Chromium and compares each point. Ends with an error when one is off.
//
//   python3 tools/xray_samples.py <folder>
//   PLAYWRIGHT=<.../playwright-core/index.mjs> node web/src/ui/image-viewer/trial/proof.mjs <folder> [pictures|speed|use ...]
//
// Playwright isn't a part of web/package.json; the library and its browser lie outside the repository.
import { readdir, readFile, rm } from "node:fs/promises";
import zlib from "node:zlib";
import { asWindowsFilters, mathRound } from "./asWindowsApp.mjs";
import { pixelForm, readRaw, serve } from "./serve.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright-core");
const [folder, ...chosen] = process.argv.slice(2);
const wanted = (part) => chosen.length === 0 || chosen.includes(part);
const WINDOWS = [
  [0, 255], [0, 0], [25, 230], [100, 150], [40, 41], [120, 120], [0, 4095], [1600, 2400], [90, 4095], [-5, 300], [200, 100],
]; // biome-ignore format: a table
/** Red of the ground beside a picture, #17181a in renderer.ts. Of a screenshot only red is compared. */
const GROUND = 0x17;
let faults = 0;
const check = (isRight, words) => {
  if (!isRight) faults++;
  console.log(`${isRight ? "ok   " : "FAULT"} ${words}`);
};

/**
 * What the Windows app shows for one sample, written from its source with its own steps and its 32-bit floats, and not with the
 * whole numbers of window.ts. Translated from BitmapDicom.cs (DicomHelper.ApplyWindowing, GetRawPerWindowingStep,
 * GetWindowingOnDisplayScale, ClampWindowing), DicomImageReader.cs (GetGrayBitsShown, ReadGray) and ImageHelper.cs
 * (ApplyColorSettings), all in OpenPmsDentalBusiness/Imaging.
 */
function asWindowsApp(stored, { bitsAllocated, bitsStored, file }, windowingMin, windowingMax) {
  const clampWindowing = (value) => Math.min(255, Math.max(0, value));
  const f = Math.fround;
  if (!file.endsWith(".dcm")) {
    const min = clampWindowing(windowingMin);
    const max = clampWindowing(windowingMax);
    // GDI+ gives a 16-bit PNG at 8 bits. Seen on Windows: this, or one step beside it at the borders between two grays.
    const byte = bitsAllocated === 16 ? Math.round(stored / 257) : stored;
    if (windowingMax === 0 || (max === 255 && min === 0)) return byte;
    if (byte <= min) return 0;
    if (byte >= max) return 255;
    return mathRound(f(f(255 * f(byte - min)) / f(max - min)));
  }
  const bitsShown = bitsAllocated === 8 || bitsStored <= 8 ? 8 : bitsStored <= 12 ? 12 : 16;
  const raw = (stored << (bitsShown - bitsStored)) & 0xffff;
  const rawPerWindowingStep = bitsAllocated !== 16 || bitsShown <= 8 ? 1 : bitsShown === 16 ? 256 : 16;
  const onDisplayScale = (value) => clampWindowing(value > 255 ? Math.trunc(value / 16) : value);
  let min = onDisplayScale(windowingMin);
  let max = onDisplayScale(windowingMax);
  if (max === 0) {
    min = 0;
    max = 255;
  }
  let value = f(raw);
  if (bitsAllocated === 16) value = f(value / rawPerWindowingStep);
  if (value < min) return 0;
  if (value > max) return 255;
  if (bitsAllocated === 8) return value;
  if (max === min) return 255;
  return mathRound(f(f(255 * f(value - min)) / f(max - min)));
}

function tableOf(sample, min, max) {
  return Uint8Array.from({ length: 2 ** sample.bitsStored }, (_, stored) => asWindowsApp(stored, sample, min, max));
}

const NO_FILTERS = { gamma: 1, sharpen: 0, smooth: "Off", isAutoContrast: false, isInverted: false };
/** Caries, Endo and Perio as they come with the app, and one with everything. */
const FILTERS = [
  { gamma: 0.9, sharpen: 40 },
  { gamma: 1.1, sharpen: 30, isAutoContrast: true },
  { gamma: 1.3, sharpen: 20, smooth: "Low" },
  { gamma: 0.5, sharpen: 100, smooth: "High", isAutoContrast: true, isInverted: true },
].map((set) => ({ ...NO_FILTERS, ...set }));

/** One sample with its window and filters as the Windows app shows it. */
function asWindowsFiltered(stored, sample, { min, max, filters }) {
  const { width, height, bitsAllocated, bitsStored, file } = sample;
  const isDicom = file.endsWith(".dcm");
  const bits = bitsAllocated === 8 || bitsStored <= 8 ? 8 : bitsStored <= 12 ? 12 : 16;
  // Its reader has moved the samples to this depth before the filters work on them.
  const moved = isDicom ? stored.map((one) => one << (bits - bitsStored)) : stored;
  const table = tableOf({ ...sample, bitsStored: isDicom ? bits : bitsStored }, min, max);
  return asWindowsFilters(moved, { width, height, bits, isDicom }, filters, (one) => table[one]);
}

/** The largest difference and how many points differ. */
function compare(drawn, expected, length) {
  let largest = drawn.length === length ? 0 : Number.POSITIVE_INFINITY;
  let count = 0;
  for (let i = 0; i < length; i++) {
    const off = Math.abs(drawn[i] - expected(i));
    if (off) count++;
    if (off > largest) largest = off;
  }
  return { largest, count };
}

const received = new Map();
const { samples, server, address, outDir } = await serve(folder, (name, what, bytes) =>
  received.set(`${name}/${what}`, bytes),
);
const open = (args = []) => chromium.launch({ args: ["--force-color-profile=srgb", ...args] });

/**
 * A browser with a real scale of the screen. The one that Playwright can pretend doesn't reach ResizeObserver, and the viewer
 * would be tried with the wrong number of pixels.
 */
const SCREENS = [
  ["office screen", 1, "1280,900"],
  ["screen set to 150%", 1.5, "1280,900"],
  ["size of a tablet, 2 pixels to one", 2, "1180,820"],
];
const openScreen = (ratio, size) => open([`--force-device-scale-factor=${ratio}`, `--window-size=${size}`]);

async function newPage(browser, options = {}, prepare) {
  const page = await (await browser.newContext({ viewport: null, ...options })).newPage();
  page.on("pageerror", (error) => check(false, `the page threw: ${error.message}`));
  page.on("console", (line) => {
    if (line.type() === "error") check(false, `the page complained: ${line.text()}`);
  });
  if (prepare) await page.addInitScript(prepare);
  return page;
}

const sampleNamed = (name) => samples.find((one) => one.name === name);
const openImage = async (page, name, filters) => {
  await page.goto(`${address}#${name}${filters ? `/${encodeURIComponent(JSON.stringify(filters))}` : ""}`);
  await page.reload();
  await page.getByText(/ bit · zoom/).waitFor();
  await settle(page);
};
/** Two frames: React has drawn, and so has the canvas. */
const settle = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)))),
  );

async function provePictures(browser) {
  const page = await newPage(browser);
  await page.goto(address);
  await page.waitForFunction(() => "trial" in window);
  console.log("\nEach image, each window, each point, against the Windows app's formulas");
  let all = 0;
  let largestOfAll = 0;
  for (const sample of samples) {
    received.clear();
    await page.evaluate(
      ([name, windows]) => window.trial.draw(name, windows),
      [
        sample.name,
        [
          ...WINDOWS.map(([min, max]) => ({ min, max, as: `${min}_${max}` })),
          ...FILTERS.map((filters, at) => ({ min: 25, max: 230, filters, as: `filters_${at}` })),
        ],
      ],
    );
    const raw = await readRaw(folder, sample.name);
    const sent = received.get(`${sample.name}/decoded`);
    const decoded =
      sample.bitsAllocated === 8
        ? sent
        : new Uint16Array(sent.buffer.slice(sent.byteOffset, sent.byteOffset + sent.length));
    const reading = compare(decoded, (i) => raw[i], raw.length);
    const isJpeg = sample.file.endsWith(".jpg");
    // A JPEG loses something, so what the browser read from it is taken as given.
    check(
      isJpeg ? reading.largest < 20 : reading.largest === 0,
      `${sample.name}: read from the file, off by ${reading.largest} at most`,
    );
    const stored = isJpeg ? decoded : raw;
    let worst = 0;
    for (const [min, max] of WINDOWS) {
      const table = tableOf(sample, min, max);
      const { largest, count } = compare(
        received.get(`${sample.name}/${min}_${max}`),
        (i) => table[stored[i]],
        stored.length,
      );
      if (count) console.log(`      window ${min} to ${max}: ${count} points differ`);
      worst = Math.max(worst, largest);
      all += stored.length;
    }
    largestOfAll = Math.max(largestOfAll, worst);
    check(worst === 0, `${sample.name}: ${WINDOWS.length} windows, largest difference ${worst}`);
    const off = FILTERS.map((filters, at) => {
      const expected = asWindowsFiltered(stored, sample, { min: 25, max: 230, filters });
      all += stored.length;
      return compare(received.get(`${sample.name}/filters_${at}`), (i) => expected[i], stored.length).largest;
    });
    largestOfAll = Math.max(largestOfAll, ...off);
    check(
      off.every((one) => one === 0),
      `${sample.name}: ${FILTERS.length} sets of filters, largest difference ${Math.max(...off)}`,
    );
  }
  console.log(`${all} points compared, largest difference ${largestOfAll} of 255`);
  await page.close();
}

/** Gray PNG or color PNG of a screenshot, as one byte a point; only kinds that Chromium writes. */
function readScreenshot(bytes) {
  const [width, height, channels] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[25] === 6 ? 4 : 3];
  const packed = [];
  for (let at = 8; at < bytes.length; at += 12 + bytes.readUInt32BE(at)) {
    if (bytes.toString("ascii", at + 4, at + 8) === "IDAT")
      packed.push(bytes.subarray(at + 8, at + 8 + bytes.readUInt32BE(at)));
  }
  const rows = zlib.inflateSync(Buffer.concat(packed));
  const line = width * channels;
  const out = new Uint8Array(line * height);
  for (let y = 0; y < height; y++) {
    const filter = rows[y * (line + 1)];
    for (let x = 0; x < line; x++) {
      const a = x >= channels ? out[y * line + x - channels] : 0;
      const b = y ? out[(y - 1) * line + x] : 0;
      const c = x >= channels && y ? out[(y - 1) * line + x - channels] : 0;
      const p = a + b - c;
      const paeth =
        Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c)
          ? a
          : Math.abs(p - b) <= Math.abs(p - c)
            ? b
            : c;
      out[y * line + x] = rows[y * (line + 1) + 1 + x] + [0, a, b, (a + b) >> 1, paeth][filter];
    }
  }
  return { width, height, at: (x, y) => out[(y * width + x) * channels] };
}

/** The canvas as it is on the screen at 100%, against the image turned, flipped and cropped here by hand. */
async function compareScreen(page, sample, { turn, flipped, crop, min, max, filters }) {
  await page.locator("canvas").blur();
  await page.mouse.move(0, 0);
  await settle(page);
  const whole = readScreenshot(await page.screenshot());
  const box = await page.evaluate(() => {
    const { left, top, width, height } = document.querySelector("canvas").getBoundingClientRect();
    return [left, top, left + width, top + height].map((length) => Math.round(length * devicePixelRatio));
  });
  const shot = { width: box[2] - box[0], height: box[3] - box[1], at: (x, y) => whole.at(box[0] + x, box[1] + y) };
  const raw = await readRaw(folder, sample.name);
  const table = tableOf(sample, min, max);
  const grays = filters && asWindowsFiltered(raw, sample, { min, max, filters });
  const isSideways = turn === 90 || turn === 270;
  const [width, height] = isSideways ? [sample.height, sample.width] : [sample.width, sample.height];
  const left = Math.round(shot.width / 2 - (crop?.x ?? 0) - width / 2);
  const top = Math.round(shot.height / 2 + (crop?.y ?? 0) - height / 2);
  const cut = crop && {
    left: Math.round(left + width / 2 + crop.x - crop.width / 2),
    top: Math.round(top + height / 2 - crop.y - crop.height / 2),
  };
  const isCut = (x, y) =>
    crop && (x < cut.left || y < cut.top || x >= cut.left + crop.width || y >= cut.top + crop.height);
  const back = {
    0: (x, y) => [x, y],
    90: (x, y) => [y, sample.height - 1 - x],
    180: (x, y) => [sample.width - 1 - x, sample.height - 1 - y],
    270: (x, y) => [sample.width - 1 - y, x],
  }[turn];
  let largest = 0;
  for (let y = 0; y < shot.height; y++) {
    for (let x = 0; x < shot.width; x++) {
      let expected = GROUND;
      if (x >= left && y >= top && x < left + width && y < top + height && !isCut(x, y)) {
        const [column, row] = back(x - left, y - top);
        const at = row * sample.width + (flipped ? sample.width - 1 - column : column);
        expected = grays ? grays[at] : table[raw[at]];
      }
      largest = Math.max(largest, Math.abs(shot.at(x, y) - expected));
    }
  }
  return { largest, points: `${shot.width} x ${shot.height}` };
}

/** From one place of the image to another, both as parts of its width and height on the screen. */
async function dragOver(page, from, to) {
  const box = await page.locator("canvas").boundingBox();
  const at = ([x, y]) => [box.x + x * box.width, box.y + y * box.height];
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps: 4 });
  await page.mouse.up();
}

async function proveUse(browser) {
  console.log("\nThe component: on the screen, by keyboard, mouse and fingers");
  const axe = await readFile(new URL("../../../../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
  const sample = sampleNamed("intraoral-16");
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  for (const [words, ratio, size] of SCREENS) {
    const other = await openScreen(ratio, size);
    const page = await newPage(other);
    await openImage(page, sample.name);
    let orientation = { turn: 0, flipped: false };
    for (const press of [[], ["+90, Rotate Right"], ["Flip"], ["180, Rotate 180"], ["Crop"]]) {
      for (const name of press) await button(page, name).click();
      if (press[0] === "Crop") await dragOver(page, [0.45, 0.3], [0.62, 0.81]);
      const saved = await page.evaluate(() => JSON.parse(document.body.dataset.saved ?? "null"));
      if (saved) orientation = saved;
      await button(page, "100%").click();
      const { largest, points } = await compareScreen(page, sample, { ...orientation, min: 0, max: 255 });
      check(
        largest === 0,
        `${words}: ${points} points at 100%, turned ${orientation.turn}${orientation.flipped ? ", flipped" : ""}${orientation.crop ? `, cropped to ${orientation.crop.width} x ${orientation.crop.height}` : ""}: off by ${largest}`,
      );
    }
    await page.evaluate(axe);
    const found = await page.evaluate(() =>
      window.axe.run().then(({ violations }) => violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`)),
    );
    check(found.length === 0, `${words}: axe finds ${found.length ? found.join("; ") : "nothing"}`);
    await other.close();
  }

  const page = await newPage(browser);
  await openImage(page, sample.name);
  const facts = () => page.getByText(/ bit · zoom/).textContent();
  const said = () => page.getByRole("status").last().textContent();
  const whole = await facts();
  await page.getByRole("application").focus();
  await page.keyboard.press("+");
  check((await facts()) !== whole, `"+" zooms: ${await said()}`);
  await page.keyboard.press("Home");
  check((await facts()) === whole, `"Home" shows the whole image: ${await said()}`);
  await button(page, "Measure").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  for (let i = 0; i < 10; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Enter");
  check((await said()) === "Length 5.0 mm", `100 pixels of 0.05 mm, measured with the keys: ${await said()}`);
  await page.keyboard.press("Escape");
  await page.getByRole("slider", { name: "Brightness" }).focus();
  for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
  check(
    (await page.getByRole("slider", { name: "Brightness" }).inputValue()) === "20",
    "20 steps on the slider are 20 of brightness",
  );

  // With filters, which a worker calculates under the same security policy.
  const [, filters] = FILTERS;
  await openImage(page, sample.name, filters);
  await page.getByText(/auto contrast(?!.*on their way)/).waitFor();
  check(page.workers().length === 1, "filters are calculated beside the page");
  await button(page, "100%").click();
  const { largest, points } = await compareScreen(page, sample, { turn: 0, flipped: false, min: 0, max: 255, filters });
  check(largest === 0, `${points} points at 100% with filters: off by ${largest}`);

  // The graphics card taken away and given back.
  const before = await page.locator("canvas").screenshot();
  await page.evaluate(() => {
    window.taken = document.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context");
    window.taken.loseContext();
  });
  await page.getByRole("alert").waitFor();
  check(true, `lost: ${await page.getByRole("alert").textContent()}`);
  await page.evaluate(() => window.taken.restoreContext());
  await page.getByRole("alert").waitFor({ state: "detached" });
  await settle(page);
  check(before.equals(await page.locator("canvas").screenshot()), "given back: the same picture as before");
  await page.close();

  // Two fingers, of which one moves away from the other.
  const touched = await newPage(browser, { hasTouch: true });
  await openImage(touched, sample.name);
  const fingers = await touched.context().newCDPSession(touched);
  const touch = (type, ...points) =>
    fingers.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const zoomNow = async () => Number(/zoom (\d+)%/.exec(await touched.getByText(/ bit · zoom/).textContent())[1]);
  const zoomBefore = await zoomNow();
  await touch("touchStart", [400, 300]);
  await touch("touchStart", [400, 300], [500, 300]);
  for (let x = 510; x <= 600; x += 10) await touch("touchMove", [400, 300], [x, 300]);
  await touch("touchEnd");
  await settle(touched);
  check(
    Math.abs((await zoomNow()) / zoomBefore - 2) < 0.06,
    `two fingers twice as far apart: ${zoomBefore}% becomes ${await zoomNow()}%`,
  );
  await touched.close();

  const without = await newPage(browser, {}, () => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await openImage(without, sample.name);
  check(
    (await without.getByRole("alert").textContent()).includes("WebGL 2"),
    `no WebGL 2: ${await without.getByRole("alert").textContent()}`,
  );
  await without.close();
}

/** Memory in MB of the browser's process for graphics. Without a graphics card its "graphics memory" lies there. */
async function graphicsMemory(browserPid) {
  const status = (pid) => readFile(`/proc/${pid}/status`, "utf8").catch(() => "");
  const parentOf = async (pid) => Number(/^PPid:\s+(\d+)/m.exec(await status(pid))?.[1] ?? 0);
  for (const pid of (await readdir("/proc")).filter((name) => /^\d+$/.test(name))) {
    const command = await readFile(`/proc/${pid}/cmdline`, "utf8").catch(() => "");
    if (!command.includes("--type=gpu-process")) continue;
    // Another browser may run on this computer: only the one that was started here counts.
    let parent = await parentOf(pid);
    while (parent > 1 && parent !== browserPid) parent = await parentOf(parent);
    if (parent === browserPid) return Number(/VmRSS:\s+(\d+)/.exec(await status(pid))?.[1]) / 1024;
  }
  throw new Error("The browser has no process for graphics");
}

async function proveSpeed(browser) {
  const page = await newPage(browser);
  await page.goto(address);
  await page.waitForFunction(() => "trial" in window);
  const drawnBy = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  });
  console.log(`\nTimes in ms, the middle of 5 runs, drawn by ${drawnBy}`);
  console.log(
    "image | fetch and decompress | read the form | to the graphics, drawn | all | one change of the window (slowest of 60) | the same in plain JavaScript | noise, sharpness and local contrast",
  );
  for (const { name } of samples) {
    await page.evaluate((one) => window.trial.time(one), name); // warms up
    const runs = [];
    for (let i = 0; i < 5; i++) runs.push(await page.evaluate((one) => window.trial.time(one), name));
    const middle = (key) =>
      runs
        .map((run) => run[key])
        .sort((a, b) => a - b)[2]
        .toFixed(0);
    console.log(
      `${name} | ${middle("fetch")} | ${middle("read")} | ${middle("draw")} | ${middle("total")} | ${middle("changeMiddle")} (${middle("changeSlowest")}) | ${middle("withoutGraphics")} | ${middle("filters")}`,
    );
    check(middle("total") < 1000, `${name}: drawn within a second`);
  }
  await page.close();

  console.log("\nFrames while the brightness slider is dragged for 3 seconds");
  for (const [words, ratio, size] of SCREENS) {
    const other = await openScreen(ratio, size);
    for (const name of ["intraoral-16", "panoramic-16"]) {
      const view = await newPage(other);
      await openImage(view, name);
      const box = await view.getByRole("slider", { name: "Brightness" }).boundingBox();
      await view.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await view.mouse.down();
      await view.evaluate(() => {
        window.frames_ = [];
        const note = (time) => {
          window.frames_.push(time);
          requestAnimationFrame(note);
        };
        requestAnimationFrame(note);
      });
      const end = Date.now() + 3000;
      for (let step = 0; Date.now() < end; step++)
        await view.mouse.move(box.x + box.width * (0.5 + 0.4 * Math.sin(step / 15)), box.y + 5);
      const times = await view.evaluate(() => window.frames_);
      await view.mouse.up();
      const gaps = times
        .slice(1)
        .map((time, i) => time - times[i])
        .sort((a, b) => a - b);
      console.log(
        `${words}, ${name}: ${((1000 * gaps.length) / (times.at(-1) - times[0])).toFixed(0)} frames a second, 95 of 100 within ${gaps[Math.floor(gaps.length * 0.95)].toFixed(0)} ms, longest ${gaps.at(-1).toFixed(0)} ms`,
      );
      await view.close();
    }
    await other.close();
  }
}

async function proveMemory() {
  console.log("\nMemory of the browser's graphics process, MB (drawn in software, so textures are in it)");
  for (const name of ["intraoral-16", "panoramic-16"]) {
    // A server of its own gives the process's number.
    const started = await chromium.launchServer({ args: [] });
    const browser = await chromium.connect(started.wsEndpoint());
    const page = await newPage(browser);
    await page.goto(`${address}samples/samples.json`);
    await page.evaluate(() => document.createElement("canvas").getContext("webgl2").clear(16384));
    await new Promise((done) => setTimeout(done, 500));
    const before = await graphicsMemory(started.process().pid);
    await openImage(page, name);
    const after = await graphicsMemory(started.process().pid);
    const { width, height, bitsAllocated } = sampleNamed(name);
    const textures = (width * height * (bitsAllocated / 8 + 4 / 3)) / 2 ** 20;
    console.log(
      `${name}: ${before.toFixed(0)} before, ${after.toFixed(0)} with the image; its textures count ${textures.toFixed(1)}`,
    );
    await browser.close();
    await started.close();
  }
}

/** Made-up noise, as a real sensor has some: pictures without it compress far too well. The same each time. */
function withNoise(raw, bitsStored) {
  let seed = 20261231;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const most = 2 ** bitsStored - 1;
  const spread = 2 ** bitsStored / 256; // one gray of 256, about what a dental sensor shows
  return raw.map((value) =>
    Math.max(0, Math.min(most, Math.round(value + spread * (random() + random() + random() + random() - 2)))),
  );
}

async function measureSizes() {
  console.log("\nSizes in KB, of the image as it is / with made-up noise; and ms to compress the one with noise");
  const ways = [
    ["gzip 1", (body) => zlib.gzipSync(body, { level: 1 })],
    ["gzip 6", (body) => zlib.gzipSync(body, { level: 6 })],
    ["brotli 4", (body) => zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })],
    ["zstd 3", (body) => zlib.zstdCompressSync(body)],
  ];
  for (const sample of samples) {
    const raw = await readRaw(folder, sample.name);
    const noisy = withNoise(raw, sample.bitsStored);
    const cells = [];
    for (const packing of [0, 1]) {
      const [plain, real] = [pixelForm(sample, raw, packing), pixelForm(sample, noisy, packing)];
      if (packing === 0) cells.push(`${(plain.length / 1024).toFixed(0)} not compressed`);
      for (const [words, compress] of ways) {
        const begin = performance.now();
        const size = compress(real).length;
        const time = performance.now() - begin;
        cells.push(
          `${packing ? "packed, " : ""}${words}: ${(compress(plain).length / 1024).toFixed(0)}/${(size / 1024).toFixed(0)} (${time.toFixed(0)} ms)`,
        );
      }
    }
    console.log(`${sample.name} | ${cells.join(" | ")}`);
  }
}

const browser = await open();
try {
  if (wanted("pictures")) await provePictures(browser);
  if (wanted("use")) await proveUse(browser);
  if (wanted("speed")) await proveSpeed(browser);
} finally {
  await browser.close();
}
if (wanted("memory")) await proveMemory();
if (wanted("sizes")) await measureSizes();
server.close();
await rm(outDir, { recursive: true });
console.log(faults ? `\n${faults} faults` : "\nNo faults");
process.exitCode = faults ? 1 : 0;
