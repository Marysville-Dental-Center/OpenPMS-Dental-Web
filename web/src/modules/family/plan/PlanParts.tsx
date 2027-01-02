// SPDX-License-Identifier: AGPL-3.0-or-later
// The sections of a plan's page: what everybody on the plan has in common.
import type { ReactNode } from "react";
import type { Schemas } from "../../../api/types";
import { defsOf, isPrefOn, type ListRows, prefOf } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { toCents, toDollars } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import { phoneText } from "../../../ui/phone";
import { beginning } from "../edit/choices";
import { Suggestions } from "../edit/EditField";
import {
  canBlueBook,
  changeType,
  chooseFeeSchedule,
  type Draft,
  hasTrojan,
  type PlanType,
  payersOf,
  planTypeNames,
  planTypeOf,
  planTypes,
  schedulesOf,
  typeQuestion,
} from "./draft";
import styles from "./Plan.module.css";
import { SearchIDs } from "./SearchIDs";
import type { PlanForm } from "./usePlan";

type PlanFields = Draft["Plan"];

/** What the sections have in common: the fields of the plan, and whether this user may change them. */
export function useFieldsOf(form: PlanForm) {
  const { missing } = useRights();
  const { needs } = missing("InsPlanEdit");
  const readOnly = needs !== undefined;
  const { Plan } = form.draft;
  const set = (part: Partial<PlanFields>) => form.change((now) => ({ ...now, Plan: { ...now.Plan, ...part } }));
  type Named<T> = { [Name in keyof PlanFields]: PlanFields[Name] extends T ? Name : never }[keyof PlanFields];
  return {
    Plan,
    set,
    readOnly,
    text: (name: Named<string>, label: string, maxLength: number, more: { hint?: string } = {}) => (
      <TextField
        {...{ label, maxLength, readOnly, ...more }}
        value={Plan[name]}
        onChange={(value) => set({ [name]: value })}
      />
    ),
    check: (name: Named<boolean>, label: string) => (
      <CheckField {...{ label, readOnly }} checked={Plan[name]} onChange={(value) => set({ [name]: value })} />
    ),
    money: (name: Named<number>, label: string, isOff = false) => (
      <MoneyField
        label={label}
        min={0}
        readOnly={readOnly || isOff}
        value={toCents(Plan[name])}
        onChange={(value, fault) => {
          form.note(name, fault);
          if (fault === null) set({ [name]: toDollars(value ?? 0) });
        }}
      />
    ),
  };
}

// ---- Plan and carrier ----

