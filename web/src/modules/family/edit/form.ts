// SPDX-License-Identifier: AGPL-3.0-or-later
// What the fields of Edit patient share: what stands there, what was there, what can't be changed, and what is wrong.

import type { Schemas } from "../../../api/types";
import { troubleOf } from "../../../app/problems";
import type { Rights } from "../../../app/rights";
import { type Blocked, blockedText } from "../../../ui/Button";
import type { Draft, Field } from "./draft";
import type { EditLists } from "./lists";
import type { About, Required } from "./required";

export interface Form {
  answer: Schemas["PatientEditWindow"];
  lists: EditLists;
  region: string;
  isNew: boolean;
  /** The CDC's races and ethnicities, where the practice uses them. */
  raceCodes: { rows: readonly Schemas["Cdcrec"][]; state: "reading" | "there" | "unread" };
  before: Draft;
  now: Draft;
  change: (changes: Partial<Draft>) => void;
  missing: Rights["missing"];
  locks: Partial<Record<Field, Blocked>>;
  about: About;
  required: readonly Required[];
  /** What is missing is said only to who was asked and wants to finish it. */
  saysMissing: boolean;
  fault: { field?: Field | undefined; text: string } | null;
  /** What is wrong, without going to the field. */
  say: (text: string, field?: Field) => void;
  /** Adds who referred the patient, at once. */
  refer: (source: { ReferralNum: number; IsDoctor: boolean }) => Promise<boolean>;
  /** Reads the patient again, after something of it was saved in a panel of its own. What was typed stays. */
  refresh: () => void;
  /** Shows what is masked, when somebody asks for it. */
  view: (field: "SSN" | "Birthdate") => void;
}

/** What a field needs beside its value. */
export function tiesOf({ locks, required, saysMissing, fault }: Form, field: Required["field"]) {
  const wanted = required.find((one) => one.field === field);
  const lock = field === "ReferredFrom" ? undefined : locks[field];
  return {
    required: wanted !== undefined,
    fault: fault?.field === field ? fault.text : saysMissing ? wanted?.missing : undefined,
    readOnly: lock !== undefined,
    hint: lock && blockedText(lock),
  };
}

/** What went wrong, in one line. */
export function troubleText(error: unknown): string {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
}
