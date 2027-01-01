// SPDX-License-Identifier: AGPL-3.0-or-later
// One provider (FormProvEdit.cs) in a few parts: who they are, their numbers, those of single insurance companies, and their clinics.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useNow } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { defsOf, type Lists, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { ColorField } from "../../../ui/ColorField";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { toCents, toDollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import { faultText, useConfirming, useListsAgain } from "../asking";
import { fromField, toField } from "../colors";
import { type FieldOf, RecordPanel } from "../RecordPanel";
import styles from "./Providers.module.css";
import {
  type Draft,
  draftOf,
  faultOf,
  type Ident,
  type Numbers,
  noNumbers,
  numberNames,
  questions,
  requestOf,
  type Whole,
} from "./provider";

type Practice = Lists<"Providers" | "Prefs" | "FeeScheds" | "Defs" | "Clinics" | "ClaimForms" | "Programs">;
interface Props {
  provider: Practice["Providers"][number] | undefined;
  /** In the list: whose place a new one takes. */
  before: number | null;
  lists: Practice;
  readOnly: boolean;
  onClose: () => void;
}

export function ProviderPanel(props: Props) {
  const { provider, onClose } = props;
  const inputs = { Path: { ProvNum: provider?.ProvNum ?? 0 } };
  const answer = useApi("getProviderWhole", inputs, { isOn: provider !== undefined, old: { types: [] } });
  if (provider && !answer.data)
    return (
      <Panel title="Edit Provider" onClose={onClose}>
        {answer.error ? <p>{faultText(answer.error)}</p> : <Loading />}
      </Panel>
    );
  return <Form {...props} whole={answer.data?.data} etag={answer.data?.etag ?? null} />;
}

type Part = "general" | "claims" | "idents" | "clinics";
const groups = ["None", "Anesthetist/Surgeon", "Assistant/Circulator"];
const stages = ["Use Global", "Stage 1", "Stage 2", "Modified Stage 2"];
const kinds: readonly Ident["SuppIDType"][] = ["BlueCross", "BlueShield", "SiteNumber", "CommercialNumber"];
const claimStatus: Readonly<Record<string, string>> = { W: "Waiting in Queue", H: "Hold", U: "Unsent", S: "Sent" };

