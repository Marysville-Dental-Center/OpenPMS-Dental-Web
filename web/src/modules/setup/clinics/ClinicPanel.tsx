// SPDX-License-Identifier: AGPL-3.0-or-later
// One clinic (FormClinicEdit.cs): its addresses, who bills, and what it has instead of the practice's own settings.

import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, isPrefOn, type Lists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { isWorksLinked } from "../../../app/otherProgram";
import { useSave } from "../../../app/saving";
import { PickField, PickManyField } from "../../../ui/PickField";
import { faultText } from "../asking";
import { places } from "../practice/page";
import { type FieldOf, RecordPanel } from "../RecordPanel";
import { type Clinic, clinicFault, type Draft, draftOf, requestOf, timeZones, zoneName } from "./clinic";

type Practice = Lists<
  | "Clinics"
  | "Prefs"
  | "Defs"
  | "Providers"
  | "ProviderClinicLinks"
  | "EmailAddresses"
  | "Programs"
  | "ProgramProperties"
>;

/** Each of the three addresses. Their fields say which one they are of. */
const address = (kind: "" | "Billing" | "PayTo", of: string): readonly FieldOf<Draft>[] => [
  { kind: "text", name: `${kind}Address`, label: `${of}Address`, capitals: 1 },
  { kind: "text", name: `${kind}Address2`, label: `${of}Address 2`, capitals: 1 },
  { kind: "text", name: `${kind}City`, label: `${of}City`, capitals: 1 },
  { kind: "text", name: `${kind}State`, label: `${of}ST`, capitals: 2 },
  { kind: "text", name: `${kind}Zip`, label: `${of}Zip` },
];
const head = (label: string, text = ""): FieldOf<Draft> => ({
  kind: "own",
  label,
  show: () => (
    <>
      <h3>{label}</h3>
      {text && <p>{text}</p>}
    </>
  ),
});

