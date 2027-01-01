// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts of Edit Claim, as the Windows app has them on its tabs: General, Attachments, and Misc with what a medical claim needs.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import type { ListRows } from "../../../app/lists";
import { DateField } from "../../../ui/DateField";
import { CheckField, ChoiceField, Fields, NoteField, RadioField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { toDollars } from "../../../ui/money";
import { Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Lists } from "../lists";
import { cents } from "../words";
import styles from "./Claim.module.css";
import { accidentChoices, placeChoices, planName, prosthesisChoices, relationChoices } from "./claim-facts";
import {
  attachedKinds,
  conditionCodes,
  conditionNames,
  flagsOf,
  flagsText,
  goesThroughApi,
  hasMedical,
  prosthesisOf,
  valueBody,
  valueCodes,
  valuePlaces,
  wayOf,
} from "./claim-more";
import type { Data } from "./claim-rows";
import type { Edit } from "./claim-save";

export interface Typing {
  data: Data;
  lists: Lists;
  /** What the fields hold. */
  now: Omit<Data["Claim"], keyof Edit> & Edit;
  /** Of that what is another than stored. */
  edit: Edit;
  change: (next: Edit) => void;
  /** A field that can't be read, or can again. */
  note: (name: string, fault: string | null) => void;
  referrals: readonly ListRows["Referrals"][];
}

type DayName =
  | "DateService"
  | "DateSentOrig"
  | "DateSent"
  | "DateReceived"
  | "AccidentDate"
  | "OrthoDate"
  | "DateIllnessInjuryPreg"
  | "DateOther";
export function DayOf({
  name,
  label,
  readOnly = false,
  now,
  change,
  note,
}: Typing & { name: DayName; label: string; readOnly?: boolean }) {
  return (
    <DateField
      label={label}
      value={now[name] ?? null}
      readOnly={readOnly}
      onChange={(day, fault) => {
        change({ [name]: day });
        note(name, fault);
      }}
    />
  );
}

type TextName =
  | "AccidentST"
  | "RefNumString"
  | "PreAuthString"
  | "PriorAuthorizationNumber"
  | "ClaimIdentifier"
  | "OrigRefNum"
  | "UniformBillType"
  | "AdmissionTypeCode"
  | "AdmissionSourceCode"
  | "PatientStatusCode";
function TextOf({
  name,
  label,
  hint,
  letters,
  now,
  change,
}: Typing & { name: TextName; label: string; hint?: string; letters?: number }) {
  return (
    <TextField
      label={label}
      value={now[name] ?? ""}
      {...(hint && { hint })}
      {...(letters && { maxLength: letters })}
      onChange={(text) => change({ [name]: text })}
    />
  );
}

/** A count, or months: up to 255, as the API keeps them. Empty is 0. */
type CountName = "OrthoTotalM" | "OrthoRemainM" | "Radiographs" | "AttachedImages" | "AttachedModels";
function CountOf({ name, label, now, change, note }: Typing & { name: CountName; label: string }) {
  const [text, setText] = useState(String(now[name] || ""));
  const isRead = (typed: string) => /^\d*$/.test(typed.trim()) && Number(typed) <= 255;
  return (
    <TextField
      label={label}
      inputMode="numeric"
      value={text}
      {...(!isRead(text) && { fault: "Enter a whole number up to 255." })}
      onChange={(typed) => {
        setText(typed);
        note(name, isRead(typed) ? null : "number");
        if (isRead(typed)) change({ [name]: Number(typed) });
      }}
    />
  );
}

const referralText = (one: ListRows["Referrals"]) => [one.LName, one.FName].filter(Boolean).join(", ");
function ReferralOf({
  name,
  label,
  doctorsOnly = false,
  onPick,
  now,
  referrals,
}: Typing & {
  name: "ReferringProv" | "OrderingReferralNum";
  label: string;
  doctorsOnly?: boolean;
  onPick: (ReferralNum: number | null) => void;
}) {
  const value = now[name] || null;
  return (
    <PickField
      label={label}
      none="None"
      canBeNone
      value={value}
      choices={referrals
        .filter((one) => one.ReferralNum === value || (!one.IsHidden && (!doctorsOnly || one.IsDoctor)))
        .map((one) => ({
          value: one.ReferralNum,
          text: referralText(one) || one.BusinessName || `Referral ${one.ReferralNum}`,
          ...(doctorsOnly && { about: `NPI: ${one.NationalProvID.trim() || "Missing"}` }),
        }))}
      onChange={onPick}
    />
  );
}

// ---- General -------------------------------------------------------------------------------------------------------------------------------

export function General(typing: Typing) {
  const { data, lists, now, edit, change, note } = typing;
  const stored = prosthesisOf(data, lists);
  const code = edit.IsProsthesis ?? stored.code;
  const isPlaced = lists.isOn("OrthoClaimUseDatePlacement") && Boolean(data.Claim.OrthoDate);
  return (
    <>
      <Section title="Place and accident">
        <Fields>
          <ChoiceField
            label="Place of Service"
            value={now.PlaceService ?? "Office"}
            choices={placeChoices}
            hint="The claim's procedures get it too."
            onChange={(PlaceService) => change({ PlaceService })}
          />
          <ChoiceField
            label="Employment Related"
            value={now.EmployRelated ?? "Unknown"}
            choices={(["Unknown", "Yes", "No"] as const).map((value) => ({ value, text: value }))}
            onChange={(EmployRelated) => change({ EmployRelated })}
          />
          <ChoiceField
            label="Accident Related"
            value={now.AccidentRelated ?? ""}
            choices={accidentChoices}
            onChange={(AccidentRelated) => change({ AccidentRelated })}
          />
          {now.AccidentRelated && (
            <>
              <DayOf {...typing} name="AccidentDate" label="Accident Date" />
              <TextOf {...typing} name="AccidentST" label="Accident State" letters={2} />
            </>
          )}
        </Fields>
      </Section>
      <Section title="Crown, Bridge, or Denture">
        {stored.has ? (
          <RadioField<string>
            label="Initial or replacement"
            value={code}
            choices={prosthesisChoices.filter((one) => one.value !== "N")}
            onChange={(IsProsthesis) => change({ IsProsthesis, ...(IsProsthesis !== "R" && { PriorDate: null }) })}
          />
        ) : (
          <p className={styles.quiet}>There is none on this claim.</p>
        )}
        {code === "R" && (
          <Fields>
            <DateField
              label="Prior Date of Placement"
              value={(edit.PriorDate === undefined ? stored.prior : edit.PriorDate) ?? null}
              onChange={(PriorDate, fault) => {
                change({ IsProsthesis: "R", PriorDate });
                note("PriorDate", fault);
              }}
            />
          </Fields>
        )}
        {stored.has && <p className={styles.quiet}>It goes to each crown, bridge or denture on this claim.</p>}
      </Section>
      <Section title="Claim Referral">
        <Fields>
          <ReferralOf
            {...typing}
            name="ReferringProv"
            label="Referring Provider"
            onPick={(ReferringProv) => change({ ReferringProv })}
          />
          <TextOf {...typing} name="RefNumString" label="Referral Number" />
        </Fields>
        <p className={styles.quiet}>Only enter these if required by your insurance company.</p>
      </Section>
      <Section title="Ortho">
        <CheckField label="Is For Ortho" checked={now.IsOrtho ?? false} onChange={(IsOrtho) => change({ IsOrtho })} />
        {(now.IsOrtho || now.OrthoDate || data.Claim.OrthoTotalM || data.Claim.OrthoRemainM) && (
          <Fields>
            <DayOf {...typing} name="OrthoDate" label="Date of Placement" readOnly={isPlaced} />
            <CountOf {...typing} name="OrthoTotalM" label="Months Total" />
            <CountOf {...typing} name="OrthoRemainM" label="Months Remaining" />
          </Fields>
        )}
      </Section>
      <Section title="Numbers and note">
        <Fields>
          <TextOf {...typing} name="PreAuthString" label="Predeterm Number" />
        </Fields>
        <NoteField
          kind="Claim"
          label="Claim Note (this will show on the claim when submitted)"
          rows={3}
          value={now.ClaimNote ?? ""}
          onChange={(ClaimNote) => change({ ClaimNote })}
        />
      </Section>
    </>
  );
}

/** Other Coverage: one of the plans of the family, and how the patient is related to its subscriber. */
export function OtherCoverage({ data, lists, now, change }: Typing) {
  const { data: answer } = useApi("getInsPlansToChoose", { Path: { PatNum: data.PatNum } });
  const plans = (answer?.data.InsSubs ?? []).filter((one) => !one.IsPlanGone);
  const isKnown = plans.some((one) => one.InsSubNum === now.InsSubNum2);
  return (
    <>
      <PickField
        label="Other Coverage"
        none="None"
        canBeNone
        value={now.InsSubNum2 || null}
        choices={[
          ...(now.InsSubNum2 && !isKnown
            ? [{ value: now.InsSubNum2, text: planName(data, now.PlanNum2, lists) || "A plan that is gone" }]
            : []),
          ...plans.map((one) => ({
            value: one.InsSubNum,
            text: one.CarrierName,
            about: [one.SubscriberName?.LName, one.SubscriberName?.FName].filter(Boolean).join(", "),
          })),
        ]}
        onChange={(InsSubNum2) => {
          const plan = plans.find((one) => one.InsSubNum === InsSubNum2);
          if (InsSubNum2 === null) change({ InsSubNum2: null, PlanNum2: null, PatRelat2: "Self" });
          else if (plan) change({ InsSubNum2, PlanNum2: plan.PlanNum });
        }}
      />
      {now.InsSubNum2 ? (
        <ChoiceField
          label="Relationship, other coverage"
          value={now.PatRelat2 ?? "Self"}
          choices={relationChoices}
          onChange={(PatRelat2) => change({ PatRelat2 })}
        />
      ) : null}
    </>
  );
}

// ---- Attachments ---------------------------------------------------------------------------------------------------------------------------

export function SentSeparately(typing: Typing) {
  const { data, now, change } = typing;
  const { CommBridge, IsAttachmentSendAllowed } = data.Sending;
  if (IsAttachmentSendAllowed && (CommBridge === "ClaimConnect" || CommBridge === "EDS"))
    return <p className={styles.quiet}>The clearinghouse of this claim takes its attachments itself.</p>;
  const isApi = goesThroughApi(data);
  const flags = flagsOf(now.AttachedFlags);
  const kinds = new Set(flags);
  const way = wayOf(data, flags);
  const AttachmentID = now.AttachmentID ?? "";
  const mark = (more: { kinds?: ReadonlySet<string>; way?: "Mail" | "Elect"; AttachmentID?: string }) =>
    change({
      ...(more.AttachmentID !== undefined && { AttachmentID: more.AttachmentID }),
      AttachedFlags: flagsText(data, now.AttachedFlags, { kinds, way, AttachmentID, ...more }),
    });
  return (
    <>
      <p className={styles.quiet}>
        {isApi
          ? "The files of this claim go with it, unless they are to go by mail."
          : "The attachments indicated here must be sent separately."}
      </p>
      <Fields>
        <CountOf {...typing} name="Radiographs" label="Radiographs" />
        <CountOf {...typing} name="AttachedImages" label="Oral Images" />
        <CountOf {...typing} name="AttachedModels" label="Models" />
      </Fields>
      {attachedKinds.map(({ flag, text }) => (
        <CheckField
          key={flag}
          label={text}
          checked={kinds.has(flag)}
          onChange={(isOn) => {
            const next = new Set(kinds);
            if (isOn) next.add(flag);
            else next.delete(flag);
            mark({ kinds: next });
          }}
        />
      ))}
      <RadioField
        label="How they are sent"
        value={way}
        choices={[
          { value: "Mail" as const, text: "By Mail" },
          { value: "Elect" as const, text: "Electronically" },
        ]}
        onChange={(next) => mark({ way: next })}
      />
      {!isApi && (
        <TextField
          label="Attachment ID Number"
          hint="Example: NEA#1234567"
          value={AttachmentID}
          onChange={(text) => mark({ AttachmentID: text })}
        />
      )}
    </>
  );
}

// ---- Misc ----------------------------------------------------------------------------------------------------------------------------------

const programs: Readonly<Record<Schemas["EnumClaimSpecialProgram"], string>> = {
  none: "None",
  EPSDT_1: "EPSDT",
  Handicapped_2: "Handicapped",
  SpecialFederal_3: "Special Federal",
  Disability_5: "Disability",
  SecondOpinion_9: "Second Opinion",
};
const ofIllness: Readonly<Record<Schemas["DateIllnessInjuryPregQualifier"], string>> = {
  None: "None",
  OnsetCurSymptoms: "Onset of Current Symptoms",
  LastMenstrualPeriod: "Last Menstrual Period",
};
const ofOther: Readonly<Record<Schemas["DateOtherQualifier"], string>> = {
  None: "None",
  ReportStart: "Report Start",
  ReportEnd: "Report End",
  LatestVisitConsult: "Latest Visit or Consultation",
  Accident: "Accident",
  FirstVisitConsult: "First Visit or Consultation",
  ChronicCondManifest: "Chronic Condition Manifestation",
  InitialTreatment: "Initial Treatment",
  LastXray: "Last X-ray",
  Prescription: "Prescription",
};
const choicesOf = <T extends string>(texts: Readonly<Record<T, string>>) =>
  (Object.keys(texts) as T[]).map((value) => ({ value, text: texts[value] }));

export function Misc(typing: Typing) {
  const { data, lists, now, change, note } = typing;
  const MedType = now.MedType ?? "Dental";
  const prepared = data.PreparedClaimIdentifier;
  return (
    <>
      <Section title="Correction and identifiers">
        <Fields>
          <ChoiceField
            label="Correction Type"
            value={now.CorrectionType ?? "Original"}
            choices={(["Original", "Replacement", "Void"] as const).map((value) => ({ value, text: value }))}
            onChange={(CorrectionType) => change({ CorrectionType })}
          />
          <TextOf
            {...typing}
            name="ClaimIdentifier"
            label="Claim Identifier (CLM01)"
            hint={`Denti-Cal: PDCN.${prepared ? ` By itself it is ${prepared}.` : ""}`}
          />
          <TextOf {...typing} name="PriorAuthorizationNumber" label="Prior Authorization" hint="Denti-Cal: NOA DCN" />
          <TextOf {...typing} name="OrigRefNum" label="Original Ref. Num" hint="Denti-Cal: Replacement DCN" />
          <ChoiceField
            label="Special Program"
            value={now.SpecialProgramCode ?? "none"}
            choices={choicesOf(programs)}
            onChange={(SpecialProgramCode) => change({ SpecialProgramCode })}
          />
          <MoneyField
            label="Share of Cost Amount"
            value={now.ShareOfCost ? cents(now.ShareOfCost) : null}
            onChange={(amount, fault) => {
              note("ShareOfCost", fault);
              if (fault === null) change({ ShareOfCost: toDollars(amount ?? 0) });
            }}
          />
        </Fields>
      </Section>
      <Section title="Medical">
        <Fields>
          <ChoiceField
            label="Med/Dent"
            value={MedType}
            choices={(["Dental", "Medical", "Institutional"] as const).map((value) => ({ value, text: value }))}
            onChange={(next) => change({ MedType: next })}
          />
          <PickField
            label="Ordering Provider Override, internal"
            none="None"
            canBeNone
            value={now.ProvOrderOverride || null}
            choices={lists
              .all("Providers")
              .filter((one) => !one.IsHidden || one.ProvNum === now.ProvOrderOverride)
              .map((one) => ({
                value: one.ProvNum,
                text: one.Abbr,
                about: `NPI: ${one.NationalProvID?.trim() || "Missing"}`,
              }))}
            onChange={(ProvOrderOverride) =>
              change({ ProvOrderOverride, ...(ProvOrderOverride && { OrderingReferralNum: null }) })
            }
          />
          <ReferralOf
            {...typing}
            name="OrderingReferralNum"
            label="Ordering Provider Override, referral"
            doctorsOnly
            onPick={(OrderingReferralNum) =>
              change({ OrderingReferralNum, ...(OrderingReferralNum && { ProvOrderOverride: null }) })
            }
          />
          <DayOf {...typing} name="DateIllnessInjuryPreg" label="Current Illness, Injury, or Pregnancy (LMP)" />
          <ChoiceField
            label="Date Qualifier, illness"
            value={now.DateIllnessInjuryPregQualifier ?? "None"}
            choices={choicesOf(ofIllness)}
            onChange={(DateIllnessInjuryPregQualifier) => change({ DateIllnessInjuryPregQualifier })}
          />
          <DayOf {...typing} name="DateOther" label="Other Condition or Treatment" />
          <ChoiceField
            label="Date Qualifier, other condition"
            value={now.DateOtherQualifier ?? "None"}
            choices={choicesOf(ofOther)}
            onChange={(DateOtherQualifier) => change({ DateOtherQualifier })}
          />
        </Fields>
        <CheckField
          label="Is Outside Lab"
          checked={now.IsOutsideLab ?? false}
          onChange={(IsOutsideLab) => change({ IsOutsideLab })}
        />
      </Section>
      {hasMedical(data, MedType) && <Ub04 {...typing} />}
    </>
  );
}

/** The paper of a hospital: its codes, with an amount beside each value code. */
function Ub04(typing: Typing) {
  const { data, edit, change, note } = typing;
  const [values, setValues] = useState(() => valueCodes(data));
  const conditions = edit.ConditionCodes ?? conditionCodes(data);
  const put = (at: number, more: Partial<(typeof values)[number]>) => {
    const next = values.map((one, place) => (place === at ? { ...one, ...more } : one));
    setValues(next);
    change({ ValueCodes: valueBody(data, next) });
  };
  return (
    <Section title="UB04">
      <Fields>
        <TextOf {...typing} name="UniformBillType" label="Type of Bill (3 digit)" letters={3} />
        <TextOf {...typing} name="AdmissionTypeCode" label="Admission Type (1 digit)" letters={1} />
        <TextOf {...typing} name="AdmissionSourceCode" label="Admission Source (1 char)" letters={1} />
        <TextOf {...typing} name="PatientStatusCode" label="Patient Status (2 digit)" letters={2} />
      </Fields>
      <Section title="Value Codes" level={4}>
        <Fields columns={4}>
          {valuePlaces.map((place, at) => [
            <TextField
              key={place}
              label={`${place}, code`}
              maxLength={2}
              value={values[at]?.ValCode ?? ""}
              onChange={(ValCode) => put(at, { ValCode })}
            />,
            <MoneyField
              key={`${place} amount`}
              label={`${place}, amount`}
              value={values[at]?.amount || null}
              onChange={(amount, fault) => {
                note(`value ${place}`, fault);
                if (fault === null) put(at, { amount: amount ?? 0 });
              }}
            />,
          ])}
        </Fields>
      </Section>
      <Section title="Condition Codes" level={4}>
        <Fields columns={4}>
          {conditionNames.map((name, at) => (
            <TextField
              key={name}
              label={`Condition code ${at + 1}`}
              maxLength={2}
              value={conditions[name] ?? ""}
              onChange={(text) => change({ ConditionCodes: { ...conditions, [name]: text } })}
            />
          ))}
        </Fields>
      </Section>
    </Section>
  );
}