export function PlanCard({ form, onPick }: { form: PlanForm; onPick: ReactNode }) {
  const { draft, change, lists } = form;
  const { text, Plan, set, readOnly } = useFieldsOf(form);
  const ask = useAsk();
  const isCapitationHidden = isPrefOn(lists.Prefs, "EasyHideCapitation");
  const now = planTypeOf(draft);
  const types = planTypes.filter((one) => one !== "capitation" || !isCapitationHidden || now === "capitation");
  const choose = async (next: PlanType) => {
    const question = typeQuestion(draft, next);
    if (question && !(await ask({ title: planTypeNames[next], text: question, yes: "Yes", no: "No" }))) return;
    change((before) => changeType(before, next, lists.Prefs));
  };
  const { InsSub, Plan: stored } = form.edit;
  return (
    <Card title="Plan" icon="insurance" actions={onPick}>
      {stored.PlanNum && <Facts facts={[{ name: "Insurance Plan ID", value: String(stored.PlanNum) }]} />}
      <Fields>
        <div className={styles.field}>
          <TextField
            label="Employer"
            readOnly={readOnly}
            value={draft.EmployerName}
            onChange={(EmployerName) => change((before) => ({ ...before, EmployerName }))}
          />
          {!readOnly && (
            <Suggestions
              names={beginning(
                lists.Employers.map((one) => one.EmpName),
                draft.EmployerName === (form.edit.EmployerName ?? "") ? "" : draft.EmployerName,
              )}
              onChoose={(EmployerName) => change((before) => ({ ...before, EmployerName }))}
            />
          )}
        </div>
        <ChoiceField
          label="Plan Type"
          readOnly={readOnly}
          value={now}
          choices={types.map((value) => ({ value, text: planTypeNames[value] }))}
          onChange={(next) => void choose(next)}
        />
        {text("GroupName", "Group Name", 50)}
        {text("GroupNum", "Group Num", 25)}
        {isPrefOn(lists.Prefs, "ShowFeatureEhr") && text("RxBIN", "BIN", 255)}
        {isPrefOn(lists.Prefs, "ShowFeatureMedicalInsurance") && (
          <CheckField
            label="Medical Insurance"
            readOnly={readOnly}
            checked={Plan.IsMedical}
            onChange={(IsMedical) => set({ IsMedical })}
          />
        )}
        {hasTrojan(lists.Programs) && (
          // As there, it can only be read where the plan was opened without a subscriber.
          <TextField
            label="Trojan ID"
            maxLength={100}
            readOnly={readOnly || !InsSub}
            value={Plan.TrojanID}
            onChange={(TrojanID) => set({ TrojanID })}
          />
        )}
        <NoteField
          kind="InsPlan"
          label="Plan Note"
          rows={2}
          readOnly={readOnly}
          value={Plan.PlanNote}
          onChange={(PlanNote) => set({ PlanNote })}
        />
      </Fields>
    </Card>
  );
}

const sending: readonly { value: Schemas["NoSendElectType"]; text: string }[] = [
  { value: "SendElect", text: "Send Claims Electronically" },
  { value: "NoSendElect", text: "Don't Send Claims Electronically" },
  { value: "NoSendSecondaryElect", text: "Don't Send Secondary Claims Electronically" },
];

const inFull = (one: ListRows["Carriers"]) =>
  [one.CarrierName, one.Phone, one.Address, one.City].filter(Boolean).join(", ");

