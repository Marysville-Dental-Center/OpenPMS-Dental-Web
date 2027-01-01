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
    labels: [{ text: "cold: 19", color: "#ffffff", at: { x: 8, y: 288 } }],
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

export const mouths: readonly Mouth[] = [mixedTeeth, missingTeeth, crownsAndBridge, fillingsAndCanals, movedTeeth];

/** The same as the picture docs/screenshots/tooth-chart.png in the repository of the Windows program, to lay beside it: 926 by 858. */
export const likeWindowsPicture: ChartContent = {
  teeth: (["1", "16", "17", "32"] as const).map((tooth) => ({ kind: "missing", tooth })),
  treatments: [
    { kind: "sealant", tooth: "2", color: "#c60000" },
    { kind: "crown", tooth: "3", color: "#0000c0" },
    { kind: "filling", tooth: "14", surfaces: "MOD", color: "#0000c0" },
    { kind: "rootCanal", tooth: "19", color: "#c60000" },
    { kind: "extraction", tooth: "30", color: "#c60000" },
  ],
  colors: { text: "#000000", background: "#969199" },
};

export const selectedInWindowsPicture: readonly ToothId[] = ["3", "19"];
