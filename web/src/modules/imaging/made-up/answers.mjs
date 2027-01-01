// SPDX-License-Identifier: AGPL-3.0-or-later
// Imaging for the made-up web server (dev/world.mjs).
import { needs, refuse, routes } from "../../../../dev/world.mjs";
import { imagesAnswer, lists, savesOf } from "./images.mjs";
import { beginSharing, drawnSide } from "./sharing.mjs";

export { lists };
export const rights = [
  "ImageExport",
  "ImageEdit",
  "ImageCreate",
  "ImageDelete",
  "SignedImageEdit",
  "ImageSignatureCreate",
  "ImageAdjustPresets",
  "ImageShare",
];
/** With a later server: before and afters that make themselves, and sharing with the patient. */
export const features = [["/imageshares", "ImageShares"]];
export const without = { "Dr. Example": rights };
export const looks = [
  "/patients/912/images",
  "/patients/912/images?comparison=41",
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
  {
    name: "Share with patient",
    address: "/patients/912/images?document=912003",
    steps: [
      `(() => {
        const button = [...document.querySelectorAll("main button")].find((one) => one.textContent.trim() === "Share with patient...");
        button?.click();
        return Boolean(button);
      })()`,
      `document.querySelector("[data-panel] img")`,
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
  const sharing = beginSharing(patients);
  return (asked) => {
    const drawn = sharingAnswer(sharing, asked, patients);
    if (drawn) return drawn;
    const made = imagesAnswer(asked.method, asked.url, patients);
    if (made === null) throw refuse(404, "not_found", "There is no such image");
    if (made?.refused) throw refuse(made.refused, made.code, made.title);
    return made ? (made.bytes ? made : { body: made }) : others(asked);
  };
}

/** What the later server has beside the others; undefined for all else. */
function sharingAnswer(sharing, { method, url, session, body }, patients) {
  const query = url.searchParams;
  if (method === "POST" && url.pathname === "/api/v1/imageshares/Save")
    return { body: sharing.save(body, (right) => needs(session, right), refuse) };
  if (method !== "GET") return undefined;
  const [, kind, number] = /^\/api\/v1\/(imagesmodules|documents)\/(\d+)(?:\/File)?$/.exec(url.pathname) ?? [];
  // What the patient would get of a single image is here the image itself.
  if (kind === "documents" && query.get("Drawn") === "Comparison") {
    const frame = query.get("Frame")?.split(",").map(Number);
    const picture = drawnSide(Number(number), { frame, longest: Number(query.get("Longest") ?? 1280) });
    return picture && { bytes: Buffer.from(picture), type: "image/svg+xml" };
  }
  const parts = kind === "imagesmodules" && sharing.parts(Number(number), query);
  if (!parts) return undefined;
  const { Images: _, ...module } = imagesAnswer(method, url, patients) ?? {};
  return { body: { ...module, ...parts } };
}