export function CarrierCard({ form }: { form: PlanForm }) {
  const { draft, change, lists, pickCarrier, edit } = form;
  const { readOnly: mayNotPick } = useFieldsOf(form);
  const { missing } = useRights();
  const needs = missing("CarrierCreate").needs ?? missing("CarrierEdit").needs;
  const mayType = !mayNotPick && needs === undefined;
  const { Carrier, Plan } = draft;
  const text = (
    name: Exclude<keyof Draft["Carrier"], "NoSendElect">,
    label: string,
    maxLength: number,
    hint?: string,
  ) => (
    <TextField
      {...{ label, maxLength, hint }}
      readOnly={!mayType}
      value={Carrier[name]}
      onChange={(value) =>
        change((now) => ({ ...now, Carrier: { ...now.Carrier, [name]: name === "Phone" ? phoneText(value) : value } }))
      }
    />
  );
  const offered = lists.Carriers.filter((one) => !one.IsHidden);
  const isTyped = Carrier.CarrierName !== (edit.Carrier?.CarrierName ?? "");
  const isChosen = offered.some((one) => one.CarrierNum === Plan.CarrierNum && one.CarrierName === Carrier.CarrierName);
  const typed = Carrier.CarrierName.trim().toLowerCase();
  const found =
    mayType && isTyped && !isChosen && typed
      ? offered.filter((one) => one.CarrierName.toLowerCase().startsWith(typed)).slice(0, 5)
      : [];
  const payers = payersOf(Carrier.ElectID, lists.ElectIDs, lists.Carriers);
  const isNewID = Carrier.ElectID !== (edit.Carrier?.ElectID ?? "");
  const ids = isNewID && mayType ? payersBeginning(Carrier.ElectID, lists.ElectIDs) : [];
  const { open, close } = useSidePanel();
  const search = () =>
    void open(
      <SearchIDs
        name={Carrier.CarrierName}
        ids={lists.ElectIDs}
        onChoose={(ElectID) => change((now) => ({ ...now, Carrier: { ...now.Carrier, ElectID } }))}
        onClose={close}
      />,
      { keepsPage: true, name: "search ids" },
    );
  return (
    <Card title="Carrier" icon="letter">
      {needs !== undefined && !mayNotPick && (
        <p
          className={styles.quiet}
        >{`One of the practice's carriers can be picked. To type here you need the permission "${needs}".`}</p>
      )}
      <Fields>
        {mayType || mayNotPick ? (
          <div className={styles.field}>
            {text("CarrierName", "Carrier", 50)}
            <Suggestions
              names={[...new Set(found.map(inFull))]}
              onChoose={(name) => {
                const carrier = found.find((one) => inFull(one) === name);
                if (carrier) pickCarrier(carrier);
              }}
            />
          </div>
        ) : (
          <PickField
            label="Carrier"
            value={Plan.CarrierNum}
            choices={lists.Carriers.map((one) => ({
              value: one.CarrierNum,
              text: one.CarrierName,
              about: one.Phone,
              isHidden: one.IsHidden,
            }))}
            onChange={(CarrierNum) => {
              const carrier = lists.Carriers.find((one) => one.CarrierNum === CarrierNum);
              if (carrier) pickCarrier(carrier);
            }}
          />
        )}
        <div className={styles.field}>
          {text(
            "ElectID",
            "Electronic ID",
            20,
            payers.isUnknown ? "No payer in the list has this ID." : payers.names.join(", ") || undefined,
          )}
          <Suggestions
            names={ids.map((one) => `${one.PayorID} ${one.CarrierName}`)}
            onChoose={(name) => {
              const ElectID = ids.find((one) => `${one.PayorID} ${one.CarrierName}` === name)?.PayorID ?? "";
              change((now) => ({ ...now, Carrier: { ...now.Carrier, ElectID } }));
            }}
          />
          {mayType && (
            <div>
              <Button kind="subtle" icon="search" onPress={search}>
                Search IDs
              </Button>
            </div>
          )}
        </div>
        {text("Phone", "Phone", 30)}
        <ChoiceField
          label="Send Electronically"
          readOnly={!mayType}
          value={Carrier.NoSendElect}
          choices={sending}
          onChange={(NoSendElect) => change((now) => ({ ...now, Carrier: { ...now.Carrier, NoSendElect } }))}
        />
        {text("Address", "Address", 60)}
        {text("Address2", "Address 2", 60)}
        {text("City", "City", 40)}
        <div className={styles.pair}>
          {text("State", "ST", 20)}
          {text("Zip", "Zip", 10)}
        </div>
      </Fields>
    </Card>
  );
}

/** By the ID, or by the name of the payer. */
function payersBeginning(typed: string, ids: readonly ListRows["ElectIDs"][]): readonly ListRows["ElectIDs"][] {
  const begin = typed.trim().toLowerCase();
  if (!begin || ids.some((one) => one.PayorID === typed)) return [];
  const has = (text: string) => text.toLowerCase().startsWith(begin);
  return ids.filter((one) => has(one.PayorID) || has(one.CarrierName)).slice(0, 5);
}

// ---- Fee schedules ----

