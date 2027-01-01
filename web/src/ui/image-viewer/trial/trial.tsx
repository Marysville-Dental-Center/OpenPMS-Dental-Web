// SPDX-License-Identifier: AGPL-3.0-or-later
// A page with one image, to try the viewer and to measure it (docs/image-viewer.md, "Trying and measuring"). Not part of the app.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Turning } from "../Controls";
import { curveOf, type Filters, filtered, isAmongNeighbors, NO_FILTERS } from "../filters";
import { type Crop, placement, WHOLE } from "../geometry";
import { ImageViewer, type ViewSettings } from "../ImageViewer";
import type { ViewerImage } from "../image";
import { readPixelForm } from "../pixelForm";
import { createRenderer } from "../renderer";
import { type GrayWindow, sampleToByte, windowOfLevels, windowSteps } from "../window";
import { readFile } from "./readFiles";
import "./trial.css";

type Sample = { name: string; file: string };
const samples: Sample[] = await (await fetch("/samples/samples.json")).json();
const bytesOf = async (path: string) => new Uint8Array(await (await fetch(path)).arrayBuffer());
const load = async ({ file }: Sample) => readFile(file, await bytesOf(`/samples/${file}`));

/** #name of the image/its filters as JSON */
const [wantedName, wantedFilters] = location.hash.slice(1).split("/").map(decodeURIComponent);

