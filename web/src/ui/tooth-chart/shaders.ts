// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * What the graphics card does for each vertex and each point of the teeth. All of it is reckoned, without any picture: the light of a small
 * studio, enamel that light goes a little way into, ceramic, metal. Colors are shares of light (linear); the last step, `reduceFragment`,
 * turns them into the numbers of a screen.
 */
import { depthOfView, eyeDistance } from "./light";

/** From mm to the picture. The eye looks straight on. */
const toPicture = `
uniform vec4 window; // to the range from -1 to 1: two factors for mm, then half a pixel to the right and down
vec4 inPicture(vec3 spot) {
  float depth = (${eyeDistance.toFixed(1)} - spot.z) / ${depthOfView.toFixed(1)};
  return vec4(spot.xy * window.xy + window.zw, depth * 2.0 - 1.0, 1.0);
}`;

/** The studio: a large window of light at the upper left, a narrow one at the right, a bright ceiling and a darker floor. */
const studio = `
const vec3 key = vec3(-0.4650, 0.5580, 0.6880);
const vec3 keyColor = vec3(1.10, 1.06, 1.00);
const vec3 fillFrom = vec3(0.8080, 0.0300, 0.5880);
const vec3 fillColor = vec3(0.20, 0.23, 0.28);
const vec3 ceiling = vec3(0.47, 0.50, 0.54);
const vec3 floorColor = vec3(0.215, 0.20, 0.195);

/** What a matte skin gives back. Light goes around the corner as far as "wrap" says, in red the furthest, as it goes into the tooth. */
vec3 matte(vec3 n, float open, vec3 wrap) {
  vec3 lit = max((dot(n, key) + wrap) / (1.0 + wrap), 0.0) / (1.0 + 0.5 * wrap);
  vec3 side = max((dot(n, fillFrom) + wrap) / (1.0 + wrap), 0.0);
  vec3 around = mix(floorColor, ceiling, n.y * 0.5 + 0.5);
  return keyColor * lit * mix(0.45, 1.0, open) + fillColor * side * open + around * open;
}

/** What a mirror would show in this direction. "rough": how far its edges are blurred. */
vec3 mirrored(vec3 way, float rough) {
  vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), key));
  vec3 upward = cross(key, across);
  vec2 at = vec2(dot(way, across), dot(way, upward));
  float soft = 0.05 + rough;
  float lamp = smoothstep(0.24 + soft, 0.24 - soft, abs(at.x)) * smoothstep(0.34 + soft, 0.34 - soft, abs(at.y));
  lamp *= smoothstep(0.0, 0.3, dot(way, key)) / (1.0 + 9.0 * rough);
  float strip = smoothstep(0.10 + soft, 0.10 - soft, abs(way.x - 0.86)) * smoothstep(0.75, 0.35, abs(way.y)) / (1.0 + 7.0 * rough);
  return keyColor * 10.0 * lamp + fillColor * 7.0 * strip + mix(floorColor, ceiling, smoothstep(-0.6, 0.8, way.y)) * 0.9;
}

/** Bright light is held back softly, so that it never ends in a flat white spot. */
vec3 heldBack(vec3 light) {
  return min(light, 0.62) + 0.38 * (1.0 - exp(-max(light - 0.62, 0.0) / 0.38));
}

float chance(ivec3 at) {
  uvec3 u = uvec3(at + 4096) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (u.x ^ u.y ^ u.z) * 1597334673u;
  return float(n ^ (n >> 16)) / 4294967295.0;
}

/** Smooth hills by chance, from 0 to 1. */
float hills(vec3 at) {
  ivec3 cell = ivec3(floor(at));
  vec3 in1 = fract(at);
  in1 = in1 * in1 * (3.0 - 2.0 * in1);
  vec4 low = vec4(chance(cell), chance(cell + ivec3(1, 0, 0)), chance(cell + ivec3(0, 1, 0)), chance(cell + ivec3(1, 1, 0)));
  vec4 high = vec4(chance(cell + ivec3(0, 0, 1)), chance(cell + ivec3(1, 0, 1)), chance(cell + ivec3(0, 1, 1)), chance(cell + ivec3(1, 1, 1)));
  vec4 deep = mix(low, high, in1.z);
  vec2 flat2 = mix(deep.xy, deep.zw, in1.y);
  return mix(flat2.x, flat2.y, in1.x);
}

/** The direction that a skin faces when it is raised by "height", in mm (Mikkelsen 2010). */
vec3 raised(vec3 n, vec3 spot, float height) {
  vec3 dx = dFdx(spot);
  vec3 dy = dFdy(spot);
  vec3 a = cross(dy, n);
  vec3 b = cross(n, dx);
  float size = dot(dx, a);
  vec3 slope = sign(size) * (dFdx(height) * a + dFdy(height) * b);
  return normalize(abs(size) * n - slope);
}`;

