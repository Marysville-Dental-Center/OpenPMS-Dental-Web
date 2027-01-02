// SPDX-License-Identifier: AGPL-3.0-or-later
// Pay Plan Templates (FormPayPlanTemplates.cs, FormPayPlanTemplateEdit.cs). None is deleted: one that isn't needed any more is hidden.
import { useState } from "react";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { isPrefOn, useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Rows } from "../lists/Rows";
import { inOrder } from "../lists/rules";
import { changed, type Table, useTable } from "../table";
import {
  frequencies,
  handling,
  type Template,
  type TemplateDraft,
  templateDraft,
  templateFault,
  templateOf,
} from "./account";

const table: Table<"PayPlanTemplateNum"> = {
  lists: [],
  key: "PayPlanTemplateNum",
  get: "getPayPlanTemplate",
  create: "createPayPlanTemplate",
  update: "updatePayPlanTemplate",
};
const choicesOf = (words: Readonly<Record<string, string>>) =>
  Object.entries(words).map(([value, text]) => ({ value, text }));

export function PayPlanTemplates() {
  const { lists, error, refetch } = useLists("Prefs", "Clinics", "SheetDefs");
  const answer = useApi("listPayPlanTemplates", { Query: { Limit: 1000 } }, { old: { types: ["payplantemplate.*"] } });
  const { missing } = useRights();
  const { save, isSaving } = useTable<"PayPlanTemplateNum", Template>(table);
  const clinics = useClinics(lists);
  const [withHidden, setWithHidden] = useState(false);
  const [clinic, setClinic] = useState(-1);
  const all = (answer.data?.data.Items ?? []) as readonly Template[];
  const rows = clinics
    ? inOrder(
        all.filter(
          (one) =>
            (withHidden || !one.IsHidden) &&
            (!clinics.isOn || clinics.may(one.ClinicNum)) &&
            (clinic === -1 || (one.ClinicNum ?? 0) === clinic),
        ),
        ({ PayPlanTemplateName }) => [PayPlanTemplateName],
      )
    : [];
  const sheets = (lists?.SheetDefs ?? [])
    .filter(({ SheetType }) => SheetType === "PaymentPlan")
    .map(({ SheetDefNum, Description }) => ({ value: SheetDefNum, text: Description }));
  const hasSheets = isPrefOn(lists?.Prefs ?? [], "PayPlansUseSheets");
  const shown = (clinics?.shown ?? []).map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr }));
  return (
    <Rows<Template, TemplateDraft>
      title="Pay Plan Templates"
      where="Setup > Account"
      one="pay plan template"
      rows={lists && clinics && answer.data ? rows : undefined}
      error={error ?? answer.error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      allowed={missing("Setup")}
      rowKey={(one) => one.PayPlanTemplateNum}
      nameOf={(one) => one.PayPlanTemplateName}
      wordsOf={(one) => [one.PayPlanTemplateName]}
      isQuiet={(one) => one.IsHidden}
      columns={[
        { id: "name", head: "Name", kind: "show", show: (one) => one.PayPlanTemplateName },
        ...(clinics?.isOn
          ? ([
              { id: "clinic", head: "Clinic", kind: "show", show: (one: Template) => clinics.nameOf(one.ClinicNum) },
            ] as const)
          : []),
        { id: "apr", head: "APR", kind: "show", show: (one) => one.APR },
        { id: "delay", head: "Interest Delay", kind: "show", isExtra: "wide", show: (one) => one.InterestDelay },
        {
          id: "amount",
          head: "Payment Amount",
          kind: "show",
          show: (one) => (one.PayAmt === 0 ? "" : one.PayAmt.toFixed(2)),
        },
        {
          id: "count",
          head: "Number of Payments",
          kind: "show",
          show: (one) => (one.PayAmt === 0 ? one.NumberOfPayments : ""),
        },
        { id: "down", head: "Down Payment", kind: "show", isExtra: "wide", show: (one) => one.DownPayment.toFixed(2) },
        {
          id: "frequency",
          head: "Frequency",
          kind: "show",
          isExtra: true,
          show: (one) => frequencies[one.ChargeFrequency],
        },
        {
          id: "planned",
          head: "Treatment Plan Option",
          kind: "show",
          isExtra: "wide",
          show: (one) => handling[one.DynamicPayPlanTPOption as keyof typeof handling],
        },
        ...(withHidden
          ? ([
              {
                id: "hidden",
                head: "Hidden",
                kind: "show",
                show: (one: Template) => one.IsHidden && <Mark>Hidden</Mark>,
              },
            ] as const)
          : []),
      ]}
      sieve={
        <>
          {clinics?.isOn && (
            <ChoiceField
              label="Clinic"
              value={clinic}
              choices={[
                { value: -1, text: "All" },
                ...(clinics.isRestricted ? [] : [{ value: 0, text: "Unassigned" }]),
                ...shown,
              ]}
              onChange={setClinic}
            />
          )}
          <CheckField label="Show Hidden" checked={withHidden} onChange={setWithHidden} />
        </>
      }
      form={{
        first: (one) => ({
          ...templateDraft(one ?? {}),
          ...(!one && clinics?.isRestricted && { ClinicNum: clinics.shown[0]?.ClinicNum ?? null }),
        }),
        fields: (one) => (draft) => [
          { kind: "text", name: "PayPlanTemplateName", label: "Template Name", required: true },
          {
            kind: "record",
            name: "ClinicNum",
            label: "Clinic",
            isOff: !clinics?.isOn,
            choices:
              one?.ClinicNum && !shown.some(({ value }) => value === one.ClinicNum)
                ? [{ value: one.ClinicNum, text: clinics?.nameOf(one.ClinicNum) ?? "" }, ...shown]
                : shown,
          },
          { kind: "text", name: "apr", label: "APR", hint: "For example 0 or 18", isNumber: "decimal" },
          {
            kind: "text",
            name: "delay",
            label: "No interest for the first ... payments",
            isNumber: true,
            isOff: Number(draft.apr || 0) === 0,
          },
          { kind: "text", name: "amount", label: "Payment Amount", isNumber: "decimal" },
          {
            kind: "text",
            name: "count",
            label: "Number of Payments",
            hint: "Instead of the amount, which follows from it",
            isNumber: true,
          },
          { kind: "text", name: "down", label: "Down Payment", isNumber: "decimal" },
          { kind: "choice", name: "ChargeFrequency", label: "Charge Frequency", choices: choicesOf(frequencies) },
          {
            kind: "choice",
            name: "DynamicPayPlanTPOption",
            label: "Handle Treatment Planned",
            choices: choicesOf(handling),
          },
          { kind: "record", name: "SheetDefNum", label: "Sheet Definition", isOff: !hasSheets, choices: sheets },
          { kind: "switch", name: "IsHidden", label: "Hidden" },
        ],
        faultOf: templateFault,
        save: async (one, draft) => {
          const row = templateOf(draft);
          const fault = await save(one, one ? changed(row, one) : row);
          void answer.refetch();
          return fault;
        },
        isSaving,
      }}
    />
  );
}
