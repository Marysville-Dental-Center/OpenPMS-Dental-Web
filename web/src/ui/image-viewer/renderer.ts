// SPDX-License-Identifier: AGPL-3.0-or-later
// biome-ignore-all lint/correctness/useHookAtTopLevel: useProgram belongs to WebGL, not to React
// Draws with WebGL 2 in two steps. First the samples, at their full depth, go through the window into an 8-bit picture of the
// same size, in which a table then gives each gray its gamma and turns it around where the image is inverted. Then that picture is laid into the
// view. The Windows app works in this order too, so a picture that is shrunk or
// enlarged mixes the same grays; and zoom and pan don't touch the samples again.
import type { Matrix, Point, Size } from "./geometry";
import type { ViewerImage } from "./image";
import type { WindowSteps } from "./window";

/** The triangle covers everything; only what the viewport holds is drawn. */
const COVER = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

/** sampleToByte of window.ts, line by line. Whole numbers only: they are exact on every graphics card. */
const WINDOW = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D samples;
uniform usampler2D curve;
uniform int divisor, blackBelow, whiteAbove, low, span;
out vec4 color;

int divideHalfToEven(int dividend, int divisor) {
  int twice = 2 * dividend + divisor;
  int rounded = twice / (2 * divisor);
  return twice % (2 * divisor) == 0 && rounded % 2 == 1 ? rounded - 1 : rounded;
}

int sampleToByte(int value) {
  if (value < blackBelow) return 0;
  if (value > whiteAbove) return 255;
  return divideHalfToEven(255 * (value - low), span);
}

