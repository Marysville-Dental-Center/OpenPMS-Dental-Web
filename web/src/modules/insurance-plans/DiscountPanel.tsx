// SPDX-License-Identifier: AGPL-3.0-or-later
// One discount plan: its fee schedule, what its discounts post as, its limits, and who has it (FormDiscountPlanEdit, FormPatientListDiscount).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ApiError, ask as readNow } from "../../api/client";
import { useApi } from "../../app/data";
import { useForm } from "../../app/form";
import type { Lists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useTell } from "../../app/notice";
import { nameOf, usePatient } from "../../app/patient";
import { addressFor } from "../../app/places";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { CheckField, Fields, NoteField, TextField } from "../../ui/Field";
import { MoneyField } from "../../ui/MoneyField";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Loading } from "../../ui/States";
import { adjustmentTypes, type Body, blank, bodyOf, type Draft, draftOf, faultsOf, limits } from "./discount";
import styles from "./Plans.module.css";
import { counted } from "./words";

type Named = Lists<"FeeScheds" | "Defs">;
interface Props {
  lists: Named;
  onClose: () => void;
}

export function DiscountPanel({ DiscountPlanNum, ...props }: Props & { DiscountPlanNum: number | null }) {
  const answer = useApi(
    "getDiscountPlan",
    { Path: { DiscountPlanNum: DiscountPlanNum ?? 0 } },
    { isOn: DiscountPlanNum !== null, old: { types: ["discountplan.*", "discountplansub.*"] } },
  );
  if (DiscountPlanNum === null)
    return <Edit {...props} num={null} count={0} stored={{ fields: blank, etag: undefined }} />;
  const plan = answer.data?.data;
  if (plan)
    return (
      <Edit
        {...props}
        num={DiscountPlanNum}
        count={plan.PatCount ?? 0}
        stored={{ fields: draftOf(plan), etag: answer.data?.etag ?? undefined }}
      />
    );
  return (
    <Panel title="Discount Plan" onClose={props.onClose}>
      {answer.error ? <NotRead error={answer.error} onRetry={() => void answer.refetch()} /> : <Loading />}
    </Panel>
  );
}

