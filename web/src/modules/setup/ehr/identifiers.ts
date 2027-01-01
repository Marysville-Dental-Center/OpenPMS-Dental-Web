// SPDX-License-Identifier: AGPL-3.0-or-later
// The identifiers (OID) under which the practice's records go out in documents and messages (OIDInternals.cs, FormOIDRegistryInternal.cs).
import type { Schemas } from "../../../api/types";

export type IdType = Schemas["IdentifierType"];
/** In this order, which is also the last number below the root: a lab order is .1, a patient .2. */
export const idTypes: readonly IdType[] = [
  "Root",
  "LabOrder",
  "Patient",
  "Provider",
  "CqmItem",
  "Problem",
  "Appointment",
  "InsPlan",
  "Procedure",
];
export type Ids = Readonly<Record<IdType, string>>;

export const isOid = (text: string): boolean => text.length <= 64 && /^[0-2](\.(0|[1-9][0-9]*))+$/.test(text);
/** Given out by the former maker of the program. Who exchanges messages knows it, so it is never replaced by itself. */
export const isLegacy = (root: string): boolean => root.startsWith("2.16.840.1.113883.3.4337.");

export const recommended = (root: string, type: IdType): string =>
  !root ? "" : type === "Root" ? root : `${root}.${idTypes.indexOf(type)}`;
/** Set by hand: neither empty nor what the root would give. */
export const hasOwn = (ids: Ids): boolean =>
  idTypes.some((type) => type !== "Root" && ids[type] !== "" && ids[type] !== recommended(ids.Root, type));

export const withRoot = (ids: Ids, root: string, replacesOwn: boolean): Ids =>
  Object.fromEntries(
    idTypes.map((type) => {
      const isOwn = type !== "Root" && ids[type] !== "" && ids[type] !== recommended(ids.Root, type);
      return [type, isOwn && !replacesOwn ? ids[type] : recommended(root, type)];
    }),
  ) as Record<IdType, string>;

/** A root that needs no registration: 2.25 and a random UUID as one number (ITU-T X.667). */
export const freshRoot = (uuid: string = crypto.randomUUID()): string =>
  `2.25.${BigInt(`0x${uuid.replaceAll("-", "")}`)}`;
