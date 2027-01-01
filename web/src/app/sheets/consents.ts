// SPDX-License-Identifier: AGPL-3.0-or-later
// The button Consent of the Chart and of the Treatment Plan: the practice's consent forms, each by its name. Without any it is the one that every
// practice has, as in the Windows app.
import type { MenuEntry, MenuMore } from "../../ui/Menu";
import type { ListRows } from "../lists";

export interface ConsentForm {
  /** Null: the one that comes with the program. */
  SheetDefNum: number | null;
  name: string;
}

export function consentForms(
  layouts: readonly Pick<ListRows["SheetDefs"], "SheetDefNum" | "SheetType" | "Description">[],
): readonly ConsentForm[] {
  const own = layouts
    .filter((one) => one.SheetType === "Consent")
    .map(({ SheetDefNum, Description }) => ({ SheetDefNum, name: Description }))
    .sort((one, other) => one.name.localeCompare(other.name, "en-US", { sensitivity: "base" }));
  return own.length > 0 ? own : [{ SheetDefNum: null, name: "Extraction Consent" }];
}

/** One form opens at once; of several one chooses in the same menu. */
export function consentEntry(
  forms: readonly ConsentForm[],
  onOpen: (SheetDefNum: number | null) => void,
): MenuEntry | MenuMore {
  const entries = forms.map(({ SheetDefNum, name }) => ({ text: name, onSelect: () => onOpen(SheetDefNum) }));
  const [only] = entries;
  return entries.length === 1 && only ? { ...only, text: "Consent", note: only.text } : { text: "Consent", entries };
}
