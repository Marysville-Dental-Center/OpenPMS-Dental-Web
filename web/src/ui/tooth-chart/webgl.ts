// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: the order in which SparksToothChart/Wpf3D/ToothChartRenderer.cs draws, and its camera (see NOTICE).

import { canalBand, canalNumbers } from "./canal";
import { brightness, finenessOf, materials, toLight } from "./light";
import { forGraphicsCard, isMirroring } from "./matrix";
import { type Group, type Models, measuresAt, vertexSize } from "./models";
import { type Batch, changedRegion, meets, regionOf, together } from "./region";
import type { CanalItem, Scene, SolidItem } from "./scene";
import { canalFragment, canalVertex, reduceFragment, reduceVertex, toothFragment, toothVertex } from "./shaders";
import { middleOf } from "./view";

/** With fewer pixels for each mm than this the small triangles are smaller than one, and the coarse ones do as well. */
const coarseBelow = 8;

/** Draws the teeth of a scene. All models go to the graphics card once, here; a scene is a list of which to draw where made of what. */
export class TeethPainter {
  private readonly teeth: Program;
  private readonly canals: Program;
  private readonly reduce: Program;
  private readonly mesh: WebGLVertexArrayObject;
  private readonly nothing: WebGLVertexArrayObject;
  private readonly canalMesh: Changing;
  private readonly groups = new Map<string, Group>();
  private readonly isSlow: boolean;
  private shown: Scene | null = null;
  private fine: FinePicture | null = null;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly models: Models,
  ) {
    this.teeth = new Program(gl, toothVertex, toothFragment);
    this.canals = new Program(gl, canalVertex, canalFragment);
    this.reduce = new Program(gl, reduceVertex, reduceFragment);
    this.isSlow = isWithoutGraphicsCard(gl);
    this.nothing = gl.createVertexArray();
    this.mesh = gl.createVertexArray();
    gl.bindVertexArray(this.mesh);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, models.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, models.corners, gl.STATIC_DRAW);
    for (const place of [0, 1, 2, 3]) gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(0, 3, gl.SHORT, true, vertexSize, 0);
    gl.vertexAttribPointer(1, 2, gl.SHORT, true, vertexSize, 6);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, vertexSize, measuresAt);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, vertexSize, measuresAt + 4);
    gl.bindVertexArray(null);
    this.canalMesh = new Changing(gl, [3, 3], canalNumbers);
    for (const shape of models.shapes.values()) {
      for (const group of shape.groups) this.groups.set(`${shape.name} ${group.name}`, group);
    }
  }

  /** `isQuick`: a little rougher, while a hand turns the chart. Into the canvas, which already has the size of the scene's view. Where no tooth is, it stays empty. */
  draw(scene: Scene, isQuick = false) {
    const { gl } = this;
    const { width, height, scale } = scene.view;
    const fine = this.finePicture(width, height, isQuick);
    // The eye looks half a pixel beside the middle, so that lines and letters of the flat layers meet the teeth.
    const middle = middleOf(scene.view);
    const window = [
      (2 * scale) / width,
      (2 * scale) / height,
      (2 * middle.x + 1) / width - 1,
      1 - (2 * middle.y + 1) / height,
    ] as const;
    const ground = smooth(0.08, 0.45, brightness(scene.background));
    const region = this.shown && changedRegion(this.shown, scene, this.models);
    this.shown = scene;
    const isSeen = (item: SolidItem) => !region || meets(region, regionOf(item, this.models));

    // The small triangles are a quarter of a mm wide.
    const isCoarse = this.isSlow || isQuick || scale * fine.factor < coarseBelow;

    gl.bindFramebuffer(gl.FRAMEBUFFER, fine.frame);
    gl.viewport(0, 0, width * fine.factor, height * fine.factor);
    if (region) {
      // Only the place of the teeth that have changed is drawn anew, with what reaches into it.
      const [left, bottom] = [middle.x + region.left * scale, height - middle.y + region.bottom * scale];
      const [across, up] = [(region.right - region.left) * scale, (region.top - region.bottom) * scale];
      const { factor } = fine;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(
        Math.floor(left * factor),
        Math.floor(bottom * factor),
        Math.ceil(across * factor),
        Math.ceil(up * factor),
      );
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    this.teeth.use();
    gl.bindVertexArray(this.mesh);
    gl.uniform1f(this.teeth.at("extent"), this.models.extent);
    gl.uniform4f(this.teeth.at("window"), ...window);
    gl.uniform1f(this.teeth.at("ground"), ground);
    // Pale teeth first, in a depth of their own, so that every other tooth covers them.
    gl.enable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    // Only what is nearest to the eye shows: their depth goes first, as one would otherwise see a root through another.
    gl.colorMask(false, false, false, false);
    const pale = together(scene.pale.filter(isSeen), this.groups, isCoarse);
    for (const batch of pale) this.drawBatch(batch);
    gl.colorMask(true, true, true, true);
    for (const batch of pale) this.drawBatch(batch);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const batch of together(scene.solid.filter(isSeen), this.groups, isCoarse)) this.drawBatch(batch);

    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    if (scene.canals.length > 0) this.drawCanals(scene.canals, window);
    if (scene.posts.length > 0) {
      this.teeth.use();
      gl.bindVertexArray(this.mesh);
      for (const batch of together(scene.posts.filter(isSeen), this.groups, isCoarse)) this.drawBatch(batch);
    }
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fine.frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fine.smoothFrame);
    const [w, h] = [width * fine.factor, height * fine.factor];
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    this.reduce.use();
    gl.bindVertexArray(this.nothing);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fine.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(this.reduce.at("fine"), 0);
    gl.uniform1i(this.reduce.at("factor"), fine.factor);
    // To the lower right, as the light comes from the upper left.
    const blur = Math.max(0, Math.log2(0.55 * scale * fine.factor));
    gl.uniform3f(this.reduce.at("shadow"), (0.45 * scale) / width, (-0.9 * scale) / height, blur);
    gl.uniform1f(this.reduce.at("dark"), 0.23);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  private drawBatch({ item, start, count }: Batch) {
    const { gl } = this;
    const { at } = this.teeth;
    const [b0 = 0, b1 = 0, b2 = 0, b3 = 0] = item.borders;
    const film: [number, number, number, number] = item.film ? [...toLight(item.film), 1] : [0, 0, 0, 0];
    const tint: [number, number, number] = item.color ? toLight(item.color) : [0, 0, 0];
    gl.uniformMatrix4fv(at("place"), false, forGraphicsCard(item.matrix));
    gl.uniform1i(at("material"), materials[item.material]);
    gl.uniform3f(at("tint"), ...tint);
    gl.uniform4f(at("next"), b0, b1, b2, b3);
    gl.uniform4f(at("film"), ...film);
    gl.uniform1f(at("opacity"), item.opacity);
    gl.uniform1f(at("glass"), item.isGlass ? 1 : 0);
    // Only what faces the eye is drawn, and in a mirrored model the corners run the other way round.
    gl.frontFace(isMirroring(item.matrix) ? gl.CW : gl.CCW);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, start * 4);
  }

  private drawCanals(canals: readonly CanalItem[], window: readonly [number, number, number, number]) {
    const { gl } = this;
    const bands = canals.map((canal) => canalBand(canal.points));
    this.canalMesh.fill(new Float32Array(bands.flat()));
    this.canals.use();
    gl.uniform4f(this.canals.at("window"), ...window);
    let first = 0;
    canals.forEach((canal, index) => {
      const count = (bands[index]?.length ?? 0) / canalNumbers;
      gl.uniform3f(this.canals.at("tint"), ...toLight(canal.color));
      this.canalMesh.draw(first, count);
      first += count;
    });
  }

  /** The picture that the teeth are drawn into before it is made smaller. Kept until the size changes. */
  private finePicture(width: number, height: number, isQuick: boolean): FinePicture {
    const { gl } = this;
    const largestSide = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const factor = isQuick ? 1 : finenessOf(width, height, largestSide, this.isSlow);
    if (this.fine?.width === width && this.fine.height === height && this.fine.factor === factor) return this.fine;
    this.shown = null;
    if (this.fine) {
      gl.deleteFramebuffer(this.fine.frame);
      gl.deleteFramebuffer(this.fine.smoothFrame);
      gl.deleteTexture(this.fine.texture);
      for (const buffer of this.fine.buffers) gl.deleteRenderbuffer(buffer);
    }
    const [w, h] = [width * factor, height * factor];
    // Without a graphics card each sample costs as much as a point: one of the two ways to smooth edges is enough.
    const samples = this.isSlow && factor > 1 ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    const buffers = (
      [
        [gl.SRGB8_ALPHA8, gl.COLOR_ATTACHMENT0],
        [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ] as const
    ).map(([format, place]) => {
      const buffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer);
      return buffer;
    });
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.SRGB8_ALPHA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const smoothFrame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, smoothFrame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    this.fine = { width, height, factor, texture, buffers, frame, smoothFrame };
    return this.fine;
  }
}

