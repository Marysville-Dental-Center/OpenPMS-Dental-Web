// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of Patient Information, divided over the page: how to reach the patient, the rest, and the practice's own fields. Nothing gets
// lost: what is empty is counted and can be shown.
import type { InfoRow } from "./patient-rows";

const contact = [
  "Address",
  "Address2",
  "City",
  "State",
  "Zip",
  "Country",
  "Hm Phone",
  "Wk Phone",
  "Wireless Ph",
  "E-mail",
  "Contact Method",
  "Addr/Ph Note",
];
const town = ["City", "State", "Zip"];

export interface Information {
  contact: readonly InfoRow[];
  rest: readonly InfoRow[];
  /** Of both, behind Show all. */
  empty: readonly InfoRow[];
  fields: readonly InfoRow[];
}

/** "Sampletown, OR 97000" in one row at the place of the first of them; only those that the practice shows. */
function joinTown(rows: readonly InfoRow[]): readonly InfoRow[] {
  const parts = rows.filter((row) => town.includes(row.key));
  const [head] = parts;
  if (!head) return rows;
  const textOf = (key: string) => parts.find((row) => row.key === key)?.value ?? "";
  const after = [textOf("State"), textOf("Zip")].filter(Boolean).join(" ");
  const joined: InfoRow = {
    key: "town",
    label: parts
      .map((row) => row.label)
      .filter(Boolean)
      .join(", "),
    value: [textOf("City"), after].filter(Boolean).join(", "),
    kind: "plain",
  };
  return rows.flatMap((row) => (row === head ? [joined] : town.includes(row.key) ? [] : [row]));
}

/** The referrals have a card of their own, so here they are only counted. */
function joinReferrals(rows: readonly InfoRow[]): readonly InfoRow[] {
  const all = rows.filter((row) => row.kind === "referral");
  const [head] = all;
  if (!head || (all.length === 1 && head.value === "None")) return rows;
  const joined: InfoRow = { key: "referrals", label: "Referrals", value: `${all.length}, above`, kind: "referral" };
  return rows.flatMap((row) => (row === head ? [joined] : row.kind === "referral" ? [] : [row]));
}

export function divide(rows: readonly InfoRow[]): Information {
  const own = rows.filter((row) => row.kind !== "field");
  const reach = joinTown(own.filter((row) => contact.includes(row.key)));
  const rest = joinReferrals(own.filter((row) => !contact.includes(row.key)));
  const isFilled = (row: InfoRow) => row.value !== "";
  return {
    contact: reach.filter(isFilled),
    rest: rest.filter(isFilled),
    empty: [...reach, ...rest].filter((row) => !isFilled(row)),
    fields: rows.filter((row) => row.kind === "field"),
  };
}

export function emptyNote(count: number): string {
  if (count === 0) return "";
  return count === 1 ? "1 empty one is left out" : `${count} empty ones are left out`;
}
