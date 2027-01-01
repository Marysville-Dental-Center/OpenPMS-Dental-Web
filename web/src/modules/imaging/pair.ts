// SPDX-License-Identifier: AGPL-3.0-or-later
// How the display image of an X-ray was made from its 16-bit original, in words. After DocumentPairs.cs (DocumentPairText).
import type { Schemas } from "../../api/types";

type Made = Pick<Schemas["DocumentPair"], "Rendering" | "Adjustments">;

const FLIPPED: Record<string, string> = {
  h: "mirrored left to right",
  v: "mirrored top to bottom",
  both: "mirrored both ways",
};

/** `Adjustments`: "rotate=90;flip=h;sharpen=2", as the sensor's software has sent it. */
function partsOf(adjustments: string) {
  const parts = adjustments.split(";").map((part) => {
    const [name = "", ...value] = part.split("=");
    return { name: name.trim(), value: value.join("=").trim() };
  });
  const turned = parts.flatMap(({ name, value }) =>
    name === "rotate" && value !== "0" ? [`rotated ${value} degrees`] : [],
  );
  const flipped = parts.flatMap(({ name, value }) => (name === "flip" ? (FLIPPED[value] ?? []) : []));
  const others = parts.filter(
    ({ name }) => name !== "" && name !== "rotate" && name !== "flip" && !name.endsWith("..."),
  );
  return {
    orientation: [...turned, ...flipped].join(" and "),
    others: others.map(({ name, value }) => `${name} ${value}`.trim()),
  };
}

const RENDERED: Record<string, string> = {
  "vendor8-hd": "Enhanced image from the sensor software (High Definition)",
  vendor8: "Enhanced image from the sensor software",
  window8: "Plain 8-bit view of the 16-bit image, made by the sensor's TWAIN source",
};
export const madeWords = ({ Rendering = "" }: Made): string =>
  RENDERED[Rendering.trim()] ?? "Image from the sensor software";

/** Why the two don't lie alike. Empty: they do. */
export function turnedWords({ Adjustments = "" }: Made): string {
  const { orientation } = partsOf(Adjustments);
  return orientation && `The display image was ${orientation} by the sensor software.`;
}

/** For who asks the support: the names as they came. */
export function renderingWords({ Rendering = "", Adjustments = "" }: Made): string {
  const { orientation, others } = partsOf(Adjustments);
  return [Rendering.trim() || "not reported", ...others, orientation].filter(Boolean).join(", ");
}
