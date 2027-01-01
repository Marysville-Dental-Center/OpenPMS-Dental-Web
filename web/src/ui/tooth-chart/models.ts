// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: ImportObj in SparksToothChart/ToothGraphic.cs, ToothGroup.cs (see NOTICE).

import type { Point3 } from "./matrix";

/**
 * The parts that a model of a tooth is made of (ToothGroupType). One letter: the part that a filling of that surface paints. `DF`, `MF`,
 * `IF`: the front of such a filling on some front teeth. `LV`: the band at the gum line on the tongue's side, as far as it was cut from
 * the enamel. `LLV`, `MLV`, `DLV`: what was cut from L, M and D, and belongs to both. With a 2: the half of the band that is further from
 * the gum line.
 */
export const groupNames = [
  "enamel",
  "enamelF",
  "root",
  "M",
  "O",
  "D",
  "B",
  "L",
  "F",
  "I",
  "V",
  "LV",
  "LLV",
  "MLV",
  "DLV",
  "LV2",
  "LLV2",
  "MLV2",
  "DLV2",
  "DF",
  "MF",
  "IF",
  "buildup",
  "implant",
  "box",
] as const;

export type GroupName = (typeof groupNames)[number];

type Part = { readonly start: number; readonly count: number };

/**
 * A part of a shape: its triangles are `count` numbers in `Models.corners`, from `start` on. `next`: the up to four parts that it borders
 * on, in the order of the last four measures of its vertices. "" is an edge where nothing follows.
 */
export type Group = Part & {
  readonly name: GroupName;
  /** The same with fewer triangles, for small pictures. */
  readonly coarse: Part;
  readonly next: readonly string[];
};

export type Shape = {
  readonly name: string;
  readonly groups: readonly Group[];
  /** Its vertices follow each other. */
  readonly firstVertex: number;
  readonly vertexCount: number;
};

/** All models, as tools/tooth_models.py writes them. */
export type Models = {
  /** One line of `vertexSize` bytes for each vertex, as the graphics card reads it: five numbers of 16 bits, then eight bytes. */
  readonly vertices: ArrayBuffer;
  /** The same five numbers, to reckon with: the point as parts of 32767 of `extent` mm, then the direction it faces. */
  readonly numbers: Int16Array;
  /** The same bytes: light, hollow, neck, thin, and how far it is to each of the `next` groups. */
  readonly measures: Uint8Array;
  /** Three numbers for each triangle: which vertices. Counter-clockwise as seen from outside. */
  readonly corners: Uint32Array;
  readonly extent: number;
  readonly shapes: ReadonlyMap<string, Shape>;
};

export const vertexSize = 20;
/** Where the eight bytes begin in a vertex. */
export const measuresAt = 10;
const numbersPerVertex = vertexSize / 2;
export const fullScale = 32767;

const beginning = "TEETH2\n\0";
/** The bits of each column of the table of vertices. */
const columns = [16, 16, 16, 16, 16, 8, 8, 8, 8, 8, 8, 8, 8] as const;

