// SPDX-License-Identifier: AGPL-3.0-or-later

import { type Hit, hitAt } from "./hit";
import { loadModels } from "./loadModels";
import type { Models } from "./models";
import { drawOverlay } from "./overlay";
import { buildScene, type Scene, type SceneInput } from "./scene";
import type { ToothId } from "./teeth";
import { type Point, toDrawing, toMm, type View, viewOf } from "./view";
import { TeethPainter } from "./webgl";

/** `noWebGl`: the browser can't draw the teeth. `lost`: the graphics card was taken away for now. `noModels`: they didn't load. */
export type DrawingStatus = "loading" | "drawn" | "noWebGl" | "lost" | "noModels";

/** What a change cost: the time it took this page (the graphics card goes on alone after that), and which teeth were built anew. */
export type DrawReport = {
  readonly milliseconds: number;
  readonly rebuilt: readonly ToothId[];
  /** False when only lines, numbers and letters were drawn again. */
  readonly hasDrawnTeeth: boolean;
};

export type DrawingEvents = {
  readonly onStatus: (status: DrawingStatus) => void;
  readonly onDrawn: (report: DrawReport) => void;
};

/** Two canvases in `host`, one for the teeth and one over it for lines and letters, and all that keeps them up to date. */
export class ChartDrawing {
  private readonly teethCanvas: HTMLCanvasElement;
  private readonly flatCanvas: HTMLCanvasElement;
  private readonly stopWatching: () => void;
  private gl: WebGL2RenderingContext | null = null;
  private flat: CanvasRenderingContext2D | null = null;
  private painter: TeethPainter | null = null;
  private models: Models | null = null;
  private view: View | null = null;
  private shown: Omit<SceneInput, "view"> | null = null;
  private scene: Scene | null = null;
  /** False after the graphics card has forgotten everything: then the teeth are drawn even if none has changed. */
  private isPictureGood = false;
  private hasEnded = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly events: DrawingEvents,
  ) {
    this.teethCanvas = addCanvas(host);
    this.flatCanvas = addCanvas(host);
    this.stopWatching = watchSize(host, (width, height) => {
      this.view = width > 0 && height > 0 ? viewOf(width, height) : null;
      this.draw();
    });
    // Smooth edges come from drawing finer (TeethPainter), and the depth is kept there too.
    const options: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, stencil: false };
    this.gl = this.teethCanvas.getContext("webgl2", options);
    this.flat = this.flatCanvas.getContext("2d");
    if (!this.gl || !this.flat) {
      events.onStatus("noWebGl");
      return;
    }
    this.teethCanvas.addEventListener("webglcontextlost", this.onLost);
    this.teethCanvas.addEventListener("webglcontextrestored", this.onRestored);
    events.onStatus("loading");
    loadModels().then(
      (models) => {
        if (this.hasEnded) return;
        this.models = models;
        this.begin();
      },
      () => {
        if (!this.hasEnded) events.onStatus("noModels");
      },
    );
  }

  /** Draws this from now on. Only what has changed is done again. */
  show(shown: Omit<SceneInput, "view">) {
    this.shown = shown;
    this.draw();
  }

  /** Where on the chart a place in the window is: in pixels of the picture, and in mm for the columns of the teeth. */
  pointAt(clientX: number, clientY: number): { readonly pixel: Point; readonly mm: Point } | null {
    const box = this.host.getBoundingClientRect();
    if (!this.view || box.width === 0 || box.height === 0) return null;
    const pixel = {
      x: ((clientX - box.left) / box.width) * this.view.width,
      y: ((clientY - box.top) / box.height) * this.view.height,
    };
    return { pixel, mm: toMm(this.view, pixel) };
  }

  hitAt(pixel: Point): Hit | null {
    return this.scene && this.models ? hitAt(this.scene, this.models, pixel) : null;
  }

  /** The same place in the space that drawings are stored in. */
  drawingPointAt(clientX: number, clientY: number): Point | null {
    const point = this.pointAt(clientX, clientY);
    return point && this.view && toDrawing(this.view, point.pixel);
  }

  /** The free text there, the last one drawn first, and where its top left is seen. `place`: among `content.labels`. */
  labelAt(pixel: Point): { readonly place: number; readonly at: Point } | null {
    if (!this.scene || !this.view) return null;
    for (const item of this.scene.flat.toReversed()) {
      if (item.kind !== "text" || !item.what.startsWith("label ")) continue;
      const isIn =
        pixel.x >= item.x &&
        pixel.x <= item.x + item.width &&
        pixel.y >= item.y &&
        pixel.y <= item.y + item.font.height;
      if (isIn) return { place: Number(item.what.slice("label ".length)), at: toDrawing(this.view, item) };
    }
    return null;
  }

  end() {
    this.hasEnded = true;
    this.stopWatching();
    this.teethCanvas.removeEventListener("webglcontextlost", this.onLost);
    this.teethCanvas.removeEventListener("webglcontextrestored", this.onRestored);
    // A browser has few of these for all pages together, and would wait until it clears away by itself.
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.teethCanvas.remove();
    this.flatCanvas.remove();
  }

  private begin() {
    if (!this.gl || !this.models || this.gl.isContextLost()) return;
    try {
      this.painter = new TeethPainter(this.gl, this.models);
    } catch (reason) {
      console.error(reason);
      this.events.onStatus("noWebGl");
      return;
    }
    this.isPictureGood = false;
    this.events.onStatus("drawn");
    this.draw();
  }

  /** Without preventDefault the browser wouldn't give the context back. */
  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.painter = null;
    this.events.onStatus("lost");
  };

  private readonly onRestored = () => this.begin();

  private draw() {
    if (!this.painter || !this.flat || !this.models || !this.view || !this.shown) return;
    const start = performance.now();
    const scene = buildScene({ ...this.shown, view: this.view }, this.models, this.scene);
    const hasDrawnTeeth = scene.hasNewSolid || !this.isPictureGood;
    for (const canvas of [this.teethCanvas, this.flatCanvas]) {
      // Setting the size empties the canvas, even if it is the same.
      if (canvas.width !== this.view.width) canvas.width = this.view.width;
      if (canvas.height !== this.view.height) canvas.height = this.view.height;
    }
    if (hasDrawnTeeth) this.painter.draw(scene);
    drawOverlay(this.flat, scene.flat);
    this.scene = scene;
    this.isPictureGood = true;
    this.events.onDrawn({ milliseconds: performance.now() - start, rebuilt: scene.rebuilt, hasDrawnTeeth });
  }
}

