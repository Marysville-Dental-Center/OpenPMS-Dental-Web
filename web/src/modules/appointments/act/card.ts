// SPDX-License-Identifier: AGPL-3.0-or-later
// The card with the coming visits of a patient, or of the whole family (pd2_PrintApptCard in ControlAppt.cs).
import type { Schemas } from "../../../api/types";
import type { Lists } from "../../../app/lists";
import { type Address, addressLines, senderOf } from "../../../app/post/post";
import type { Filled, SheetField } from "../../../app/sheets/drawing";
import { type Day, timeText } from "../../../ui/dates";
import { minutesOf } from "../book/answers";
import { dayIn } from "../reach/message";

type Shown = Schemas["PatientAppointmentShown"];

/** Only those from tomorrow on: who is here today needs no card for it. */
export const comingOf = (items: readonly Shown[], today: Day): readonly Shown[] =>
  items.filter((one) => one.AptStatus === "Scheduled" && (one.AptDateTime?.slice(0, 10) ?? "") > today);

/** "Ines: 2/3/2027 9:00 AM". A long name is cut, so that the time stays on the card. */
export const visitLine = (FName: string, { AptDateTime }: Shown): string =>
  `${FName.slice(0, 15)}: ${dayIn((AptDateTime ?? "").slice(0, 10), "d")} ${timeText(minutesOf(AptDateTime ?? ""))}`;

export function cardSheet(
  lines: readonly string[],
  to: { name: string; address: Address },
  ClinicNum: number | null,
  lists: Lists<"Prefs" | "Clinics">,
): Filled {
  const sender = senderOf(ClinicNum, lists);
  const text = (FieldValue: string, XPos: number, YPos: number, Width: number, Height: number, more: SheetField) => ({
    FieldType: "OutputText" as const,
    FieldValue,
    XPos,
    YPos,
    Width,
    Height,
    ...more,
  });
  return {
    Sheet: { SheetType: "LabelPatient", FontName: "Arial", FontSize: 9, Width: 850, Height: 1100 },
    Fields: [
      text(sender.name, 60, 60, 240, 15, { FontSize: 9, FontIsBold: true }),
      text(sender.lines.filter(Boolean).join("\n"), 60, 75, 240, 90, { FontSize: 8 }),
      text(["Appointment Reminders:", "", ...lines].join("\n"), 40, 180, 250, 300, { FontSize: 9 }),
      text([to.name, ...addressLines(to.address)].join("\n"), 300, 240, 300, 100, { FontSize: 11 }),
    ],
  };
}
