// SPDX-License-Identifier: AGPL-3.0-or-later
// The days and the filters of the Confirmation List. They count with OK.
import { useState } from "react";
import type { InAddress } from "../../../app/address";
import { useClinics } from "../../../app/clinics";
import { defsOf, isPrefOn, type Lists, useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { fromArgb } from "../../../ui/colors";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { CheckField, Fields } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { providerChoices } from "../providers";
import { type Filter, filterOf } from "./rows";

export function ConfirmFilters({
  filter: first,
  prefs,
  onDone,
  onClose,
}: {
  filter: Filter;
  prefs: Lists<"Prefs">["Prefs"];
  onDone: (address: InAddress) => void;
  onClose: () => void;
}) {
  const today = useToday();
  const [filter, setFilter] = useState(first);
  const [faults, setFaults] = useState<Partial<Record<"from" | "to", string | null>>>({});
  const { lists } = useLists("Providers", "Clinics", "Defs", "Prefs");
  const clinics = useClinics(lists);
  const change = (next: Partial<Filter>) => setFilter({ ...filter, ...next });
  const wrong = faults.from ?? faults.to ?? (filter.to < filter.from ? "The last day is before the first." : null);
  const usual = filterOf({}, prefs, today);
  const number = (value: number | null) => (value === null ? undefined : String(value));
  const done = () => {
    onDone({
      from: filter.from === usual.from ? undefined : filter.from,
      to: filter.to === usual.to ? undefined : filter.to,
      provider: number(filter.provider),
      clinic: number(filter.clinic),
      status: number(filter.status),
      families: filter.isGrouped === isPrefOn(prefs, "ConfirmGroupByFamily") ? undefined : filter.isGrouped ? "1" : "0",
    });
    onClose();
  };
  const day = (name: "from" | "to", label: string) => (
    <DateField
      label={label}
      value={filter[name]}
      onChange={(value, fault) => {
        setFaults({ ...faults, [name]: fault ?? (value === null ? "Enter a date." : null) });
        if (value) change({ [name]: value });
      }}
    />
  );
  return (
    <Panel
      title="Filters: Confirmations"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={done} {...(wrong && { why: wrong })}>
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          <Button onPress={() => setFilter({ ...usual, kind: filter.kind })}>As usual</Button>
        </>
      }
    >
      <Fields>
        {day("from", "Date From")}
        {day("to", "Date To")}
        <PickField
          label="Provider"
          none="All"
          canBeNone
          value={filter.provider}
          choices={providerChoices(lists?.Providers ?? [])}
          onChange={(provider) => change({ provider })}
        />
        {clinics?.isOn && (
          <PickField
            label="Clinic"
            none="All"
            canBeNone
            value={filter.clinic}
            choices={[
              ...(clinics.may(0) ? [{ value: 0, text: "Unassigned" }] : []),
              ...clinics
                .rows(filter.clinic)
                .map((one) => ({ value: one.ClinicNum, text: one.Description, isHidden: one.IsHidden })),
            ]}
            onChange={(clinic) => change({ clinic })}
          />
        )}
        <PickField
          label="Status"
          none="All"
          canBeNone
          value={filter.status}
          choices={defsOf(lists?.Defs ?? [], "ApptConfirmed").map((one) => ({
            value: one.DefNum,
            text: one.ItemName,
            color: fromArgb(one.ItemColor) ?? undefined,
          }))}
          onChange={(status) => change({ status })}
        />
      </Fields>
      <CheckField label="Group Families" checked={filter.isGrouped} onChange={(isGrouped) => change({ isGrouped })} />
    </Panel>
  );
}