export const toothVertex = `#version 300 es
layout(location = 0) in vec3 point;
layout(location = 1) in vec2 folded;
layout(location = 2) in vec4 measured;
layout(location = 3) in vec4 toBorders;
uniform float extent;
uniform mat4 place;
${toPicture}
out vec3 model;
out vec3 spot;
out vec3 facing;
out vec4 measures;
out vec4 borders;
void main() {
  model = point * extent;
  vec4 moved = place * vec4(model, 1.0);
  spot = moved.xyz;
  vec3 way = vec3(folded, 1.0 - abs(folded.x) - abs(folded.y));
  if (way.z < 0.0) way.xy = (1.0 - abs(way.yx)) * vec2(way.x >= 0.0 ? 1.0 : -1.0, way.y >= 0.0 ? 1.0 : -1.0);
  // Right for turned and mirrored teeth, and for stretched boxes too, as each side of a box faces along one axis.
  facing = normalize(mat3(place) * way);
  measures = measured;
  borders = toBorders * 2.0;
  gl_Position = inPicture(spot);
}`;

export const toothFragment = `#version 300 es
precision highp float;
precision highp int;
in vec3 model;
in vec3 spot;
in vec3 facing;
in vec4 measures;
in vec4 borders;
uniform int material;
uniform vec3 tint;
uniform vec4 next; // for each border: 1 where enamel or root begins, 2 where other work does, 0 where it goes on
uniform vec4 film; // a sealant: its color, and 1
uniform float opacity;
uniform float ground; // how bright what lies behind is
uniform float glass; // 1 for a root that one looks into
out vec4 color;
${studio}
/** How far it is in mm to the nearest border that is seen. Below 0 in the corner of a filling. */
float toBorder(vec4 kinds) {
  vec4 any = mix(vec4(9.0), borders, min(kinds, 1.0));
  float nearest = min(min(any.x, any.y), min(any.z, any.w));
  if (material != 3) return nearest;
  vec4 natural = mix(vec4(9.0), borders, step(0.5, kinds) * step(kinds, vec4(1.5)));
  vec2 low = min(natural.xy, natural.zw);
  vec2 high = max(natural.xy, natural.zw);
  float first = min(low.x, low.y);
  float second = min(max(low.x, low.y), min(high.x, high.y));
  const float corner = 0.75;
  return second < corner ? min(nearest, corner - length(vec2(corner - first, corner - second))) : nearest;
}

vec3 enamelAt(float fromNeck, float thin) {
  vec3 skin = mix(vec3(0.730, 0.605, 0.425), vec3(0.800, 0.742, 0.635), smoothstep(-0.4, 4.2, fromNeck));
  skin = mix(skin, vec3(0.590, 0.635, 0.675), 0.55 * thin);
  return skin * (1.0 - 0.05 * hills(model * vec3(0.5, 0.25, 0.5)));
}

void main() {
  float open = measures.x;
  float hollow = (measures.y * 255.0 - 128.0) / 64.0;
  float fromNeck = (measures.z * 255.0 - 128.0) / 10.0;
  float thin = measures.w;
  float pixel = 0.7 * length(fwidth(spot.xy)) + 0.0001;
  float close = 1.0 - smoothstep(0.07, 0.24, pixel); // fine things only where they are larger than a point of the screen
  float border = toBorder(next);
  // At its corners, where two borders meet, a filling is round. Beyond them the enamel goes on.
  float filled = material == 3 ? smoothstep(-0.7 * pixel, 0.7 * pixel, border) : 1.0;
  vec3 n = normalize(facing);
  // A post is flat and has one side; seen from behind it is that side too.
  if (material == 7 && n.z < 0.0) n = -n;

  float height = 0.0;
  if (material == 0 || material == 2) {
    height = close <= 0.0 ? 0.0 : close * (0.011 * hills(model * vec3(0.7, 3.2, 0.7)) + 0.022 * hills(model * 1.7));
  } else if (material == 1 || material == 5) {
    height = close <= 0.0 ? 0.0 : close * 0.045 * hills(model * vec3(2.6, 0.45, 2.6));
  } else if (material == 3) {
    // Its edge goes down in a small curve, and it lies a little lower than the tooth around it.
    height = -0.15 * smoothstep(0.0, 0.5, border) + 0.07 * (smoothstep(0.0, 0.28, abs(border)) - 1.0) * (1.0 - filled) + close * 0.010 * hills(model * 6.0) + close * 0.016 * hills(model * 1.7);
  } else if (material == 4) {
    height = close <= 0.0 ? 0.0 : close * 0.006 * hills(model * vec3(1.0, 22.0, 1.0));
  }
  // The enamel around a filling is rounded toward it.
  if (material == 0) height -= 0.05 * (1.0 - smoothstep(0.0, 0.24, border));
  n = raised(n, spot, height);

  vec3 skin;
  vec3 wrap = vec3(0.42, 0.32, 0.24);
  float rough = 0.10;
  float shine = 0.055;
  vec3 mirror = vec3(1.0);
  if (material == 0) {
    skin = enamelAt(fromNeck, thin);
  } else if (material == 1) {
    skin = mix(vec3(0.715, 0.580, 0.400), vec3(0.670, 0.535, 0.365), smoothstep(-4.0, -12.0, fromNeck));
    skin *= 0.94 + 0.12 * hills(model * vec3(1.6, 0.35, 1.6));
    skin = mix(skin, vec3(0.90, 0.84, 0.74), 0.28 * glass);
    rough = 0.45;
    shine = 0.030;
  } else if (material == 2) {
    skin = tint * 0.90 + 0.050;
    skin *= mix(0.90, 1.05, smoothstep(0.0, 4.0, fromNeck));
    rough = 0.07;
    shine = 0.070;
  } else if (material == 3) {
    // Filled by hand: not one even color, a little lighter toward the biting edge, like the tooth that it completes.
    skin = (tint * 0.90 + 0.038) * (0.92 + 0.16 * hills(model * vec3(0.55, 0.4, 0.55)) + 0.07 * thin);
    rough = 0.20;
    shine = 0.075;
    wrap = vec3(0.26, 0.22, 0.20);
    skin = mix(enamelAt(fromNeck, thin), skin, filled);
  } else if (material == 5) {
    skin = tint * 0.84 + 0.06;
    rough = 0.45;
    shine = 0.030;
  } else {
    // Metal: hardly any light goes in, and what it mirrors has its color.
    vec3 bare = material == 4 ? mix(vec3(0.60, 0.61, 0.63), tint, 0.84) : tint * 0.92 + 0.04;
    skin = bare * (material == 4 ? 0.74 : 0.92);
    mirror = mix(vec3(1.0), bare * 1.25, 0.8);
    rough = material == 4 ? 0.20 : 0.14;
    shine = material == 4 ? 0.26 : 0.10;
    wrap = vec3(0.1);
  }

  // Fissures are darker and warmer, the line where the enamel ends too.
  float fissure = smoothstep(0.15, 1.3, hollow);
  if (material == 0) skin *= mix(vec3(1.0), vec3(0.74, 0.64, 0.52), 0.75 * fissure);
  if (material == 2) skin *= 1.0 - 0.25 * fissure;
  if (material == 1 || material == 5) {
    // Under the edge of the crown the root lies in its soft shade.
    skin *= mix(vec3(0.66, 0.58, 0.49), vec3(1.0), smoothstep(0.0, 0.32 + pixel, -fromNeck));
    skin *= mix(vec3(0.86, 0.82, 0.77), vec3(1.0), smoothstep(0.2, 2.8, -fromNeck));
  }
  if (material == 2 || material == 3) {
    float line = max(0.085, 0.7 * pixel);
    skin *= mix(0.55, 1.0, smoothstep(0.3 * line, 1.6 * line, abs(border)));
  }
  if (material == 0) skin *= mix(0.88, 1.0, smoothstep(0.0, 0.18, border));
  if (film.a > 0.0) {
    // A sealant has run into the fissures, and is thin toward its edge.
    float edge = min(min(borders.x, borders.y), min(borders.z, borders.w));
    float wet = smoothstep(0.0, 0.45, edge) * (0.45 + 0.55 * smoothstep(-0.3, 0.2, hollow + 0.5 * (0.9 - open))) * film.a;
    skin = mix(skin, film.rgb * 0.8 + 0.12, 0.66 * wet);
    rough = mix(rough, 0.03, wet);
    shine = mix(shine, 0.09, wet);
  }

  float sharp = clamp(1.0 - n.z, 0.0, 1.0);
  vec3 light = skin * matte(n, open, wrap);
  // Before a light ground the edge of a tooth is a little darker, before a dark one it catches light.
  light *= mix(1.0 + 0.10 * sharp, 1.0 - 0.34 * sharp * sharp, ground);
  vec3 way = vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0);
  float turned = shine + (1.0 - shine) * pow(sharp, 5.0) * (1.0 - rough) * 0.5;
  light += mirrored(way, rough) * mirror * turned * mix(0.35, 1.0, open);
  color = vec4(heldBack(light) * opacity, opacity);
}`;

