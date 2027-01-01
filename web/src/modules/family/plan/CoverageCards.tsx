// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the plan: the patient who is covered by it, the subscriber's note, and when it was verified.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { isPrefOn } from "../../../app/lists";
import { PatientField } from "../../../app/PatientField";
import { usePatients } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { relationship } from "../coverage";
import { faultText } from "../insurance/FamilyPanel";
import { date, nameFL } from "../words";
import { type Draft, isCovered } from "./draft";
import styles from "./Plan.module.css";
import type { PlanForm } from "./usePlan";

const relations: readonly Schemas["Relat"][] = [
  "Self",
  "Spouse",
  "Child",
  "Employee",
  "HandicapDep",
  "SignifOther",
  "InjuredPlaintiff",
  "LifePartner",
  "Dependent",
];
const none: readonly number[] = [];
const upTo = (most: number) => Array.from({ length: most }, (_, at) => ({ value: at + 1, text: String(at + 1) }));

/** Who the chosen subscriber is: one of the family that came with the plan, the stored one, or anybody else, who is read. */
function useSubscriberName({ edit, draft }: PlanForm): string {
  const { Subscriber } = draft.Sub;
  const person = [...edit.SubscriberFamily, ...(edit.Subscriber ? [edit.Subscriber] : [])].find(
    (one) => one.PatNum === Subscriber,
  );
  const { rows } = usePatients(person || Subscriber === null ? none : [Subscriber]);
  const other = person ?? rows?.find((one) => one.PatNum === Subscriber);
  return other ? nameFL(other) : "";
}

export function CoverageCard({ form, entries }: { form: PlanForm; entries: MenuEntries }) {
  const { edit, opened, draft } = form;
  const [isOpen, setOpen] = useState(opened.isNewCoverage);
  const title = edit.Patient ? nameFL(edit.Patient) : "Subscriber";
  const { Sub, Pat } = draft;
  const subscriber = useSubscriberName(form);
  // What a save asks for stands in the fields.
  const isShown = isOpen || (form.fault !== null && /^(Subscriber ID|Relationship)/.test(form.fault));
  const facts = [
    { name: "Subscriber", value: subscriber },
    { name: "Subscriber ID", value: Sub.SubscriberID },
    {
      name: "Effective Dates",
      value: (Sub.DateEffective || Sub.DateTerm) && `${date(Sub.DateEffective) || "–"} to ${date(Sub.DateTerm) || "–"}`,
    },
    ...(!isCovered(opened)
      ? []
      : [
          { name: "Relationship", value: Pat.Relationship ? relationship(Pat.Relationship) : "" },
          { name: "Order", value: String(Pat.Ordinal) },
          { name: "Pending", value: Pat.IsPending && "Yes" },
          { name: "Optional Patient ID", value: Pat.PatID },
        ]),
    { name: "Assignment", value: Sub.AssignBen ? "Pay provider" : "Pay patient" },
    { name: "Release of Info", value: Sub.ReleaseInfo ? "Yes" : "No" },
    { name: "Last Benefit Request", value: date(edit.DateLastBenefitRequest) },
    ...(opened.PatPlanNum === null ? [] : [{ name: "Patient Plan ID", value: String(opened.PatPlanNum) }]),
  ];
  return (
    <Card
      title={title}
      icon="person"
      actions={
        <>
          {!isShown && <Button onPress={() => setOpen(true)}>Edit</Button>}
          <MenuButton icon="more" iconOnly entries={entries}>{`More for ${title}`}</MenuButton>
        </>
      }
    >
      {isShown ? <CoverageFields form={form} /> : <Facts facts={facts} />}
    </Card>
  );
}

