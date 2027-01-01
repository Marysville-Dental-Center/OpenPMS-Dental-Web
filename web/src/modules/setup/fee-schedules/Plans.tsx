// SPDX-License-Identifier: AGPL-3.0-or-later
// Check Insurance Plan Fees (FormFeesForIns.cs): plans with the wrong fee schedule or type, and another one for the marked ones.
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ask as read } from "../../../api/client";
import { type Lists, prefOf, useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { MarkedBar } from "../../../ui/MarkedBar";
import { MenuButton } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading } from "../../../ui/States";
import { useSaid } from "../asking";
import { usePaper } from "../Paper";
import { schedsShown } from "../procedure-codes/fees";
import styles from "./FeeSchedules.module.css";
import {
  blueBookOf,
  type Plan,
  type PlanType,
  planTypes,
  queryOf,
  type Sought,
  schedFault,
  schedText,
  toChange,
  typeText,
} from "./planRules";
import { blueBook, type Type, typeName, types } from "./sched";

type Given = Lists<"FeeScheds" | "Prefs">;

export function Plans() {
  const { lists, error, refetch } = useLists("FeeScheds", "Prefs");
  if (lists) return <Ready lists={lists} />;
  return error ? (
    <Failed title={troubleOf(error).title} onRetry={refetch}>
      <p>{troubleOf(error).text}</p>
    </Failed>
  ) : (
    <Loading />
  );
}

const start: Sought = { type: "Normal", carrier: "", carrierNot: "", withSched: 0, withoutSched: 0, planType: null };
const settled = 400;

/** What is typed counts when one pauses. */
function useSettled<T>(value: T): T {
  const [now, setNow] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setNow(value), settled);
    return () => clearTimeout(timer);
  }, [value]);
  return now;
}

