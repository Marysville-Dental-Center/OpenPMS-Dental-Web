// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ChartContent, Color, Treatment } from "../content";
import type { ToothId } from "../teeth";

/** Made-up mouths, for the tests and for looking at. Nobody has these teeth. */
export type Mouth = { readonly name: string; readonly content: ChartContent };

const planned = { color: "#c60000", note: "planned" } as const;
const done = { color: "#0000b5", note: "done" } as const;
const elsewhere = { color: "#00803c", note: "done elsewhere" } as const;
/** Gold and the like have the dark color of a status, tooth-colored work the light one. */
const light: Color = "#7f9fe0";

function onEach(teeth: readonly ToothId[], treatment: (tooth: ToothId) => Treatment): Treatment[] {
  return teeth.map(treatment);
}

export const mixedTeeth: Mouth = {
  name: "Primary teeth with some permanent ones",
  content: {
    teeth: [
      ...(["4", "5", "6", "11", "12", "13", "20", "21", "22", "27", "28", "29"] as const).map(
        (tooth) => ({ kind: "primary", tooth }) as const,
      ),
      { kind: "missing", tooth: "1" },
      { kind: "missing", tooth: "16" },
      { kind: "missing", tooth: "17" },
      { kind: "missing", tooth: "32" },
      { kind: "moved", tooth: "7", shiftO: -3 },
      { kind: "missing", tooth: "B" },
    ],
    treatments: [
      { kind: "filling", tooth: "A", surfaces: "MO", ...done },
      { kind: "filling", tooth: "K", surfaces: "DO", ...planned },
      { kind: "crown", tooth: "S", ...done },
      { kind: "sealant", tooth: "3", ...done },
      { kind: "sealant", tooth: "30", ...planned },
      { kind: "watch", tooth: "J", ...planned },
      { kind: "spaceMaintainer", tooth: "B", ...planned },
      { kind: "extraction", tooth: "L", ...planned },
    ],
  },
};

export const missingTeeth: Mouth = {
  name: "Missing teeth and implants",
  content: {
    teeth: [
      ...(["1", "3", "5", "9", "16", "17", "19", "20", "30", "32"] as const).map(
        (tooth) => ({ kind: "missing", tooth }) as const,
      ),
      { kind: "hidden", tooth: "12" },
      { kind: "moved", tooth: "13", shiftM: 4 },
    ],
    treatments: [
      { kind: "implant", tooth: "3", ...done },
      { kind: "crown", tooth: "3", ...done },
      { kind: "implant", tooth: "9", ...planned },
      { kind: "implant", tooth: "19", ...elsewhere },
      { kind: "crown", tooth: "19", color: light, note: "done" },
      { kind: "implant", tooth: "30", ...planned },
      { kind: "extraction", tooth: "5", ...done },
      { kind: "extraction", tooth: "18", ...planned },
      { kind: "retainedRoot", tooth: "4", ...planned },
      { kind: "text", tooth: "20", text: "graft", ...planned },
    ],
  },
};

export const crownsAndBridge: Mouth = {
  name: "Crowns and a bridge",
  content: {
    teeth: [
      { kind: "missing", tooth: "4" },
      { kind: "missing", tooth: "23" },
      { kind: "missing", tooth: "24" },
      { kind: "missing", tooth: "25" },
      { kind: "missing", tooth: "26" },
    ],
    treatments: [
      ...onEach(["3", "4", "5"], (tooth) => ({ kind: "bridge", tooth, ...done })),
      ...onEach(["22", "23", "24", "25", "26", "27"], (tooth) => ({
        kind: "bridge",
        tooth,
        color: light,
        note: "planned",
      })),
      { kind: "crown", tooth: "14", ...elsewhere },
      { kind: "crown", tooth: "19", ...planned },
      { kind: "crown", tooth: "30", color: light, note: "done" },
      { kind: "veneer", tooth: "8", ...planned },
      { kind: "veneer", tooth: "9", color: light, note: "done" },
    ],
  },
};

export const fillingsAndCanals: Mouth = {
  name: "Fillings on different surfaces and root canals",
  content: {
    treatments: [
      { kind: "filling", tooth: "2", surfaces: "O", ...done },
      { kind: "filling", tooth: "3", surfaces: "MOD", ...planned },
      { kind: "filling", tooth: "5", surfaces: "V", ...planned },
      { kind: "filling", tooth: "7", surfaces: "M", ...done },
      { kind: "filling", tooth: "8", surfaces: "MIF", ...planned },
      { kind: "filling", tooth: "9", surfaces: "DL", ...elsewhere },
      { kind: "filling", tooth: "11", surfaces: "V", ...done },
      { kind: "filling", tooth: "14", surfaces: "MODBL", ...done },
      { kind: "filling", tooth: "18", surfaces: "OB", ...done },
      { kind: "filling", tooth: "28", surfaces: "L", ...planned },
      { kind: "filling", tooth: "31", surfaces: "L5", ...planned },
      { kind: "rootCanal", tooth: "4", ...done },
      { kind: "rootCanal", tooth: "10", ...planned },
      { kind: "rootCanal", tooth: "19", ...done },
      { kind: "buildup", tooth: "19", ...done },
      { kind: "rootCanal", tooth: "30", ...planned },
      { kind: "buildup", tooth: "30", ...planned },
      { kind: "watch", tooth: "15", ...planned },
    ],
    labels: [{ text: "cold: 19", color: "#000000", at: { x: 8, y: 288 } }],
    drawings: [
      {
        color: "#c60000",
        points: [
          { x: 300, y: 262 },
          { x: 312, y: 274 },
          { x: 324, y: 270 },
          { x: 330, y: 260 },
        ],
      },
    ],
  },
};

