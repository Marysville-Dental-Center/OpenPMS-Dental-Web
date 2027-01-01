// SPDX-License-Identifier: AGPL-3.0-or-later
// What the program knows of the kinds of fields, and the page doesn't guess: where an answer can belong in the chart, which choices it has there, and
// what a new field begins with. The server after 1.0.0 tells it. Until the specification has the operation these types stand here, and the page says
// in words what waits for it.
import { ApiError } from "../../../../api/client";
import { PATHS } from "../../../../api/paths";
import type { Schemas } from "../../../../api/types";
import { useApi } from "../../../../app/data";
import type { FieldDef } from "./draft";

export interface Link {
  /** "" for none. */
  DbLink: string;
  Label: string;
  /** "allergy:" and "problem:": behind it comes the name from the practice's list. */
  NeedsName: boolean;
  Choices: readonly { Shown: string; Stored: string }[];
  /** All that can be stored there; empty where anything can. */
  StoredValues: readonly string[];
  CanAutoImport: boolean;
  CanPrefillFromGuar: boolean;
  CanBeRequired: boolean;
  Fields?: readonly Schemas["EFormFieldDefSave"][];
}
export interface FieldKind {
  FieldType: Schemas["EnumEFormFieldType"];
  New: Schemas["EFormFieldDefSave"];
  SignerNames?: readonly string[];
  Links: readonly Link[];
}
export interface Kind {
  FieldTypes: readonly FieldKind[];
  Words: readonly string[];
  MinorCondition: string;
}

const operation = "getEFormKind";
type Read = (
  name: string,
  inputs: object,
  options: { isOn: boolean },
) => { data: { data: Kind } | undefined; error: unknown; refetch: () => Promise<unknown> };

export interface Kinds {
  kind: Kind | null;
  /** Why there is none, for a person. Empty while it is read. */
  why: string;
  /** It can't be read just now, and may be the next time. */
  retry?: () => void;
}
export const later = "It comes with the next version of the server.";

export function useKinds(): Kinds {
  const isServed = Object.hasOwn(PATHS, operation);
  const answer = (useApi as unknown as Read)(operation, {}, { isOn: isServed });
  if (answer.data) return { kind: answer.data.data, why: "" };
  const isOlder = answer.error instanceof ApiError && answer.error.status === 404;
  if (!isServed || isOlder) return { kind: null, why: later };
  if (!answer.error) return { kind: null, why: "" };
  return { kind: null, why: "It couldn't be read.", retry: () => void answer.refetch() };
}

export const kindFor = (kind: Kind | null, { FieldType }: FieldDef): FieldKind | undefined =>
  kind?.FieldTypes.find((one) => one.FieldType === FieldType);
/** The one that the field has. Nothing for one that the program doesn't offer, or not any more. */
export function linkOf(of: FieldKind | undefined, { DbLink = "" }: FieldDef): Link | undefined {
  return (
    of?.Links.find((one) => !one.NeedsName && one.DbLink === DbLink) ??
    of?.Links.find((one) => one.NeedsName && DbLink.startsWith(one.DbLink))
  );
}
