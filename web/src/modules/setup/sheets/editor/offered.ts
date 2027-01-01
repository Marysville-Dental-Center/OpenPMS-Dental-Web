// SPDX-License-Identifier: AGPL-3.0-or-later
// What the program has for a kind of sheet: what can be put on it, and the layouts that come with it. The API says it with `getSheetKind`, and the page keeps no
// list, which would be old with the next version. To be exchanged once the API's specification has that operation: the forms below for its own, and `service.read`
// for `(Query) => api("getSheetKind", { Query })`. Everything else here stays.
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../../api/client";
import type { Kind } from "../sheets";
import { isDashboard } from "./dashboard";
import type { Def, FieldDef, Item } from "./draft";
import { answerOf, captionOf, own, withAutoNote } from "./forms";
import { pageSize } from "./pages";
import { newKey } from "./places";
import { usualFont } from "./rules";

type FieldType = NonNullable<FieldDef["FieldType"]>;
interface Sized {
  FieldName: string;
  Width: number;
  Height: number;
}
/** One that comes with the program. Its `SheetDef` and `Fields` are there only when one kind was asked for. */
export interface BuiltIn {
  SheetType: Kind;
  Name: string;
  Description: string;
  SheetDef?: Def;
  Fields?: readonly FieldDef[];
}
export interface SheetKind {
  BuiltIn: readonly BuiltIn[];
  SheetType: Kind;
  IsSinglePage: boolean;
  HasMobileLayout: boolean;
  CanSaveToImages: boolean;
  FieldTypes: readonly FieldType[];
  OutputTexts: readonly string[];
  InputFields: readonly string[];
  CheckBoxes: readonly { FieldName: string; Values: readonly string[] }[];
  /** `FieldName`: what a new field with this list is called, by which filling knows it. */
  ComboBoxLists: readonly { Name: string; FieldName: string; Options: readonly string[] }[];
  /** Names of lists that aren't offered while the practice hides public health, and of those that need the SNOMED codes. */
  HiddenWithPublicHealth: readonly string[];
  NeedsSnomed?: readonly string[];
  HasSnomedCodes?: boolean;
  /** Of a screening: a box for a procedure, "Proc:" and its code. */
  ProcedureBoxes?: readonly { FieldName: string; Abbreviation: string; Description: string }[];
  Grids: readonly (Sized & {
    Columns: readonly { Name: string; Heading: string; Width: number }[];
    CanChangeGrowth: boolean;
  })[];
  Specials: readonly (Sized & { IsSizeFixed: boolean; KeepsShape: boolean })[];
  ScreenCharts: readonly (Sized & { FieldValue: string })[];
  /** What can stand in a fixed text in brackets. */
  Words: readonly string[];
  HasExamWords: boolean;
}
/** Without a kind only `BuiltIn`: those of all kinds, without their fields. */
type Answer = Pick<SheetKind, "BuiltIn"> & Partial<SheetKind>;

/** `null`: the API's specification doesn't have it yet, so neither page nor web server can ask. Tests put their own here. */
export const service: { read: ((query: { SheetType?: Kind }) => Promise<Answer>) | null } = { read: null };

export const withNextServer = "This comes with the next version of the server.";

/** An older server, or a web server that doesn't know it: then it comes with the next one. Anything else is a trouble of now. */
const isOlder = (error: unknown) => error instanceof ApiError && error.status === 404;