type FinePicture = {
  readonly width: number;
  readonly height: number;
  readonly factor: number;
  /** Drawn into: color and depth with several samples for each point. */
  readonly frame: WebGLFramebuffer;
  readonly buffers: readonly WebGLRenderbuffer[];
  /** The same with the samples put together. */
  readonly smoothFrame: WebGLFramebuffer;
  readonly texture: WebGLTexture;
};

/** True where the computer reckons pictures itself (a remote desktop, a graphics card without a driver). */
function isWithoutGraphicsCard(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(String(name));
}

/** Triangles that the page makes, three vertices after the other. `sizes`: how many numbers each thing in a vertex has. */
class Changing {
  private readonly mesh: WebGLVertexArrayObject;
  private readonly vertices: WebGLBuffer;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    sizes: readonly number[],
    numbers: number,
  ) {
    this.mesh = gl.createVertexArray();
    this.vertices = gl.createBuffer();
    gl.bindVertexArray(this.mesh);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
    let at = 0;
    sizes.forEach((size, place) => {
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, numbers * 4, at * 4);
      at += size;
    });
    gl.bindVertexArray(null);
  }

  fill(vertices: Float32Array) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.vertices);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.DYNAMIC_DRAW);
  }

  draw(first: number, count: number) {
    this.gl.bindVertexArray(this.mesh);
    this.gl.drawArrays(this.gl.TRIANGLES, first, count);
  }
}

