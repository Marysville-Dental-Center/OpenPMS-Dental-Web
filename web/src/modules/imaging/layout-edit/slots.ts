// SPDX-License-Identifier: AGPL-3.0-or-later
// The slots and texts of one mount while somebody changes its layout: where each goes, how they are numbered, what can't be saved, and what is.
// After the Windows app's FrmMountLayoutEdit.xaml.cs, FrmMountItemEdit.xaml.cs, MountSaves.cs (MountLayoutDraft) and MountSlotPlaces.cs.
import type { Schemas } from "../../../api/types";

type Whole = Schemas["MountWhole"];

/** A slot for an image, or a text. `key` is its number; below zero while it isn't saved. */
export interface Slot {
  key: number;
  Xpos: number;
  Ypos: number;
  Width: number;
  Height: number;
  RotateOnAcquire: number;
  /** As stored: American numbers with commas. */
  ToothNumbers: string;
  TextShowing: string;
  /** In points of the mount's own pixels. */
  FontSize: number;
}
export interface Layout {
  Width: number;
  Height: number;
  /** In their order; the texts, which have none, first. */
  slots: readonly Slot[];
}

/** From and to, as in the fields of the Windows app. */
export const LIMITS = {
  MountWidth: [1, 20_000],
  MountHeight: [1, 10_000],
  Xpos: [0, 20_000],
  Ypos: [0, 10_000],
  Width: [1, 20_000],
  Height: [1, 10_000],
} as const;

export const isText = ({ TextShowing }: Pick<Slot, "TextShowing">): boolean => TextShowing !== "";
/** In the order of the series, from 1 on; 0 for a text. */
export const numberOf = (slots: readonly Slot[], slot: Slot): number =>
  isText(slot) ? 0 : slots.filter((one) => !isText(one)).indexOf(slot) + 1;

/** An image beside the mount has an item of its own, which isn't a part of the layout. */
export const layoutOf = ({ Width = 1, Height = 1, Items = [] }: Whole): Layout => ({
  Width,
  Height,
  slots: Items.filter(({ ItemOrder }) => ItemOrder !== -1)
    .toSorted(
      (one, other) =>
        (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0) || (one.MountItemNum ?? 0) - (other.MountItemNum ?? 0),
    )
    .map((one) => ({
      key: one.MountItemNum ?? 0,
      Xpos: one.Xpos ?? 0,
      Ypos: one.Ypos ?? 0,
      Width: one.Width ?? 1,
      Height: one.Height ?? 1,
      RotateOnAcquire: one.RotateOnAcquire ?? 0,
      ToothNumbers: one.ToothNumbers ?? "",
      TextShowing: one.TextShowing ?? "",
      FontSize: one.FontSize ?? 0,
    })),
});

/** All of it goes together. The slots are numbered without gaps. */
export const bodyOf = (MountNum: number, { Width, Height, slots }: Layout): Schemas["MountSave"] => ({
  MountNum,
  Width,
  Height,
  Items: slots.map(({ key, ...slot }, at) => ({
    ...(key > 0 && { MountItemNum: key }),
    ...slot,
    ItemOrder: numberOf(slots, slots[at] as Slot),
  })),
});

// ---- Moved, made larger, added, numbered -----------------------------------------------------------------------------------------------

/** Within the mount; at its edge when the slot is larger than the mount (GetInside). */
const inside = (at: number, size: number, whole: number) => Math.max(0, Math.min(Math.round(at), whole - size));
export const movedTo = (slot: Slot, x: number, y: number, { Width, Height }: Layout): Slot => ({
  ...slot,
  Xpos: inside(x, slot.Width, Width),
  Ypos: inside(y, slot.Height, Height),
});
/** By its lower right corner. */
export const sizedTo = (slot: Slot, width: number, height: number, { Width, Height }: Layout): Slot => ({
  ...slot,
  Width: Math.max(1, Math.min(Math.round(width), Width - slot.Xpos)),
  Height: Math.max(1, Math.min(Math.round(height), Height - slot.Ypos)),
});

/** The last one in the order, as large as the one before, near the upper left corner. */
export function withNew(layout: Layout): { layout: Layout; key: number } {
  const { Width, Height, slots } = layout;
  const last = slots.findLast((one) => !isText(one));
  const key = Math.min(0, ...slots.map((one) => one.key)) - 1;
  const slot: Slot = {
    key,
    Xpos: Math.trunc(Width / 25),
    Ypos: Math.trunc(Height / 25),
    Width: last?.Width ?? Math.max(1, Math.trunc(Width / 4)),
    Height: last?.Height ?? Math.max(1, Math.trunc(Height / 4)),
    RotateOnAcquire: 0,
    ToothNumbers: "",
    TextShowing: "",
    FontSize: 0,
  };
  return { layout: { ...layout, slots: [...slots, slot] }, key };
}