void main() {
  int value = (int(texelFetch(samples, ivec2(gl_FragCoord.xy), 0).r) + divisor / 2) / divisor;
  color = vec4(float(texelFetch(curve, ivec2(sampleToByte(value), 0), 0).r) / 255.0, 0.0, 0.0, 1.0);
}`;

/** toView of geometry.ts, for the four corners of the picture. */
const LAY = `#version 300 es
precision highp float;
uniform vec4 turn;
uniform vec2 shift, pictureSize, viewSize;
out vec2 place;
void main() {
  place = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 corner = place * pictureSize;
  vec2 inView = vec2(turn.x * corner.x + turn.z * corner.y, turn.y * corner.x + turn.w * corner.y) + shift;
  gl_Position = vec4(inView.x / viewSize.x * 2.0 - 1.0, 1.0 - inView.y / viewSize.y * 2.0, 0.0, 1.0);
}`;

const SHOW = `#version 300 es
precision highp float;
uniform sampler2D picture;
in vec2 place;
out vec4 color;
void main() {
  color = vec4(texture(picture, place).rrr, 1.0);
}`;

export class DrawingFailed extends Error {}

export type Renderer = {
  /** Throws DrawingFailed, with words for the screen. */
  setImage(image: ViewerImage): void;
  /** `curve`: the gray that is shown for each of the 256 that the window gives. `clip`: only this part of the view, from its top left. */
  draw(steps: WindowSteps, curve: Uint8Array, matrix: Matrix, view: Size, clip: (Point & Size) | null): void;
  /** The 8-bit picture as the graphics card made it, row by row from the top left. Slow; for tests. */
  readPicture(): Uint8Array;
  dispose(): void;
};

/** Null when the browser has no WebGL 2. */
export function createRenderer(canvas: HTMLCanvasElement): Renderer | null {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false });
  if (!context) return null;
  const gl: WebGL2RenderingContext = context;
  const windowProgram = link(gl, COVER, WINDOW);
  const showProgram = link(gl, LAY, SHOW);
  const at = (program: WebGLProgram, names: string[]) =>
    Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  const windowAt = at(windowProgram, ["divisor", "blackBelow", "whiteAbove", "low", "span"]);
  const showAt = at(showProgram, ["turn", "shift", "pictureSize", "viewSize"]);
  const { samples: samplesAt = null, curve: curveAt = null } = at(windowProgram, ["samples", "curve"]);
  const corners = gl.createVertexArray();
  const curveTexture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, curveTexture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, 256, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  const target = gl.createFramebuffer();
  let samples: WebGLTexture | null = null;
  let picture: WebGLTexture | null = null;
  let size: Size = { width: 0, height: 0 };
  let drawnSteps: WindowSteps | null = null;
  let drawnCurve: Uint8Array | null = null;
  let hasSmaller = false;

  function forget() {
    gl.deleteTexture(samples);
    gl.deleteTexture(picture);
    samples = picture = drawnSteps = null;
  }

  function setImage(image: ViewerImage) {
    forget();
    const { width, height, pixels } = image;
    const most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    if (Math.max(width, height) > most) {
      throw new DrawingFailed(
        `It is ${width} by ${height} pixels, and this device's graphics can hold ${most} at most.`,
      );
    }
    while (gl.getError() !== gl.NO_ERROR) {} // what happened before isn't about this image
    size = { width, height };
    samples = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, samples);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const is8Bit = pixels instanceof Uint8Array;
    gl.texStorage2D(gl.TEXTURE_2D, 1, is8Bit ? gl.R8UI : gl.R16UI, width, height);
    const type = is8Bit ? gl.UNSIGNED_BYTE : gl.UNSIGNED_SHORT;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED_INTEGER, type, pixels);
    // Whole numbers can't be mixed by the graphics card, which the default filter would ask for.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.R8, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    if (gl.getError() !== gl.NO_ERROR) {
      forget();
      throw new DrawingFailed("This device's graphics don't have enough memory for it.");
    }
  }

  function applyWindow(steps: WindowSteps, curve: Uint8Array) {
    gl.useProgram(windowProgram);
    gl.uniform1i(samplesAt, 0);
    gl.uniform1i(curveAt, 1);
    if (curve !== drawnCurve) {
      gl.activeTexture(gl.TEXTURE1);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, curve);
      gl.activeTexture(gl.TEXTURE0);
      drawnCurve = curve;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, size.width, size.height);
    gl.bindTexture(gl.TEXTURE_2D, samples);
    for (const [name, place] of Object.entries(windowAt)) gl.uniform1i(place, steps[name as keyof WindowSteps]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawnSteps = steps;
    hasSmaller = false;
  }

  function draw(steps: WindowSteps, curve: Uint8Array, matrix: Matrix, view: Size, clip: (Point & Size) | null) {
    if (gl.isContextLost()) return;
    // A canvas is emptied when its size is set, so this is done only now that it is drawn again at once.
    if (canvas.width !== view.width) canvas.width = view.width;
    if (canvas.height !== view.height) canvas.height = view.height;
    gl.bindVertexArray(corners);
    if (samples && (curve !== drawnCurve || !isSame(steps, drawnSteps))) applyWindow(steps, curve);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, view.width, view.height);
    // The ground of .stage in ImageViewer.module.css, #17181a.
    gl.clearColor(23 / 255, 24 / 255, 26 / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!picture) return;
    gl.useProgram(showProgram);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    if (matrix.scale < 1 && !hasSmaller) {
      gl.generateMipmap(gl.TEXTURE_2D);
      hasSmaller = true;
    }
    // At 100% nothing may be mixed: each pixel is the gray that the window gave it.
    const isPixelOnPixel = matrix.scale === 1 && (matrix.a === 0 || matrix.b === 0);
    const filter = isPixelOnPixel ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, matrix.scale < 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
    gl.uniform4f(showAt.turn ?? null, matrix.a, matrix.b, matrix.c, matrix.d);
    gl.uniform2f(showAt.shift ?? null, matrix.e, matrix.f);
    gl.uniform2f(showAt.pictureSize ?? null, size.width, size.height);
    gl.uniform2f(showAt.viewSize ?? null, view.width, view.height);
    if (clip) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(clip.x, view.height - clip.y - clip.height, clip.width, clip.height);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.SCISSOR_TEST);
  }

  function readPicture(): Uint8Array {
    const rgba = new Uint8Array(4 * size.width * size.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.readPixels(0, 0, size.width, size.height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    return rgba.filter((_, index) => index % 4 === 0);
  }

  function dispose() {
    forget();
    gl.deleteTexture(curveTexture);
    gl.deleteFramebuffer(target);
    gl.deleteVertexArray(corners);
    gl.deleteProgram(windowProgram);
    gl.deleteProgram(showProgram);
  }

  return { setImage, draw, readPicture, dispose };
}

function isSame(steps: WindowSteps, other: WindowSteps | null): boolean {
  return other !== null && (Object.keys(steps) as (keyof WindowSteps)[]).every((key) => steps[key] === other[key]);
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) continue; // only when the context is lost, and then everything is made again
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new DrawingFailed(`The graphics driver refused the drawing program: ${gl.getProgramInfoLog(program) ?? ""}`);
  }
  return program;
}
