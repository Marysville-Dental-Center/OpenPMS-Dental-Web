// SPDX-License-Identifier: AGPL-3.0-or-later
// The drawing on a canvas: on the page, and as a picture for paper and for Images.
import { loadModels } from "../../../ui/tooth-chart/loadModels";
import { drawOverlay } from "../../../ui/tooth-chart/overlay";
import { TeethPainter } from "../../../ui/tooth-chart/webgl";
import { NoPicture } from "../picture";
import { type Drawn, flatOf, graphicalScene, shownMm, viewFor } from "./scene";

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** Keeps the graphics card's part for the next drawing. `end()` gives it back: a browser has few of them. */
export class GraphicalPainter {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private painter: TeethPainter | null = null;

  /** Without `hasTeeth` the browser couldn't draw them; lines, bars and numbers are there all the same. */
  async draw(target: HTMLCanvasElement, drawn: Drawn, width: number, height: number, density: number) {
    const models = await loadModels();
    const view = viewFor(width, height, density);
    const teeth = this.teethOn(width, height);
    let hasTeeth = false;
    if (teeth) {
      this.painter ??= new TeethPainter(teeth.gl, models);
      this.painter.draw(graphicalScene(drawn, view, models));
      hasTeeth = !teeth.gl.isContextLost();
    }
    const letters = canvasOf(width, height);
    const flat = letters.getContext("2d");
    target.width = width;
    target.height = height;
    const paper = target.getContext("2d");
    if (!flat || !paper) throw new NoPicture("This browser can't draw the perio chart.");
    drawOverlay(flat, flatOf(drawn, view));
    paper.fillStyle = "#ffffff";
    paper.fillRect(0, 0, width, height);
    if (teeth && hasTeeth) paper.drawImage(teeth.canvas, 0, 0);
    paper.drawImage(letters, 0, 0);
    return { hasTeeth };
  }

  private teethOn(width: number, height: number) {
    if (this.gl?.isContextLost()) this.end();
    if (!this.canvas || !this.gl) {
      const canvas = canvasOf(width, height);
      // Kept until it is copied: otherwise a browser may empty it before.
      const gl = canvas.getContext("webgl2", {
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
      });
      if (!gl) return null;
      this.canvas = canvas;
      this.gl = gl;
    }
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    return { canvas: this.canvas, gl: this.gl };
  }

  end() {
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas = null;
    this.gl = null;
    this.painter = null;
  }
}

/** FormPerioGraphical.RenderPerioPrintout, in the units of the old picture, 750 to 1000. */
const page = { width: 750, height: 1000, sharp: 2 } as const;

/** `heading`: the practice or clinic, the patient, the birth date, the day of the exam. */
export async function graphicalPicture(drawn: Drawn, heading: readonly string[]): Promise<Blob> {
  const { width, height, sharp } = page;
  const canvas = canvasOf(width * sharp, height * sharp);
  const pen = canvas.getContext("2d");
  if (!pen) throw new NoPicture("This browser can't draw the picture.");
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = "#000000";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  let y = 32;
  ["Periodontal Examination", ...heading.filter(Boolean)].forEach((text, index) => {
    pen.font = `${(index ? 14.5 : 20) * sharp}px Arial, "Liberation Sans", sans-serif`;
    pen.fillText(text, canvas.width / 2, y * sharp, (width - 40) * sharp);
    y += index ? 18 : 24;
  });
  const room = { width, height: height - y };
  const scale = Math.min(room.width / shownMm.width, room.height / shownMm.height);
  const chart = { width: Math.floor(shownMm.width * scale), height: Math.floor(shownMm.height * scale) };
  const painter = new GraphicalPainter();
  try {
    const drawing = canvasOf(1, 1);
    const { hasTeeth } = await painter.draw(drawing, drawn, chart.width * sharp, chart.height * sharp, sharp);
    if (!hasTeeth) throw new NoPicture("This browser can't draw the teeth.");
    pen.drawImage(drawing, ((width - chart.width) / 2) * sharp, y * sharp);
  } finally {
    painter.end();
  }
  const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!picture) throw new NoPicture("This browser can't draw the picture.");
  return picture;
}