function Edit({
  num,
  count,
  stored,
  lists,
  onClose,
}: Props & { num: number | null; count: number; stored: { fields: Draft; etag: string | undefined } }) {
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const { missing } = useRights();
  const right = missing("InsPlanEdit");
  const readOnly = Boolean(right.needs || right.why);
  const creating = useSave("createDiscountPlan", { record: "the discount plan" });
  const updating = useSave("updateDiscountPlan");
  const form = useForm<Draft>({
    stored,
    isNew: num === null,
    check: faultsOf,
    send: (mine, changes, etag) =>
      num === null
        ? creating.save({ Body: bodyOf(mine) as Body })
        : updating.save({ Path: { DiscountPlanNum: num }, Body: bodyOf(changes) }, { etag }),
    readAgain: async () => {
      if (num === null) return undefined;
      try {
        const now = await readNow("getDiscountPlan", { Path: { DiscountPlanNum: num } });
        return { fields: draftOf(now.data), etag: now.etag ?? undefined };
      } catch (error) {
        return error instanceof ApiError && error.status === 404 ? null : undefined;
      }
    },
  });
  const { mine, take, faults } = form;
  const save = async () => {
    const isSaved = await form.save();
    for (const name of ["listDiscountPlans", "getDiscountPlan"]) void memory.invalidateQueries({ queryKey: [name] });
    if (!isSaved) return false;
    tell({ kind: "done", text: num === null ? "The discount plan is added." : "The discount plan is saved." });
    return true;
  };
  const hide = async (IsHidden: boolean) => {
    if (
      IsHidden &&
      count > 0 &&
      !(await ask({
        title: "Hide this discount plan?",
        text: "It will no longer be available for assigning, but existing patients on plan will remain.",
        yes: "Hide",
      }))
    )
      return;
    form.set({ IsHidden });
  };
  const types = adjustmentTypes(lists.Defs, mine.DefNum);
  return (
    <Panel
      title={num === null ? "New Discount Plan" : stored.fields.Description || "Discount Plan"}
      about={num === null ? undefined : `Discount Plan ID ${num}`}
      message={
        form.trouble ? (
          <Bar kind="danger">{form.trouble}</Bar>
        ) : readOnly ? (
          <Bar kind="info">{`Only to read. ${right.why ?? `To change it you need the permission "${right.needs}".`}`}</Bar>
        ) : undefined
      }
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      {...(!readOnly && { onSave: save })}
      onClose={onClose}
    >
      <TextField
        label="Description"
        required
        maxLength={255}
        value={mine.Description}
        fault={faults.Description}
        readOnly={readOnly}
        onChange={take("Description")}
      />
      <Fields>
        <PickField
          label="Fee Schedule"
          required
          value={mine.FeeSchedNum}
          fault={faults.FeeSchedNum}
          readOnly={readOnly}
          choices={lists.FeeScheds.map((one) => ({
            value: one.FeeSchedNum,
            text: one.Description,
            isHidden: one.IsHidden,
          }))}
          onChange={take("FeeSchedNum")}
        />
        <PickField
          label="Adjustment Type"
          required
          value={mine.DefNum}
          fault={faults.DefNum}
          readOnly={readOnly}
          hint={
            types.length === 0
              ? "There is none for discount plans. It is made in Setup, Definitions, Adjustment Types."
              : undefined
          }
          choices={types}
          onChange={take("DefNum")}
        />
        <MoneyField
          label="Annual Max"
          hint="Nothing: no maximum"
          min={0}
          max={10_000_000_000}
          value={mine.AnnualMax}
          fault={faults.AnnualMax}
          readOnly={readOnly}
          onChange={take("AnnualMax")}
        />
      </Fields>
      <CheckField label="Hidden" checked={mine.IsHidden} readOnly={readOnly} onChange={(next) => void hide(next)} />
      <Section title="Frequency Limitations">
        <p className={styles.foot}>So many in a year. Nothing: no limit.</p>
        <Fields>
          {limits.map(([name, label]) => (
            <TextField
              key={name}
              label={label}
              letters={4}
              inputMode="numeric"
              value={mine[name]}
              fault={faults[name]}
              readOnly={readOnly}
              onChange={take(name)}
            />
          ))}
        </Fields>
      </Section>
      <NoteField
        kind="InsPlan"
        label="Plan Note"
        rows={4}
        value={mine.PlanNote}
        readOnly={readOnly}
        onChange={take("PlanNote")}
      />
      {num !== null && <Patients num={num} count={count} />}
    </Panel>
  );
}

/** Who has the plan. Their names are read only when somebody wants to see them. */
function Patients({ num, count }: { num: number; count: number }) {
  const [isOpen, setOpen] = useState(false);
  const { missingAny, missing } = useRights();
  const right = missingAny(["FamilyModule", "TPModule"]);
  const family = missing("FamilyModule");
  const { select } = usePatient();
  const router = useRouter();
  const answer = useApi(
    "listDiscountPlanPatients",
    { Path: { DiscountPlanNum: num } },
    { isOn: isOpen, old: { types: ["discountplansub.*", "patient.*"] } },
  );
  const people = answer.data?.data.Items;
  return (
    <Section title={`Patients: ${count.toLocaleString("en-US")}`}>
      {count === 0 ? (
        <p className={styles.foot}>Nobody has this plan.</p>
      ) : !isOpen ? (
        <div>
          <Button {...right} onPress={() => setOpen(true)}>
            List Patients
          </Button>
        </div>
      ) : people ? (
        <>
          <ul className={styles.people}>
            {people.map((one) => (
              <li key={one.PatNum}>
                <Button
                  kind="link"
                  {...family}
                  onPress={() =>
                    void select(one.PatNum).then(() =>
                      router.history.push(addressFor("patient-insurance", "", one.PatNum) ?? "/"),
                    )
                  }
                >
                  {nameOf(one)}
                </Button>
              </li>
            ))}
          </ul>
          {count > people.length && (
            <p
              className={styles.foot}
            >{`The first ${counted(people.length, "patient")} of ${count.toLocaleString("en-US")}.`}</p>
          )}
        </>
      ) : answer.error ? (
        <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
      ) : (
        <Loading />
      )}
    </Section>
  );
}
