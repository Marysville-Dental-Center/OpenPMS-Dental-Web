// SPDX-License-Identifier: AGPL-3.0-or-later
// What a patient has used of the benefits elsewhere, such as with another dentist: each entry with its date, changed where it stands.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { mayHaveGone } from "../../../app/open";
import { useOnlyShown } from "../../../app/otherProgram";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, useToday } from "../../../ui/dates";
import { Fields } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { toCents, toDollars } from "../../../ui/money";
import { Section } from "../../../ui/Panel";
import { Loading, Nothing } from "../../../ui/States";
import { changedBy, clashes, isChanged as isStale, typedOver } from "../useDraft";
import { amount, date } from "../words";
import type { Coverage } from "./coverages";
import { faultSentence, faultText } from "./FamilyPanel";
import styles from "./Insurance.module.css";

type Adjustment = Schemas["InsPlanEditAdjustment"];

/** How the API takes a date that is left empty. */
const noDate = "0001-01-01";

interface Values {
  ProcDate: Day;
  InsPayAmt: number;
  DedApplied: number;
}
const valuesOf = ({ ProcDate, InsPayAmt, DedApplied }: Adjustment): Values => ({
  ProcDate: ProcDate ?? noDate,
  InsPayAmt,
  DedApplied,
});
/** By the names of the fields, for what is said of them. */
const inWords = ({ ProcDate, InsPayAmt, DedApplied }: Values) => ({
  Date: date(ProcDate),
  "Insurance Used": amount(InsPayAmt),
  "Deductible Used": amount(DedApplied),
});

export function Adjustments({
  PatNum,
  coverage,
  whose,
  isCard = false,
}: {
  PatNum: number;
  coverage: Pick<Coverage, "PlanNum" | "PatPlanNum" | "InsSubNum">;
  /** Of the insurance, where several stand below each other. */
  whose?: string;
  /** On a page, where it stands by itself. */
  isCard?: boolean;
}) {
  const { PlanNum, PatPlanNum, InsSubNum } = coverage;
  const off = useOnlyShown();
  const read = useApi("getInsPlanEdit", { Path: { PlanNum }, Query: { PatPlanNum } }, { shown: { PatNums: [PatNum] } });
  /** The entry that is open; 0 is a new one. */
  const [open, setOpen] = useState<number | null>(null);
  const done = () => {
    setOpen(null);
    void read.refetch();
  };
  const form = (now?: Adjustment) => (
    <Form
      key={now?.ClaimProcNum ?? "new"}
      ids={{ PatNum, PlanNum, InsSubNum }}
      {...(now && { now })}
      onDone={done}
      // It may be there: then it stands in the list, before somebody enters it once more.
      onDoubt={() => void read.refetch()}
      newest={async (number) =>
        (await read.refetch()).data?.data.Adjustments.find((one) => one.ClaimProcNum === number)
      }
      onCancel={() => setOpen(null)}
    />
  );
  const rows = read.data?.data.Adjustments;
  const add = (
    <Button kind="subtle" icon="add" onPress={() => setOpen(0)} {...off}>
      Add
    </Button>
  );
  const inside = (
    <>
      {read.isError && (
        <Nothing
          action={
            <Button kind="subtle" onPress={() => void read.refetch()}>
              Retry
            </Button>
          }
        >
          {`The adjustments cannot be shown now. ${faultSentence(read.error)}`}
        </Nothing>
      )}
      {read.isPending && <Loading />}
      {rows?.length === 0 && open === null && <Nothing>Nothing used elsewhere.</Nothing>}
      {rows && rows.length > 0 && (
        <ul className={styles.lines}>
          {rows.map((one) =>
            open === one.ClaimProcNum ? (
              <li key={one.ClaimProcNum}>{form(one)}</li>
            ) : (
              <li key={one.ClaimProcNum}>
                <span>{date(one.ProcDate) || "No date"}</span>
                <span>{`Ins Used ${amount(one.InsPayAmt)} · Ded Used ${amount(one.DedApplied)}`}</span>
                <Button
                  kind="subtle"
                  icon="edit"
                  iconOnly
                  onPress={() => setOpen(one.ClaimProcNum)}
                  {...off}
                >{`Edit the adjustment of ${date(one.ProcDate) || "no date"}`}</Button>
              </li>
            ),
          )}
        </ul>
      )}
      {open === 0 && form()}
    </>
  );
  return isCard ? (
    <Card title="Adjustments" icon="account" actions={add}>
      {inside}
    </Card>
  ) : (
    <Section title={["Adjustments to Insurance Benefits", whose].filter(Boolean).join(", ")} level={4} actions={add}>
      {inside}
    </Section>
  );
}

