// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of a procedure, in the order in which staff need them. The same for one that is stored and for one that isn't entered yet.
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { RangeField, SurfacesField, surfacesFor, ToothField } from "../../../app/picking/PlaceFields";
import { useSession } from "../../../app/session";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { showMoney, toCents, toDollars } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import { TimeField } from "../../../ui/TimeField";
import { timeFrom, timeTo } from "../../../ui/times";
import type { Code, Lists } from "../lists";
import { dayOf, groupCode } from "../rows";
import { numberingOf, showSextant, showSurfaces } from "../teeth";
import type { Part } from "./closing";
import type { Values } from "./editing";
import { FindCode } from "./FindCode";
import styles from "./Procedure.module.css";

export interface PartProps {
  values: Values;
  code: Code | undefined;
  lists: Lists;
  closed: (part: Part) => string | undefined;
  onEdit: (change: Values) => void;
  /** What is typed and can't be read. Null: it can be again. */
  onFault: (field: string, fault: string | null) => void;
}

const nameOf = (code: Code) => `${code.ProcCode} ${code.LaymanTerm || code.Descript}`;

/** What is missing of the place, in words. */
export function placeFault({ ToothNum, Surf, ToothRange }: Values, code: Code | undefined): string | null {
  const area = code?.TreatArea;
  if ((area === "Surf" || area === "Tooth") && !ToothNum) return "This code needs a tooth.";
  if (area === "Surf" && !Surf) return "This code needs at least one surface.";
  if ((area === "Quad" || area === "Sextant" || area === "Arch") && !Surf) return "This code needs an area.";
  if (area === "ToothRange" && !ToothRange) return "This code needs teeth.";
  return null;
}

/** Only codes for the same part of the mouth can take each other's place. */
export function CodeField({
  values,
  code,
  lists,
  closed,
  isBusy = false,
  onCode,
}: Pick<PartProps, "values" | "code" | "lists" | "closed"> & { isBusy?: boolean; onCode: (CodeNum: number) => void }) {
  const choices = useMemo(
    () =>
      lists.codes
        .filter(
          (one) =>
            one.CodeNum === code?.CodeNum ||
            (one.ProcCode !== groupCode &&
              one.TreatArea === code?.TreatArea &&
              one.AreaAlsoToothRange === code?.AreaAlsoToothRange &&
              !lists.def(one.ProcCat)?.IsHidden),
        )
        .map((one) => ({ value: one.CodeNum, text: nameOf(one) })),
    [lists, code],
  );
  return (
    <PickField
      label="Procedure Code"
      isWide
      value={values.CodeNum ?? null}
      choices={choices}
      none="The code is gone: choose another one."
      readOnly={closed("code") !== undefined || isBusy}
      onChange={(next) => next && next !== values.CodeNum && onCode(next)}
    />
  );
}

const areas = {
  Quad: [
    ["UR", "Upper Right"],
    ["UL", "Upper Left"],
    ["LR", "Lower Right"],
    ["LL", "Lower Left"],
  ],
  Arch: [
    ["U", "Upper"],
    ["L", "Lower"],
  ],
} as const;

export function PlacePart({ values, code, lists, closed, onEdit }: PartProps) {
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const readOnly = closed("place") !== undefined;
  const area = code?.TreatArea;
  const surfaces = { letters: values.Surf ?? "", isLingualClassV: Boolean(values.IsLingualClassV) };
  const choices =
    area === "Quad" || area === "Arch"
      ? areas[area].map(([value, text]) => ({ value: value as string, text }))
      : ["1", "2", "3", "4", "5", "6"].map((value) => ({ value, text: showSextant(value, numbering) }));
  const isArea = area === "Quad" || area === "Arch" || area === "Sextant";
  return (
    <>
      {(area === "Tooth" || area === "Surf") && (
        <ToothField
          value={values.ToothNum ?? ""}
          numbering={numbering}
          readOnly={readOnly}
          onChange={(ToothNum) => {
            if (area === "Tooth" || !ToothNum) return onEdit({ ToothNum });
            const { letters, isLingualClassV } = surfacesFor(surfaces, ToothNum);
            onEdit({ ToothNum, Surf: letters, IsLingualClassV: isLingualClassV });
          }}
        />
      )}
      {area === "Surf" && readOnly && (
        <TextField
          label="Surfaces"
          value={showSurfaces(surfaces.letters, values.ToothNum ?? "", surfaces.isLingualClassV)}
          readOnly
          onChange={() => {}}
        />
      )}
      {area === "Surf" && !readOnly && (
        <SurfacesField
          title="Surfaces"
          value={surfaces}
          tooth={values.ToothNum ?? ""}
          isCanada={lists.pref("LanguageAndRegion").endsWith("CA")}
          isField
          onChange={({ letters, isLingualClassV }) => onEdit({ Surf: letters, IsLingualClassV: isLingualClassV })}
        />
      )}
      {isArea && (
        <ChoiceField
          label={area === "Quad" ? "Quadrant" : area}
          value={values.Surf || null}
          none="Choose"
          choices={choices}
          readOnly={readOnly}
          onChange={(Surf) => onEdit({ Surf })}
        />
      )}
      {(area === "ToothRange" || code?.AreaAlsoToothRange) && (
        <RangeField
          title="Tooth Range"
          value={values.ToothRange ?? ""}
          numbering={numbering}
          readOnly={readOnly}
          onChange={(ToothRange) => onEdit({ ToothRange })}
        />
      )}
    </>
  );
}

