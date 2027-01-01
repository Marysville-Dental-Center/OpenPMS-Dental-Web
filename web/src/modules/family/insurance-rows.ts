// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance Plans on its side: a row for each thing, a column for each plan. Or the discount plan in its place.
import type { Schemas } from "../../api/types";
import type { Day } from "../../ui/dates";
import type { RowLook } from "../../ui/grid/Grid";
import { benefitRows } from "./benefits";
import type { Lists } from "./lists";
import { ended, ground } from "./looks";
import * as words from "./words";

type Answer = Schemas["FamilyModule"];

export interface PlanColumn {
  id: string;
  head: string;
  kind: "plan" | "pending" | "discount";
}

export interface PlanRow {
  key: string;
  label: string;
  /** By the id of the column. */
  values: Readonly<Record<string, string>>;
  /** Notes in red. */
  isNote?: boolean;
  look?: RowLook | undefined;
}

export interface PlanTable {
  title: "Insurance Plans" | "Discount Plan";
  columns: readonly PlanColumn[];
  rows: readonly PlanRow[];
}

const quadrants = ["UL", "UR", "LL", "LR"] as const;
const months = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
const numberLabel = (lists: Lists) => (lists.region === "CA" ? "Plan Number" : "Group Number");

function typeOf(plan: Schemas["InsPlan"], lists: Lists): string {
  const isFixed = lists.find("FeeScheds", "FeeSchedNum", plan.CopayFeeSched)?.FeeSchedType === "FixedBenefit";
  const names: Record<string, string> = {
    "": "Category Percentage",
    p: isFixed ? "PPO Fixed Benefit" : "PPO Percentage",
    f: "Medicaid or Flat Co-pay",
    c: "Capitation",
  };
  return names[plan.PlanType ?? ""] ?? "";
}

function planTable(answer: Answer, lists: Lists): PlanTable {
  const items = (answer.Insurance?.find((one) => one.PatNum === answer.PatNum)?.Items ?? []).toSorted(
    (one, other) => (one.PatPlan.Ordinal ?? 0) - (other.PatPlan.Ordinal ?? 0),
  );
  if (items.length === 0) return { title: "Insurance Plans", columns: [], rows: [] };
  let dental = 0;
  const columns = items.map(({ PatPlan, InsPlan }): PlanColumn => {
    if (!InsPlan.IsMedical) dental += 1;
    const head = InsPlan.IsMedical ? "Medical" : (["Primary", "Secondary"][dental - 1] ?? "Other");
    return { id: `plan ${PatPlan.PatPlanNum}`, head, kind: "plan" };
  });
  const inColumns = (values: readonly string[]) =>
    Object.fromEntries(columns.map((column, at) => [column.id, values[at] ?? ""]));
  const row = (label: string, value: (item: (typeof items)[number]) => string | undefined, more = {}): PlanRow => ({
    key: label,
    label,
    values: inColumns(items.map((item) => value(item) ?? "")),
    ...more,
  });
  const coverage = { look: ground(lists.color("coverage")) };
  const last = { look: { isLast: true } };
  const history = lists
    .all("CodeGroups")
    .filter((group) => group.ShowInHistory)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .flatMap((group) =>
      (group.IsPerioFourQuads ? quadrants : ([""] as const)).map((quadrant) => ({ group, quadrant })),
    );
  return {
    title: "Insurance Plans",
    columns,
    rows: [
      row(
        "Subscriber",
        ({ InsSub, Subscriber }) => {
          const person = words.personOf(answer, InsSub.Subscriber) ?? Subscriber;
          return person && words.nameFL(person);
        },
        coverage,
      ),
      row("Subscriber ID", ({ InsSub }) => InsSub.SubscriberID, coverage),
      row("Rel'ship to Sub", ({ PatPlan }) => PatPlan.Relationship, coverage),
      row("Patient ID", ({ PatPlan }) => PatPlan.PatID, coverage),
      row("Pending", ({ PatPlan }) => (PatPlan.IsPending ? "X" : ""), { look: { ...coverage.look, isLast: true } }),
      row("Employer", ({ Employer }) => Employer?.EmpName),
      row("Carrier", ({ Carrier }) => Carrier.CarrierName),
      row("Group Name", ({ InsPlan }) => InsPlan.GroupName),
      row(numberLabel(lists), ({ InsPlan }) => InsPlan.GroupNum),
      row("Type", ({ InsPlan }) => typeOf(InsPlan, lists)),
      row("Fee Schedule", ({ InsPlan }) => words.feeSchedule(lists, InsPlan.FeeSched), last),
      row("Benefit Period", ({ InsPlan }) =>
        InsPlan.MonthRenew
          ? `Service year begins: ${months.format(Date.UTC(2000, InsPlan.MonthRenew - 1, 1))}`
          : "Calendar Year",
      ),
      ...benefitRows(
        answer.Benefits ?? [],
        items.map(({ PatPlan, InsPlan }) => ({ PatPlanNum: PatPlan.PatPlanNum, PlanNum: InsPlan.PlanNum })),
        lists,
      ).map(({ label, values }, at) => ({ key: `benefit ${at}`, label, values: inColumns(values) })),
      row("Ins Plan Note", ({ InsPlan }) => InsPlan.PlanNote, { isNote: true }),
      row("Subscriber Note", ({ InsSub }) => InsSub.SubscNote, { isNote: true, ...last }),
      ...history.map(({ group, quadrant }) => ({
        ...row([group.GroupName, quadrant].filter(Boolean).join(" "), ({ PatPlan }) => {
          const dates = answer.InsHistory?.find(
            (one) =>
              one.PatPlanNum === PatPlan.PatPlanNum &&
              one.CodeGroupNum === group.CodeGroupNum &&
              one.Quadrant === quadrant,
          )?.Dates;
          return dates?.map(words.date).join(", ") || "No History";
        }),
        key: `history ${group.CodeGroupNum} ${quadrant}`,
      })),
    ],
  };
}