function addCanvas(host: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  // What it shows is said by the list of teeth beside it.
  canvas.setAttribute("aria-hidden", "true");
  host.append(canvas);
  return canvas;
}

/**
 * Tells the size of the element in pixels of the screen, now and whenever it changes: the element, the zoom, or the screen it is on. Gives
 * back how to stop.
 */
function watchSize(element: HTMLElement, onSize: (width: number, height: number) => void): () => void {
  let width = -1;
  let height = -1;
  const tell = (newWidth: number, newHeight: number) => {
    if (newWidth === width && newHeight === height) return;
    width = newWidth;
    height = newHeight;
    onSize(width, height);
  };
  const reckon = () => {
    const ratio = window.devicePixelRatio || 1;
    tell(Math.round(element.clientWidth * ratio), Math.round(element.clientHeight * ratio));
  };
  reckon();

  const observer = new ResizeObserver((entries) => {
    const box = entries.at(-1)?.devicePixelContentBoxSize?.[0];
    if (box) tell(box.inlineSize, box.blockSize);
    else reckon();
  });
  try {
    observer.observe(element, { box: "device-pixel-content-box" });
  } catch {
    // Safari can't tell the exact pixels. There the size is reckoned, also when only the zoom or the screen changes.
    observer.observe(element);
  }
  window.addEventListener("resize", reckon);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", reckon);
  };
}
