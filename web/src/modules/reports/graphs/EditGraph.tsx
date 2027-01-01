// SPDX-License-Identifier: AGPL-3.0-or-later
// What one graph shows and how (the filters above it in the Windows app's Edit Cell). It counts after OK, and is saved with the whole page.
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { CheckField, ChoiceField, Fields, RadioField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { ifRead } from "../../../ui/wrong";
import type { Named } from "../names";
import {
  type Breakdown,
  type BrokenCode,
  type By,
  type Form,
  fitting,
  type Graph,
  type Legend,
  type Span,
  spanOf,
  spans,
  type Values,
  valuesOf,
} from "./settings";

const forms: readonly { value: Form; text: string }[] = [
  { value: "line", text: "Line" },
  { value: "columns", text: "Columns" },
  { value: "stacked", text: "Stacked columns" },
  { value: "areas", text: "Stacked areas" },
];
const bys: readonly { value: By; text: string }[] = [
  { value: "days", text: "Days" },
  { value: "weeks", text: "Weeks" },
  { value: "months", text: "Months" },
  { value: "years", text: "Years" },
];
const legends: readonly { value: Legend; text: string }[] = [
  { value: "bottom", text: "Bottom" },
  { value: "left", text: "Left" },
  { value: "none", text: "None" },
];
const codes: readonly { value: BrokenCode; text: string }[] = [
  { value: "missed", text: "Missed (D9986)" },
  { value: "canceled", text: "Canceled (D9987)" },
  { value: "both", text: "Both" },
];

export function EditGraph({
  graph: first,
  today,
  hasClinics,
  adjTypes,
  brokenCodes,
  onDone,
  onClose,
}: {
  graph: Graph;
  today: string;
  hasClinics: boolean;
  /** Those that add to what is owed. */
  adjTypes: readonly Named[];
  /** Those that the practice uses. */
  brokenCodes: readonly BrokenCode[];
  onDone: (graph: Graph) => void;
  onClose: () => void;
}) {
  const [graph, setGraph] = useState(first);
  const [top, setTop] = useState(String(first.top));
  const [hasTried, setTried] = useState(false);
  const change = (more: Partial<Graph>) => setGraph(fitting({ ...graph, ...more }));
  const { type, sources } = graph;
  const isOwed = type === "AccountsReceivableGraph";
  const source = (name: keyof Graph["sources"], label: string) => (
    <CheckField
      label={label}
      checked={sources[name]}
      onChange={(is) => change({ sources: { ...sources, [name]: is } })}
    />
  );
  const number = Number(top);
  const isTop = graph.breakdown === "top" || graph.breakdown === "percent";
  const faults = {
    title: graph.title.trim() ? undefined : "Enter a title.",
    top: !isTop || (Number.isInteger(number) && number >= 1 && number <= 100) ? undefined : "Enter 1 to 100.",
    from: graph.from ? undefined : "Enter a date.",
    to: !graph.to ? "Enter a date." : graph.to < graph.from ? "This day is before the first one." : undefined,
    adjType:
      type === "BrokenApptGraph" && graph.broken === "adjustments" && !graph.adjType ? "Choose a type." : undefined,
  };
  const fault = (name: keyof typeof faults) => (hasTried ? faults[name] : undefined);
  const done = () => {
    setTried(true);
    const isCustom = graph.span === "Custom";
    if (faults.title || faults.top || faults.adjType || (isCustom && (faults.from || faults.to))) return;
    onDone({ ...graph, title: graph.title.trim(), top: isTop ? number : graph.top });
    onClose();
  };
  const values = Object.entries(valuesOf(graph)) as [Values, string][];
  return (
    <Panel
      title="Edit Graph"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={done}>
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <Fields>
        <TextField
          label="Chart Title"
          isWide
          value={graph.title}
          maxLength={100}
          fault={fault("title")}
          onChange={(title) => change({ title })}
        />
        <ChoiceField
          label="Quick Range"
          value={graph.span}
          choices={spans.map((value) => ({ value, text: value }))}
          onChange={(span: Span) =>
            // One's own range begins with the days that showed.
            change({ span, ...(span === "Custom" && graph.span !== "All Time" && spanOf(graph, today)) })
          }
        />
        <ChoiceField
          label="Group By"
          value={graph.by}
          choices={isOwed ? bys.filter(({ value }) => value === "months" || value === "years") : bys}
          onChange={(by) => change({ by })}
        />
        {graph.span === "Custom" && (
          <>
            <DateField
              label="From"
              value={graph.from || null}
              fault={fault("from")}
              onChange={ifRead((from) => change({ from: from ?? "" }))}
            />
            <DateField
              label="To"
              value={graph.to || null}
              fault={fault("to")}
              onChange={ifRead((to) => change({ to: to ?? "" }))}
            />
          </>
        )}
        <ChoiceField
          label="Display"
          value={graph.values}
          choices={values.map(([value, text]) => ({ value, text }))}
          onChange={(next) => change({ values: next })}
        />
        <ChoiceField label="Series Type" value={graph.form} choices={forms} onChange={(form) => change({ form })} />
        <ChoiceField label="Legend" value={graph.legend} choices={legends} onChange={(legend) => change({ legend })} />
      </Fields>
      {type === "ProductionGraph" && (
        <Section title="Included Production Sources">
          {source("procedures", "Completed Procs")}
          {source("adjustments", "Adjustments")}
          {source("writeOffs", "Write-offs")}
        </Section>
      )}
      {type === "IncomeGraph" && (
        <Section title="Included Income Sources">
          {source("patients", "Pay Splits")}
          {source("insurance", "Insurance Claim Payments")}
        </Section>
      )}
      {type === "BrokenApptGraph" && (
        <>
          <RadioField
            label="Count By"
            value={graph.broken}
            choices={[
              { value: "appointments", text: "Appointments: broken ones left on the schedule" },
              { value: "procedures", text: "Procedures: completed ones for broken or canceled visits" },
              {
                value: "adjustments",
                text: "Adjustments of a type",
                ...(adjTypes.length === 0 && { why: "No adjustment type adds to what is owed." }),
              },
            ]}
            onChange={(broken) => change({ broken })}
          />
          {graph.broken === "procedures" && (
            <ChoiceField
              label="Code"
              value={graph.code}
              choices={codes.filter(({ value }) => brokenCodes.includes(value) || value === graph.code)}
              onChange={(code) => change({ code })}
            />
          )}
          {graph.broken === "adjustments" && (
            <ChoiceField
              label="Adjustment type"
              none="None"
              value={graph.adjType || null}
              choices={adjTypes.map(({ number: value, name }) => ({ value, text: name }))}
              fault={fault("adjType")}
              onChange={(adjType) => change({ adjType })}
            />
          )}
        </>
      )}
      {!isOwed && (
        <>
          <RadioField
            label="Series Grouping"
            value={graph.breakdown === "percent" ? "top" : graph.breakdown}
            choices={[
              { value: "none", text: "None: all together" },
              { value: "all", text: "All: each by itself" },
              { value: "top", text: "Only the largest, and all others together" },
            ]}
            onChange={(breakdown: Breakdown) => change({ breakdown })}
          />
          {isTop && (
            <Fields>
              <TextField
                label="How many"
                align="right"
                inputMode="numeric"
                value={top}
                fault={fault("top")}
                onChange={setTop}
              />
              <ChoiceField
                label="Of"
                value={graph.breakdown}
                choices={[
                  { value: "top", text: graph.split === "clinic" ? "Clinics" : "Providers" },
                  { value: "percent", text: "Percent" },
                ]}
                onChange={(breakdown: Breakdown) => change({ breakdown })}
              />
            </Fields>
          )}
          {hasClinics && graph.breakdown !== "none" && (
            <RadioField
              label="By"
              value={graph.split}
              choices={[
                { value: "provider", text: "Provider" },
                { value: "clinic", text: "Clinic" },
              ]}
              onChange={(split) => change({ split })}
            />
          )}
        </>
      )}
    </Panel>
  );
}
