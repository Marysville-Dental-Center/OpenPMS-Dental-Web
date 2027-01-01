// SPDX-License-Identifier: AGPL-3.0-or-later
// The chart as a picture, to be kept: always of one size, whatever the window is, and with nothing of what one does just now: no tooth selected, none
// framed.
import { arrangeTeeth } from "./arrange";
import type { ChartContent } from "./content";
import { fontFamily, fontWeight } from "./font";
import { loadModels } from "./loadModels";
import { drawGround, drawOverlay } from "./overlay";
import { buildScene } from "./scene";
import { shownHeight, shownWidth, viewOf } from "./view";
import { TeethPainter } from "./webgl";

/** Three times as wide as the chart of the Windows program, so that it can be printed over half a page. */
const width = 1230;
export const pictureSize = { width, height: Math.round((width * shownHeight) / shownWidth) } as const;

/** The browser can't draw the teeth here. */
export class NoPicture extends Error {}

function canvasOf(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = pictureSize.width;
  canvas.height = pictureSize.height;
  return canvas;
}

/** As a PNG, which keeps thin lines and letters sharp. */
export async function pictureOf(content: ChartContent): Promise<Blob> {
  const models = await loadModels();
  const teeth = canvasOf();
  const letters = canvasOf();
  const both = canvasOf();
  // Kept until it is copied: otherwise a browser may empty it before.
  const gl = teeth.getContext("webgl2", {
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
  });
  const flat = letters.getContext("2d");
  const paper = both.getContext("2d");
  await document.fonts?.load(`${fontWeight} 16px ${fontFamily}`, "1").catch(() => {});
  if (!gl || !flat || !paper) throw new NoPicture("This browser can't draw the tooth chart.");
  try {
    const view = viewOf(pictureSize.width, pictureSize.height, 2);
    const scene = buildScene(
      { content, teeth: arrangeTeeth(content), view, selected: new Set(), focused: null },
      models,
      null,
    );
    new TeethPainter(gl, models).draw(scene);
    drawOverlay(flat, scene.flat);
    drawGround(paper, scene);
    paper.drawImage(teeth, 0, 0);
    paper.drawImage(letters, 0, 0);
    if (gl.isContextLost()) throw new NoPicture("The computer has taken the graphics card away. Try it again.");
  } finally {
    // A browser has few of these for all pages together.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  for (const steps of [127, 63, 31]) {
    inSteps(paper, steps);
    const picture = await pngOf(both);
    if (picture.size <= mostBytes || steps === 31) return picture;
  }
  throw new NoPicture("There was no picture.");
}

/** What the treatment plan's paper takes is 1 MB; here is some room left. */
const mostBytes = 900_000;

const pngOf = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((done, fail) =>
    canvas.toBlob((picture) => (picture ? done(picture) : fail(new NoPicture("There was no picture."))), "image/png"),
  );

/**
 * Soft shadows have so many shades that a PNG packs them badly. With fewer steps of each color nobody sees a difference, and it becomes much
 * smaller. Black and white stay what they are.
 */
function inSteps(context: CanvasRenderingContext2D, steps: number) {
  const picture = context.getImageData(0, 0, pictureSize.width, pictureSize.height);
  const shades = Uint8ClampedArray.from({ length: 256 }, (_, value) =>
    Math.round((Math.round((value / 255) * steps) / steps) * 255),
  );
  const { data } = picture;
  for (let i = 0; i < data.length; i++) data[i] = shades[data[i] ?? 0] ?? 0;
  context.putImageData(picture, 0, 0);
}
