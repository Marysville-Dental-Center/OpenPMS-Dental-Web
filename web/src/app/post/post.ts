// SPDX-License-Identifier: AGPL-3.0-or-later
// Labels and postcards to those of a list: where each stands on the paper, in hundredths of an inch, as the old windows placed them
// (pdLabels_PrintPage and pdCards_PrintPage in FormConfirmList.cs and FormRecallList.cs).
import { phoneText } from "../../ui/phone";
import { isPrefOn, type Lists, prefOf } from "../lists";
import type { Filled, SheetField } from "../sheets/drawing";

type Needed = Lists<"Prefs" | "Clinics">;

export interface Address {
  Address: string;
  Address2: string;
  City: string;
  State: string;
  Zip: string;
}

/** One label, or one card. */
export interface Piece {
  key: string;
  /** "Ines Demo", "Demo Household" */
  name: string;
  address: Address;
  /** Whose address stands above the text of a card. */
  ClinicNum: number | null;
  /** The text of a card, filled. */
  body: string;
}
export interface LeftOut {
  key: string;
  name: string;
  why: string;
}

/** An empty part leaves nothing behind: no comma without a city, and no line. */
export function addressLines({ Address, Address2, City, State, Zip }: Address): readonly string[] {
  const place = [City, [State, Zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [Address, Address2, place].map((line) => line.trim()).filter(Boolean);
}
/** What can't be delivered isn't printed. */
export const hasAddress = (one: Address | undefined): one is Address =>
  one !== undefined && one.Address.trim() !== "" && (one.City.trim() !== "" || one.Zip.trim() !== "");

const text = (
  FieldValue: string,
  XPos: number,
  YPos: number,
  Width: number,
  Height: number,
  more: SheetField = {},
) => ({
  FieldType: "OutputText" as const,
  FieldValue,
  XPos,
  YPos,
  Width,
  Height,
  ...more,
});
const inParts = <One>(all: readonly One[], size: number): One[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, at) => all.slice(at * size, (at + 1) * size));

// ---- Labels: three beside each other and ten below each other --------------------------------------------------------------------------

export const onSheet = 30;
const label = { left: 50, width: 275, height: 100, across: 3 };

/** The first `free` of the first sheet are used already. The recall list began a little higher than the others. */
export function labelSheets(pieces: readonly Piece[], free: number, top: number): readonly Filled[] {
  if (pieces.length === 0) return [];
  return inParts<Piece | null>([...Array.from({ length: free }, () => null), ...pieces], onSheet).map((sheet) => ({
    Sheet: { SheetType: "LabelPatient", FontName: "Arial", FontSize: 11, Width: 850, Height: 1100 },
    Fields: sheet.flatMap((piece, at) => {
      if (!piece) return [];
      const lines = [piece.name, ...addressLines(piece.address)];
      const isLong = lines.length > 3 || lines.some((line) => line.length > 32);
      const x = label.left + (at % label.across) * label.width;
      const y = top + Math.floor(at / label.across) * label.height;
      return [text(lines.join("\n"), x, y, label.width - 15, label.height, { FontSize: isLong ? 9 : 11 })];
    }),
  }));
}

// ---- Postcards: one, three or four on a sheet --------------------------------------------------------------------------------------------

/** Any other stored number counts as three, as the Windows app takes it (PostcardSheets). */
const layoutOf = (perSheet: number) =>
  perSheet === 1
    ? // 7 by 5 inches, a paper of its own
      { places: [[0, 0]], paper: { Width: 500, Height: 700, IsLandscape: true }, addressWidth: 360 }
    : perSheet !== 4
      ? { places: [0, 366, 732].map((y) => [0, y]), paper: { Width: 850, Height: 1100 }, addressWidth: 480 }
      : {
          places: [0, 425].flatMap((y) => [0, 550].map((x) => [x, y])),
          paper: { Width: 850, Height: 1100, IsLandscape: true },
          addressWidth: 215,
        };

/** The sender: the clinic, or the practice where there is none. */
export function senderOf(
  ClinicNum: number | null,
  { Prefs, Clinics }: Needed,
): { name: string; lines: readonly string[] } {
  const clinic = isPrefOn(Prefs, "EasyNoClinics") ? undefined : Clinics.find((one) => one.ClinicNum === ClinicNum);
  if (clinic) return { name: clinic.Description, lines: [...addressLines(clinic), phoneText(clinic.Phone)] };
  const pref = (name: string) => prefOf(Prefs, name);
  const practice = {
    Address: pref("PracticeAddress"),
    Address2: pref("PracticeAddress2"),
    City: pref("PracticeCity"),
    State: pref("PracticeST"),
    Zip: pref("PracticeZip"),
  };
  return { name: pref("PracticeTitle"), lines: [...addressLines(practice), phoneText(pref("PracticePhone"))] };
}

export function cardSheets(pieces: readonly Piece[], perSheet: number, lists: Needed): readonly Filled[] {
  const { places, paper, addressWidth } = layoutOf(perSheet);
  const moved = (name: string) => Math.trunc((Number(prefOf(lists.Prefs, name)) || 0) * 100);
  const [right, down] = [moved("RecallAdjustRight"), moved("RecallAdjustDown")];
  const hasSender = isPrefOn(lists.Prefs, "RecallCardsShowReturnAdd");
  return inParts(pieces, places.length).map((sheet) => ({
    Sheet: { SheetType: "LabelPatient", FontName: "Arial", FontSize: 10, ...paper },
    Fields: sheet.flatMap((piece, at) => {
      const [x = 0, y = 0] = places[at] ?? [];
      const sender = senderOf(piece.ClinicNum, lists);
      const put = (words: string, left: number, top: number, width: number, height: number, more: SheetField) =>
        text(words, right + x + left, down + y + top, width, height, more);
      return [
        ...(hasSender
          ? [
              put(sender.name, 45, 60, 270, 15, { FontSize: 9, FontIsBold: true }),
              put(sender.lines.filter(Boolean).join("\n"), 45, 75, 270, 90, { FontSize: 8 }),
            ]
          : []),
        put(piece.body, 45, 180, 250, 190, { FontSize: 10 }),
        put([piece.name, ...addressLines(piece.address)].join("\n"), 320, 240, addressWidth, 100, { FontSize: 11 }),
      ];
    }),
  }));
}
