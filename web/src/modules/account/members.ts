// SPDX-License-Identifier: AGPL-3.0-or-later
// Who belongs to the family and to the super family, and what each of them owes (docs/pages/account.md, 1.3).
import type { Schemas } from "../../api/types";
import type { Lists } from "./lists";
import { cents, nameLF, plain } from "./words";

type Answer = Schemas["AccountModule"];

export interface Member {
  /** 0: the row for all of them. */
  PatNum: number;
  name: string;
  specialty: string;
  balance: string;
  isBold: boolean;
}

/** In the order of the API, the guarantor first, and the whole family below. */
export function members({ PatNum, Family, MemberFacts = [], Balances = [] }: Answer, lists: Lists): readonly Member[] {
  const facts = new Map(MemberFacts.map((one) => [one.PatNum, one]));
  const owed = new Map(Balances.map((one) => [one.PatNum, cents(one.Balance)]));
  const all = (Family?.Members ?? []).map((one) => ({ one, balance: owed.get(one.PatNum ?? 0) ?? 0 }));
  const shown = all.filter(
    ({ one, balance }) => !facts.get(one.PatNum ?? 0)?.IsMerged || balance !== 0 || one.PatNum === PatNum,
  );
  const hasSpecialty = lists.isOn("TitleBarShowSpecialty");
  return [
    ...shown.map(({ one, balance }, index) => ({
      PatNum: one.PatNum ?? 0,
      name: nameLF(one),
      specialty: hasSpecialty ? lists.defName(facts.get(one.PatNum ?? 0)?.Specialty) : "",
      balance: plain(balance),
      isBold: index === 0,
    })),
    {
      PatNum: 0,
      name: "Entire Family",
      specialty: "",
      balance: plain(all.reduce((sum, { balance }) => sum + balance, 0)),
      isBold: true,
    },
  ];
}

export interface SuperFamilyRow {
  /** The guarantor. */
  PatNum: number;
  name: string;
  /** The other members. */
  others: readonly string[];
  isHead: boolean;
}

const collator = new Intl.Collator("en-US");
/** As the practice chose it, for this list and the one in Family. */
const strategies = ["NameAsc", "NameDesc", "PatNumAsc", "PatNumDesc"] as const;
const longest = 40;
const cut = (name: string) => (name.length > longest ? `${name.slice(0, longest - 3)}...` : name);

/** One row for each family: the head of the super family first, inactive ones last, the others as the practice sorts them. */
export function superFamily({ Family, SuperFamilyMembers = [] }: Answer, lists: Lists): readonly SuperFamilyRow[] {
  const head = Family?.SuperFamily;
  const strategy = strategies[Number(lists.text("SuperFamSortStrategy") || 2)] ?? "PatNumAsc";
  const way = strategy.endsWith("Desc") ? -1 : 1;
  const isByName = strategy.startsWith("Name");
  const all = SuperFamilyMembers.filter((one) => !one.IsMerged).toSorted(
    (one, other) =>
      Number(other.PatNum === head) - Number(one.PatNum === head) ||
      Number(one.PatStatus === "Inactive") - Number(other.PatStatus === "Inactive") ||
      way * (isByName ? collator.compare(nameLF(one), nameLF(other)) : one.PatNum - other.PatNum),
  );
  return all
    .filter((one) => one.PatNum === one.Guarantor)
    .map((guarantor, index) => ({
      PatNum: guarantor.PatNum,
      name: nameLF(guarantor),
      others: all
        .filter((one) => one.Guarantor === guarantor.PatNum && one.PatNum !== guarantor.PatNum)
        .map((one) => cut(nameLF(one))),
      isHead: index === 0,
    }));
}
