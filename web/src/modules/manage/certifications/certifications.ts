// SPDX-License-Identifier: AGPL-3.0-or-later
// Who has completed which certification (FormCertifications, FormCertEmployee, FormCertificationSetup).
import type { Schemas } from "../../../api/types";
import type { Employee } from "../clock/who";

export type Cert = Schemas["Cert"];
export type Completed = Schemas["CertEmployee"];
export interface Category {
  DefNum: number;
  ItemName: string;
}

/** The categories in the practice's order, and the certifications of each in theirs. What is hidden, or in a hidden category, isn't there. */
export function inOrder(certs: readonly Cert[], categories: readonly Category[]): readonly Cert[] {
  return categories.flatMap(({ DefNum }) => ofCategory(certs, DefNum).filter(({ IsHidden }) => !IsHidden));
}
/** In the setup hidden ones are there too. */
export const ofCategory = (certs: readonly Cert[], DefNum: number): readonly Cert[] =>
  certs
    .filter(({ CertCategoryNum }) => CertCategoryNum === DefNum)
    .sort((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0) || (one.CertNum ?? 0) - (other.CertNum ?? 0));

export interface Row {
  cert: Cert;
  category: string;
  done: Completed | null;
}
export interface Shown {
  /** Empty: all. */
  categories: ReadonlySet<number>;
  onlyOpen: boolean;
  byDate: boolean;
}
/** Of one employee. By date the latest stand first, and what is open stays in its order behind them. */
export function rowsOf(
  certs: readonly Cert[],
  categories: readonly Category[],
  completed: readonly Completed[],
  { categories: chosen, onlyOpen, byDate }: Shown,
): readonly Row[] {
  const rows = inOrder(certs, categories)
    .filter(({ CertCategoryNum }) => chosen.size === 0 || chosen.has(CertCategoryNum ?? 0))
    .map((cert) => ({
      cert,
      category: categories.find(({ DefNum }) => DefNum === cert.CertCategoryNum)?.ItemName ?? "",
      done: completed.find(({ CertNum }) => CertNum === cert.CertNum) ?? null,
    }))
    .filter(({ done }) => !onlyOpen || !done);
  return byDate && !onlyOpen
    ? rows.sort((one, other) => (other.done?.DateCompleted ?? "").localeCompare(one.done?.DateCompleted ?? ""))
    : rows;
}

export interface Holder {
  key: number;
  name: string;
  done: Completed;
}
/** Of one certification: who has it, by first name or the latest first. Nobody who is hidden. */
export function holdersOf(
  completed: readonly Completed[],
  employees: readonly Employee[],
  byDate: boolean,
): readonly Holder[] {
  const rows = completed.flatMap((done) => {
    const one = employees.find(({ EmployeeNum }) => EmployeeNum === done.EmployeeNum);
    return one && !one.IsHidden ? [{ key: done.CertEmployeeNum ?? 0, name: `${one.FName} ${one.LName}`, done }] : [];
  });
  return rows.sort((one, other) =>
    byDate
      ? (other.done.DateCompleted ?? "").localeCompare(one.done.DateCompleted ?? "")
      : one.name.localeCompare(other.name),
  );
}

/** The places of a category after one went up or down: only those that are another one now. */
export function placesAfter(certs: readonly Cert[], at: number, by: 1 | -1): { CertNum: number; ItemOrder: number }[] {
  const next = [...certs];
  const [one, other] = [next[at], next[at + by]];
  if (!one || !other) return [];
  next[at] = other;
  next[at + by] = one;
  return next.flatMap(({ CertNum = 0, ItemOrder: was }, ItemOrder) =>
    was === ItemOrder ? [] : [{ CertNum, ItemOrder }],
  );
}