/** One place earlier or later in the order, past the texts. The same list when there is no such place. */
export function withStep(slots: readonly Slot[], key: number, by: -1 | 1): readonly Slot[] {
  const numbered = slots.filter((one) => !isText(one));
  const at = numbered.findIndex((one) => one.key === key);
  const [now, other] = [numbered[at], numbered[at + by]];
  if (!now || !other) return slots;
  return slots.map((one) => (one === now ? other : one === other ? now : one));
}
/** Those that were clicked come first, in the order of the clicks. The rest keeps its order behind them. */
export const withOrder = (slots: readonly Slot[], clicked: readonly number[]): readonly Slot[] => [
  ...slots.filter(isText),
  ...clicked.flatMap((key) => slots.filter((one) => one.key === key && !isText(one))),
  ...slots.filter((one) => !isText(one) && !clicked.includes(one.key)),
];

// ---- What can't be saved, and what is to be said ---------------------------------------------------------------------------------------

/** Nothing of it can be seen: it lies beyond the right or the lower edge. */
export const isOutside = ({ Xpos, Ypos }: Slot, { Width, Height }: Layout): boolean =>
  Xpos > Width - 2 || Ypos > Height - 2;

const within = (value: number, [from, to]: readonly [number, number]) =>
  Number.isInteger(value) && value >= from && value <= to;
const shorten = (text: string) => (text.length > 30 ? `${text.slice(0, 30)}...` : text);
export const nameOf = (slots: readonly Slot[], slot: Slot, shown: (text: string) => string): string =>
  isText(slot) ? `The text "${shorten(shown(slot.TextShowing))}"` : `Slot ${numberOf(slots, slot)}`;

/** What stood there before and wasn't touched keeps nobody from the rest. `shown`: a text as the person may read it. */
export function faultOf(layout: Layout, stored: Layout, shown: (text: string) => string): string | null {
  const isSame = (slot: Slot, ...names: (keyof Slot)[]) => {
    const before = stored.slots.find(({ key }) => key === slot.key);
    return before !== undefined && names.every((name) => before[name] === slot[name]);
  };
  const isMountSame = layout.Width === stored.Width && layout.Height === stored.Height;
  if (!isMountSame && !(within(layout.Width, LIMITS.MountWidth) && within(layout.Height, LIMITS.MountHeight)))
    return "A mount is 1 to 20,000 wide and 1 to 10,000 high.";
  for (const slot of layout.slots) {
    const name = nameOf(layout.slots, slot, shown);
    if ((slot.Xpos < 0 || slot.Ypos < 0) && !isSame(slot, "Xpos", "Ypos"))
      return `${name} is above or left of the mount. Please drag it into the mount, then save again.`;
    if (!isSame(slot, "Xpos", "Ypos") && !(within(slot.Xpos, LIMITS.Xpos) && within(slot.Ypos, LIMITS.Ypos)))
      return `${name}: X is 0 to 20,000, and Y is 0 to 10,000.`;
    if (!isSame(slot, "Width", "Height") && !(within(slot.Width, LIMITS.Width) && within(slot.Height, LIMITS.Height)))
      return `${name} is 1 to 20,000 wide and 1 to 10,000 high.`;
    if (isText(slot) && !(slot.FontSize > 0) && !isSame(slot, "TextShowing", "FontSize"))
      return `${name}: please enter a font size.`;
  }
  return null;
}

/** What a text can have filled in for the patient (FrmMessageReplacements.xaml.cs, those of a mount). */
export const FIELDS = [
  ["NameFL", "First 'Preferred' Middle Last"],
  ["NameLF", "Last, 'Preferred' First Middle"],
  ["PatNum", "The patient's account number"],
  ["ChartNumber", "The patient's chart number"],
  ["Birthdate", "The patient's birthdate"],
  ["MountDate", "Date of the mount"],
  ["MountDescript", "Description of the mount"],
  ["MountProv", "Provider of the mount, First Last Suffix"],
  ["SubscriberID", "Of the patient's primary insurance"],
  ["OfficeName", "The practice or clinic name"],
  ["OfficePhone", "The practice or clinic phone number"],
] as const;

/** Whoever may not see a birth date or a Social Security number can't have it filled in either (Patients.FieldMask.cs). */
export function hiddenFieldFault(
  text: string,
  { birthdate, ssn }: { birthdate: boolean; ssn: boolean },
): string | null {
  const named = [
    birthdate && /\[Birthdate(_yyyyMMdd)?\]/i.test(text) && "the birth date",
    ssn && /\[SSN\]/i.test(text) && "the Social Security number",
  ].filter(Boolean);
  return named.length > 0
    ? `This text names ${named.join(" and ")}, which you may not see. Ask somebody who may, or take it out.`
    : null;
}