export function FeeSchedulesCard({ form }: { form: PlanForm }) {
  const { draft, change, lists } = form;
  const { Plan, set, readOnly, money } = useFieldsOf(form);
  const canBlue = canBlueBook(draft, lists.Prefs);
  const isBlue = canBlue && Plan.IsBlueBookEnabled;
  const isLegacy = prefOf(lists.Prefs, "AllowedFeeSchedsAutomate") === "1";
  const pick = (
    label: string,
    name: "FeeSched" | "CopayFeeSched" | "AllowedFeeSched" | "ManualFeeSchedNum",
    kinds: Parameters<typeof schedulesOf>[1],
    onChange: (value: number | null) => void = (value) => set({ [name]: value }),
    hint?: string,
  ) => (
    <PickField
      {...{ label, readOnly, onChange, hint }}
      canBeNone
      none="None"
      value={Plan[name]}
      choices={schedulesOf(lists.FeeScheds, kinds, Plan[name])}
    />
  );
  const isPerVisitSet = ["PerVisitPatAmountProcCode", "PerVisitInsAmountProcCode"].some((one) =>
    prefOf(lists.Prefs, one),
  );
  return (
    <Card title="Fee schedules" icon="account">
      <Fields>
        {pick("Fee Schedule", "FeeSched", ["Normal"], (value) => change((now) => chooseFeeSchedule(now, value)))}
        {canBlue && (
          <CheckField
            label="Use Blue Book"
            readOnly={readOnly}
            checked={isBlue}
            onChange={(IsBlueBookEnabled) => set({ IsBlueBookEnabled })}
          />
        )}
        {pick(
          draft.isFixed ? "Fixed Benefit Amounts" : "Patient Co-pay Amounts",
          "CopayFeeSched",
          [draft.isFixed ? "FixedBenefit" : "CoPay"],
          undefined,
          "Don't use this unless you understand how it will affect your estimates",
        )}
        {isBlue
          ? pick("Manual Blue Book", "ManualFeeSchedNum", ["ManualBlueBook"])
          : pick(isLegacy ? "Out of Network" : "Out of Network (Old)", "AllowedFeeSched", ["OutNetwork"])}
      </Fields>
      <h3 className={styles.part}>Per Visit Amounts</h3>
      {!isPerVisitSet && (
        <p className={styles.quiet}>
          These will not work without first setting Per Visit procedure codes in Preferences
        </p>
      )}
      <Fields>
        {money("PerVisitPatAmount", "Patient Copay")}
        {money("PerVisitInsAmount", "Insurance")}
      </Fields>
    </Card>
  );
}

// ---- Other Ins Info ----

const cobRules: readonly { value: Schemas["EnumCobRule"]; text: string }[] = [
  { value: "Basic", text: "Basic" },
  { value: "Standard", text: "Standard" },
  { value: "CarveOut", text: "CarveOut" },
  { value: "SecondaryMedicaid", text: "SecondaryMedicaid" },
];
const exclusions: readonly { value: Schemas["ExclusionRule"]; text: string }[] = [
  { value: "PracticeDefault", text: "Practice Default" },
  { value: "DoNothing", text: "Do Nothing" },
  { value: "UseUcrFee", text: "Use Standard Provider Fee" },
];
const overrides: readonly { value: Schemas["YN"]; text: string }[] = [
  { value: "Unknown", text: "Default" },
  { value: "Yes", text: "Yes" },
  { value: "No", text: "No" },
];

// What each choice does, in the words that the Windows app shows over the field.
const exclusionsHelp =
  "Practice Default follows the exclusions setting in Preferences, Family Insurance. Do Nothing applies the plan's normal fee and write-off. Use Standard Provider Fee bills the full standard fee with no write-off.";
const annualMaxHelp =
  "Yes bills the full standard provider fee with no write-off once the annual max is reached. No keeps the normal fee and write-off. Default follows the annual max setting in Preferences, Family Insurance.";
const limitHelp =
  "Yes bills the full standard provider fee with no write-off once an age or frequency limit is reached. No keeps the normal fee and write-off. Default follows the age and frequency setting in Preferences, Family Insurance.";

