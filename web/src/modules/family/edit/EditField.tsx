// SPDX-License-Identifier: AGPL-3.0-or-later
// One field of Edit patient. Which fields there are, and their labels, is said by sections.ts; here is how each of them looks.
import { type ReactNode, useState } from "react";
import { api } from "../../../api/client";
import { toDial, useCall } from "../../../app/call";
import { useNow, useTimeAt } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { PatientField } from "../../../app/PatientField";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { readDate, shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { type Choice, PickField } from "../../../ui/PickField";
import { spaced } from "../words";
import {
  beginning,
  clinics,
  contactMethods,
  definitions,
  eligibilityCodes,
  feeSchedules,
  genders,
  grades,
  identities,
  inList,
  languages,
  named,
  orientations,
  positions,
  pronouns,
  providers,
  statuses,
  studentStatuses,
  urgencies,
  yesNo,
} from "./choices";
import { type Draft, type Field, longest, showDayTime } from "./draft";
import styles from "./Edit.module.css";
import { type Form, tiesOf, troubleText } from "./form";
import { isOn } from "./lists";
import { useOwnClinics } from "./own-clinics";
import { Races } from "./Races";
import { ageText } from "./required";
import { isSsnHidden } from "./sections";
import { leaveSsn, typed } from "./typing";

/** Boxes stand in a line of their own below the fields. */
export const isBox = (field: Field): boolean =>
  [
    "IsOutOfTexts",
    "IsOutOfEmail",
    "HasSuperBilling",
    "HasSignedTil",
    "IsApptScheduleRestricted",
    "SharesHistory",
  ].includes(field);

const halves: ReadonlySet<Field> = new Set(["Address", "Address2", "Email", "FeeSched", "ICEName", "ICEPhone"]);
/** How much of a row it takes. */
const spanOf = (field: Field) => (field === "AddrNote" ? styles.row : halves.has(field) ? styles.half : "");

type Plain<Value extends string | number> = readonly { value: Value; text: string }[];
type PhoneField = "HmPhone" | "WkPhone" | "WirelessPhone" | "ICEPhone";
type Named<Value> = { [Name in Field]: Draft[Name] extends Value ? Name : never }[Field];

export function EditField({
  form,
  field,
  label,
  zip,
}: {
  form: Form;
  field: Field;
  label: string;
  /** The ZIP code has a part of its own, which the form makes. */
  zip: ReactNode;
}) {
  const content = field === "Zip" ? zip : <Control {...{ form, field, label }} />;
  if (field === "Races") return content;
  return (
    <div className={spanOf(field)} data-field={field}>
      {content}
    </div>
  );
}

function Control({ form, field, label }: { form: Form; field: Field; label: string }) {
  const { now, before, lists, region, change } = form;
  const { mayChoose } = useOwnClinics();
  const ties = tiesOf(form, field);
  // Who may press View beside the field needs no words about it.
  const canView = !form.locks[field]?.needs;
  const withoutHint = canView ? { hint: undefined } : {};
  /** With a word to press beside it. */
  const beside = (control: ReactNode, button: ReactNode) =>
    button ? (
      <div className={styles.beside}>
        {control}
        {button}
      </div>
    ) : (
      control
    );
  const text = (name: Named<string>, more: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField
      label={label}
      value={now[name]}
      onChange={(value) => change({ [name]: typed(name, value, region) })}
      {...ties}
      {...more}
    />
  );
  /** A short list that is always the same. */
  const choice = <Name extends Field>(
    name: Name,
    choices: Draft[Name] extends string | number ? Plain<Draft[Name]> : never,
  ) => (
    <ChoiceField
      label={label}
      value={now[name] as string | number}
      choices={choices as Plain<string | number>}
      onChange={(value) => change({ [name]: value })}
      {...ties}
    />
  );
  /** A list of the practice; none is an empty text, which is no choice. */
  const code = (name: Named<string>, choices: Plain<string>) => (
    <ChoiceField
      label={label}
      value={now[name]}
      choices={[{ value: "", text: "None" }, ...choices]}
      onChange={(value) => change({ [name]: value })}
      {...ties}
    />
  );
  const row = (name: Named<number>, choices: readonly Choice<number>[], none = "None", canBeNone = true) => (
    <PickField
      label={label}
      value={now[name] || null}
      choices={choices}
      none={none}
      canBeNone={canBeNone}
      onChange={(value) => change({ [name]: value ?? 0 })}
      {...ties}
    />
  );
  const name = (
    at: "County" | "Site",
    names: readonly string[],
    about: (text: string) => string | undefined = () => undefined,
  ) => {
    const choices = named(names, now[at]).map((one) => ({ ...one, about: about(one.text) }));
    return (
      <PickField
        label={label}
        value={inList(choices, now[at])}
        choices={choices}
        none="None"
        canBeNone
        onChange={(value) => change({ [at]: value ?? "" })}
        {...ties}
      />
    );
  };

  switch (field) {
    case "PatStatus":
      return choice(field, statuses(now.PatStatus));
    case "Gender":
      return choice(field, genders);
    case "Position":
      return choice(field, positions);
    case "Pronoun":
      return choice(field, pronouns);
    case "TxtMsgOk":
      return choice(field, yesNo);
    case "PreferContactMethod":
    case "PreferConfirmMethod":
    case "PreferRecallMethod":
      return choice(field, contactMethods);
    case "GradeLevel":
      return choice(field, grades);
    case "Urgency":
      return choice(field, urgencies);
    case "StudentStatus":
      return choice(field, studentStatuses);
    case "CanadianEligibilityCode":
      return choice(field, eligibilityCodes);
    case "Language":
      return choice(field, languages(lists, now.Language));
    case "SexualOrientation":
    case "GenderIdentity":
      return (
        <div className={styles.field}>
          {code(field, field === "GenderIdentity" ? identities : orientations)}
          {now[field] === "OTH" && <Note form={form} field={`${field}Note`} label={label} />}
        </div>
      );
    case "BillingType":
      return row(field, definitions(lists, "BillingTypes", now.BillingType), "", false);
    case "PriProv": {
      // Somebody new has none only where the practice wants it chosen.
      const canBeNone = !now.PriProv && isOn(lists, "PriProvDefaultToSelectProv");
      return row(field, providers(lists, now.ClinicNum, now.PriProv), "Select Provider", canBeNone);
    }
    case "SecProv":
      return row(field, providers(lists, now.ClinicNum, now.SecProv));
    case "FeeSched":
      return row(field, feeSchedules(lists, now.FeeSched));
    case "ClinicNum":
      return row(field, clinics(lists, now.ClinicNum, mayChoose), "Unassigned");
    case "SpecialtyDefNum":
      return row(field, definitions(lists, "ClinicSpecialty", now.SpecialtyDefNum), "Unspecified");
    case "ResponsParty":
      return (
        <PatientField
          label={label}
          value={now.ResponsParty || null}
          none="None"
          canBeNone
          onChange={(PatNum) => change({ ResponsParty: PatNum ?? 0 })}
          {...ties}
        />
      );
    case "County":
      return name(
        field,
        lists.Counties.map((one) => one.CountyName),
      );
    case "Site":
      return name(
        field,
        lists.Sites.map((one) => one.Description),
        (text) => {
          const site = lists.Sites.find((one) => one.Description === text);
          return [site?.PlaceService && spaced(site.PlaceService), site?.Note].filter(Boolean).join(", ") || undefined;
        },
      );
    case "Races":
      return <Races form={form} />;
    case "State":
    case "MedicaidState":
      return (
        <div className={styles.field}>
          {text(field, field === "MedicaidState" ? { hint: "Put it in the insurance plan too." } : {})}
          <Suggestions
            names={beginning(
              lists.StateAbbrs.map((one) => one.Abbr),
              now[field] === before[field] ? "" : now[field],
            )}
            onChoose={(State) => change({ [field]: State })}
          />
        </div>
      );
    case "AddrNote":
      return (
        <NoteField
          kind="PatAddressNote"
          label={label}
          value={now.AddrNote}
          onChange={(AddrNote) => change({ AddrNote })}
          rows={2}
          {...ties}
        />
      );
    case "Birthdate":
      if (form.locks.Birthdate)
        return beside(
          <TextField
            label={label}
            value=""
            onChange={() => {}}
            {...ties}
            {...withoutHint}
            {...(canView && { hint: ageHint(form) })}
          />,
          canView && <View form={form} field={field} />,
        );
      return <Day {...{ form, field, label }} hint={ageHint(form)} />;
    case "DateFirstVisit":
    case "AdmitDate":
    case "DischargeDate":
      return <Day {...{ form, field, label }} />;
    case "DateTimeDeceased":
      return beside(text(field), <NowButton onPress={(time) => change({ [field]: showDayTime(time) })} />);
    case "SSN": {
      const leave = () => {
        const left = leaveSsn(now.SSN, before.SSN, region);
        if (left.text !== now.SSN) change({ SSN: left.text });
        if (left.fault) form.say(left.fault, field);
      };
      return beside(
        text(field, { onBlur: leave, ...withoutHint }),
        canView && isSsnHidden(before) && <View form={form} field={field} />,
      );
    }
    case "ChartNumber":
      return beside(text(field), <NextChartNumber onFound={(ChartNumber) => change({ ChartNumber })} />);
    case "EmployerName":
      return (
        <div className={styles.field}>
          {text(field)}
          <Suggestions
            names={beginning(
              lists.Employers.map((one) => one.EmpName),
              now.EmployerName === before.EmployerName ? "" : now.EmployerName,
            )}
            onChoose={(EmployerName) => change({ EmployerName })}
          />
        </div>
      );
    case "Email":
      return text(field, {
        inputMode: "email",
        hint: `Several with a comma between them. Characters remaining: ${Math.max((longest.Email ?? 0) - now.Email.length, 0)}`,
      });
    case "HmPhone":
    case "WkPhone":
    case "WirelessPhone":
    case "ICEPhone":
      return text(field, { inputMode: "tel", after: <Call form={form} field={field} label={label} /> });
    case "AskToArriveEarly":
      return text(field, { inputMode: "numeric", hint: "Minutes" });
    default:
      if (isBox(field)) return <Box {...{ form, field, label }} />;
      return text(field as Named<string>);
  }
}

/** Calls what stands in the field. That of the emergency contact belongs to them. */
function Call({ form: { now }, field, label }: { form: Form; field: PhoneField; label: string }) {
  const call = useCall();
  const who = field === "ICEPhone" ? now.ICEName : [now.FName, now.LName].filter(Boolean).join(" ");
  const why = toDial(now[field]) ? undefined : "There is no number to call.";
  return (
    <Button kind="subtle" icon="call" iconOnly why={why} onPress={() => call(now[field], who || undefined)}>
      {`Call ${label}`}
    </Button>
  );
}

/** What "Additional" means, which has to be said. */
function Note({
  form,
  field,
  label,
}: {
  form: Form;
  field: "SexualOrientationNote" | "GenderIdentityNote";
  label: string;
}) {
  return (
    <div data-field={field}>
      <TextField
        label={`${label}: please specify`}
        value={form.now[field]}
        onChange={(value) => form.change({ [field]: value })}
        {...tiesOf(form, field)}
      />
    </div>
  );
}

function Day({
  form,
  field,
  label,
  hint,
}: {
  form: Form;
  field: "Birthdate" | "DateFirstVisit" | "AdmitDate" | "DischargeDate";
  label: string;
  hint?: string | undefined;
}) {
  const today = useToday();
  return (
    <DateField
      label={label}
      value={readDate(form.now[field], today).value}
      // What is no date yet is no empty one either.
      onChange={(value, wrong) => form.change({ [field]: wrong === null ? shortDate(value) : "?" })}
      {...tiesOf(form, field)}
      {...(hint && { hint })}
    />
  );
}

const ageHint = (form: Form): string | undefined => {
  const text = ageText(form);
  return text ? `Age ${text}` : undefined;
};

export function Box({ form, field, label }: { form: Form; field: Field; label: string }) {
  const { readOnly, hint } = tiesOf(form, field);
  return (
    <div data-field={field}>
      <CheckField
        label={label}
        checked={form.now[field] === true}
        onChange={(value) => form.change({ [field]: value })}
        readOnly={readOnly}
      />
      {hint && <p className={styles.quiet}>{hint}</p>}
    </div>
  );
}

function View({ form, field }: { form: Form; field: "SSN" | "Birthdate" }) {
  return (
    <Button kind="subtle" onPress={() => form.view(field)}>
      View
      <span className="only-read">{field === "SSN" ? " the number" : " the birth date"}</span>
    </Button>
  );
}

/** The time in the practice. */
function NowButton({ onPress }: { onPress: (time: string) => void }) {
  const { day, minutes } = useNow();
  const timeAt = useTimeAt();
  return (
    <Button kind="subtle" onPress={() => onPress(timeAt(day, minutes))}>
      Now
    </Button>
  );
}

function NextChartNumber({ onFound }: { onFound: (ChartNumber: string) => void }) {
  const tell = useTell();
  const [isReading, setReading] = useState(false);
  const find = async () => {
    setReading(true);
    try {
      onFound((await api("getNextChartNumber", {})).ChartNumber);
    } catch (error) {
      tell({ kind: "danger", text: troubleText(error) });
    }
    setReading(false);
  };
  return (
    <Button kind="subtle" busy={isReading} onPress={() => void find()}>
      Auto
    </Button>
  );
}

/** Names that begin with what is typed. */
export function Suggestions({ names, onChoose }: { names: readonly string[]; onChoose: (name: string) => void }) {
  if (names.length === 0) return null;
  return (
    <ul className={styles.suggestions} aria-label="Suggestions">
      {names.map((one) => (
        <li key={one}>
          <Button kind="subtle" onPress={() => onChoose(one)}>
            {one}
          </Button>
        </li>
      ))}
    </ul>
  );
}
