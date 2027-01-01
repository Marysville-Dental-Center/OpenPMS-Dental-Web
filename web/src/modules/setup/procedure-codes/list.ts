// SPDX-License-Identifier: AGPL-3.0-or-later
// Which codes the list shows and in which order (FormProcCodes2.cs, FillGrid).
import type { ListRows } from "../../../app/lists";

export type Code = ListRows["ProcedureCodes"];
export type Def = ListRows["Defs"];

/** The values of the preference "Procedure Code List Sort". */
export const sorts = ["Category", "ProcCode"] as const;
export type Sort = (typeof sorts)[number];

export interface Sieve {
  typed: string;
  /** None chosen: all of them. */
  categories: ReadonlySet<number>;
  withHidden: boolean;
  sort: Sort;
}

/** A category's name above its codes, or a code. */
export type Row = { heading: string; key: number } | { code: Code };

const byCode = (one: Code, other: Code) => (one.ProcCode < other.ProcCode ? -1 : one.ProcCode > other.ProcCode ? 1 : 0);

/** `defs`: the categories in their order, hidden ones too. A code whose category is gone shows nowhere, as in the program. */
export function codesShown(
  codes: readonly Code[],
  defs: readonly Def[],
  { typed, categories, withHidden, sort }: Sieve,
): readonly Code[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (code: Code) => {
    const text = `${code.ProcCode} ${code.AbbrDesc} ${code.Descript}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const some = defs.filter(
    ({ DefNum, IsHidden }) => (withHidden || !IsHidden) && (categories.size === 0 || categories.has(DefNum)),
  );
  const found = some.flatMap(({ DefNum }) =>
    codes.filter((code) => code.ProcCat === DefNum && fits(code)).sort(byCode),
  );
  return sort === "ProcCode" ? found.sort(byCode) : found;
}

export function rowsOf(codes: readonly Code[], defs: readonly Def[], sort: Sort): readonly Row[] {
  if (sort === "ProcCode") return codes.map((code) => ({ code }));
  let last: number | null = null;
  return codes.flatMap((code): Row[] => {
    if (code.ProcCat === last) return [{ code }];
    last = code.ProcCat;
    const name = defs.find(({ DefNum }) => DefNum === last)?.ItemName ?? "";
    return [{ heading: name, key: code.ProcCat }, { code }];
  });
}