function CoverageFields({ form }: { form: PlanForm }) {
  const { draft, change, note, opened, edit } = form;
  const { missing } = useRights();
  const { Sub, Pat } = draft;
  const setSub = (part: Partial<Draft["Sub"]>) => change((now) => ({ ...now, Sub: { ...now.Sub, ...part } }));
  const setPat = (part: Partial<Draft["Pat"]>) => change((now) => ({ ...now, Pat: { ...now.Pat, ...part } }));
  const day = (name: "DateEffective" | "DateTerm", label: string) => (
    <DateField
      label={label}
      value={Sub[name]}
      onChange={(value, fault) => {
        note(name, fault);
        if (fault === null) setSub({ [name]: value });
      }}
    />
  );
  // The order is among the patient's plans; a higher number than there are is put right by the save.
  const places = Math.max(Pat.Ordinal, edit.PatPlan?.Ordinal ?? 1, 4);
  return (
    <div className={styles.stack}>
      <SubscriberField form={form} />
      <TextField
        label="Subscriber ID"
        required
        maxLength={40}
        value={Sub.SubscriberID}
        onChange={(SubscriberID) => setSub({ SubscriberID })}
      />
      <Fields>
        {day("DateEffective", "Effective from")}
        {day("DateTerm", "Effective to")}
      </Fields>
      {isCovered(opened) && (
        <>
          <Fields>
            <ChoiceField
              label="Relationship to Subscriber"
              required
              value={Pat.Relationship}
              choices={relations.map((value) => ({ value, text: relationship(value) }))}
              onChange={(Relationship) => setPat({ Relationship })}
            />
            <ChoiceField
              label="Order"
              value={Pat.Ordinal}
              choices={upTo(places)}
              onChange={(Ordinal) => setPat({ Ordinal })}
            />
          </Fields>
          <TextField
            label="Optional Patient ID"
            maxLength={100}
            value={Pat.PatID}
            onChange={(PatID) => setPat({ PatID })}
          />
          <CheckField label="Pending" checked={Pat.IsPending} onChange={(IsPending) => setPat({ IsPending })} />
        </>
      )}
      <CheckField
        label="Assignment of Benefits (pay provider)"
        readOnly={missing("InsPlanChangeAssign").needs !== undefined}
        checked={Sub.AssignBen}
        onChange={(AssignBen) => setSub({ AssignBen })}
      />
      <CheckField
        label="Release of Information"
        checked={Sub.ReleaseInfo}
        onChange={(ReleaseInfo) => setSub({ ReleaseInfo })}
      />
    </div>
  );
}

/** The name, and the way to another one of the subscriber's family. It is rarely right, so it is asked. */
function SubscriberField({ form }: { form: PlanForm }) {
  const { edit, draft, change, lists } = form;
  const { missing } = useRights();
  const ask = useAsk();
  const [isOpen, setOpen] = useState(false);
  const [isOther, setOther] = useState(false);
  const name = useSubscriberName(form);
  const [isReading, setReading] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const InsSubNum = edit.InsSub?.InsSubNum ?? 0;
  const begin = async () => {
    setTrouble(null);
    let reason = "";
    // What isn't stored yet is used by nobody.
    if (InsSubNum) {
      setReading(true);
      try {
        const use = (await read("getInsSubUse", { Path: { InsSubNum } })).data;
        if (use.StopsChange) reason = inUse(use);
      } catch (error) {
        setReading(false);
        return setTrouble(faultText(error));
      }
      setReading(false);
    }
    if (reason && !isPrefOn(lists.Prefs, "SubscriberAllowChangeAlways"))
      return setTrouble(`Not allowed to change. ${reason}`);
    const text = [
      reason && `Warning!  Do not change unless fixing database corruption.  ${reason}`,
      "Change subscriber?  This should not normally be needed.",
    ];
    const isYes = await ask({
      title: "Change subscriber",
      text: text.filter(Boolean).join("\n\n"),
      yes: "Change",
      isCareful: reason !== "",
    });
    if (isYes) setOpen(true);
  };
  const choose = (Subscriber: number | null) =>
    change((now) => {
      if (Subscriber === null || Subscriber === now.Sub.Subscriber) return now;
      // The ID belongs to the person: back at the stored one, the stored ID is right again.
      const isStored = Subscriber === edit.InsSub?.Subscriber;
      return {
        ...now,
        Sub: { ...now.Sub, Subscriber, SubscriberID: (isStored && edit.InsSub?.SubscriberID) || "" },
      };
    });
  if (isOpen)
    return isOther ? (
      <PatientField
        label="Subscriber"
        hint="The ID belongs to the person, so enter the new one."
        value={draft.Sub.Subscriber}
        onChange={choose}
      />
    ) : (
      <div>
        <ChoiceField
          label="Subscriber"
          value={draft.Sub.Subscriber}
          choices={edit.SubscriberFamily.map((one) => ({ value: one.PatNum, text: nameFL(one) }))}
          hint="The family of the subscriber. The ID belongs to the person, so enter the new one."
          onChange={choose}
        />
        <Button kind="subtle" onPress={() => setOther(true)}>
          More patients
        </Button>
      </div>
    );
  return (
    <>
      <div className={styles.line}>
        <div>
          <span className={styles.quiet}>Subscriber</span>
          <span>{name}</span>
        </div>
        <Button kind="subtle" busy={isReading} {...missing("InsPlanChangeSubsc")} onPress={() => void begin()}>
          Change
        </Button>
      </div>
      {trouble && <Bar kind="warning">{trouble}</Bar>}
    </>
  );
}