/** One of the practice's definitions. The own one stays there when it was hidden since. */
function DefField({
  label,
  category,
  name,
  part,
  none,
  isWide,
  ...props
}: PartProps & {
  label: string;
  category: string;
  name: "Dx" | "Prognosis" | "Priority" | "BillingTypeOne" | "BillingTypeTwo";
  part: Part;
  none: string;
  isWide?: boolean;
}) {
  const { values, lists, closed, onEdit } = props;
  return (
    <PickField
      label={label}
      value={values[name] || null}
      none={none}
      canBeNone
      isWide={isWide}
      choices={lists
        .defsOf(category)
        .filter((one) => !one.IsHidden || one.DefNum === values[name])
        .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
      readOnly={closed(part) !== undefined}
      onChange={(number) => onEdit({ [name]: number })}
    />
  );
}

/** Who, where, and what for. */
export function WhoPart({ isNew = false, ...props }: PartProps & { isNew?: boolean }) {
  const { values, lists, closed, onEdit } = props;
  const provider = lists.provider(values.ProvNum);
  const { User } = useSession().session;
  const clinic = lists.clinic(values.ClinicNum);
  const withOwn = <T,>(all: readonly T[], own: T | undefined) => (own && !all.includes(own) ? [own, ...all] : all);
  return (
    <>
      <PickField
        label="Provider"
        value={values.ProvNum || null}
        none={isNew ? "As usual" : ""}
        choices={withOwn(lists.providers, provider).map((one) => ({ value: one.ProvNum, text: one.Abbr }))}
        readOnly={closed("provider") !== undefined}
        onChange={(ProvNum) => ProvNum && onEdit({ ProvNum })}
      />
      {lists.hasClinics && (
        <PickField
          label="Clinic"
          value={values.ClinicNum || null}
          none={isNew ? "As usual" : "None"}
          choices={withOwn(lists.clinicsFor(User.UserNum), clinic).map((one) => ({
            value: one.ClinicNum,
            text: one.Abbr,
          }))}
          readOnly={closed("clinic") !== undefined}
          onChange={(ClinicNum) => ClinicNum && onEdit({ ClinicNum })}
        />
      )}
      {!lists.isOn("EasyHideClinical") && (
        <>
          <DefField {...props} label="Diagnosis" category="Diagnosis" name="Dx" part="diagnosis" none="None" />
          <DefField {...props} label="Prognosis" category="Prognosis" name="Prognosis" part="billing" none="None" />
        </>
      )}
      <DefField {...props} label="Priority" category="TxPriorities" name="Priority" part="priority" none="None" />
    </>
  );
}

export function FeePart({
  isFeeHidden,
  isNew = false,
  usual,
  onFee,
  ...props
}: PartProps & {
  isFeeHidden: boolean;
  isNew?: boolean /** The practice's fee for it. */;
  usual?: number | null;
  onFee: (fee: number | null) => void;
}) {
  const { values, closed, onEdit, onFault } = props;
  return (
    <>
      {!isFeeHidden && (
        <MoneyField
          label="Amount"
          value={values.ProcFee === undefined ? null : toCents(values.ProcFee)}
          readOnly={closed("fee") !== undefined}
          onChange={(cents, fault) => {
            onFault("Amount", fault);
            if (!fault) onFee(cents === null ? null : toDollars(cents));
          }}
        />
      )}
      <MoneyField
        label="Discount"
        value={values.Discount ? toCents(values.Discount) : null}
        min={0}
        readOnly={closed("discount") !== undefined}
        onChange={(cents, fault) => {
          onFault("Discount", fault);
          if (!fault) onEdit({ Discount: toDollars(cents ?? 0) });
        }}
      />
      {isNew && !isFeeHidden && values.ProcFee === undefined && (
        <p className={styles.wide}>
          {`Without an amount it gets the practice's fee${usual ? `, ${showMoney(toCents(usual))}` : ""}.`}
        </p>
      )}
    </>
  );
}

/** The time of day; midnight is none. */
function ClockField({ label, name, ...props }: PartProps & { label: string; name: "ProcTime" | "ProcTimeEnd" }) {
  const { values, closed, onEdit, onFault } = props;
  return (
    <TimeField
      label={label}
      value={timeFrom(values[name]) || null}
      readOnly={closed("date") !== undefined}
      onChange={(minutes, fault) => {
        onFault(label, fault);
        if (!fault) onEdit({ [name]: timeTo(minutes ?? 0) });
      }}
    />
  );
}

const places: readonly (readonly [Schemas["PlaceOfService"], string])[] = [
  ["Office", "Office"],
  ["PatientsHome", "Patient's home"],
  ["InpatHospital", "Inpatient hospital"],
  ["OutpatHospital", "Outpatient hospital"],
  ["SkilledNursFac", "Skilled nursing facility"],
  ["CustodialCareFacility", "Custodial care facility"],
  ["OtherLocation", "Other location"],
  ["MobileUnit", "Mobile unit"],
  ["School", "School"],
  ["MilitaryTreatFac", "Military treatment facility"],
  ["FederalHealthCenter", "Federal health center"],
  ["PublicHealthClinic", "Public health clinic"],
  ["RuralHealthClinic", "Rural health clinic"],
  ["EmergencyRoomHospital", "Emergency room, hospital"],
  ["AmbulatorySurgicalCenter", "Ambulatory surgical center"],
  ["TelehealthOutsideHome", "Telehealth, not at home"],
  ["TelehealthInHome", "Telehealth, at home"],
  ["OutreachSiteOrStreet", "Outreach site or street"],
];
/** The preference DefaultProcedurePlaceService has its number. */
export const placeOfNumber = (number: string): Schemas["PlaceOfService"] => places[Number(number)]?.[0] ?? "Office";

/** What goes out on claims and bills. */
export function BillingPart({ sites, ...props }: PartProps & { sites: readonly { value: number; text: string }[] }) {
  const { values, code, lists, closed, onEdit, onFault } = props;
  const billing = closed("billing") !== undefined;
  const isCanada = lists.pref("LanguageAndRegion").endsWith("CA");
  const isReplaced = values.Prosthesis === "R";
  return (
    <>
      {!isCanada && (
        <NoteField
          kind="Procedure"
          label="E-claim Note"
          isWide
          rows={2}
          value={values.ClaimNote ?? ""}
          readOnly={closed("claimNote") !== undefined}
          onChange={(ClaimNote) => onEdit({ ClaimNote })}
        />
      )}
      <NoteField
        label="Billing Note"
        isWide
        rows={2}
        value={values.BillingNote ?? ""}
        readOnly={billing}
        onChange={(BillingNote) => onEdit({ BillingNote })}
      />
      {code?.IsProsth && !isCanada && (
        <>
          <ChoiceField
            label="Prosthesis Replacement"
            value={values.Prosthesis ?? ""}
            choices={[
              { value: "", text: "No" },
              { value: "I", text: "Initial" },
              { value: "R", text: "Replacement" },
            ]}
            onChange={(Prosthesis) =>
              onEdit({ Prosthesis, ...(Prosthesis !== "R" && { DateOriginalProsth: null, IsDateProsthEst: false }) })
            }
          />
          {isReplaced && (
            <>
              <DateField
                label="Original Date"
                value={dayOf(values.DateOriginalProsth)}
                onChange={(DateOriginalProsth, fault) => {
                  onFault("Original Date", fault);
                  if (!fault) onEdit({ DateOriginalProsth });
                }}
              />
              <CheckField
                label="The original date is estimated"
                checked={Boolean(values.IsDateProsthEst)}
                onChange={(IsDateProsthEst) => onEdit({ IsDateProsthEst })}
              />
            </>
          )}
        </>
      )}
      {!lists.isOn("EasyHideMedicaid") && (
        <>
          <DefField
            {...props}
            label="Billing Type 1"
            category="BillingTypes"
            name="BillingTypeOne"
            part="billing"
            none="None"
          />
          <DefField
            {...props}
            label="Billing Type 2"
            category="BillingTypes"
            name="BillingTypeTwo"
            part="billing"
            none="None"
          />
        </>
      )}
      {!lists.isOn("EasyHidePublicHealth") && (
        <>
          <ChoiceField
            label="Place of Service"
            value={values.PlaceService ?? "Office"}
            choices={places.map(([value, text]) => ({ value, text }))}
            readOnly={billing}
            onChange={(PlaceService) => onEdit({ PlaceService })}
          />
          {sites.length > 0 && (
            <PickField
              label="Site"
              value={values.SiteNum || null}
              none="None"
              canBeNone
              choices={sites}
              readOnly={billing}
              onChange={(SiteNum) => onEdit({ SiteNum })}
            />
          )}
        </>
      )}
      <ClockField {...props} label="Time Start" name="ProcTime" />
      {lists.isOn("ShowFeatureMedicalInsurance") && <ClockField {...props} label="End" name="ProcTimeEnd" />}
      <CheckField
        label="Do not show in the tooth chart"
        checked={Boolean(values.HideGraphics)}
        readOnly={billing}
        onChange={(HideGraphics) => onEdit({ HideGraphics })}
      />
    </>
  );
}

/** A number that is typed. Empty is none. */
function NumberField({
  label,
  value,
  isWhole = false,
  readOnly,
  onChange,
  onFault,
}: {
  label: string;
  value: number;
  isWhole?: boolean;
  readOnly: boolean;
  onChange: (value: number) => void;
  onFault: (fault: string | null) => void;
}) {
  const [text, setText] = useState(value ? String(value) : "");
  const faultOf = (next: string) =>
    (isWhole ? /^\d*$/ : /^\d*(\.\d*)?$/).test(next.trim()) ? null : "This isn't a number.";
  return (
    <TextField
      label={label}
      letters={7}
      align="right"
      inputMode="decimal"
      value={text}
      readOnly={readOnly}
      fault={faultOf(text)}
      onChange={(next) => {
        setText(next);
        onFault(faultOf(next));
        if (!faultOf(next)) onChange(Number(next.trim()) || 0);
      }}
    />
  );
}

const unitTypes: readonly (readonly [Schemas["ProcUnitQtyType"], string])[] = [
  ["MultProcs", "Multiple procedures"],
  ["MinutesAnesth", "Minutes of anesthesia"],
  ["ServiceUnits", "Service units"],
  ["Days", "Days"],
];
const drugUnits: readonly (readonly [Schemas["EnumProcDrugUnit"], string])[] = [
  ["None", "None"],
  ["InternationalUnit", "International unit"],
  ["Gram", "Gram"],
  ["Milligram", "Milligram"],
  ["Milliliter", "Milliliter"],
  ["Unit", "Unit"],
];
const diagnoses = ["DiagnosticCode", "DiagnosticCode2", "DiagnosticCode3", "DiagnosticCode4"] as const;
const modifiers = ["CodeMod1", "CodeMod2", "CodeMod3", "CodeMod4"] as const;

/** The practice's providers, and the doctors among those who refer. The one that is set stays, also when it is hidden since. */
function orderingOf(lists: Lists, { ProvOrderOverride, OrderingReferralNum }: Values) {
  const provider = lists.provider(ProvOrderOverride);
  const referral = lists.referral(OrderingReferralNum);
  const withSet = <T,>(all: readonly T[], one: T | undefined) => (one && !all.includes(one) ? [...all, one] : all);
  return [
    ...withSet(lists.providers, provider).map((one) => ({
      value: `p${one.ProvNum}`,
      text: [one.Abbr, [one.LName, one.FName].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    })),
    ...withSet(lists.doctors, referral).map((one) => ({
      value: `r${one.ReferralNum}`,
      text: `${[one.LName, one.FName].filter(Boolean).join(", ")} (referral)`,
    })),
  ];
}

/** For medical insurance. Only where the practice shows it. */
export function MedicalPart({ bodySite, ...props }: PartProps & { bodySite: string | null }) {
  const { values, code, lists, closed, onEdit, onFault } = props;
  /** What was chosen here: the answer has the words only of the stored one. */
  const [site, setSite] = useState<string | null>(null);
  const firstFree = diagnoses.find((name) => !values[name]);
  const readOnly = closed("medical") !== undefined;
  const text = (
    name: "MedicalCode" | "RevCode" | (typeof diagnoses)[number] | (typeof modifiers)[number],
    label: string,
  ) => (
    <TextField
      key={name}
      label={label}
      value={values[name] ?? ""}
      readOnly={readOnly}
      onChange={(value) => onEdit({ [name]: value })}
    />
  );
  const icd = values.IcdVersion === 9 ? 9 : 10;
  return (
    <Fields>
      {text("MedicalCode", "Medical Code")}
      <CheckField
        label="Emergency"
        checked={values.Urgency === "Emergency"}
        readOnly={readOnly}
        onChange={(is) => onEdit({ Urgency: is ? "Emergency" : "Normal" })}
      />
      {diagnoses.map((name, place) => text(name, `ICD-${icd} Diagnosis Code ${place + 1}`))}
      {icd === 10 && !readOnly && firstFree && (
        <FindCode table="ICD-10" onFind={({ code }) => onEdit({ [firstFree]: code })}>
          Find a diagnosis code
        </FindCode>
      )}
      <CheckField
        label="The codes are ICD-10"
        checked={icd === 10}
        readOnly={readOnly}
        onChange={(is) => onEdit({ IcdVersion: is ? 10 : 9 })}
      />
      <CheckField
        label="Principal Diagnosis"
        checked={Boolean(values.IsPrincDiag)}
        readOnly={readOnly}
        onChange={(IsPrincDiag) => onEdit({ IsPrincDiag })}
      />
      {modifiers.map((name, place) => text(name, `Modifier ${place + 1}`))}
      <NumberField
        label="Unit Quantity"
        isWhole
        value={values.UnitQty ?? 0}
        readOnly={readOnly}
        onChange={(UnitQty) => onEdit({ UnitQty })}
        onFault={(fault) => onFault("Unit Quantity", fault)}
      />
      <ChoiceField
        label="Unit Type"
        value={values.UnitQtyType ?? "MultProcs"}
        choices={unitTypes.map(([value, words]) => ({ value, text: words }))}
        readOnly={readOnly}
        onChange={(UnitQtyType) => onEdit({ UnitQtyType })}
      />
      {text("RevCode", "Revenue Code")}
      <ChoiceField
        label="Drug Unit"
        value={values.DrugUnit ?? "None"}
        choices={drugUnits.map(([value, words]) => ({ value, text: words }))}
        readOnly={readOnly}
        onChange={(DrugUnit) => onEdit({ DrugUnit })}
      />
      <TextField label="Drug NDC" value={code?.DrugNDC ?? ""} readOnly onChange={() => {}} />
      <NumberField
        label="Drug Quantity"
        value={values.DrugQty ?? 0}
        readOnly={readOnly}
        onChange={(DrugQty) => onEdit({ DrugQty })}
        onFault={(fault) => onFault("Drug Quantity", fault)}
      />
      <PickField
        label="Ordering Provider Override"
        value={
          values.ProvOrderOverride
            ? `p${values.ProvOrderOverride}`
            : values.OrderingReferralNum
              ? `r${values.OrderingReferralNum}`
              : null
        }
        none="None"
        canBeNone
        choices={orderingOf(lists, values)}
        readOnly={readOnly}
        onChange={(next) =>
          onEdit({
            ProvOrderOverride: next?.startsWith("p") ? Number(next.slice(1)) : null,
            OrderingReferralNum: next?.startsWith("r") ? Number(next.slice(1)) : null,
          })
        }
      />
      {lists.isOn("ShowFeatureEhr") && (
        <>
          <TextField
            label="SNOMED CT Body Site"
            value={values.SnomedBodySite ? (site ?? bodySite ?? values.SnomedBodySite) : ""}
            readOnly
            onChange={() => {}}
          />
          {!readOnly && (
            <FindCode
              table="SNOMED"
              onFind={({ code, text }) => {
                setSite(text);
                onEdit({ SnomedBodySite: code });
              }}
            >
              Find the body site
            </FindCode>
          )}
          {!readOnly && values.SnomedBodySite && (
            <Button kind="subtle" onPress={() => onEdit({ SnomedBodySite: "" })}>
              No body site
            </Button>
          )}
        </>
      )}
    </Fields>
  );
}
