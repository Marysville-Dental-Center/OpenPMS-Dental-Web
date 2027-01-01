// SPDX-License-Identifier: AGPL-3.0-or-later
// Imaging for the made-up web server (dev/world.mjs).
import { needs, refuse, routes } from "../../../../dev/world.mjs";
import { imagesAnswer, lists, savesOf } from "./images.mjs";

export { lists };
export const rights = ["ImageExport", "ImageEdit", "ImageCreate", "ImageDelete", "ImageAdjustPresets"];
export const without = {
  "Dr. Example": ["ImageExport", "ImageEdit", "ImageCreate", "ImageDelete", "ImageAdjustPresets"],
};
export const looks = [
  "/patients/912/images?mount=912",
  "/patients/912/images?document=912001",
  "/images/912001",
  "/images/912705",
];

export function begin(world) {
  const { patients } = world;
  const others = routes({
    ...savesOf(world),
    "POST /audit/trail/Lines": ({ session, body: { Lines } }) => {
      if (Lines.some((line) => line.Kind === "ImageExported")) needs(session, "ImageExport");
    },
  });
  return (asked) => {
    const made = imagesAnswer(asked.method, asked.url, patients);
    if (made === null) throw refuse(404, "not_found", "There is no such image");
    if (made?.refused) throw refuse(made.refused, made.code, made.title);
    return made ? (made.bytes ? made : { body: made }) : others(asked);
  };
}