function smooth(low: number, high: number, value: number): number {
  const part = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return part * part * (3 - 2 * part);
}

/** A pair of shaders, and where its uniforms are. */
class Program {
  private readonly program: WebGLProgram;
  private readonly places = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    vertex: string,
    fragment: string,
  ) {
    this.program = gl.createProgram();
    const shaders = [this.shader(gl.VERTEX_SHADER, vertex), this.shader(gl.FRAGMENT_SHADER, fragment)];
    for (const shader of shaders) gl.attachShader(this.program, shader);
    gl.linkProgram(this.program);
    // A lost context fails here too, but that is no fault of the shaders: the chart draws again when the context is back.
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = [gl.getProgramInfoLog(this.program), ...shaders.map((shader) => gl.getShaderInfoLog(shader))];
      throw new Error(`The tooth chart's shaders don't work here: ${logs.filter(Boolean).join(" ")}`);
    }
    for (const shader of shaders) gl.deleteShader(shader);
  }

  use() {
    // biome-ignore lint/correctness/useHookAtTopLevel: a method of WebGL, no hook of React
    this.gl.useProgram(this.program);
  }

  readonly at = (name: string): WebGLUniformLocation | null => {
    let place = this.places.get(name);
    if (place === undefined) {
      place = this.gl.getUniformLocation(this.program, name);
      this.places.set(name, place);
    }
    return place;
  };

  private shader(kind: number, source: string): WebGLShader {
    const shader = this.gl.createShader(kind);
    if (!shader) throw new Error("The graphics card gives no shader");
    this.gl.shaderSource(shader, source);
    this.gl.compileShader(shader);
    return shader;
  }
}