export function ClinicPanel({
  whole,
  etag = null,
  lists,
  others,
  onSaved,
  onClose,
}: {
  /** Nothing: a new one. */
  whole?: Schemas["ClinicWhole"];
  etag?: string | null;
  lists: Practice;
  others: readonly Clinic[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("saveClinic");
  const tell = useTell();
  const hasRxProc = isPrefOn(lists.Prefs, "RxHasProc");
  const zone = zoneName(useApi("getCapabilities", {}).data?.data.TimeZone);
  const first = draftOf(whole, {
    isMedical: isPrefOn(lists.Prefs, "PracticeIsMedicalOnly"),
    hasRxProc,
    ...(zone && { zone }),
  });
  const ClinicNum = whole?.Clinic.ClinicNum;
  const uses = lists.ProviderClinicLinks;
  /** Who works here: those without a clinic of their own work in all. One who is there already stays. */
  const providers = (now: number | null) => {
    const linked = new Set(uses.map(({ ProvNum }) => ProvNum));
    const here = new Set(uses.filter((one) => one.ClinicNum === ClinicNum).map(({ ProvNum }) => ProvNum));
    return lists.Providers.filter(
      (one) => one.ProvNum === now || (!one.IsHidden && (!linked.has(one.ProvNum) || here.has(one.ProvNum))),
    ).map((one) => ({ value: one.ProvNum, text: one.Abbr, about: `${one.FName} ${one.LName}`.trim() }));
  };
  const defs = (category: string, now: readonly (number | null)[]) =>
    defsOf(lists.Defs, category, { withHidden: true })
      .filter(({ IsHidden, DefNum }) => !IsHidden || now.includes(DefNum))
      .map(({ DefNum, ItemName, IsHidden }) => ({ value: DefNum, text: IsHidden ? `${ItemName} (hidden)` : ItemName }));
  const done = async (draft: Draft): Promise<string | null> => {
    const saved = await save(
      { Body: requestOf(draft, first, ClinicNum, whole?.Clinic.TimeZone ?? "") },
      ClinicNum ? { etag } : {},
    );
    if (!saved.ok) return faultText(saved.error);
    onSaved();
    tell({ kind: "done", text: `${draft.Abbr.trim()} is saved.` });
    return null;
  };
  const isOdd = first.TimeZone !== "" && !timeZones.some(({ value }) => value === first.TimeZone);
  return (
    <RecordPanel<Draft>
      title={whole ? "Edit Clinic" : "Add Clinic"}
      about={ClinicNum ? `Clinic ID ${ClinicNum}` : undefined}
      first={first}
      faultOf={(draft) => clinicFault(draft, others)}
      onSave={done}
      isSaving={isSaving}
      onClose={onClose}
      fields={(draft) => [
        { kind: "text", name: "Abbr", label: "Abbreviation", required: true },
        { kind: "text", name: "Description", label: "Description", required: true },
        { kind: "text", name: "Phone", label: "Phone" },
        { kind: "text", name: "Fax", label: "Fax" },
        head("Physical Treating Address"),
        ...address("", ""),
        head("Billing Address", "Optional, for E-Claims. Cannot be a PO Box."),
        ...address("Billing", "Billing: "),
        { kind: "switch", name: "UseBillAddrOnClaims", label: "Use on Claims" },
        head(
          "Pay To Address",
          "Optional for claims. Can be a PO Box. Sent in addition to treating or billing address.",
        ),
        ...address("PayTo", "Pay To: "),
        head("Providers and insurance"),
        {
          kind: "own",
          label: "Default Provider",
          show: (now, set) => (
            <PickField
              label="Default Provider"
              canBeNone
              none="None"
              value={now.DefaultProv}
              choices={providers(first.DefaultProv)}
              onChange={(DefaultProv) => set({ DefaultProv })}
            />
          ),
        },
        {
          kind: "choice",
          name: "billing",
          label: "Default Insurance Billing Provider",
          isWide: true,
          choices: [
            { value: "practice", text: "Default Practice Provider" },
            { value: "treating", text: "Treating Provider" },
            { value: "one", text: "Specific Provider" },
          ],
        },
        {
          kind: "own",
          label: "Specific Provider",
          isOff: draft.billing !== "one",
          show: (now, set) => (
            <PickField
              label="Specific Provider"
              value={now.billingProv}
              choices={providers(first.billingProv)}
              onChange={(billingProv) => set({ billingProv })}
            />
          ),
        },
        {
          kind: "choice",
          name: "DefaultPlaceService",
          label: "Default Proc Place of Service",
          isWide: true,
          choices: places.map((value) => ({ value, text: value })),
        },
        {
          kind: "choice",
          name: "autoReceive",
          label: "Auto receive claims with no assignment of benefits",
          isWide: true,
          choices: [
            { value: "practice", text: "Use Global Preference" },
            { value: "on", text: "On" },
            { value: "off", text: "Off" },
          ],
        },
        {
          kind: "switch",
          name: "isBenefitToPatient",
          label: "Always Assign Benefits to the Patient",
          hint: "Ignores the setting of the insurance plan.",
        },
        { kind: "switch", name: "IsInsVerifyExcluded", label: "Hide From Insurance Verification List" },
        head("More"),
        {
          kind: "own",
          label: "Specialty",
          show: (now, set) => (
            <PickManyField
              label="Specialty"
              things="specialties"
              none="None"
              values={new Set(now.specialties)}
              choices={defs("ClinicSpecialty", first.specialties)}
              onChange={(chosen) => set({ specialties: [...chosen] })}
            />
          ),
        },
        { kind: "record", name: "Region", label: "Region", choices: defs("Regions", [first.Region]) },
        {
          kind: "own",
          label: "Default Billing Type",
          show: (now, set) => (
            <PickField
              label="Default Billing Type"
              canBeNone
              none="Use Global Preference"
              value={now.billingType}
              choices={defs("BillingTypes", [first.billingType])}
              onChange={(billingType) => set({ billingType })}
            />
          ),
        },
        {
          kind: "own",
          label: "Email Address",
          show: (now, set) => (
            <PickField
              label="Email Address"
              canBeNone
              none="None"
              value={now.EmailAddressNum}
              // Those of users are theirs alone.
              choices={lists.EmailAddresses.filter(
                (one) => !one.UserNum || one.EmailAddressNum === first.EmailAddressNum,
              ).map((one) => ({ value: one.EmailAddressNum, text: one.SenderAddress || one.EmailUsername }))}
              onChange={(EmailAddressNum) => set({ EmailAddressNum })}
            />
          ),
        },
        {
          kind: "text",
          name: "EmailAliasOverride",
          label: "Email Sender Alias Override",
          hint: "The name before the address: Alias <name@example.com>.",
        },
        { kind: "text", name: "BankNumber", label: "Bank Account Number" },
        { kind: "text", name: "ExternalID", label: "External ID", isNumber: true },
        {
          kind: "text",
          name: "MedLabAccountNum",
          label: "MedLab Account Number",
          maxLength: 16,
          isOff: whole?.MedLabAccountNum == null,
        },
        {
          kind: "choice",
          name: "TimeZone",
          label: "Time Zone",
          hint: "For other programs. This will not change any times.",
          isWide: true,
          choices: [
            { value: "", text: "None" },
            ...timeZones,
            ...(isOdd ? [{ value: first.TimeZone, text: first.TimeZone }] : []),
          ],
        },
        { kind: "note", name: "SchedNote", label: "Scheduling Note", rows: 2 },
        ...(isWorksLinked(lists) ? [] : [{ kind: "switch", name: "IsMedicalOnly", label: "Is Medical" } as const]),
        {
          kind: "switch",
          name: "HasProcOnRx",
          label: "Proc code required on Rx from this clinic",
          isOff: !hasRxProc,
        },
        {
          kind: "switch",
          name: "IsHidden",
          label: "Is Hidden",
          hint: "Not while it has patients, or is the only clinic of a user.",
        },
      ]}
    />
  );
}
