// SPDX-License-Identifier: AGPL-3.0-or-later
// Derived from the Windows program: what SparksToothChart/Wpf3D/ToothChartRenderer.cs has Windows do is done here in WebGL2 (see NOTICE).

import { depthOfView, eyeDistance, finenessOf, lightDirection, materialOf, sharpness } from "./light";
import { forGraphicsCard, isMirroring } from "./matrix";
import { type Group, type Models, numbersPerVertex } from "./models";
import type { Scene, SolidItem } from "./scene";

/**
 * The light is reckoned at the corners of the triangles and runs evenly between them, as DirectX 9 and WPF do it. Reckoned for each point, as
 * is usual now, the teeth would shine otherwise. The colors aren't turned into linear light either, as the Windows program doesn't.
 */
const toothVertex = `#version 300 es
layout(location = 0) in vec3 point;
layout(location = 1) in vec3 direction;
uniform float extent;
uniform mat4 place;
uniform vec4 window; // to the range from -1 to 1: two factors for mm, then half a pixel to the right and down
uniform vec3 toLight;
uniform vec3 ambient;
uniform vec3 diffuse;
uniform float specular;
out vec3 light;
void main() {
  vec4 spot = place * vec4(point * extent, 1.0);
  // Right for turned and mirrored teeth, and for stretched boxes too, as each side of a box faces along one axis.
  vec3 facing = normalize(mat3(place) * direction);
  vec3 toEye = normalize(vec3(0.0, 0.0, ${eyeDistance.toFixed(1)}) - spot.xyz);
  float lit = max(dot(facing, toLight), 0.0);
  float shine = lit > 0.0 ? pow(max(dot(facing, normalize(toLight + toEye)), 0.0), ${sharpness.toFixed(1)}) : 0.0;
  light = ambient + diffuse * lit + specular * shine;
  float depth = (${eyeDistance.toFixed(1)} - spot.z) / ${depthOfView.toFixed(1)};
  gl_Position = vec4(spot.xy * window.xy + window.zw, depth * 2.0 - 1.0, 1.0);
}`;

/** WPF adds the shine with the opacity of the tooth; so the color is multiplied here and only added there. */
const toothFragment = `#version 300 es
precision highp float;
in vec3 light;
uniform float opacity;
out vec4 color;
void main() {
  color = vec4(light * opacity, opacity);
}`;

/** One triangle that covers the whole picture. */
const reduceVertex = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

/** Each point of the screen is the mean of the finer points in it: what WIC's Fant scaler does when it divides by a whole number. */
const reduceFragment = `#version 300 es
precision highp float;
uniform sampler2D fine;
uniform int factor;
out vec4 color;
void main() {
  ivec2 corner = ivec2(gl_FragCoord.xy) * factor;
  vec3 sum = vec3(0.0);
  for (int y = 0; y < factor; y++) {
    for (int x = 0; x < factor; x++) sum += texelFetch(fine, corner + ivec2(x, y), 0).rgb;
  }
  color = vec4(sum / float(factor * factor), 1.0);
}`;

/** Draws the teeth of a scene. All models go to the graphics card once, here; a scene is a list of which to draw where in which color. */
export class TeethPainter {
  private readonly teeth: Program;
  private readonly reduce: Program;
  private readonly mesh: WebGLVertexArrayObject;
  private readonly nothing: WebGLVertexArrayObject;
  private readonly groups = new Map<string, Group>();
  private fine: FinePicture | null = null;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly models: Models,
  ) {
    this.teeth = new Program(gl, toothVertex, toothFragment);
    this.reduce = new Program(gl, reduceVertex, reduceFragment);
    this.nothing = gl.createVertexArray();
    this.mesh = gl.createVertexArray();
    gl.bindVertexArray(this.mesh);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, models.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, models.corners, gl.STATIC_DRAW);
    const stride = numbersPerVertex * 2;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.SHORT, true, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.SHORT, true, stride, stride / 2);
    gl.bindVertexArray(null);
    for (const shape of models.shapes.values()) {
      for (const group of shape.groups) this.groups.set(`${shape.name} ${group.name}`, group);
    }
  }

  /** Into the canvas, which already has the size of the scene's view. */
  draw(scene: Scene) {
    const { gl } = this;
    const { width, height, scale } = scene.view;
    const { r, g, b } = scene.background;
    const fine = this.finePicture(width, height);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fine.frame);
    gl.viewport(0, 0, width * fine.factor, height * fine.factor);
    gl.clearColor(r / 255, g / 255, b / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const { at } = this.teeth;
    this.teeth.use();
    gl.bindVertexArray(this.mesh);
    gl.uniform1f(at("extent"), this.models.extent);
    // CreateCamera: the eye looks half a pixel beside the middle, so that lines and letters of the flat layer meet the teeth.
    gl.uniform4f(at("window"), (2 * scale) / width, (2 * scale) / height, 1 / width, -1 / height);
    const [x, y, z] = lightDirection;
    const length = Math.hypot(x, y, z);
    gl.uniform3f(at("toLight"), -x / length, -y / length, -z / length);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);

    // Pale teeth first, in a depth of their own, so that every other tooth covers them (Items3DUnder).
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const item of scene.pale) this.drawItem(item);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const item of scene.solid) this.drawItem(item);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    this.reduce.use();
    gl.bindVertexArray(this.nothing);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fine.texture);
    gl.uniform1i(this.reduce.at("fine"), 0);
    gl.uniform1i(this.reduce.at("factor"), fine.factor);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  private drawItem(item: SolidItem) {
    const group = this.groups.get(`${item.shape} ${item.group}`);
    if (!group) return;
    const { gl } = this;
    const { at } = this.teeth;
    const { ambient, diffuse, specular } = materialOf(item.color, item.shine, item.isLit);
    gl.uniformMatrix4fv(at("place"), false, forGraphicsCard(item.matrix));
    gl.uniform3f(at("ambient"), ...ambient);
    gl.uniform3f(at("diffuse"), ...diffuse);
    gl.uniform1f(at("specular"), specular);
    gl.uniform1f(at("opacity"), item.opacity);
    // Only what faces the eye is drawn, and in a mirrored model the corners run the other way round.
    gl.frontFace(isMirroring(item.matrix) ? gl.CW : gl.CCW);
    gl.drawElements(gl.TRIANGLES, group.count, gl.UNSIGNED_SHORT, group.start * 2);
  }

  /** The picture that the teeth are drawn into before it is made smaller. Kept until the size changes. */
  private finePicture(width: number, height: number): FinePicture {
    if (this.fine?.width === width && this.fine.height === height) return this.fine;
    const { gl } = this;
    if (this.fine) {
      gl.deleteFramebuffer(this.fine.frame);
      gl.deleteTexture(this.fine.texture);
      gl.deleteRenderbuffer(this.fine.depth);
    }
    const largestSide = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const factor = finenessOf(width, height, largestSide);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width * factor, height * factor);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width * factor, height * factor);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    this.fine = { width, height, factor, texture, depth, frame };
    return this.fine;
  }
}

type FinePicture = {
  readonly width: number;
  readonly height: number;
  readonly factor: number;
  readonly texture: WebGLTexture;
  readonly depth: WebGLRenderbuffer;
  readonly frame: WebGLFramebuffer;
};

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