/** Reads the file after it is unpacked, and throws if it isn't one or is cut off. */
export function readModels(file: ArrayBuffer): Models {
  const bytes = new Uint8Array(file);
  if (new TextDecoder().decode(bytes.subarray(0, 8)) !== beginning) throw new Error("This is no file of tooth models");
  const headLength = new DataView(file).getUint32(8, true);
  const head: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + headLength)));
  const { extent, shapes: entries } = record(head);
  if (typeof extent !== "number" || !Array.isArray(entries)) throw new Error("The head of the tooth models is damaged");

  const shapes = new Map<string, Shape>();
  /** Where the corners of each shape end, and its first vertex: in the file they are counted from there. */
  const parts: { readonly end: number; readonly firstVertex: number }[] = [];
  let vertexCount = 0;
  let cornerCount = 0;
  for (const entry of entries) {
    const { name, vertices, groups } = record(entry);
    if (typeof name !== "string" || typeof vertices !== "number" || !Array.isArray(groups)) {
      throw new Error("A shape of the tooth models is damaged");
    }
    const first = cornerCount;
    const read = groups.map((group) => readGroup(group, first));
    shapes.set(name, { name, groups: read, firstVertex: vertexCount, vertexCount: vertices });
    cornerCount += read.reduce(
      (sum, { start, count, coarse }) => sum + count + (coarse.start === start ? 0 : coarse.count),
      0,
    );
    parts.push({ end: cornerCount, firstVertex: vertexCount });
    vertexCount += vertices;
  }

  const lineSize = columns.reduce((sum, bits) => sum + bits / 8, 0);
  if (file.byteLength !== 12 + headLength + vertexCount * lineSize + cornerCount * 2) {
    throw new Error("The file of tooth models is cut off");
  }
  // The numbers are put together as the computer has them: little-endian, as on every one that runs a browser.
  const vertices = new ArrayBuffer(vertexCount * vertexSize);
  const numbers = new Int16Array(vertices);
  const measures = new Uint8Array(vertices);
  let at = 12 + headLength;
  columns.forEach((bits, column) => {
    let value = 0;
    if (bits === 16) {
      for (let i = 0; i < vertexCount; i++) {
        value += (bytes[at + i] ?? 0) | ((bytes[at + vertexCount + i] ?? 0) << 8);
        numbers[i * numbersPerVertex + column] = value;
      }
    } else {
      for (let i = 0; i < vertexCount; i++) {
        value += bytes[at + i] ?? 0;
        measures[i * vertexSize + measuresAt + column - 5] = value;
      }
    }
    at += (vertexCount * bits) / 8;
  });
  const corners = new Uint32Array(cornerCount);
  let corner = 0;
  let value = 0;
  for (const { end, firstVertex } of parts) {
    for (; corner < end; corner++) {
      value = (value + ((bytes[at + corner] ?? 0) | ((bytes[at + cornerCount + corner] ?? 0) << 8))) & 0xffff;
      corners[corner] = firstVertex + value;
    }
  }
  return { vertices, numbers, measures, corners, extent, shapes };
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function readGroup(value: unknown, first: number): Group {
  const { name, start, count, next = [], coarse = [start, count] } = record(value);
  const known = groupNames.find((group) => group === name);
  if (
    !known ||
    typeof start !== "number" ||
    typeof count !== "number" ||
    !Array.isArray(next) ||
    !Array.isArray(coarse)
  )
    throw new Error("A group of the tooth models is damaged");
  const [coarseStart = 0, coarseCount = 0] = coarse.map(Number);
  return {
    name: known,
    start: first + start,
    count,
    next: next.map(String),
    coarse: { start: first + coarseStart, count: coarseCount },
  };
}

/** The point of the vertex that the corner names, in mm. */
export function cornerPoint(models: Models, corner: number): Point3 {
  return vertexPoint(models, models.corners[corner] ?? 0);
}

function vertexPoint(models: Models, place: number): Point3 {
  const vertex = place * numbersPerVertex;
  const toMm = models.extent / fullScale;
  return {
    x: (models.numbers[vertex] ?? 0) * toMm,
    y: (models.numbers[vertex + 1] ?? 0) * toMm,
    z: (models.numbers[vertex + 2] ?? 0) * toMm,
  };
}

const boxes = new WeakMap<Shape, readonly Point3[]>();

/** The eight corners of the box around a shape, in mm. */
export function boxOf(models: Models, shape: Shape): readonly Point3[] {
  const known = boxes.get(shape);
  if (known) return known;
  const ends = [0, 1, 2].map((axis) => {
    let [low, high] = [fullScale, -fullScale];
    for (let i = shape.firstVertex; i < shape.firstVertex + shape.vertexCount; i++) {
      const value = models.numbers[i * numbersPerVertex + axis] ?? 0;
      if (value < low) low = value;
      if (value > high) high = value;
    }
    return [low, high].map((value) => (value * models.extent) / fullScale);
  });
  const [across = [], up = [], deep = []] = ends;
  const found = across.flatMap((x) => up.flatMap((y) => deep.map((z) => ({ x, y, z }))));
  boxes.set(shape, found);
  return found;
}