function Ready({ lists }: { lists: Given }) {
  const [sought, setSought] = useState(start);
  const [marked, setMarked] = useState<ReadonlySet<string | number>>(new Set());
  const asked = useSettled(sought);
  const memory = useQueryClient();
  const answer = useInfiniteQuery({
    queryKey: ["listInsPlansShown", "all", asked],
    meta: { operation: "listInsPlansShown" },
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      (await read("listInsPlansShown", { Query: queryOf(asked, pageParam) }, { signal })).data,
    getNextPageParam: ({ Next }, pages) => (Next ? pages.reduce((sum, one) => sum + one.Items.length, 0) : undefined),
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = answer;
  // All of them, as one marks all and prints all.
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);
  const plans = useMemo(() => answer.data?.pages.flatMap(({ Items }) => Items) ?? [], [answer.data]);
  const isAll = answer.isSuccess && !hasNextPage;
  const count = answer.data?.pages[0]?.Count ?? 0;

  const change = useSave("changeInsPlansFeeSched");
  const changeType = useSave("changeInsPlansPlanType");
  const { missing } = useRights();
  const ask = useAsk();
  const said = useSaid();
  const { type } = sought;
  const scheds = lists.FeeScheds;
  const own = schedsShown(scheds).filter(({ FeeSchedType }) => FeeSchedType === type);
  const nameOf = (key: number) => own.find(({ FeeSchedNum }) => FeeSchedNum === key)?.Description ?? "none";
  const some = plans.filter(({ PlanNum }) => marked.has(PlanNum));
  const hasBlueBook = prefOf(lists.Prefs, "AllowedFeeSchedsAutomate") === blueBook;
  const blocked = missing("InsPlanEdit");
  const set = (next: Partial<Sought>) => {
    setSought({ ...sought, ...next });
    setMarked(new Set());
  };
  const again = () => {
    setMarked(new Set());
    void memory.invalidateQueries({ queryKey: ["listInsPlansShown"] });
  };
  const refuse = (title: string) =>
    ask({ title: "Nothing was changed.", text: title, yes: "OK", no: "Close" }).then(() => undefined);

  const giveSched = async (sched: number) => {
    const rows = toChange(some, type, sched);
    const fault = schedFault(rows, type, { scheds, hasBlueBook });
    if (fault) return refuse(fault);
    const text = `Insurance plans that will change: ${rows.length}. ${
      sched ? `Their new fee schedule: ${nameOf(sched)}.` : "They will have no fee schedule of this type."
    } Continue?`;
    if (!(await ask({ title: "Change fee schedule?", text, yes: "Change them", isCareful: true }))) return;
    const book = blueBookOf(rows, type, sched);
    let turns = book !== null;
    if (book && hasBlueBook)
      turns = await ask({
        title: "Blue Book",
        text: book.isOn
          ? `${book.count} plan(s) currently do not have Blue Book enabled that are eligible for Blue Book. Do you want to enable Blue Book for these plans?`
          : `${book.count} plan(s) currently have Blue Book enabled. Do you want to disable Blue Book for these plans and delete the associated Blue Book data?`,
        yes: "Yes",
        no: "No",
      });
    const saved = await change.save({
      Body: {
        PlanNums: rows.map(({ PlanNum }) => PlanNum),
        FeeSchedType: type,
        FeeSchedNum: sched || null,
        ...(book && turns && { IsBlueBookEnabled: book.isOn }),
      },
    });
    said(saved, saved.ok ? `Plans changed: ${saved.data.Count}` : "");
    again();
  };
  const giveType = async (next: PlanType, name: string) => {
    const rows = some.filter(({ PlanType }) => PlanType !== next);
    if (rows.length === 0) return refuse("The selected plans already have this plan type.");
    const text = `Insurance plans that will change: ${rows.length}. Their new plan type: ${name}. Continue?`;
    if (!(await ask({ title: "Change plan type?", text, yes: "Change them", isCareful: true }))) return;
    const saved = await changeType.save({ Body: { PlanNums: rows.map(({ PlanNum }) => PlanNum), PlanType: next } });
    said(saved, saved.ok ? `Plans changed: ${saved.data.Count}` : "");
    again();
  };

  const columns: readonly Column<Plan>[] = [
    { id: "employer", head: "Employer", width: 105, grow: 1, text: ({ EmpName }) => EmpName ?? "" },
    { id: "carrier", head: "Carrier", width: 115, grow: 1, text: ({ CarrierName }) => CarrierName },
    { id: "number", head: "Group#", width: 60, text: ({ GroupNum }) => GroupNum },
    { id: "group", head: "Group Name", width: 90, text: ({ GroupName }) => GroupName },
    { id: "type", head: "Plan Type", width: 80, text: (plan) => typeText(plan, scheds) },
    { id: "sched", head: "Fee Schedule", width: 95, text: (plan) => schedText(plan, asked.type, scheds) },
  ];
  const { print, paper } = usePaper(
    { Kind: "InsPlanFees", Action: "Previewed" },
    {
      title: "Check Insurance Plan Fees",
      about: [
        `Fee Schedule Type: ${typeName(type)}`,
        sought.carrier && `Carrier Like: ${sought.carrier}`,
        sought.carrierNot && `Carrier Not Like: ${sought.carrierNot}`,
        sought.withSched && `With Fee Schedule: ${nameOf(sought.withSched)}`,
        sought.withoutSched && `Without Fee Schedule: ${nameOf(sought.withoutSched)}`,
      ].filter((line) => typeof line === "string" && line !== "") as string[],
      heads: columns.map(({ head }) => head),
      rows: plans.map((plan) => columns.map(({ text }) => text(plan))),
    },
  );
  const schedChoices = [
    { value: 0, text: "none" },
    ...own.map(({ FeeSchedNum, Description }) => ({ value: FeeSchedNum, text: Description })),
  ];
  return (
    <>
      <Card title="Which plans">
        <Segments
          label="Fee Schedule Type"
          value={type}
          segments={types}
          onChange={(next: Type) => set({ type: next, withSched: 0, withoutSched: 0 })}
        />
        <div className={styles.who}>
          <TextField label="Carrier Like" value={sought.carrier} onChange={(carrier) => set({ carrier })} />
          <TextField
            label="Carrier Not Like"
            value={sought.carrierNot}
            onChange={(next) => set({ carrierNot: next })}
          />
          <ChoiceField
            label="With Insurance Plan Type"
            value={sought.planType ?? "none"}
            choices={[{ value: "none", text: "none" }, ...planTypes]}
            onChange={(next) => set({ planType: next === "none" ? null : (next as PlanType) })}
          />
          <ChoiceField
            label="With Fee Schedule"
            value={sought.withSched}
            choices={schedChoices}
            onChange={(withSched) => set({ withSched })}
          />
          <ChoiceField
            label="Without Fee Schedule"
            value={sought.withoutSched}
            choices={schedChoices}
            onChange={(withoutSched) => set({ withoutSched })}
          />
        </div>
      </Card>
      <Card
        title="Ins Plans that might need to be changed"
        actions={
          <>
            <Button
              {...(!isAll ? { why: "The plans are on their way." } : plans.length === 0 && { why: "No plans fit." })}
              onPress={() => setMarked(new Set(plans.map(({ PlanNum }) => PlanNum)))}
            >
              Select All
            </Button>
            <Button icon="print" {...(!isAll && { why: "The plans are on their way." })} onPress={() => void print()}>
              Print List
            </Button>
          </>
        }
      >
        <p role="status" className={styles.quiet}>
          {answer.isSuccess
            ? `${count} plans${isAll ? "" : `, ${plans.length} of them are here`}`
            : isError
              ? ""
              : "Looking for plans"}
        </p>
        {isError ? (
          <Failed title={troubleOf(answer.error).title} onRetry={() => void answer.refetch()}>
            <p>{troubleOf(answer.error).text}</p>
          </Failed>
        ) : (
          <div className={styles.grid}>
            <Grid
              label="Insurance plans"
              rows={plans}
              columns={columns}
              rowKey={({ PlanNum }) => PlanNum}
              selection="many"
              hasChecks
              selected={marked}
              onSelect={setMarked}
              startsCompact
              empty={answer.isSuccess ? "No plans fit." : "Looking for plans."}
            />
          </div>
        )}
      </Card>
      {some.length > 0 && (
        <MarkedBar count={some.length} onClear={() => setMarked(new Set())}>
          <MenuButton
            kind="primary"
            busy={change.isSaving}
            {...blocked}
            head="New fee schedule"
            entries={schedChoices.map(({ value, text }) => ({ text, onSelect: () => void giveSched(value) }))}
          >
            Change fee schedule
          </MenuButton>
          <MenuButton
            busy={changeType.isSaving}
            {...blocked}
            head="New plan type"
            entries={planTypes.map(({ value, text }) => ({ text, onSelect: () => void giveType(value, text) }))}
          >
            Change plan type
          </MenuButton>
        </MarkedBar>
      )}
      {paper}
    </>
  );
}