export const movedTeeth: Mouth = {
  name: "Movements: shift, tip, rotate",
  content: {
    teeth: [
      { kind: "missing", tooth: "19" },
      { kind: "moved", tooth: "18", tipM: 20, shiftM: 4 },
      { kind: "moved", tooth: "20", tipM: -10, shiftM: -2 },
      { kind: "moved", tooth: "14", shiftO: 4 },
      { kind: "moved", tooth: "6", shiftO: -6, shiftB: 2 },
      { kind: "moved", tooth: "10", rotate: 40 },
      { kind: "moved", tooth: "8", tipB: 15 },
      { kind: "moved", tooth: "25", rotate: -35 },
      { kind: "moved", tooth: "26", shiftB: -2, tipB: -15 },
      { kind: "moved", tooth: "32", tipM: 60, shiftO: -11 },
      { kind: "moved", tooth: "4", rotate: 90 },
    ],
    treatments: [
      { kind: "crown", tooth: "18", ...planned },
      { kind: "rootCanal", tooth: "20", ...done },
      { kind: "filling", tooth: "4", surfaces: "MO", ...done },
      { kind: "extraction", tooth: "32", ...planned },
    ],
  },
};

const silver: Color = "#b4b4b4";
const upperArch = ["4", "5", "6", "7", "8", "9", "10", "11", "12", "13"] as const;
const lowerArch = ["20", "21", "22", "23", "24", "25", "26", "27", "28", "29"] as const;

export const orthoTeeth: Mouth = {
  name: "Ortho: brackets and wires",
  content: {
    isOrtho: true,
    teeth: [{ kind: "moved", tooth: "7", rotate: 20, shiftO: -2 }],
    treatments: [
      ...onEach([...upperArch, ...lowerArch], (tooth) => ({ kind: "bracket", tooth, color: silver })),
      { kind: "crown", tooth: "30", ...done },
    ],
    wires: [upperArch, lowerArch].flatMap((arch) => [
      ...arch.map((tooth) => ({ kind: "inBracket", tooth, color: silver }) as const),
      ...arch.slice(1).map((to, index) => ({ kind: "wire", from: arch[index] ?? to, to, color: "#5f6b7a" }) as const),
    ]),
  },
};

/** A practice may choose any color, also those that teeth and ground have. */
export const unusualColors: Mouth = {
  name: "White, black, yellow and pink",
  content: {
    treatments: [
      ...(["#ffffff", "#000000", "#ffff00", "#ffc0cb"] as const).flatMap((color, index): Treatment[] => {
        const at = (from: number) => `${from + index}` as ToothId;
        return [
          { kind: "crown", tooth: at(2), color },
          { kind: "filling", tooth: at(12), surfaces: "MODV", color },
          { kind: "rootCanal", tooth: at(18), color },
          { kind: "buildup", tooth: at(18), color },
          { kind: "sealant", tooth: at(28), color },
        ];
      }),
    ],
  },
};

/** Fillings at the neck, on the cheek's side and on the tongue's. And L beside it: on lower premolars a bar. */
export const atTheNeck: Mouth = {
  name: "Class V on both sides, and L",
  content: {
    treatments: [
      ...onEach(["2", "3", "4", "5", "6", "7", "8"], (tooth) => ({
        kind: "filling",
        tooth,
        surfaces: "VL5",
        ...planned,
      })),
      ...onEach(["9", "11", "12", "13", "14", "15"], (tooth) => ({ kind: "filling", tooth, surfaces: "L", ...done })),
      ...onEach(["25", "27", "28", "29", "30", "31"], (tooth) => ({
        kind: "filling",
        tooth,
        surfaces: "VL5",
        ...done,
      })),
      ...onEach(["18", "19", "20", "21", "22", "24"], (tooth) => ({
        kind: "filling",
        tooth,
        surfaces: "L",
        ...planned,
      })),
    ],
  },
};

export const mouths: readonly Mouth[] = [
  mixedTeeth,
  missingTeeth,
  crownsAndBridge,
  fillingsAndCanals,
  movedTeeth,
  orthoTeeth,
  unusualColors,
  atTheNeck,
];