/** What names the subscription, in words. */
export function inUse({ ClaimCount, EtransCount, PayPlanCount }: Schemas["InsSubUse"]): string {
  const counted = (count: number, one: string, many: string) =>
    count > 0 ? `${count} ${count === 1 ? one : many}` : "";
  const all = [
    counted(ClaimCount, "claim", "claims"),
    counted(EtransCount, "electronic transaction", "electronic transactions"),
    counted(PayPlanCount, "payment plan", "payment plans"),
  ].filter(Boolean);
  return `The subscriber has ${all.join(", ").replace(/, ([^,]+)$/, " and $1")} with this insurance.`;
}

export function NoteCard({ form: { draft, change } }: { form: PlanForm }) {
  return (
    <Card title="Subscriber note" icon="edit">
      <NoteField
        kind="InsPlan"
        label="Subscriber note"
        labelHidden
        rows={3}
        value={draft.Sub.SubscNote}
        onChange={(SubscNote) => change((now) => ({ ...now, Sub: { ...now.Sub, SubscNote } }))}
      />
    </Card>
  );
}

export function VerifiedFields({ form }: { form: PlanForm }) {
  const { draft, change, note, opened } = form;
  const { missing } = useRights();
  const today = useToday();
  const mayNot = missing("InsuranceVerification");
  const mayNotHide = missing("InsPlanEdit").needs !== undefined;
  const field = (name: "DateEligibilityVerified" | "DateBenefitsVerified", label: string) => (
    <div className={styles.line}>
      <DateField
        label={label}
        readOnly={mayNot.needs !== undefined}
        value={draft[name]}
        onChange={(value, fault) => {
          note(name, fault);
          if (fault === null) change((now) => ({ ...now, [name]: value }));
        }}
      />
      <Button
        kind="subtle"
        aria={{ "aria-label": `Now: ${label}` }}
        {...mayNot}
        onPress={() => change((now) => ({ ...now, [name]: today }))}
      >
        Now
      </Button>
    </div>
  );
  return (
    <Card title="Last verified" icon="done">
      <div className={styles.stack}>
        {isCovered(opened) && field("DateEligibilityVerified", "Eligibility Last Verified")}
        {field("DateBenefitsVerified", "Benefits Last Verified")}
        <CheckField
          label="Don't Verify"
          readOnly={mayNotHide}
          checked={draft.Plan.HideFromVerifyList}
          onChange={(HideFromVerifyList) => change((now) => ({ ...now, Plan: { ...now.Plan, HideFromVerifyList } }))}
        />
      </div>
    </Card>
  );
}
