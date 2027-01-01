// SPDX-License-Identifier: AGPL-3.0-or-later AND GPL-2.0-or-later
// Derived from Open Dental and the Windows program: ImportObj in SparksToothChart/ToothGraphic.cs, ToothGroup.cs (see NOTICE).

/**
 * The parts that a model of a tooth is made of (ToothGroupType). One letter: the part that a filling of that surface paints. `DF`, `MF`,
 * `IF`: the front of such a filling on some front teeth. `LV`: the band at the gum line on the tongue's side.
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
  "DF",
  "MF",
  "IF",
  "buildup",
  "implant",
  "box",
] as const;

export type GroupName = (typeof groupNames)[number];

/** A part of a shape: its triangles are `count` numbers in `Models.corners`, from `start` on. */
export type Group = { readonly name: GroupName; readonly start: number; readonly count: number };

export type Shape = {
  readonly name: string;
  readonly groups: readonly Group[];
  /** The lingual band was cut out of L, as L reaches the gum line there: a filling on L paints it too. */
  readonly isBandFromL: boolean;
};

/** All models, as tools/tooth_models.py writes them. */
export type Models = {
  /** Six numbers for each vertex: the point as parts of 32767 of `extent` mm, and the direction it faces as parts of 32767. */
  readonly vertices: Int16Array;
  /** Three numbers for each triangle: which vertices. Counter-clockwise as seen from outside. */
  readonly corners: Uint16Array;
  readonly extent: number;
  readonly shapes: ReadonlyMap<string, Shape>;
};

export const numbersPerVertex = 6;
export const fullScale = 32767;

const beginning = "TEETH1\n\0";

/** Reads the file, and throws if it isn't one or is cut off. */
export function readModels(file: ArrayBuffer): Models {
  const bytes = new Uint8Array(file);
  if (new TextDecoder().decode(bytes.subarray(0, 8)) !== beginning) throw new Error("This is no file of tooth models");
  const headLength = new DataView(file).getUint32(8, true);
  const head: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + headLength)));
  const { extent, shapes: entries } = record(head);
  if (typeof extent !== "number" || !Array.isArray(entries)) throw new Error("The head of the tooth models is damaged");

  const shapes = new Map<string, Shape>();
  let vertexCount = 0;
  let cornerCount = 0;
  for (const entry of entries) {
    const { name, vertices, groups, bandFromL } = record(entry);
    if (typeof name !== "string" || typeof vertices !== "number" || !Array.isArray(groups)) {
      throw new Error("A shape of the tooth models is damaged");
    }
    const read = groups.map(readGroup);
    shapes.set(name, { name, groups: read, isBandFromL: bandFromL === true });
    vertexCount += vertices;
    cornerCount += read.reduce((sum, group) => sum + group.count, 0);
  }

  const vertexStart = 12 + headLength;
  const cornerStart = vertexStart + vertexCount * numbersPerVertex * 2;
  if (file.byteLength !== cornerStart + cornerCount * 2) throw new Error("The file of tooth models is cut off");
  // Both kinds of numbers are little-endian in the file, as on every computer that runs a browser.
  return {
    vertices: new Int16Array(file, vertexStart, vertexCount * numbersPerVertex),
    corners: new Uint16Array(file, cornerStart, cornerCount),
    extent,
    shapes,
  };
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function readGroup(value: unknown): Group {
  const { name, start, count } = record(value);
  const known = groupNames.find((group) => group === name);
  if (!known || typeof start !== "number" || typeof count !== "number")
    throw new Error("A group of the tooth models is damaged");
  return { name: known, start, count };
}

/** The point of the vertex that the corner names, in mm. */
export function cornerPoint(models: Models, corner: number) {
  const vertex = (models.corners[corner] ?? 0) * numbersPerVertex;
  const toMm = models.extent / fullScale;
  return {
    x: (models.vertices[vertex] ?? 0) * toMm,
    y: (models.vertices[vertex + 1] ?? 0) * toMm,
    z: (models.vertices[vertex + 2] ?? 0) * toMm,
  };
}
