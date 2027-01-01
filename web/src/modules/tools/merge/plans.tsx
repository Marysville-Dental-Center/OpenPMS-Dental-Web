// SPDX-License-Identifier: AGPL-3.0-or-later
// The merges of what isn't among the practice's lists: discount plans (FormDiscountPlanMerge), allergies (FormAllergySetup) and insurance plans
// (FormInsPlansMerge, FormInsPlansMergeWarning, InsPlanMergeMismatches).
import { useMemo, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import { useSaveAsking } from "../../../app/questions";
import { useSave } from "../../../app/saving";
import { useSettled } from "../../../app/usePatientSearch";
import { Card } from "../../../ui/Card";
import { FindField } from "../../../ui/FindField";
import { Loading } from "../../../ui/States";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import { Merge, type Side, useChosen } from "./Merge";
import styles from "./Merge.module.css";
import { type Mismatch, mismatchesOf, type Names, planTypeText } from "./mismatches";
import { countOf, differing, foundByAbsence, resultOf, sideOf } from "./shared";

/** More than any practice has; what is beyond can't be chosen here. */
const Limit = 1_000;

// ---- Discount plans -----------------------------------------------------------------------------------------------------------------

export function DiscountPlans() {
  const chosen = useChosen();
  const { from, into } = chosen;
  const { lists, error, refetch } = useLists("FeeScheds", "Defs");
  const read = useApi(
    "listDiscountPlans",
    { Query: { Limit } },
    { old: { types: ["discountplan.*", "discountplansub.*"] } },
  );
  const { save } = useSave("mergeDiscountPlans", { hasOwnRule: true });
  const plans = read.data?.data.Items;
  const all = useMemo(
    () =>
      (plans ?? []).map(({ DiscountPlanNum = 0, Description = "", IsHidden = false }) => ({
        num: DiscountPlanNum,
        text: Description,
        about: `#${DiscountPlanNum}`,
        isHidden: IsHidden,
      })),
    [plans],
  );
  const title = "Merge Discount Plans";
  if (!plans || !lists) {
    const trouble = read.error ?? error;
    return (
      <ToolsFrame title={title}>
        {trouble ? (
          <Trouble
            error={trouble}
            onRetry={() => {
              refetch();
              void read.refetch();
            }}
          />
        ) : (
          <Loading />
        )}
      </ToolsFrame>
    );
  }
  const find = (num: number | null) => plans.find(({ DiscountPlanNum }) => DiscountPlanNum === num);
  const nameOf = (num: number | null) => `${find(num)?.Description || "Discount plan"} (#${num})`;
  const show = (num: number) => {
    const one = find(num);
    return {
      name: nameOf(num),
      facts: [
        { name: "Description", value: one?.Description },
        {
          name: "Fee Schedule",
          value: lists.FeeScheds.find(({ FeeSchedNum }) => FeeSchedNum === one?.FeeSchedNum)?.Description,
        },
        {
          name: "Adjustment Type",
          value: defsOf(lists.Defs, "AdjTypes", { withHidden: true }).find(({ DefNum }) => DefNum === one?.DefNum)
            ?.ItemName,
        },
        { name: "Number", value: num },
      ],
    };
  };
  const count = find(from)?.PatCount;
  return (
    <Merge
      title={title}
      words={["discount plan", "discount plans"]}
      right="InsPlanEdit"
      from={sideOf("Discount plan", all, from, chosen.setFrom, show)}
      into={sideOf("Discount plan", all, into, chosen.setInto, show)}
      goes="It goes into the other and is then deleted."
      moves="Its patients are on the one that stays afterwards. The discounts of their planned procedures are not worked out again."
      differ={differing(find(from), find(into), [
        ["Description", (one) => one.Description],
        ["Fee Schedule", (one) => one.FeeSchedNum],
        ["Adjustment Type", (one) => one.DefNum],
      ])}
      uses={count === undefined ? undefined : `${nameOf(from)} has ${countOf(count, "patient")}.`}
      stop={from !== null && from === into ? "You must select two different Discount Plans to merge." : undefined}
      merge={async () => {
        const names = [nameOf(from), nameOf(into)];
        const saved = await save({
          Path: { DiscountPlanNum: into ?? 0 },
          Body: { FromDiscountPlanNum: from ?? 0 },
        });
        void read.refetch();
        return resultOf(saved, () => ({ text: `Plans merged successfully: ${names.join(" into ")}.` }));
      }}
      look={async () => {
        void read.refetch();
        const { data } = await ask("listDiscountPlans", { Query: { Limit } });
        return foundByAbsence(
          data.Items.some(({ DiscountPlanNum }) => DiscountPlanNum === from),
          nameOf(from),
        );
      }}
    />
  );
}

// ---- Allergies ------------------------------------------------------------------------------------------------------------------------

export function Allergies() {
  const chosen = useChosen();
  const { from, into } = chosen;
  const read = useApi("listAllergyDefs", { Query: { Limit } }, { old: { types: ["allergydef.*"] } });
  const { save } = useSave("mergeAllergyDefs", { hasOwnRule: true });
  const defs = read.data?.data.Items;
  const all = useMemo(
    () =>
      (defs ?? []).map(({ AllergyDefNum = 0, Description = "", IsHidden = false }) => ({
        num: AllergyDefNum,
        text: Description,
        about: `#${AllergyDefNum}`,
        isHidden: IsHidden,
      })),
    [defs],
  );
  const title = "Merge Allergies";
  if (!defs)
    return (
      <ToolsFrame title={title}>
        {read.error ? <Trouble error={read.error} onRetry={() => void read.refetch()} /> : <Loading />}
      </ToolsFrame>
    );
  const find = (num: number | null) => defs.find(({ AllergyDefNum }) => AllergyDefNum === num);
  const nameOf = (num: number | null) => `${find(num)?.Description || "Allergy"} (#${num})`;
  const show = (num: number) => ({
    name: nameOf(num),
    facts: [
      { name: "Allergy", value: find(num)?.Description },
      { name: "Hidden", value: find(num)?.IsHidden ? "Yes" : "No" },
      { name: "Number", value: num },
    ],
  });
  return (
    <Merge
      title={title}
      words={["allergy", "allergies"]}
      right="AllergyMerge"
      from={sideOf("Allergy", all, from, chosen.setFrom, show)}
      into={sideOf("Allergy", all, into, chosen.setInto, show)}
      goes="It goes into the other and is then deleted."
      moves="Patients' allergies, prescription alerts, reminder rules and decision support name the one that stays."
      differ={differing(find(from), find(into), [
        ["Allergy", (one) => one.Description],
        ["Medication", (one) => one.MedicationNum],
        ["UNII code", (one) => one.UniiCode],
      ])}
      uses={from === null ? undefined : "How many patients have it can't be told before."}
      stop={from !== null && from === into ? "You must select two different allergies to merge." : undefined}
      merge={async () => {
        const names = [nameOf(from), nameOf(into)];
        const saved = await save({ Body: { IntoNum: into ?? 0, FromNums: [from ?? 0] } });
        void read.refetch();
        return resultOf(saved, () => ({ text: `Allergies merged: ${names.join(" into ")}.` }));
      }}
      look={async () => {
        void read.refetch();
        const { data } = await ask("listAllergyDefs", { Query: { Limit } });
        return foundByAbsence(
          data.Items.some(({ AllergyDefNum }) => AllergyDefNum === from),
          nameOf(from),
        );
      }}
    />
  );
}

// ---- Insurance plans ------------------------------------------------------------------------------------------------------------------

export type PlanRow = Schemas["InsPlansShown"]["Items"][number];
type PlansQuery = NonNullable<Operations["listInsPlansShown"]["Query"]>;

/** So many of each search. */
const most = 30;

/** "#4471" is a plan's number, what begins with a digit the number of a group, and words the carrier or the employer. */
export function planSearches(typed: string): readonly PlansQuery[] {
  const text = typed.trim();
  if (text.length < 2) return [];
  const how = { WithHidden: true, Limit: most };
  if (/^#\d+$/.test(text)) return [{ ...how, PlanNumHas: text.slice(1) }];
  if (/^\d/.test(text)) return [{ ...how, GroupNum: text }];
  return [
    { ...how, CarrierName: text },
    { ...how, EmpName: text },
  ];
}

const nothing: PlansQuery = { Limit: 0 };

export const planText = ({ CarrierName, GroupNum, EmpName }: PlanRow) =>
  [CarrierName, GroupNum && `group ${GroupNum}`, EmpName].filter(Boolean).join(", ");

/** A plan is found by typing, as there are thousands. */
export function PlanField({
  value,
  row,
  readOnly,
  onChange,
}: {
  value: number | null;
  row: PlanRow | undefined;
  readOnly: boolean;
  onChange: (PlanNum: number | null) => void;
}) {
  const [typed, setTyped] = useState("");
  const settled = useSettled(typed);
  const [first, second] = planSearches(settled);
  const one = useApi("listInsPlansShown", { Query: first ?? nothing }, { isOn: first !== undefined, keepsLast: true });
  const other = useApi(
    "listInsPlansShown",
    { Query: second ?? nothing },
    { isOn: second !== undefined, keepsLast: true },
  );
  const found = new Map<number, PlanRow>();
  for (const answer of [first && one, second && other])
    for (const each of answer?.data?.data.Items || []) found.set(each.PlanNum, each);
  const isSearching = planSearches(typed).length > 0;
  const isCurrent =
    !isSearching ||
    (settled === typed &&
      ![first && one, second && other].some((each) => each && (each.isFetching || each.isPlaceholderData)));
  const isFailed = Boolean((first && one.error) || (second && other.error));
  return (
    <FindField
      label="Insurance plan"
      value={value}
      text={row ? planText(row) : value === null ? "" : `#${value}`}
      none="Choose"
      readOnly={readOnly}
      found={[...found.values()].map((each) => ({
        value: each.PlanNum,
        text: planText(each),
        about: [
          each.GroupName,
          countOf(each.SubscriberCount, "subscriber"),
          each.IsHidden && "hidden",
          `#${each.PlanNum}`,
        ]
          .filter(Boolean)
          .join(" · "),
      }))}
      search={{
        onType: setTyped,
        isCurrent,
        says: isFailed
          ? "The plans couldn't be read."
          : !isSearching
            ? "Type the carrier, the employer, a group number, or # and the plan's number."
            : !isCurrent
              ? "Searching"
              : found.size === 0
                ? "Nothing found."
                : `${found.size}${found.size >= most ? " or more" : ""} found`,
      }}
      onChange={onChange}
    />
  );
}

const gone = new ApiError(
  { type: "", title: "This insurance plan can't be found", status: 404, code: "gone", detail: "Choose another one." },
  null,
);

/** What the lists show of a plan. Nothing until it is read, or when it isn't there. */
export function usePlanRow(PlanNum: number | null): PlanRow | undefined {
  const { data } = useApi(
    "listInsPlansShown",
    { Query: { PlanNumHas: String(PlanNum), WithHidden: true } },
    { isOn: PlanNum !== null },
  );
  return PlanNum === null ? undefined : data?.data.Items.find((one) => one.PlanNum === PlanNum);
}

/** One plan as it is compared and shown: the row of the list, the plan itself, and its own benefits. */
function usePlan(PlanNum: number | null) {
  const isOn = PlanNum !== null;
  const shown = useApi("listInsPlansShown", { Query: { PlanNumHas: String(PlanNum), WithHidden: true } }, { isOn });
  const plan = useApi("getInsPlan", { Path: { PlanNum: PlanNum ?? 0 } }, { isOn, old: { types: ["insplan.*"] } });
  const benefits = useApi(
    "listBenefits",
    { Query: { PlanNum: PlanNum ?? 0, Limit } },
    { isOn, old: { types: ["benefit.*", "insplan.*"] } },
  );
  const all = [shown, plan, benefits];
  const row = isOn ? shown.data?.data.Items.find((one) => one.PlanNum === PlanNum) : undefined;
  return {
    row,
    plan: isOn ? plan.data?.data : undefined,
    benefits: isOn ? benefits.data?.data.Items : undefined,
    // It was deleted or merged since somebody chose it.
    error: isOn ? (shown.data && !row ? gone : (all.find(({ error, data }) => error && !data)?.error ?? null)) : null,
    refetch: () => {
      for (const one of all) void one.refetch();
    },
  };
}

export function InsurancePlans() {
  const chosen = useChosen();
  const { from, into } = chosen;
  const [one, other] = [usePlan(from), usePlan(into)];
  const { lists, error, refetch } = useLists(
    "FeeScheds",
    "Defs",
    "ClaimForms",
    "InsFilingCodes",
    "InsFilingCodeSubtypes",
  );
  const mismatches = useMemo(() => {
    if (!lists || !one.plan || !one.benefits || !other.plan || !other.benefits) return undefined;
    const rows = [one.row, other.row].filter((row) => row !== undefined);
    const names: Names = {
      carriers: rows.map(({ CarrierNum, CarrierName }) => [CarrierNum, CarrierName]),
      employers: rows.map(({ EmployerNum, EmpName }) => [EmployerNum ?? 0, EmpName ?? ""]),
      feeScheds: lists.FeeScheds.map(({ FeeSchedNum, Description }) => [FeeSchedNum, Description]),
      claimForms: lists.ClaimForms.map(({ ClaimFormNum, Description }) => [ClaimFormNum, Description]),
      filingCodes: lists.InsFilingCodes.map(({ InsFilingCodeNum, Descript }) => [InsFilingCodeNum, Descript]),
      filingSubtypes: lists.InsFilingCodeSubtypes.map(({ InsFilingCodeSubtypeNum, Descript }) => [
        InsFilingCodeSubtypeNum,
        Descript,
      ]),
      billingTypes: defsOf(lists.Defs, "BillingTypes", { withHidden: true }).map(({ DefNum, ItemName }) => [
        DefNum,
        ItemName,
      ]),
    };
    return mismatchesOf(
      { plan: one.plan, benefits: one.benefits },
      { plan: other.plan, benefits: other.benefits },
      names,
    );
  }, [lists, one.plan, one.benefits, one.row, other.plan, other.benefits, other.row]);
  const { save } = useSave("mergeInsPlans", { hasOwnRule: true });
  const saveAsking = useSaveAsking();
  const nameOf = (num: number | null, row: PlanRow | undefined) => `${row ? planText(row) : "Plan"} (#${num})`;
  const side = (num: number | null, each: typeof one, set: typeof chosen.setFrom): Side => ({
    field: (isFixed) => <PlanField value={num} row={each.row} readOnly={isFixed} onChange={set} />,
    record: each.row && {
      name: nameOf(num, each.row),
      facts: [
        { name: "Employer", value: each.row.EmpName },
        { name: "Carrier", value: each.row.CarrierName },
        { name: "Phone", value: each.row.Phone },
        {
          name: "Address",
          value: [each.row.Address, each.row.City, each.row.State, each.row.Zip].filter(Boolean).join(", "),
        },
        { name: "Group#", value: each.row.GroupNum },
        { name: "Group Name", value: each.row.GroupName },
        { name: "Plan Type", value: planTypeText(each.row.PlanType) },
        { name: "Subscribers", value: each.row.SubscriberCount },
        { name: "Plan Note", value: each.plan?.PlanNote },
      ],
    },
    error: each.error,
    onRetry: each.refetch,
  });
  return (
    <Merge
      title="Merge Insurance Plans"
      words={["insurance plan", "insurance plans"]}
      right="InsPlanMerge"
      from={side(from, one, chosen.setFrom)}
      into={side(into, other, chosen.setInto)}
      goes="It goes into the other and is then deleted."
      moves="Subscribers, appointments, claims, estimates, payment plans and history name the one that stays, and its values and benefits count for everybody. Estimates are not worked out again."
      differ={(mismatches ?? []).map(({ label }) => label)}
      uses={one.row && `${nameOf(from, one.row)} has ${countOf(one.row.SubscriberCount, "subscriber")}.`}
      stop={from !== null && from === into ? "You must select two different insurance plans to merge." : undefined}
      isReading={from !== null && into !== null && !mismatches && !error}
      error={mismatches ? null : error}
      onRetry={refetch}
      merge={async () => {
        const both = [nameOf(from, one.row), nameOf(into, other.row)];
        const { saved } = await saveAsking<"mergeInsPlans">((Answers) =>
          save({ Path: { PlanNum: into ?? 0 }, Body: { PlanNums: [from ?? 0], Answers } }),
        );
        one.refetch();
        return resultOf(saved, ({ Refused }) => ({
          text: `Insurance plans merged: ${both.join(" into ")}.`,
          warning: Refused[0] && `${both[0]} could not be deleted: ${Refused[0].Reason}`,
        }));
      }}
      look={async () => {
        // By its number, and not by the list, which has a part of them only.
        const isThere = await ask("getInsPlan", { Path: { PlanNum: from ?? 0 } }).then(
          () => true,
          (gone: unknown) => {
            if (gone instanceof ApiError && gone.status === 404) return false;
            throw gone;
          },
        );
        return foundByAbsence(isThere, nameOf(from, one.row));
      }}
    >
      {mismatches && mismatches.length > 0 && <Mismatches rows={mismatches} />}
    </Merge>
  );
}

/** Field by field what is lost. */
function Mismatches({ rows }: { rows: readonly Mismatch[] }) {
  return (
    <Card title="Where the plans do not match">
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">To merge from (lost)</th>
            <th scope="col">To merge into (kept)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, from, into }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{from}</td>
              <td>{into}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