function Trial() {
  const [sample, setSample] = useState(samples.find(({ name }) => name === wantedName) ?? samples[0]);
  const [image, setImage] = useState<ViewerImage | null>(null);
  const [settings, setSettings] = useState<ViewSettings>({
    window: { min: 0, max: 255 },
    turn: 0,
    flipped: false,
    ...(wantedFilters && { filters: JSON.parse(wantedFilters) }),
  });
  const [levels, setLevels] = useState({ brightness: 0, contrast: 0 });
  useEffect(() => {
    setImage(null);
    if (sample) load(sample).then(setImage);
  }, [sample]);
  const save = (next: ViewSettings) => {
    setSettings(next);
    document.body.dataset.saved = JSON.stringify(next);
  };
  return (
    <main>
      <h1 hidden>Image viewer, trial</h1>
      <label>
        Image
        <select
          value={sample?.name}
          onChange={(event) => setSample(samples.find(({ name }) => name === event.target.value))}
        >
          {samples.map(({ name }) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      {(["brightness", "contrast"] as const).map((name) => (
        <label key={name}>
          {name === "brightness" ? "Brightness" : "Contrast"}
          <input
            type="range"
            min={name === "brightness" ? -100 : 0}
            max={100}
            value={levels[name]}
            onChange={(event) => {
              const next = { ...levels, [name]: event.target.valueAsNumber };
              setLevels(next);
              setSettings({ ...settings, window: windowOfLevels(next) });
            }}
          />
        </label>
      ))}
      {image && (
        <ImageViewer
          key={sample?.name}
          image={image}
          label={`Made-up image ${sample?.name}`}
          settings={settings}
          onWindow={(window) => setSettings({ ...settings, window })}
          turning={{
            onTurn: (how) => save({ ...settings, ...turned(settings, how) }),
            onCrop: async (one, other) => {
              const [width, height] = [Math.abs(other.x - one.x), Math.abs(other.y - one.y)].map(Math.round);
              const [x, y] = [(one.x + other.x) / 2, -(one.y + other.y) / 2].map(Math.round);
              save({ ...settings, crop: { x, y, width, height } as Crop });
              return true;
            },
          }}
        />
      )}
    </main>
  );
}

/** What the app does (modules/imaging/changes/lie.ts), in short. */
function turned({ turn, flipped }: ViewSettings, how: Parameters<Turning["onTurn"]>[0]) {
  if (how === "Flip") return { turn: (360 - turn) % 360, flipped: !flipped };
  return { turn: (turn + { RotateLeft: 270, RotateRight: 90, Rotate180: 180 }[how]) % 360, flipped };
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Trial />
    </StrictMode>,
  );
}

const named = (name: string) => samples.find((sample) => sample.name === name) as Sample;
const VIEW = { width: 1600, height: 1000 };
const FULL: GrayWindow = { min: 0, max: 255 };
const PLAIN = curveOf(NO_FILTERS);

function newRenderer() {
  const canvas = document.createElement("canvas");
  const renderer = createRenderer(canvas);
  const gl = canvas.getContext("webgl2");
  if (!renderer || !gl) throw new Error("No WebGL 2");
  /** Waits until everything asked for is drawn: only reading back makes the browser wait. */
  const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return { renderer, gl, wait };
}

/** Called by proof.mjs. */
const trial = {
  /** Sends the 8-bit picture that the graphics side made for each window and set of filters back to the script, which compares. */
  async draw(name: string, looks: (GrayWindow & { filters?: Filters; as: string })[]) {
    const image = await load(named(name));
    const { renderer } = newRenderer();
    await fetch(`/drawn/${name}/decoded`, { method: "POST", body: new Uint8Array(image.pixels.buffer as ArrayBuffer) });
    for (const { filters = NO_FILTERS, as, ...window } of looks) {
      const now = isAmongNeighbors(filters) ? filtered(image, window, filters) : { image, isWindowed: false };
      renderer.setImage(now.image);
      const steps = windowSteps(now.image, now.isWindowed ? FULL : window);
      renderer.draw(steps, curveOf(filters), placement(VIEW, image, { turn: 0, flipped: false }, WHOLE), VIEW, null);
      await fetch(`/drawn/${name}/${as}`, {
        method: "POST",
        body: renderer.readPicture() as Uint8Array<ArrayBuffer>,
      });
    }
    renderer.dispose();
  },

  /** Milliseconds for each part of the way from the web server's bytes to the drawn picture, and for changes of the window. */
  async time(name: string) {
    const { renderer, gl, wait } = newRenderer();
    const marks = [performance.now()];
    const mark = () => marks.push(performance.now());
    const body = await (await fetch(`/form/${name}`, { cache: "no-store" })).arrayBuffer();
    mark();
    const image = readPixelForm(body);
    mark();
    renderer.setImage(image);
    const matrix = placement(VIEW, image, { turn: 0, flipped: false }, WHOLE);
    renderer.draw(windowSteps(image, FULL), PLAIN, matrix, VIEW, null);
    wait();
    mark();
    const changes: number[] = [];
    for (let step = 1; step <= 60; step++) {
      const before = performance.now();
      renderer.draw(windowSteps(image, { min: step, max: 255 - step }), PLAIN, matrix, VIEW, null);
      wait();
      changes.push(performance.now() - before);
    }
    // The same without a graphics card, by the same function, to know whether that could be a way out.
    const before = performance.now();
    const steps = windowSteps(image, { min: 20, max: 200 });
    const table = Uint8Array.from({ length: 2 ** image.bitsStored }, (_, sample) => sampleToByte(sample, steps));
    const plain = new Uint32Array(image.pixels.length);
    image.pixels.forEach((sample, index) => {
      plain[index] = 0xff000000 | ((table[sample] as number) * 0x010101);
    });
    const withoutGraphics = performance.now() - before;
    const beforeFilters = performance.now();
    filtered(image, FULL, { ...NO_FILTERS, smooth: "High", sharpen: 40, isAutoContrast: true });
    const filters = performance.now() - beforeFilters;
    renderer.dispose();
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    const [begin = 0, got = 0, read = 0, drawn = 0] = marks;
    changes.sort((a, b) => a - b);
    return {
      fetch: got - begin,
      read: read - got,
      draw: drawn - read,
      total: drawn - begin,
      changeMiddle: changes[30] ?? 0,
      changeSlowest: changes[59] ?? 0,
      withoutGraphics,
      filters,
    };
  },
};
Object.assign(window, { trial });
