// SPDX-License-Identifier: AGPL-3.0-or-later
// Imaging for the made-up web server (dev/world.mjs).
import { needs, refuse, routes } from "../../../../dev/world.mjs";
import { imagesAnswer, lists, savesOf } from "./images.mjs";

export { lists };
export const rights = [
  "ImageExport",
  "ImageEdit",
  "ImageCreate",
  "ImageDelete",
  "SignedImageEdit",
  "ImageAdjustPresets",
];
export const without = { "Dr. Example": rights };
export const looks = [
  "/patients/912/images?mount=912",
  "/patients/912/images?document=912001",
  "/images/912001",
  "/images/912705",
];

export const opened = [
  {
    name: "Group into Mount",
    address: "/patients/912/images?document=912001",
    steps: [
      `(() => {
        const entry = [...document.querySelectorAll("[role=menuitem]")].find((one) => /^Group into Mount/.test(one.textContent));
        if (entry) entry.click();
        else [...document.querySelectorAll("main button")].find((one) => one.textContent.trim() === "More for this image")?.click();
        return Boolean(entry);
      })()`,
      `document.querySelector("[data-panel] svg[role=img] image")`,
    ],
  },
];

export function begin(world) {
  const { patients } = world;
  const others = routes({
    ...savesOf(world),
    "POST /audit/trail/Lines": ({ session, body: { Lines } }) => {
      if (Lines.some((line) => line.Kind === "ImageExported")) needs(session, "ImageExport");
    },
    "POST /audit/trail/Printing": () => undefined,
    "POST /userodprefs/Set": () => undefined,
  });
  return (asked) => {
    const made = imagesAnswer(asked.method, asked.url, patients);
    if (made === null) throw refuse(404, "not_found", "There is no such image");
    if (made?.refused) throw refuse(made.refused, made.code, made.title);
    return made ? (made.bytes ? made : { body: made }) : others(asked);
  };
}