/** A canal: a band that always faces the eye. In its middle the filling, around it its glow. */
export const canalVertex = `#version 300 es
layout(location = 0) in vec3 point;
layout(location = 1) in vec3 across; // from the middle of the canal, half its width, half the width of the band: all in mm
${toPicture}
out vec3 spot;
out vec3 side;
void main() {
  spot = point;
  side = across;
  gl_Position = inPicture(point);
}`;

export const canalFragment = `#version 300 es
precision highp float;
in vec3 spot;
in vec3 side;
uniform vec3 tint;
out vec4 color;
void main() {
  float at = abs(side.x) / side.y; // 1 at the edge of the canal
  float soft = max(fwidth(at), 0.08);
  float core = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, at);
  float glow = exp(-1.35 * max(at - 1.0, 0.0)) * (1.0 - smoothstep(0.6, 1.0, abs(side.x) / side.z)) * 0.50;
  // Round, and lit from the upper left like everything else.
  float round1 = sqrt(max(0.0, 1.0 - at * at));
  vec3 filled = tint * (0.70 + 0.45 * round1) + 0.16 * pow(max(0.0, 1.0 - abs(side.x / side.y + 0.35)), 4.0);
  vec3 halo = mix(tint, vec3(1.0), 0.22);
  float cover = max(core, glow);
  color = vec4(mix(halo, filled, core) * cover, cover);
}`;

