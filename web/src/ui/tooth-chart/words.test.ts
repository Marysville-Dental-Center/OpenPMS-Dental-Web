// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { mouths } from "./try/mouths";
import { chartWords, otherWords } from "./words";

test("says of each tooth what is drawn on it", () => {
  const words = chartWords({
    teeth: [
      { kind: "missing", tooth: "4" },
      { kind: "moved", tooth: "8", rotate: -10, shiftM: 1.5 },
    ],
    treatments: [
      { kind: "filling", tooth: "3", surfaces: "MOL5", color: "#c60000", note: "planned" },
      { kind: "bridge", tooth: "4", color: "#c60000" },
    ],
  });
  expect(words).toEqual([
    { tooth: "3", name: "Tooth 3", says: ["filling mesial, occlusal, lingual at the gum line (planned)"] },
    { tooth: "4", name: "Tooth 4", says: ["missing", "part of a bridge or denture"] },
    { tooth: "8", name: "Tooth 8", says: ["rotated counterclockwise 10 degrees, shifted mesially 1.5 mm"] },
  ]);
});

test("leaves out nothing that is drawn", () => {
  for (const { name, content } of mouths) {
    const drawn = [...(content.teeth ?? []), ...(content.treatments ?? []), ...(content.wires ?? [])].length;
    expect(
      chartWords(content).flatMap((tooth) => tooth.says),
      name,
    ).toHaveLength(drawn);
  }
  const at = { x: 0, y: 0 };
  expect(
    otherWords({ labels: [{ text: "note", color: "#000000", at }], drawings: [{ color: "#000000", points: [at] }] }),
  ).toEqual(["Text: note", "1 drawing"]);
});