function Form({
  provider,
  before,
  lists,
  readOnly,
  onClose,
  whole,
  etag,
}: Props & { whole: Whole | undefined; etag: string | null }) {
  const [part, setPart] = useState<Part>("general");
  const [dates, setDates] = useState<Record<string, string | null>>({});
  const [isShown, setShown] = useState(!whole?.Provider.SSN);
  const { save, isSaving } = useSave("saveProvider");
  const confirming = useConfirming();
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const today = useNow().day;
  const [first] = useState(() => draftOf(whole));
  const hasClinics = prefOf(lists.Prefs, "EasyNoClinics") === "0";
  const hasEhr = prefOf(lists.Prefs, "ShowFeatureEhr") === "1";
  const hasErx = lists.Programs.some(({ ProgName, Enabled }) => ProgName === "eRx" && Enabled);
  const clinics = lists.Clinics.filter(({ IsHidden }) => !IsHidden);

  /** Of one whose last day is over: their claims that are still open. */
  const showClaims = async (ProvNum: number) => {
    const { data } = await read("listProviderOpenClaims", { Path: { ProvNum }, Query: { Limit: 50 } });
    if (data.Count + data.CountElsewhere === 0) return;
    const rows = data.Items.map(
      (one) =>
        `${one.LName}, ${one.FName}, ${shortDate(one.DateService)}, ${claimStatus[one.ClaimStatus] ?? one.ClaimStatus}, ${one.ClaimFee.toFixed(2)}, ${one.CarrierName}`,
    );
    const more = data.Count - rows.length + data.CountElsewhere;
    await ask({
      title: "Outstanding Claims for the Provider Whose Term Has Expired",
      text: [...rows, ...(more > 0 ? [`${more} more, some perhaps of other clinics`] : [])].join("\n"),
      yes: "OK",
    });
  };
  const store = async (draft: Draft): Promise<string | null | undefined> => {
    if (first.IsErxEnabled === "Disabled" && draft.IsErxEnabled !== "Disabled") {
      const text =
        "This lets the provider use electronic prescribing (eRx). The eRx vendor may charge the office for each prescriber under the office's own agreement. eRx only works for the United States and its territories. Do you want to continue?";
      if (!(await ask({ title: "Electronic prescribing", text, yes: "Continue", isCareful: true }))) return undefined;
    }
    const Body = requestOf(draft, first, { number: provider?.ProvNum ?? null, hasClinics, before });
    const saved = await confirming(
      (Confirm) =>
        save(
          { Body: { ...Body, ...(Confirm.length > 0 && { Confirm: Confirm as NonNullable<typeof Body.Confirm> }) } },
          { etag },
        ),
      questions,
    );
    if (!saved) return undefined;
    if (!saved.ok) return faultText(saved.error);
    again("Providers", "ProviderClinicLinks", "ProviderIdents");
    const kept = lists.Clinics.filter((one) => one.IsHidden && saved.data.KeptClinicNums.includes(one.ClinicNum)).map(
      ({ Abbr }) => Abbr,
    );
    if (kept.length > 0)
      tell({
        kind: "warning",
        text: `The provider keeps these clinics, which are hidden: ${kept.join(", ")}. To take them away, show them in Clinics first.`,
      });
    if (provider && draft.DateTerm && draft.DateTerm < today) void showClaims(provider.ProvNum).catch(() => {});
    return null;
  };

  const day = (draft: Draft, set: Set, name: "Birthdate" | "DateTerm", label: string) => (
    <DateField
      label={label}
      value={draft[name]}
      readOnly={readOnly}
      fault={dates[name]}
      onChange={(value, fault) => {
        setDates({ ...dates, [name]: fault && `${label} invalid.` });
        set({ [name]: value });
      }}
    />
  );
  const color = (draft: Draft, set: Set, name: "ProvColor" | "OutlineColor", label: string) => (
    <ColorField
      label={label}
      readOnly={readOnly}
      value={toField(draft[name])}
      onChange={(value) => set({ [name]: fromField(value) })}
    />
  );
  const general = (draft: Draft): FieldOf<Draft>[] => [
    { kind: "text", name: "Abbr", label: "Abbreviation", required: true },
    { kind: "text", name: "LName", label: "Last Name" },
    { kind: "text", name: "FName", label: "First Name" },
    { kind: "text", name: "MI", label: "MI" },
    { kind: "text", name: "Suffix", label: "Suffix (MD,DMD,DDS,etc)" },
    { kind: "text", name: "PreferredName", label: "Preferred Name" },
    {
      kind: "own",
      label: "days",
      show: (_, set) => (
        <div className={styles.beside}>
          {day(draft, set, "Birthdate", "Birthdate")}
          {day(draft, set, "DateTerm", "Term Date")}
        </div>
      ),
    },
    {
      kind: "record",
      name: "Specialty",
      label: "Specialty",
      hint: draft.Specialty ? undefined : "None: the first of the list is taken",
      choices: defsOf(lists.Defs, "ProviderSpecialties", { withHidden: true })
        .filter((one) => !one.IsHidden || one.DefNum === first.Specialty)
        .map((one) => ({ value: one.DefNum, text: one.ItemName })),
    },
    {
      kind: "record",
      name: "FeeSched",
      label: "Fee Schedule",
      hint: draft.FeeSched ? undefined : "None: the first of the list is taken",
      choices: lists.FeeScheds.filter((one) => !one.IsHidden || one.FeeSchedNum === first.FeeSched).map((one) => ({
        value: one.FeeSchedNum,
        text: one.Description,
      })),
    },
    { kind: "switch", name: "IsSecondary", label: "Secondary Provider (Hyg)" },
    { kind: "switch", name: "IsNotPerson", label: "Not a Person", hint: "A dummy provider for the organization" },
    { kind: "switch", name: "IsHidden", label: "Hidden" },
    { kind: "switch", name: "IsHiddenReport", label: "Hidden On Reports" },
    {
      kind: "own",
      label: "schedule",
      show: (_, set) => (
        <section>
          <h3>Schedule</h3>
          <div className={styles.beside}>
            {color(draft, set, "ProvColor", "Appointment Color")}
            {color(draft, set, "OutlineColor", "Highlight Outline Color")}
            <MoneyField
              label="Hourly Production Goal"
              readOnly={readOnly}
              value={toCents(draft.HourlyProdGoalAmt)}
              fault={dates.HourlyProdGoalAmt}
              min={0}
              onChange={(value, fault) => {
                setDates({ ...dates, HourlyProdGoalAmt: fault && "Hourly production goal invalid." });
                set({ HourlyProdGoalAmt: toDollars(value ?? 0) });
              }}
            />
          </div>
        </section>
      ),
    },
    { kind: "text", name: "SchedNote", label: "Scheduling Note" },
    {
      kind: "own",
      label: "erx",
      isOff: !hasErx,
      show: (_, set) => (
        <CheckField
          label="Use Electronic Prescriptions (eRx)"
          readOnly={readOnly}
          checked={draft.IsErxEnabled !== "Disabled"}
          onChange={(isOn) =>
            set({
              IsErxEnabled: !isOn ? "Disabled" : first.IsErxEnabled === "Disabled" ? "Enabled" : first.IsErxEnabled,
            })
          }
        />
      ),
    },
    {
      kind: "choice",
      name: "AnesthProvType",
      label: "Anesthesia Provider Group (optional)",
      choices: groups.map((text, value) => ({ value, text })),
    },
  ];
  const claims = (draft: Draft): FieldOf<Draft>[] => [
    { kind: "text", name: "NationalProvID", label: "National Provider ID" },
    {
      kind: "own",
      label: "ssn",
      show: (_, set) => (
        <div className={styles.beside}>
          {isShown ? (
            <TextField
              label="SSN or TIN (no dashes)"
              value={draft.SSN}
              readOnly={readOnly}
              onChange={(SSN) => set({ SSN })}
            />
          ) : (
            <div>
              <p className={styles.hint}>SSN or TIN</p>
              <Button onPress={() => setShown(true)}>View SSN or TIN</Button>
            </div>
          )}
          <ChoiceField
            label="It is"
            value={draft.UsingTIN ? "tin" : "ssn"}
            readOnly={readOnly}
            choices={[
              { value: "ssn", text: "SSN" },
              { value: "tin", text: "TIN" },
            ]}
            onChange={(value) => set({ UsingTIN: value === "tin" })}
          />
        </div>
      ),
    },
    { kind: "text", name: "MedicaidID", label: "Medicaid ID" },
    { kind: "text", name: "CustomID", label: "Custom ID" },
    {
      kind: "text",
      name: "TaxonomyCodeOverride",
      label: "Taxonomy Code Override",
      hint: "Empty: the code of the specialty",
    },
    {
      kind: "own",
      label: "licenses",
      show: (_, set) => (
        <section>
          <h3>Licenses</h3>
          <NumberFields numbers={draft.numbers} readOnly={readOnly} onChange={(numbers) => set({ numbers })} />
          {hasClinics &&
            clinics.map(({ ClinicNum, Abbr }) => {
              const numbers = draft.overrides[String(ClinicNum)];
              return (
                <details key={ClinicNum} className={styles.override} open={numbers !== undefined}>
                  <summary>{numbers ? `${Abbr}: other numbers` : `${Abbr}: the same numbers`}</summary>
                  <NumberFields
                    of={Abbr}
                    numbers={numbers ?? noNumbers}
                    readOnly={readOnly}
                    onChange={(next) => set({ overrides: { ...draft.overrides, [String(ClinicNum)]: next } })}
                  />
                </details>
              );
            })}
        </section>
      ),
    },
    {
      kind: "record",
      name: "ProvNumBillingOverride",
      label: "Claim Billing Prov Override",
      choices: lists.Providers.filter((one) => !one.IsHidden || one.ProvNum === first.ProvNumBillingOverride).map(
        (one) => ({ value: one.ProvNum, text: `${one.Abbr} - ${one.LName}${one.FName && `, ${one.FName}`}` }),
      ),
    },
    {
      kind: "record",
      name: "ClaimFormNum",
      label: "Default Claim Form",
      hint: "None: the plan's claim form",
      choices: lists.ClaimForms.filter((one) => !one.IsHidden || one.ClaimFormNum === first.ClaimFormNum).map(
        (one) => ({
          value: one.ClaimFormNum,
          text: one.IsHidden ? `${one.Description} (hidden)` : one.Description,
        }),
      ),
    },
    {
      kind: "choice",
      name: "EhrMuStage",
      label: "EHR Meaningful Use",
      isOff: !hasEhr,
      choices: stages.map((text, value) => ({ value, text })),
    },
    { kind: "switch", name: "SigOnFile", label: "Signature on File" },
  ];
  const idents = (draft: Draft): FieldOf<Draft>[] => [
    {
      kind: "own",
      label: "idents",
      show: (_, set) => <Idents rows={draft.idents} readOnly={readOnly} onChange={(next) => set({ idents: next })} />,
    },
  ];
  const where = (draft: Draft): FieldOf<Draft>[] => [
    {
      kind: "own",
      label: "clinics",
      show: (_, set) => (
        <fieldset className={styles.clinics}>
          <legend>Limit this provider from showing up on Provider lists depending on selected clinic.</legend>
          <CheckField
            label="All"
            readOnly={readOnly}
            checked={draft.isAllClinics}
            onChange={(isAllClinics) => set({ isAllClinics, ...(isAllClinics && { clinics: [] }) })}
          />
          {clinics.map(({ ClinicNum, Abbr, Description }) => (
            <CheckField
              key={ClinicNum}
              label={Description && Description !== Abbr ? `${Abbr}, ${Description}` : Abbr}
              readOnly={readOnly}
              checked={draft.clinics.includes(ClinicNum)}
              onChange={(isOn) =>
                set({
                  isAllClinics: false,
                  clinics: isOn ? [...draft.clinics, ClinicNum] : draft.clinics.filter((one) => one !== ClinicNum),
                })
              }
            />
          ))}
          <p className={styles.hint}>
            If the user of this provider is limited to clinics in Security, the provider is also left off the lists of
            the other clinics.
          </p>
        </fieldset>
      ),
    },
  ];
  const parts: readonly { value: Part; text: string; fields: (draft: Draft) => FieldOf<Draft>[] }[] = [
    { value: "general", text: "General", fields: general },
    { value: "claims", text: "IDs and Claims", fields: claims },
    { value: "idents", text: "Supplemental IDs", fields: idents },
    ...(hasClinics ? [{ value: "clinics" as const, text: "Clinics", fields: where }] : []),
  ];
  return (
    <RecordPanel
      title={provider ? "Edit Provider" : "Add Provider"}
      about={provider && `Provider ID ${provider.ProvNum}`}
      first={first}
      readOnly={readOnly}
      faultOf={(draft) =>
        Object.values(dates).find(Boolean) ??
        faultOf(draft, { providers: lists.Providers, own: provider?.ProvNum ?? 0 })
      }
      onSave={store}
      isSaving={isSaving}
      onClose={onClose}
      fields={(draft) => [
        {
          kind: "own",
          label: "parts",
          show: () => <Segments label="Part" value={part} segments={parts} onChange={setPart} />,
        },
        ...(parts.find(({ value }) => value === part)?.fields(draft) ?? []),
      ]}
    />
  );
}
type Set = (change: Partial<Draft>) => void;

