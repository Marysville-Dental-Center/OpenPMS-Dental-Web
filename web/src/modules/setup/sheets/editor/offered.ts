// SPDX-License-Identifier: AGPL-3.0-or-later
// What the program has for a kind of sheet: what can be put on it, and the layouts that come with it. The API says it with `getSheetKind`, and the page keeps no
// list, which would be old with the next version. To be exchanged once the API's specification has that operation: the forms below for its own, and `service.read`
// for `(Query) => api("getSheetKind", { Query })`. Everything else here stays.
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../../api/client";
import type { Kind } from "../sheets";
import type { Def, FieldDef } from "./draft";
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
  HiddenWithPublicHealth: readonly string[];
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
  const { data, error } = useQuery({
    queryKey: ["getSheetKind", SheetType ?? ""],
    queryFn: () => (service.read as NonNullable<typeof service.read>)(SheetType ? { SheetType } : {}),
    enabled: isOn && service.read !== null,
    // It changes only with the program's version.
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
/** As the program begins one. */
export function newField(def: Def, FieldType: FieldType, FieldName = ""): FieldDef {
  const size = def.FontSize || 9;
  const plain = { FieldType, FieldName, FieldValue: "", ItemColor: black };
  const isText = FieldType === "StaticText" || FieldType === "OutputText";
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
  return FieldType === "Line" ? { ...plain, Width: 200, Height: 0 } : { ...plain, Width: 100, Height: 100 };
}