function Form({
  ids,
  now: given,
  onDone,
  onDoubt,
  newest,
  onCancel,
}: {
  ids: { PatNum: number; PlanNum: number; InsSubNum: number };
  now?: Adjustment;
  onDone: () => void;
  onDoubt: () => void;
  /** As it is stored now; nothing: it is gone. */
  newest: (ClaimProcNum: number) => Promise<Adjustment | undefined>;
  onCancel: () => void;
}) {
  // As it was when it was opened: a newer one must not be overwritten unseen.
  const [now, setNow] = useState(given);
  const today = useToday();
  const ask = useAsk();
  const create = useSave("createInsuranceAdjustment", { record: "the adjustment" });
  const update = useSave("updateClaimProc");
  const remove = useSave("deleteClaimProc");
  const [day, setDay] = useState<Day | null>(now ? now.ProcDate : today);
  const [insurance, setInsurance] = useState<number | null>(toCents(now?.InsPayAmt ?? 0));
  const [deductible, setDeductible] = useState<number | null>(toCents(now?.DedApplied ?? 0));
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [isChanged, setChanged] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  useUnsaved(isChanged);
  const note = (name: string, text: string | null) => {
    setFault(null);
    setChanged(true);
    setWrong((all) => new Set([...[...all].filter((one) => one !== name), ...(text === null ? [] : [name])]));
  };
  /** Somebody else was faster: theirs is the stored one now, with what is typed over it. */
  const goOnWith = async (before: Adjustment, mine: Values) => {
    const newer = await newest(before.ClaimProcNum);
    if (!newer) return setFault("Somebody else has deleted this adjustment meanwhile.");
    const [was, theirs] = [valuesOf(before), valuesOf(newer)];
    const next = typedOver(mine, was, theirs);
    setNow(newer);
    setDay(next.ProcDate === noDate ? null : next.ProcDate);
    setInsurance(toCents(next.InsPayAmt));
    setDeductible(toCents(next.DedApplied));
    setFault(changedBy(clashes(inWords(mine), inWords(was), inWords(theirs))));
  };
  const save = async () => {
    if (wrong.size > 0) return setFault("Please fix data entry errors first.");
    const values: Values = {
      ProcDate: day ?? noDate,
      InsPayAmt: toDollars(insurance ?? 0),
      DedApplied: toDollars(deductible ?? 0),
    };
    const before = now && valuesOf(now);
    const typed = Object.entries(values).filter(([name, value]) => value !== before?.[name as keyof Values]);
    if (typed.length === 0) return onDone();
    const saved = now
      ? await update.save(
          {
            Path: { ClaimProcNum: now.ClaimProcNum },
            Query: { InsEditLog: true },
            Body: Object.fromEntries(typed) as Partial<Values>,
          },
          { etag: now.ETag },
        )
      : await create.save({ Body: { ...ids, ...values, InsEditLog: true } });
    if (saved.ok) return onDone();
    if (now && isStale(saved.error)) return goOnWith(now, values);
    if (mayHaveGone(saved.error)) onDoubt();
    setFault(faultText(saved.error));
  };
  const deleteIt = async () => {
    if (!now) return;
    const question = { title: "Delete?", text: "The benefits then count as if this was never used.", yes: "Delete" };
    if (!(await ask({ ...question, isDanger: true }))) return;
    const gone = await remove.save(
      { Path: { ClaimProcNum: now.ClaimProcNum }, Query: { Context: "InsuranceAdjustment", InsEditLog: true } },
      { etag: now.ETag },
    );
    if (gone.ok) return onDone();
    if (isStale(gone.error)) return goOnWith(now, valuesOf(now));
    if (mayHaveGone(gone.error)) onDoubt();
    setFault(faultText(gone.error));
  };
  return (
    <fieldset className={styles.options}>
      <legend>{now ? "Edit adjustment" : "New adjustment"}</legend>
      {fault && <Bar kind="danger">{fault}</Bar>}
      <Fields>
        <DateField
          label="Date"
          hint="It has to fall within the benefit year for which it counts."
          value={day}
          onChange={(value, text) => {
            setDay(value);
            note("date", text);
          }}
        />
        <MoneyField
          label="Insurance Used"
          value={insurance}
          onChange={(value, text) => {
            setInsurance(value);
            note("insurance", text);
          }}
        />
        <MoneyField
          label="Deductible Used"
          value={deductible}
          onChange={(value, text) => {
            setDeductible(value);
            note("deductible", text);
          }}
        />
      </Fields>
      <div className={styles.date}>
        <Button busy={create.isSaving || update.isSaving || remove.isSaving} onPress={() => void save()}>
          Save adjustment
        </Button>
        <Button kind="subtle" onPress={onCancel}>
          Cancel
        </Button>
        {now && (
          <Button kind="danger" icon="delete" onPress={() => void deleteIt()}>
            Delete
          </Button>
        )}
      </div>
    </fieldset>
  );
}