/** The default numbers of a provider, or those at one clinic. */
function NumberFields({
  of,
  numbers,
  readOnly,
  onChange,
}: {
  of?: string;
  numbers: Numbers;
  readOnly: boolean;
  onChange: (numbers: Numbers) => void;
}) {
  const names = Object.keys(numberNames) as (keyof Numbers)[];
  return (
    <div className={styles.beside}>
      {names.map((name) => (
        <TextField
          key={name}
          label={of ? `${numberNames[name]}, ${of}` : numberNames[name]}
          value={numbers[name]}
          readOnly={readOnly}
          maxLength={
            name === "StateLicense" && of ? 50 : name === "StateRxID" ? 255 : name === "CareCreditMerchantId" ? 20 : 15
          }
          hint={
            name === "CareCreditMerchantId" && /^x/i.test(numbers[name])
              ? "An x before it: this merchant number is closed"
              : undefined
          }
          onChange={(next) => onChange({ ...numbers, [name]: next })}
        />
      ))}
    </div>
  );
}

function Idents({
  rows,
  readOnly,
  onChange,
}: {
  rows: readonly Ident[];
  readOnly: boolean;
  onChange: (rows: readonly Ident[]) => void;
}) {
  const put = (at: number, change: Partial<Ident>) =>
    onChange(rows.map((row, other) => (other === at ? { ...row, ...change } : row)));
  return (
    <section>
      <h3>Supplemental Provider Identifiers</h3>
      <p className={styles.hint}>
        This is where you store provider IDs assigned by individual insurance companies. Only as needed. Payor ID is the
        Electronic ID of the carrier.
      </p>
      {rows.map((row, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a new one has nothing else
        <div key={at} className={styles.ident}>
          <TextField
            label={`Payor ID ${at + 1}`}
            value={row.PayorID}
            readOnly={readOnly}
            maxLength={255}
            onChange={(PayorID) => put(at, { PayorID })}
          />
          <ChoiceField
            label={`Type ${at + 1}`}
            value={row.SuppIDType}
            readOnly={readOnly}
            choices={kinds.map((value) => ({ value, text: value }))}
            onChange={(SuppIDType) => put(at, { SuppIDType })}
          />
          <TextField
            label={`ID Number ${at + 1}`}
            value={row.IDNumber}
            readOnly={readOnly}
            maxLength={255}
            onChange={(IDNumber) => put(at, { IDNumber })}
          />
          {!readOnly && (
            <Button
              kind="subtle"
              icon="remove"
              iconOnly
              onPress={() => onChange(rows.filter((_, other) => other !== at))}
            >
              {`Delete the identifier ${at + 1}`}
            </Button>
          )}
        </div>
      ))}
      {!readOnly && (
        <Button icon="add" onPress={() => onChange([...rows, { PayorID: "", SuppIDType: "SiteNumber", IDNumber: "" }])}>
          Add an identifier
        </Button>
      )}
    </section>
  );
}
