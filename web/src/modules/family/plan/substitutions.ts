// SPDX-License-Identifier: AGPL-3.0-or-later
// For which codes a plan pays a cheaper one instead: what the practice has for everybody, and what this plan has of its own.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import type { Substitution } from "./draft";

type Code = ListRows["ProcedureCodes"];

export const conditions = (["Always", "Molar", "SecondMolar", "Never", "Posterior"] as const).map((value) => ({
  value,
  text: value === "SecondMolar" ? "Second molar" : value,
})) satisfies readonly { value: Schemas["SubstitutionCondition"]; text: string }[];

export interface SubstRow {
  code: Code;
  /** Where it stands in the plan's own list; `null`: the practice has it for every plan. */
  at: number | null;
  link: Substitution;
}

/** In the order of the codes. What the plan has of its own stands in place of the practice's. */
export function substRows(links: readonly Substitution[], codes: readonly Code[]): readonly SubstRow[] {
  const own = links.flatMap((link, at) => {
    const code = codes.find((one) => one.CodeNum === link.CodeNum);
    return code ? [{ code, at, link }] : [];
  });
  const has = new Set(own.map((one) => one.code.CodeNum));
  const general = codes
    .filter((one) => one.SubstitutionCode && !has.has(one.CodeNum))
    .map((code) => ({
      code,
      at: null,
      link: { CodeNum: code.CodeNum, SubstitutionCode: code.SubstitutionCode, SubstOnlyIf: code.SubstOnlyIf },
    }));
  return [...own, ...general].toSorted((one, other) => one.code.ProcCode.localeCompare(other.code.ProcCode));
}

/** A change of what the practice has is this plan's own from then on. */
export const changeSubst = (
  links: readonly Substitution[],
  { at, link }: SubstRow,
  part: Partial<Substitution>,
): readonly Substitution[] =>
  at === null
    ? [...links, { ...link, ...part }]
    : links.map((one, index) => (index === at ? { ...one, ...part } : one));

/** Two lines that say the same. */
export const hasDoubles = (links: readonly Substitution[]): boolean =>
  new Set(links.map((one) => JSON.stringify([one.CodeNum, one.SubstitutionCode, one.SubstOnlyIf]))).size < links.length;

/** Nothing is substituted any more: one box of the plan says that in one word. */
export const isNeverAll = (rows: readonly SubstRow[]): boolean => {
  const never = new Set(
    rows.filter((one) => one.at !== null && one.link.SubstOnlyIf === "Never").map((one) => one.code.CodeNum),
  );
  return rows.length > 0 && rows.every((one) => never.has(one.code.CodeNum));
};
