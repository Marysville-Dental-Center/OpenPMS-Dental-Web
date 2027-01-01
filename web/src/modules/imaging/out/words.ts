// SPDX-License-Identifier: AGPL-3.0-or-later
// What a file is called that leaves the program, what stands above an image on paper, and what is said of what isn't drawn here yet.
import type { Schemas } from "../../../api/types";
import { nameOf } from "../../../app/patient";
import { shortDate } from "../../../ui/dates";
import type { MountAnswer, MountedDocument } from "../answers";
import { dayOf } from "../categories";
import { teethWords } from "../teeth";
import type { Item } from "./asShown";
import type { FileType } from "./canvas";

type Drawing = Schemas["ImageDrawingShown"];

/** The day that counts for the right to export it. */
export const dayOfItem = (item: Item): string => dayOf(item.is === "mount" ? item.mount.Mount : item.document);

const endingOf = (name: string) => /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? "";
export const isTiff = ({ FileName = "" }: Pick<MountedDocument, "FileName">): boolean =>
  /^tiff?$/.test(endingOf(FileName));

/** Named as it is stored, like the Windows app does it, and of the kind that the browser can write. */
export function fileOf(item: Item, isAsTiff = false): { name: string; type: FileType } {
  if (item.is === "mount") {
    const { Description } = item.mount.Mount;
    const name = [Description?.replace(/[\\/:*?"<>|\s]+/g, " ").trim() || "Mount", dayOfItem(item)].join(" ");
    return { name: `${name.trim()}.jpg`, type: "image/jpeg" };
  }
  const { FileName = "", DocNum } = item.document;
  const name = FileName.replace(/\.[^.]*$/, "") || `Image ${DocNum}`;
  if (isAsTiff) return { name: `${name}.tif`, type: "image/tiff" };
  const isPng = /^(png|gif|bmp)$/.test(endingOf(FileName));
  return isPng ? { name: `${name}.png`, type: "image/png" } : { name: `${name}.jpg`, type: "image/jpeg" };
}

/** How many drawings and findings of the image analysis belong to it. The scale isn't one that somebody sees. */
export function countDrawn(drawings: readonly Drawing[], docNum?: number): number {
  const isIts = (one: Drawing) => docNum === undefined || Boolean(one.MountNum) || one.DocNum === docNum;
  return drawings.filter((one) => one.DrawType !== "ScaleValue" && isIts(one)).length;
}
export const notDrawnWords = (count: number): string =>
  count === 1
    ? "What was drawn or found on it doesn't show here yet, so it will be missing. The Windows app has it in."
    : `The ${count} things that were drawn or found on it don't show here yet, so they will be missing. The Windows app has them in.`;

export interface Heads {
  patient: Pick<Schemas["Patient"], "LName" | "FName" | "Preferred" | "MiddleI" | "Birthdate">;
  providers: readonly Pick<Schemas["Provider"], "ProvNum" | "FName" | "LName" | "Suffix">[];
  toothNumbers: number;
}

/** A mount always has a heading, an image when its Info says so. */
export const hasHeading = (item: Item): boolean => item.is === "mount" || item.document.PrintHeading === true;

/** ControlImageDisplay.cs, printDocument_PrintPage; Providers.cs, GetFormalName. */
export function headingOf(item: Item, { patient, providers, toothNumbers }: Heads): string[] {
  const about: MountAnswer["Mount"] | MountedDocument = item.is === "mount" ? item.mount.Mount : item.document;
  const { LName = "", FName = "", Preferred = "", MiddleI = "", Birthdate } = patient;
  const provider = providers.find((one) => about.ProvNum && one.ProvNum === about.ProvNum);
  const teeth = item.is === "mount" ? "" : teethWords(item.document.ToothNumbers, toothNumbers);
  return [
    nameOf({ LName, FName, Preferred, MiddleI }),
    Birthdate ? `DOB: ${shortDate(Birthdate)}` : "",
    shortDate(dayOf(about)),
    provider
      ? [[provider.FName, provider.LName].filter(Boolean).join(" "), provider.Suffix].filter(Boolean).join(", ")
      : "",
    about.Description ?? "",
    teeth.replace(/^(Tooth|Teeth):/, "Tooth numbers:"),
  ].filter(Boolean);
}
