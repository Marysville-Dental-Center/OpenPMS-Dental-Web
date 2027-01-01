// SPDX-License-Identifier: AGPL-3.0-or-later
// Dunning messages (FormDunningSetup.cs, FormDunningEdit.cs): the words on statements that are overdue.
import { useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { Inside } from "../../../app/Inside";
import { defsOf, isPrefOn, useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { ChoiceField, TextField } from "../../../ui/Field";
import { useSaid } from "../asking";
import styles from "../lists/Lists.module.css";
import { Rows } from "../lists/Rows";
import { inOrder } from "../lists/rules";
import { changed, type Table, useTable } from "../table";
import { allClinics, type Dunning, type DunningDraft, type DunningSieve, dunningFault, showsDunning } from "./account";

const table: Table<"DunningNum"> = {
  lists: [],
  key: "DunningNum",
  get: "getDunning",
  create: "createDunning",
  update: "updateDunning",
  remove: "deleteDunning",
};
const ages = [
  { value: 0, text: "Any Balance" },
  { value: 30, text: "Over 30 Days" },
  { value: 60, text: "Over 60 Days" },
  { value: 90, text: "Over 90 Days" },
];
const pending: readonly { value: Schemas["YN"]; text: string }[] = [
  { value: "Unknown", text: "Doesn't Matter" },
  { value: "Yes", text: "Yes" },
  { value: "No", text: "No" },
];
const start: DunningSieve = {
  BillingType: 0,
  AgeAccount: 0,
  DaysInAdvance: "",
  InsIsPending: "Unknown",
  ClinicNum: null,
};

export function Dunnings() {
  const { lists, error, refetch } = useLists("Defs", "Prefs", "Clinics");
  const answer = useApi("listDunnings", { Query: { Limit: 1000 } }, { old: { types: ["dunning.*"] } });
  const { missing, may } = useRights();
  const { save, remove, isSaving } = useTable<"DunningNum", Dunning>(table);
  const create = useSave("createDunning");
  const said = useSaid();
  const clinics = useClinics(lists);
  const [sieve, setSieve] = useState(start);
  const formatted = useRef<{ insert: (text: string) => void; whyNot: () => string | null }>(null);
  const set = (change: Partial<DunningSieve>) => setSieve({ ...sieve, ...change });
  const types = defsOf(lists?.Defs ?? [], "BillingTypes", { withHidden: true });
  const hasSuperFamilies = isPrefOn(lists?.Prefs ?? [], "ShowFeatureSuperfamilies");
  const typeOf = ({ BillingType }: Dunning) =>
    BillingType ? (types.find(({ DefNum }) => DefNum === BillingType)?.ItemName ?? "") : "all";
  const clinicOf = ({ ClinicNum }: Dunning) =>
    ClinicNum === allClinics ? "All Clinics" : (clinics?.nameOf(ClinicNum) ?? "");
  const placeOf = ({ BillingType }: Dunning) =>
    String(BillingType ? types.findIndex(({ DefNum }) => DefNum === BillingType) + 1 : 0);
  const all = (answer.data?.data.Items ?? []) as readonly Dunning[];
  const rows = clinics
    ? inOrder(
        all.filter(
          (one) =>
            showsDunning(one, sieve, hasSuperFamilies) && (one.ClinicNum === allClinics || clinics.may(one.ClinicNum)),
        ),
        (one) => [placeOf(one), String(one.AgeAccount), one.InsIsPending, String(one.DaysInAdvance)],
      )
    : [];
  const clinicChoices = (now: number | null) => [
    ...(!clinics?.isRestricted || now === allClinics ? [{ value: allClinics, text: "All" }] : []),
    ...(!clinics?.isRestricted || now === 0 ? [{ value: 0, text: "None" }] : []),
    ...(clinics?.shown ?? []).map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
  ];
  const again = (fault: string | null) => {
    void answer.refetch();
    return fault;
  };
  const double = async ({ DunningNum: _, ...row }: Dunning) => {
    said(await create.save({ Body: row }), "It is there twice now. Change one of them.");
    again(null);
  };
  return (
    <Rows<Dunning, DunningDraft>
      title="Dunning Messages"
      where="Setup > Account"
      one="dunning message"
      about="What a statement says by the age of the account, the billing type and whether insurance is pending."
      rows={lists && clinics && answer.data ? rows : undefined}
      error={error ?? answer.error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      allowed={missing("Setup")}
      rowKey={(one) => one.DunningNum}
      nameOf={(one) => `${typeOf(one)}, ${one.AgeAccount ? `over ${one.AgeAccount}` : "any balance"}`}
      wordsOf={(one) => [one.DunMessage, one.MessageBold, one.EmailSubject, one.EmailBody, typeOf(one)]}
      columns={[
        { id: "type", head: "Billing Type", kind: "show", show: typeOf },
        { id: "age", head: "Aging", kind: "show", show: (one) => (one.AgeAccount ? `Over ${one.AgeAccount}` : "any") },
        {
          id: "ins",
          head: "Ins",
          kind: "show",
          show: (one) => (one.InsIsPending === "Unknown" ? "any" : one.InsIsPending),
        },
        { id: "message", head: "Message", width: "28%", kind: "show", show: (one) => one.DunMessage },
        {
          id: "bold",
          head: "Bold Message",
          kind: "show",
          isExtra: true,
          show: (one) => <strong>{one.MessageBold}</strong>,
        },
        {
          id: "mail",
          head: "Email",
          kind: "show",
          isExtra: "wide",
          show: (one) => (one.EmailBody || one.EmailSubject ? "Yes" : ""),
        },
        ...(hasSuperFamilies
          ? ([
              { id: "super", head: "SF", kind: "show", show: (one: Dunning) => (one.IsSuperFamily ? "Yes" : "") },
            ] as const)
          : []),
        ...(clinics?.isOn ? ([{ id: "clinic", head: "Clinic", kind: "show", show: clinicOf }] as const) : []),
      ]}
      sieve={
        <>
          <ChoiceField
            label="Billing Type"
            value={sieve.BillingType}
            choices={[
              { value: 0, text: "(all)" },
              ...types
                .filter(({ IsHidden }) => !IsHidden)
                .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
            ]}
            onChange={(BillingType) => set({ BillingType })}
          />
          <ChoiceField
            label="Age of Account"
            value={sieve.AgeAccount}
            choices={ages}
            onChange={(AgeAccount) => set({ AgeAccount })}
          />
          <TextField
            label="Days in Adv"
            letters={4}
            inputMode="numeric"
            value={sieve.DaysInAdvance}
            onChange={(DaysInAdvance) => set({ DaysInAdvance })}
          />
          <ChoiceField
            label="Insurance Payment Pending"
            value={sieve.InsIsPending}
            choices={pending}
            onChange={(InsIsPending) => set({ InsIsPending })}
          />
          {clinics?.isOn && (
            <ChoiceField
              label="Clinic"
              value={sieve.ClinicNum ?? -1}
              choices={[
                { value: -1, text: "Any" },
                ...clinicChoices(null).map((one) =>
                  one.value === allClinics ? { ...one, text: "For all clinics" } : one,
                ),
              ]}
              onChange={(value) => set({ ClinicNum: value === -1 ? null : value })}
            />
          )}
        </>
      }
      form={{
        first: (one) => ({
          BillingType: one?.BillingType ?? null,
          ClinicNum: one
            ? (one.ClinicNum ?? 0)
            : clinics?.isRestricted
              ? (clinics.shown[0]?.ClinicNum ?? 0)
              : (sieve.ClinicNum ?? 0),
          AgeAccount: one?.AgeAccount ?? 0,
          InsIsPending: one?.InsIsPending ?? "Unknown",
          days: String(one?.DaysInAdvance ?? 0),
          DunMessage: one?.DunMessage ?? "",
          MessageBold: one?.MessageBold ?? "",
          EmailType: one?.EmailType ?? "Regular",
          EmailSubject: one?.EmailSubject ?? "",
          EmailBody: one?.EmailBody ?? "",
          IsSuperFamily: one?.IsSuperFamily ?? false,
        }),
        fields: (one) => (draft) => [
          {
            kind: "own",
            label: "type",
            show: (_, put) => (
              <ChoiceField
                label="Billing Type"
                value={draft.BillingType ?? 0}
                choices={[
                  { value: 0, text: "all" },
                  ...types
                    .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === one?.BillingType)
                    .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
                ]}
                onChange={(value) => put({ BillingType: value || null })}
              />
            ),
          },
          {
            kind: "choice",
            name: "ClinicNum",
            label: "Clinic",
            isOff: !clinics?.isOn,
            choices: clinicChoices(one ? (one.ClinicNum ?? 0) : null),
          },
          { kind: "choice", name: "AgeAccount", label: "Age of Account", choices: ages },
          { kind: "choice", name: "InsIsPending", label: "Insurance Payment Pending", choices: pending },
          {
            kind: "text",
            name: "days",
            label: "Days in Adv",
            hint: "So many days before the account has this age",
            isNumber: true,
            isOff: draft.AgeAccount === 0,
          },
          { kind: "switch", name: "IsSuperFamily", label: "Super Family", isOff: !hasSuperFamilies },
          { kind: "note", name: "DunMessage", label: "Message" },
          { kind: "note", name: "MessageBold", label: "Bold Message", rows: 2 },
          { kind: "own", label: "mail", show: () => <h3>Email Statement Override</h3> },
          {
            kind: "choice",
            name: "EmailType",
            label: "Email type",
            choices: [
              { value: "Regular", text: "Plain Text" },
              { value: "Html", text: "HTML" },
              { value: "RawHtml", text: "Raw HTML" },
            ],
          },
          { kind: "text", name: "EmailSubject", label: "Subject" },
          { kind: "note", name: "EmailBody", label: "Body", isOff: draft.EmailType !== "Regular" },
          {
            kind: "own",
            label: "formatted",
            isOff: draft.EmailType === "Regular",
            show: ({ EmailType, EmailBody }, put) =>
              EmailType !== "Regular" && (
                <Inside
                  id="formatted-text"
                  handle={formatted}
                  type={EmailType}
                  value={EmailBody}
                  readOnly={!may("Setup")}
                  onChange={(text) => put({ EmailBody: text })}
                  onType={(type) => put({ EmailType: type })}
                />
              ),
          },
          {
            kind: "own",
            label: "about",
            show: () => <p className={styles.quiet}>Blank: the e-mail of Billing Defaults goes out.</p>,
          },
        ],
        faultOf: (draft) => dunningFault(draft) ?? formatted.current?.whyNot() ?? null,
        save: async (one, { days, ClinicNum, ...rest }) => {
          const draft = {
            ...rest,
            ClinicNum: ClinicNum || null,
            DaysInAdvance: rest.AgeAccount === 0 ? 0 : Number(days),
          };
          return again(await save(one, one ? changed(draft, one) : draft));
        },
        isSaving,
      }}
      menuOf={(one) => [{ text: "Duplicate", ...missing("Setup"), onSelect: () => void double(one) }]}
      remove={async (one) => again(await remove(one))}
    />
  );
}