/** One triangle that covers the whole picture. */
export const reduceVertex = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

/** Each point of the screen is the mean of the finer points in it. Under the teeth lies their soft shadow. */
export const reduceFragment = `#version 300 es
precision highp float;
uniform sampler2D fine;
uniform int factor;
uniform vec3 shadow; // where it falls, in parts of the picture, and how blurred it is, in steps of the smaller and smaller pictures
uniform float dark;
out vec4 color;
vec3 onScreen(vec3 light) {
  return mix(light * 12.92, 1.055 * pow(max(light, 0.0031308), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, light));
}
void main() {
  ivec2 corner = ivec2(gl_FragCoord.xy) * factor;
  vec4 sum = vec4(0.0);
  for (int y = 0; y < factor; y++) {
    for (int x = 0; x < factor; x++) sum += texelFetch(fine, corner + ivec2(x, y), 0);
  }
  sum /= float(factor * factor);
  vec2 size = vec2(textureSize(fine, 0));
  vec2 at = gl_FragCoord.xy * float(factor) / size - shadow.xy;
  vec2 one = exp2(shadow.z) / size;
  float under = textureLod(fine, at, shadow.z).a * 0.28;
  under += (textureLod(fine, at + vec2(one.x, 0.0), shadow.z).a + textureLod(fine, at - vec2(one.x, 0.0), shadow.z).a) * 0.18;
  under += (textureLod(fine, at + vec2(0.0, one.y), shadow.z).a + textureLod(fine, at - vec2(0.0, one.y), shadow.z).a) * 0.18;
  float shade = under * dark * (1.0 - sum.a);
  // The browser lays this over what is behind by the numbers of the screen, and wants the color multiplied already.
  vec3 light = sum.a > 0.0 ? onScreen(sum.rgb / sum.a) * sum.a : vec3(0.0);
  color = vec4(light, sum.a + shade);
}`;