function useAnswer(SheetType: Kind | undefined, isOn: boolean) {
  // stays: it changes only with the program's version.
  const { data, error } = useQuery({
    queryKey: ["getSheetKind", SheetType ?? ""],
    queryFn: () => (service.read as NonNullable<typeof service.read>)(SheetType ? { SheetType } : {}),
    enabled: isOn && service.read !== null,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const why =
    service.read === null || isOlder(error)
      ? withNextServer
      : error
        ? "The server doesn't say now what there is. Try it again in a moment."
        : data
          ? undefined
          : "It is still read.";
  return { data, why };
}

export interface Offered {
  kind: SheetKind | null;
  /** Why there is none. */
  why: string | undefined;
}
export function useOffered(SheetType: Def["SheetType"]): Offered {
  const { data, why } = useAnswer(SheetType, SheetType !== undefined);
  return { kind: data?.FieldTypes ? (data as SheetKind) : null, why };
}

/** The layouts of every kind that come with the program. `null`: the server doesn't say it. */
export function useBuiltIn(): { all: readonly BuiltIn[] | null; why: string | undefined } {
  const { data, why } = useAnswer(undefined, true);
  return { all: data?.BuiltIn ?? null, why };
}
/** Where one of them is looked at. */
export const addressOfBuiltIn = ({ SheetType, Name }: BuiltIn): string =>
  `/setup/forms/sheets/new?${new URLSearchParams({ kind: SheetType, name: Name })}`;
/** The one that an address names. `undefined`: it is still read, or there is none, and `why` says it. */
export function useBuiltInOf(kind = "", name = ""): { one: BuiltIn | undefined; why: string | undefined } {
  const { data, why } = useAnswer(kind as Kind, kind !== "");
  const one = data?.BuiltIn.find(({ Name }) => Name === name);
  return { one, why: why ?? (one?.Fields ? undefined : "No layout of this name comes with the program.") };
}
/** One of them with all of its fields. */
export async function readBuiltIn({ SheetType, Name }: BuiltIn): Promise<BuiltIn | undefined> {
  const answer = await service.read?.({ SheetType });
  return answer?.BuiltIn.find((one) => one.Name === Name);
}

// ---- Adding ---------------------------------------------------------------------------------------------------------------------------

/** These need no choice from the program, and every kind of paper has them. */
export const always = ["StaticText", "Line", "Rectangle", "Image"] as const;
/** What can be added of those: all, as long as the server doesn't say otherwise. */
export const mayAdd = ({ kind }: Offered, type: FieldType): boolean => kind === null || kind.FieldTypes.includes(type);

const black = -16777216;
/** How large the program begins them. */
const filledIn: Readonly<Partial<Record<FieldType, Pick<FieldDef, "Width" | "Height">>>> = {
  CheckBox: { Width: 11, Height: 11 },
  ComboBox: { Width: 155, Height: 19 },
  SigBox: { Width: 364, Height: 81 },
  SigBoxPractice: { Width: 364, Height: 81 },
};
/** For the list of a phone. It stands nowhere on the paper. */
export const newHeader = (UiLabelMobile: string, Language: string): Item => ({
  key: newKey(),
  field: { FieldType: "MobileHeader", FieldName: "", FieldValue: "", UiLabelMobile, Language },
});
/** One entry of the menu Add. */
export interface New {
  text: string;
  type: FieldType;
  FieldName?: string;
  more?: Partial<FieldDef>;
}
const boxOf = (FieldName: string, value: string): Partial<FieldDef> => ({
  RadioButtonValue: value,
  // Of an allergy or a problem the box says Yes or No on a phone.
  ...(FieldName.endsWith(":") && { UiLabelMobileRadioButton: answerOf(value) }),
});
const medical: Readonly<Record<string, string>> = { allergy: "An allergy", problem: "A problem" };
const ownNames: Readonly<Record<string, string>> = { [own]: "One of your own" };
/** The boxes that can be added: one for each value of a group. */
export const newBoxes = ({ CheckBoxes, ProcedureBoxes = [] }: SheetKind): readonly New[] => [
  ...CheckBoxes.flatMap(({ FieldName, Values }): readonly New[] => {
    const text = medical[FieldName] ?? ownNames[FieldName] ?? FieldName;
    const name = FieldName in medical ? `${FieldName}:` : FieldName;
    const [only, ...others] = Values;
    // With one value there is nothing to choose, as for a medication.
    return others.length === 0
      ? [{ text, type: "CheckBox", FieldName: name, ...(only && { more: boxOf(name, only) }) }]
      : Values.map((value) => ({
          text: `${text}: ${answerOf(value)}`,
          type: "CheckBox",
          FieldName: name,
          more: boxOf(name, value),
        }));
  }),
  ...ProcedureBoxes.map(
    ({ FieldName, Abbreviation, Description }): New => ({
      text: [Abbreviation, Description].filter(Boolean).join(", ") || FieldName,
      type: "CheckBox",
      FieldName,
    }),
  ),
];
export const newInputs = ({ InputFields }: SheetKind): readonly New[] => [
  ...InputFields.map((FieldName): New => ({ text: ownNames[FieldName] ?? FieldName, type: "InputField", FieldName })),
  {
    text: "An auto note",
    type: "InputField",
    FieldName: withAutoNote(0, "").FieldName ?? "",
    more: withAutoNote(0, ""),
  },
];
/** Why one of the program's lists can't be taken now. */
export function whyNotList(
  { HiddenWithPublicHealth, NeedsSnomed = [], HasSnomedCodes = true }: SheetKind,
  name: string,
  isHealthHidden: boolean,
): string | undefined {
  if (isHealthHidden && HiddenWithPublicHealth.includes(name)) return "Public health is hidden in this practice.";
  return !HasSnomedCodes && NeedsSnomed.includes(name)
    ? "It needs the SNOMED codes. They are imported under Code Systems."
    : undefined;
}
/** What a field gets with one of the program's lists. */
export const listOf = ({ FieldName, Options }: SheetKind["ComboBoxLists"][number]): Partial<FieldDef> => ({
  FieldName,
  FieldValue: `;${Options.join("|")}`,
});
export const newLists = ({ ComboBoxLists }: SheetKind): readonly New[] => [
  { text: "With your own choices", type: "ComboBox", more: { FieldValue: ";" } },
  ...ComboBoxLists.map((list): New => ({ text: list.Name, type: "ComboBox", more: listOf(list) })),
];
/** As the program begins one. */
export function newField(def: Def, FieldType: FieldType, FieldName = "", more: Partial<FieldDef> = {}): FieldDef {
  const size = def.FontSize || 9;
  const plain = { FieldType, FieldName, FieldValue: "", ItemColor: black, ...more };
  const isText = FieldType === "StaticText" || FieldType === "OutputText";
  const filled = filledIn[FieldType];
  if (filled) return { ...plain, IsRequired: false, TabOrder: 0, ...filled };
  // A line of its letters, and a little room.
  const line = Math.ceil(((size * 100) / 72) * 1.3);
  if (isText)
    return {
      ...plain,
      FieldValue: FieldType === "StaticText" ? "New text" : "",
      FontName: def.FontName || usualFont,
      FontSize: size,
      FontIsBold: false,
      TextAlign: "Left",
      GrowthBehavior: "None",
      IsLocked: true,
      Width: 200,
      Height: line,
    };
  if (FieldType === "InputField")
    return {
      ...plain,
      FontName: def.FontName || usualFont,
      FontSize: size,
      FontIsBold: false,
      GrowthBehavior: "None",
      IsRequired: false,
      TabOrder: 0,
      UiLabelMobile: captionOf(FieldName),
      Width: 100,
      Height: line,
    };
  // The program draws these by itself, in the size that came with them.
  if (FieldType === "Grid" || FieldType === "Special" || FieldType === "ScreenChart") {
    const made = { Width: 100, Height: 100, ...plain };
    // The legend of the tooth chart is wider than most dashboards, and nobody could make it narrower there.
    return isDashboard(def) ? { ...made, Width: Math.min(made.Width, pageSize(def).width) } : made;
  }
  return FieldType === "Line" ? { ...plain, Width: 200, Height: 0 } : { ...plain, Width: 100, Height: 100 };
}