const cut = (text: string) => (text.length > 1000 ? `${text.slice(0, 997)}...` : text);

function discountTable(answer: Answer, sub: Schemas["DiscountPlanSub"], lists: Lists, today: Day): PlanTable {
  const id = "discount";
  const plan = answer.DiscountPlan;
  const row = (label: string, value: string | undefined, more = {}): PlanRow => ({
    key: label,
    label,
    values: { [id]: value ?? "" },
    ...more,
  });
  const frequencies = [
    ["Exam Frequency", plan?.ExamFreqLimit],
    ["Prophy Frequency", plan?.ProphyFreqLimit],
    ["Fluoride Frequency", plan?.FluorideFreqLimit],
    ["Perio Frequency", plan?.PerioFreqLimit],
    ["Limited Frequency", plan?.LimitedExamFreqLimit],
    ["X-Ray Frequency", plan?.XrayFreqLimit],
    ["PA Frequency", plan?.PAFreqLimit],
  ] as const;
  const max = plan?.AnnualMax ?? -1;
  return {
    title: "Discount Plan",
    columns: [{ id, head: "Discount Plan", kind: "discount" }],
    rows: [
      row("Description", plan ? plan.Description : "Discount plan not found", {
        look: ground(lists.color("coverage")),
      }),
      row("Adjustment Type", lists.definition(plan?.DefNum)?.ItemName),
      row("Fee Schedule", words.feeSchedule(lists, plan?.FeeSchedNum)),
      row("Annual Max", max === -1 ? "" : String(max)),
      ...frequencies
        .filter(([, limit]) => limit !== undefined && limit >= 0)
        .map(([label, limit]) => row(label, String(limit))),
      row("Date Effective", words.date(sub.DateEffective)),
      row("Date Term", words.date(sub.DateTerm), words.isPast(sub.DateTerm, today) ? { look: ended } : {}),
      row("Plan Note", cut(plan?.PlanNote ?? ""), { isNote: true }),
      row("Subscriber Note", cut(sub.SubNote ?? ""), { isNote: true }),
    ],
  };
}

/** What a patient entered and nobody has taken over yet: a column of its own left of the plans. */
function withPending(table: PlanTable, answer: Answer, lists: Lists): PlanTable {
  const { InsPendings: all = [] } = answer;
  if (all.length === 0) return table;
  const filled: readonly [string, (one: Schemas["InsPending"]) => string | undefined][] = [
    [
      "Subscriber",
      (one) => {
        const person = words.personOf(answer, one.PatNumSubscriber);
        return person && words.nameFL(person);
      },
    ],
    ["Subscriber ID", (one) => one.SubscriberID],
    ["Rel'ship to Sub", (one) => one.Relationship],
    ["Employer", (one) => one.Employer],
    ["Carrier", (one) => [one.CarrierName, one.Phone].filter(Boolean).join("  ")],
    ["Group Name", (one) => one.GroupName],
    [numberLabel(lists), (one) => one.GroupNum],
  ];
  const missing = filled
    .filter(([label]) => !table.rows.some((row) => row.key === label))
    .map(([label]): PlanRow => ({ key: label, label, values: {} }));
  const idOf = (one: Schemas["InsPending"]) => `pending ${one.InsPendingNum}`;
  return {
    ...table,
    columns: [
      ...all.map(
        (one): PlanColumn => ({
          id: idOf(one),
          head: one.Ordinal ? `Pending Ins (${one.Ordinal})` : "Pending Ins",
          kind: "pending",
        }),
      ),
      ...table.columns,
    ],
    rows: [...table.rows, ...missing].map((row) => {
      const value = filled.find(([label]) => label === row.key)?.[1];
      if (!value) return row;
      return {
        ...row,
        values: { ...row.values, ...Object.fromEntries(all.map((one) => [idOf(one), value(one) ?? ""])) },
      };
    }),
  };
}

export function insuranceTable(answer: Answer, lists: Lists, today: Day): PlanTable {
  const sub = answer.DiscountPlanSub;
  return withPending(sub ? discountTable(answer, sub, lists, today) : planTable(answer, lists), answer, lists);
}