export function OtherInfoCard({ form }: { form: PlanForm }) {
  const { lists } = form;
  const { Plan, set, readOnly, check } = useFieldsOf(form);
  const standard = Number(prefOf(lists.Prefs, "DefaultClaimForm")) || null;
  const claimForm = Plan.ClaimFormNum ?? standard;
  const subtypes = lists.InsFilingCodeSubtypes.filter((one) => one.InsFilingCodeNum === Plan.FilingCode);
  return (
    <Card title="Other Ins Info" icon="info">
      <div className={styles.checks}>
        {!isPrefOn(lists.Prefs, "EasyHideMedicaid") &&
          check("UseAltCode", "Use Alternate Code (for some Medicaid plans)")}
        {check("CodeSubstNone", "Don't Substitute Codes (e.g. posterior composites)")}
        {Plan.PlanType === "p" && check("HasPpoSubstWriteoffs", "PPO substitution calculate writeoffs")}
        <div>
          {check("ClaimsUseUCR", "Claims show standard fee, not billed fee (does not affect billed amt)")}
          <p className={styles.quiet}>Claims for this plan show the standard provider fee instead of the billed fee.</p>
        </div>
        {check("ShowBaseUnits", "Claims show base units")}
        {check("IsHidden", "Hidden")}
      </div>
      <Fields>
        <PickField
          label="Claim Form"
          readOnly={readOnly}
          value={claimForm}
          choices={lists.ClaimForms.filter((one) => !one.IsHidden || one.ClaimFormNum === claimForm).map((one) => ({
            value: one.ClaimFormNum,
            text: `${one.Description}${one.IsHidden ? " (hidden)" : ""}`,
          }))}
          onChange={(ClaimFormNum) => set({ ClaimFormNum })}
        />
        <ChoiceField
          label="COB Rule"
          readOnly={readOnly}
          value={Plan.CobRule}
          choices={cobRules}
          onChange={(CobRule) => set({ CobRule })}
        />
        <PickField
          label="Filing Code"
          readOnly={readOnly}
          canBeNone
          none="None"
          value={Plan.FilingCode}
          choices={lists.InsFilingCodes.toSorted((one, other) => one.ItemOrder - other.ItemOrder).map((one) => ({
            value: one.InsFilingCodeNum,
            text: one.Descript,
          }))}
          // A subtype belongs to one code.
          onChange={(FilingCode) => set({ FilingCode, FilingCodeSubtype: null })}
        />
        <PickField
          label="Filing Code Subtype"
          readOnly={readOnly || subtypes.length === 0}
          canBeNone
          none="None"
          value={Plan.FilingCodeSubtype}
          choices={subtypes.map((one) => ({ value: one.InsFilingCodeSubtypeNum, text: one.Descript }))}
          onChange={(FilingCodeSubtype) => set({ FilingCodeSubtype })}
        />
        <PickField
          label="Billing Type"
          readOnly={readOnly}
          canBeNone
          none="None"
          value={Plan.BillingType}
          choices={defsOf(lists.Defs, "BillingTypes", { withHidden: true })
            .filter((one) => !one.IsHidden || one.DefNum === Plan.BillingType)
            .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
          onChange={(BillingType) => set({ BillingType })}
        />
        <ChoiceField
          label="Exclusions"
          hint={exclusionsHelp}
          readOnly={readOnly}
          value={Plan.ExclusionFeeRule}
          choices={exclusions}
          onChange={(ExclusionFeeRule) => set({ ExclusionFeeRule })}
        />
      </Fields>
      <h3 className={styles.part}>Write-Offs for Non-Covered Services Overrides</h3>
      <Fields>
        <ChoiceField
          label="Annual Max"
          hint={annualMaxHelp}
          readOnly={readOnly}
          value={Plan.InsPlansZeroWriteOffsOnAnnualMaxOverride}
          choices={overrides}
          onChange={(value) => set({ InsPlansZeroWriteOffsOnAnnualMaxOverride: value })}
        />
        <ChoiceField
          label="Age or Frequency Limit"
          hint={limitHelp}
          readOnly={readOnly}
          value={Plan.InsPlansZeroWriteOffsOnFreqOrAgingOverride}
          choices={overrides}
          onChange={(value) => set({ InsPlansZeroWriteOffsOnFreqOrAgingOverride: value })}
        />
      </Fields>
    </Card>
  );
}

// ---- Ortho ----

const claimTypes: readonly { value: Schemas["OrthoClaimType"]; text: string }[] = [
  { value: "InitialClaimOnly", text: "Initial Claim Only" },
  { value: "InitialPlusVisit", text: "Initial Plus Visit" },
  { value: "InitialPlusPeriodic", text: "Initial Plus Periodic" },
];
const periods: readonly { value: Schemas["OrthoAutoProcFrequency"]; text: string }[] = [
  { value: "Monthly", text: "Monthly" },
  { value: "Quarterly", text: "Quarterly" },
  { value: "SemiAnnual", text: "Semi-Annual" },
  { value: "Annual", text: "Annual" },
];

/** Only claims for each period are made by themselves; for the others there is nothing to say about them. */
export function OrthoCard({ form }: { form: PlanForm }) {
  const { lists } = form;
  const { Plan, set, readOnly, money } = useFieldsOf(form);
  const { needs } = useRights().missing("InsPlanOrthoEdit");
  const isOff = readOnly || needs !== undefined;
  const isPeriodic = Plan.OrthoType === "InitialPlusPeriodic";
  const isQuiet = isOff || !isPeriodic;
  const standard = Number(prefOf(lists.Prefs, "OrthoAutoProcCodeNum"));
  const codeOf = (CodeNum: number) => lists.ProcedureCodes.find((one) => one.CodeNum === CodeNum)?.ProcCode ?? "";
  return (
    <Card title="Ortho" icon="chart">
      {needs !== undefined && !readOnly && <p className={styles.quiet}>{`You need the permission "${needs}".`}</p>}
      <Fields>
        <ChoiceField
          label="Ortho Claim Type"
          readOnly={isOff}
          value={Plan.OrthoType}
          choices={claimTypes}
          onChange={(OrthoType) =>
            set({ OrthoType, ...(OrthoType !== "InitialPlusPeriodic" && { OrthoAutoClaimDaysWait: 0 }) })
          }
        />
        <ChoiceField
          label="Auto Proc Period"
          readOnly={isQuiet}
          value={Plan.OrthoAutoProcFreq}
          choices={periods}
          onChange={(OrthoAutoProcFreq) => set({ OrthoAutoProcFreq })}
        />
        <PickField
          label="Ortho Auto Proc"
          readOnly={isQuiet}
          canBeNone
          none={`${codeOf(standard)} (Default)`.trim()}
          value={Plan.OrthoAutoProcCodeNumOverride || null}
          choices={lists.ProcedureCodes.map((one) => ({ value: one.CodeNum, text: one.Descript, short: one.ProcCode }))}
          onChange={(CodeNum) => set({ OrthoAutoProcCodeNumOverride: CodeNum ?? 0 })}
        />
        {money("OrthoAutoFeeBilled", "Ortho Auto Fee", isQuiet)}
      </Fields>
      <CheckField
        label="Wait 30 days before creating the first automatic claim"
        readOnly={isQuiet}
        checked={Plan.OrthoAutoClaimDaysWait > 0}
        onChange={(isWaiting) => set({ OrthoAutoClaimDaysWait: isWaiting ? 30 : 0 })}
      />
    </Card>
  );
}

// ---- Subscribers ----

export function SubscribersCard({ form: { edit } }: { form: PlanForm }) {
  const { Items, Count, HasMore } = edit.OtherSubscribers;
  return (
    <Card title="Other Subscribers" icon="family">
      {Count === 0 ? (
        <p className={styles.quiet}>Nobody else is on this plan.</p>
      ) : (
        <ul className={styles.names}>
          {Items.map((one) => (
            <li key={one.InsSubNum}>{[one.LName, one.FName].filter(Boolean).join(", ")}</li>
          ))}
        </ul>
      )}
      {HasMore && <p className={styles.quiet}>{`The first ${Items.length} of ${Count}.`}</p>}
    </Card>
  );
}

export const PickButton = ({
  onPress,
  needs,
}: {
  onPress: () => void;
  needs?: string | readonly string[] | undefined;
}) => (
  <Button onPress={onPress} {...(needs !== undefined && { needs })}>
    Pick From List
  </Button>
);
