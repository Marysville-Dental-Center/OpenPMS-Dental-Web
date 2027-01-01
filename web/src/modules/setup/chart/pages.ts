// SPDX-License-Identifier: AGPL-3.0-or-later
// Perio Setup and Graphical Perio Setup (FormPerioSetup.cs, FormPerioGraphicalSetup.cs), as a page of settings like those of Preferences.
import { number, onOff, type Page, type Row } from "../preferences/rows";

const color = (name: string, text: string): Row => ({ kind: "color", name, text });
const seconds = "Enter a number of seconds from 10 to 3600, or 0 for off.";

export const perioPage: Page = {
  id: "perio",
  name: "Perio",
  title: "Perio Setup",
  groups: [
    {
      title: "While charting",
      rows: [
        {
          kind: "text",
          name: "PerioDefaultProbeDepths",
          text: "Default probing depths",
          isApart: true,
          fault: (value) =>
            value === "" || /^\d{192}$/.test(value) ? null : "Fill out all 4 rows, 3 values for each tooth.",
        },
        onOff("PerioRecessionInsteadOfGM", 'Use the term "Recession"', {
          hint: "Goes back to Gingival Margin when hyperplasia is charted",
        }),
        number("PerioAutoSaveSeconds", "Save readings every so many seconds", 0, 3600, {
          isOwn: true,
          without: "60",
          hint: "0 is off",
          fault: (value) => (/^\d+$/.test(value) && Number(value) > 0 && Number(value) < 10 ? seconds : null),
        }),
      ],
    },
    {
      title: "Graphical Perio Setup",
      rows: [
        color("PerioColorGM", "Gingival Margin"),
        color("PerioColorCAL", "Clinical Attachment Level"),
        color("PerioColorMGJ", "Mucogingival Junction"),
        color("PerioColorFurcations", "Furcations"),
        color("PerioColorFurcationsRed", "Furcations Red"),
        color("PerioColorProbing", "Probing"),
        color("PerioColorProbingRed", "Probing Red"),
      ],
    },
  ],
};

export const chartPages: readonly { page: Page; address: string }[] = [
  { page: perioPage, address: "/setup/chart/perio" },
];

/* The usual depths: one digit for each of the 192 sites, in four rows of 16 teeth. Unfinished teeth have blanks. */

const sites = 192;
export const depthRows = ["Upper Facial", "Upper Lingual", "Lower Lingual", "Lower Facial"] as const;
const whole = (value: string): string => (value.length === sites ? value : " ".repeat(sites));

/** What stands at a tooth, by the row and the place from the patient's right. */
export const depthsAt = (value: string, row: number, place: number): string =>
  whole(value)
    .slice((row * 16 + place) * 3, (row * 16 + place) * 3 + 3)
    .trimEnd();

export function withDepths(value: string, row: number, place: number, typed: string): string {
  const at = (row * 16 + place) * 3;
  const digits = typed.replace(/\D/g, "").slice(0, 3).padEnd(3);
  const next = whole(value).slice(0, at) + digits + whole(value).slice(at + 3);
  return next.trim() === "" ? "" : next;
}
export const all323 = "323".repeat(64);
