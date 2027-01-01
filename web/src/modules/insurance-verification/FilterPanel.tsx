// SPDX-License-Identifier: AGPL-3.0-or-later
// What the list can be narrowed by, and the days that count for now. It counts with OK.
import { useState } from "react";
import { useClinics } from "../../app/clinics";
import { defsOf, prefOf } from "../../app/lists";
import { Button } from "../../ui/Button";
import { ChoiceField, Fields, TextField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { PickField, PickManyField } from "../../ui/PickField";
import { type Days, dayNames, type Filing, type Filter, filings, hasMedicaid, mostDays } from "./filter";
import { assignable, type Named, userName } from "./rows";

const texts: Readonly<Record<keyof Days, string>> = {
  min: "Min days until appointment",
  max: "Max days until appointment",
  enrollment: "Days since patient eligibility",
  benefits: "Plan benefits not verified in",
};
type Typed = Readonly<Record<Filing, Readonly<Record<keyof Days, string>>>>;
const typedOf = (days: Filter["days"]): Typed => {
  const of = (filing: Filing) => ({
    min: String(days[filing].min),
    max: String(days[filing].max),
    enrollment: String(days[filing].enrollment),
    benefits: String(days[filing].benefits),
  });
  return { Standard: of("Standard"), Medicaid: of("Medicaid") };
};
const daysFrom = (typed: Typed[Filing]): Days | null => {
  const [min = -1, max = -1, enrollment = -1, benefits = -1] = dayNames.map((name) =>
    /^\d{1,5}$/.test(typed[name].trim()) ? Number(typed[name]) : -1,
  );
  return Math.min(min, max, enrollment, benefits) < 0 ? null : { min, max, enrollment, benefits };
};

export function FilterPanel({
  filter: first,
  usual,
  lists,
  assigned,
  me,
  onDone,
  onClose,
}: {
  filter: Filter;
  usual: Filter;
  lists: Named;
  /** Who has a row just now: also somebody who may not work with the list any more can be looked for. */
  assigned: readonly number[];
  me: number | undefined;
  onDone: (filter: Filter) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState(first);
  const [typed, setTyped] = useState(() => typedOf(first.days));
  const change = (next: Partial<Filter>) => setFilter({ ...filter, ...next });
  const { Defs, Carriers, Prefs } = lists;
  const own = useClinics(lists);
  const theirs = own?.rows() ?? [];
  const shown = hasMedicaid(Prefs) ? filings : (["Standard"] as const);
  const days = { Standard: daysFrom(typed.Standard), Medicaid: daysFrom(typed.Medicaid) };
  const fault = shown
    .map((one) => {
      const of = days[one];
      if (!of) return `Days are whole numbers from 0 to ${mostDays.toLocaleString("en-US")}.`;
      return of.min > of.max ? "Min days can't be more than max days." : undefined;
    })
    .find(Boolean);
  const hasClinics = prefOf(Prefs, "EasyNoClinics") === "0";
  const regions = defsOf(Defs, "Regions").filter((one) => theirs.some(({ Region }) => Region === one.DefNum));
  const clinics = theirs.filter((one) => filter.regions.length === 0 || filter.regions.includes(one.Region ?? 0));
  const people = assignable(lists, filter.clinics);
  const others = [...new Set([...assigned, ...(filter.user ? [filter.user] : [])])].filter(
    (one) => one > 0 && !people.some(({ value }) => value === one),
  );
  const hasPerson = filter.part === "all" || filter.part === "past";
  return (
    <Panel
      title="Filters: Insurance verification"
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            why={fault}
            onPress={() => {
              onDone({
                ...filter,
                days: {
                  Standard: days.Standard ?? first.days.Standard,
                  Medicaid: days.Medicaid ?? first.days.Medicaid,
                },
              });
              onClose();
            }}
          >
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          <Button
            onPress={() => {
              setFilter(usual);
              setTyped(typedOf(usual.days));
            }}
          >
            As usual
          </Button>
        </>
      }
    >
      <Fields>
        {hasPerson && (
          <PickField
            label="Assigned to"
            none="All Users"
            canBeNone
            me={me}
            value={filter.user}
            choices={[
              { value: 0, text: "Unassigned" },
              ...people,
              ...others.map((value) => ({ value, text: userName(lists.Userods, value) || "Unknown" })),
            ]}
            onChange={(user) => change({ user })}
          />
        )}
        <PickField
          label="Status"
          none="All"
          canBeNone
          value={filter.status}
          choices={defsOf(Defs, "InsuranceVerificationStatus").map((one) => ({
            value: one.DefNum,
            text: one.ItemName,
          }))}
          onChange={(status) => change({ status })}
        />
        <PickManyField
          label="Carriers"
          things="carriers"
          none="All"
          values={new Set(filter.carriers)}
          choices={Carriers.map((one) => ({ value: one.CarrierNum, text: one.CarrierName, isHidden: one.IsHidden }))}
          onChange={(next) => change({ carriers: [...next] })}
        />
        {hasMedicaid(Prefs) && (
          <ChoiceField
            label="Plans"
            value={filter.filing ?? "Both"}
            choices={[
              { value: "Both", text: "Standard and Medicaid" },
              { value: "Standard", text: "Standard" },
              { value: "Medicaid", text: "Medicaid" },
            ]}
            onChange={(next) => change({ filing: filings.find((one) => one === next) ?? null })}
          />
        )}
        {hasClinics && regions.length > 0 && (
          <PickManyField
            label="Regions"
            things="regions"
            none="All"
            values={new Set(filter.regions)}
            choices={regions.map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            // A clinic of another region could not be seen here any more, so it goes with its region.
            onChange={(next) =>
              change({
                regions: [...next],
                clinics: filter.clinics.filter(
                  (clinic) => next.size === 0 || next.has(theirs.find((one) => one.ClinicNum === clinic)?.Region ?? 0),
                ),
              })
            }
          />
        )}
        {hasClinics && (
          <PickManyField
            label="Clinics"
            things="clinics"
            none="All"
            values={new Set(filter.clinics)}
            choices={[
              ...clinics.map((one) => ({ value: one.ClinicNum, text: one.Abbr, isHidden: one.IsHidden })),
              ...(filter.regions.length === 0 ? [{ value: 0, text: "Unassigned" }] : []),
            ]}
            onChange={(next) => change({ clinics: [...next] })}
          />
        )}
      </Fields>
      {shown.map((filing) => (
        <Section key={filing} title={shown.length > 1 ? `Days for ${filing} plans` : "Days"}>
          <Fields>
            {dayNames
              .filter((name) => filter.part !== "past" || (name !== "min" && name !== "max"))
              .map((name) => (
                <TextField
                  key={name}
                  label={texts[name]}
                  letters={5}
                  inputMode="numeric"
                  value={typed[filing][name]}
                  onChange={(text) => setTyped({ ...typed, [filing]: { ...typed[filing], [name]: text } })}
                />
              ))}
          </Fields>
        </Section>
      ))}
    </Panel>
  );
}
