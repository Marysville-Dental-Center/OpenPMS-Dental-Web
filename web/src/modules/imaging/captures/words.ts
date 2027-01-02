// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page says of an X-ray that waits for a person (docs/helper.md, "Images that couldn't be filed"). The web server decides where it
// would go; here it is only put into words.

import type { Capture, CapturePlan, CaptureWay } from "../../../api/captures";
import { ApiError } from "../../../api/client";
import type { PatientRow } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { shortDate } from "../../../ui/dates";

/** After so many days somebody should have looked. */
export const LATE = 7;
/** The longest reasons, as the web server takes them: that of a discarded image stands in one text with the words of the image. */
export const LONGEST = { Reassign: 1000, Discard: 600 } as const;

/** So many days from one to the other. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Why it isn't in a chart, as far as the helper knows. */
export const cameWords = ({ Came }: Capture): string =>
  ({
    Asked: "It wasn't filed by itself",
    Extra: "One more than asked for",
    Late: "It came after the end of the series",
    Again: "Handed over again, perhaps of the patient before",
  })[Came];

/** What it was taken for. */
export const takenFor = ({
  MountNum,
  SlotNumber,
  IsAfterLastSlot = false,
}: Pick<Capture, "MountNum" | "SlotNumber" | "IsAfterLastSlot">): string => {
  if (MountNum === null) return "Single image";
  if (SlotNumber !== null) return `Mount, slot ${SlotNumber}`;
  return IsAfterLastSlot ? "Beside a mount, as an extra" : "Mount, slot unknown";
};

/** `mount`: its description, as soon as it is known. */
export function placeWords({ To, Why }: CapturePlan, { SlotNumber }: Capture, mount: string | undefined): string {
  const inMount = mount ? `the mount "${mount}"` : "its mount";
  const slot = SlotNumber === null ? "its slot" : `slot ${SlotNumber}`;
  if (Why === "InChart") return "It is in the chart already. Assign makes no second one, and it waits no more.";
  if (To === "Slot") return `Into ${slot} of ${inMount}. It is still empty.`;
  if (To === "Beside") {
    const why: Record<string, string> = {
      SlotTaken: `${slot} has an image by now`,
      SlotGone: `${slot} isn't in it any more`,
      SlotUnknown: "nobody knows for which slot it was taken",
      AfterLastSlot: "it is an extra, taken after the last slot",
      OneMore: "it is one more than was asked for, so nobody knows what it shows",
    };
    return `Beside ${inMount}, not in a slot${Why && why[Why] ? `: ${why[Why]}` : ""}.`;
  }
  const why: Record<string, string> = {
    MountGone: "its mount isn't there any more",
    MountOfOtherPatient: "its mount is another patient's now",
  };
  return `A single image${Why && why[Why] ? `, as ${why[Why]}` : ""}.`;
}

/** Whether somebody has to say that it is wanted as it is. */
export const isPart = ({ MissingRows }: Capture): boolean => MissingRows !== 0;
export const partWords = ({ MissingRows }: Capture): string =>
  MissingRows === null
    ? "Nobody knows whether rows of this image are missing, as the sensor didn't say how many there are. Look at it closely."
    : `The image is incomplete: ${MissingRows === 1 ? "1 row is" : `${MissingRows} rows are`} missing.`;

/** Two patients can have one name. The birth date tells them apart, and where there is none the number does. */
export const aboutPerson = ({ Birthdate, Age, PatNum, PatStatus }: PatientRow): string =>
  [
    Birthdate ? `Born ${shortDate(Birthdate)}` : "No birth date",
    Birthdate && Age ? `${Age} years` : "",
    `#${PatNum}`,
    PatStatus && PatStatus !== "Patient" ? PatStatus : "",
  ]
    .filter(Boolean)
    .join(" · ");

// ---- When it didn't work ----------------------------------------------------------------------------------------------------------------

export const wayWords: Record<CaptureWay["way"], { name: string; done: string }> = {
  Assign: { name: "Assign", done: "filed" },
  Reassign: { name: "Reassign", done: "filed for the other patient" },
  Discard: { name: "Discard", done: "discarded" },
};

const refusals: Record<string, string> = {
  plan_changed: "Nothing was filed. It goes to another place now. Look at it, then press again.",
  incomplete:
    "Nothing was filed. Rows of this image are missing, or nobody knows. Say below that it is wanted as it is.",
  category_missing: "Nothing was filed. Choose a category.",
  patient_unknown: "Nobody knows whose image this is. Give it to a patient yourself, with Reassign.",
  same_patient: "The image was taken for this patient. Use Assign.",
  reason_missing: "Type the reason.",
  patient_deleted: "Nothing was filed. This patient was deleted. Give the image to another one, with Reassign.",
};

/** `no_file`: why no file can be made of it, in the web server's words. */
export function refusalWords(error: unknown): string {
  if (error instanceof ApiError) {
    const own = refusals[error.code];
    if (own) return own;
    if (error.code === "no_file") {
      const { Why } = error.problem as { Why?: string };
      return `No file can be made of this image, so it still waits.${Why ? ` ${Why}` : ""}`;
    }
  }
  const { title, text } = troubleOf(error);
  return `The image still waits. ${title}${/[.!?]$/.test(title) ? "" : "."} ${text}`.trim();
}
