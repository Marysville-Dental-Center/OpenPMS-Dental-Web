// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of Patient Information, divided over the page: how to reach the patient, the rest, and the practice's own fields. Nothing gets
// lost: what is empty can be shown.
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
  /** Only what is filled in. */
  contact: readonly InfoRow[];
  /** All the rest, and of the contact what is empty: the card leaves out empty rows until somebody asks for them. */
  rest: readonly InfoRow[];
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

/** Two restrictions, two guardians: one row for each name. */
function joinSame(rows: readonly InfoRow[]): readonly InfoRow[] {
  const byLabel = new Map<string, InfoRow>();
  for (const row of rows) {
    const before = byLabel.get(row.label);
    const value = [before?.value, row.value].filter(Boolean).join(", ");
    byLabel.set(row.label, before ? { ...before, value } : row);
  }
  return [...byLabel.values()];
}

export const isFilled = (row: InfoRow): boolean => row.value !== "";

export function divide(rows: readonly InfoRow[]): Information {
  const own = rows.filter((row) => row.kind !== "field");
  const reach = joinTown(own.filter((row) => contact.includes(row.key)));
  const rest = joinReferrals(own.filter((row) => !contact.includes(row.key)));
  return {
    contact: reach.filter(isFilled),
    rest: joinSame([...rest, ...reach.filter((row) => !isFilled(row))]),
    fields: rows.filter((row) => row.kind === "field"),
  };
}

/** For two columns beside each other, read one after the other. What is empty is in the second, so one button asks for all of it. */
export function inTwo(rows: readonly InfoRow[]): readonly [readonly InfoRow[], readonly InfoRow[]] {
  const filled = rows.filter(isFilled);
  const first = filled.slice(0, Math.ceil(filled.length / 2));
  return [first, rows.filter((row) => !first.includes(row))];
}
