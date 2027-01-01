// SPDX-License-Identifier: AGPL-3.0-or-later
// All that one can narrow the list by. It counts with OK, so that a long list isn't read for each field.
import { useState } from "react";
import { useClinics } from "../../../app/clinics";
import { useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { CheckField, ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField, PickManyField } from "../../../ui/PickField";
import { providerChoices } from "../providers";
import { type Filter, type List, listNames, type Status, statusNames } from "./rows";

export function FilterPanel({
  list,
  filter: first,
  usual,
  onDone,
  onClose,
}: {
  list: List;
  filter: Filter;
  /** As it is without any. */
  usual: Filter;
  onDone: (filter: Filter) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState(first);
  const [faults, setFaults] = useState<Partial<Record<"from" | "to", string | null>>>({});
  const change = (next: Partial<Filter>) => setFilter({ ...filter, ...next });
  const { lists } = useLists("Providers", "Clinics", "Sites", "Prefs");
  const clinics = useClinics(lists);
  const on = (name: string) => lists?.Prefs.find((one) => one.PrefName === name)?.ValueString === "1";
  const wrong = faults.from ?? faults.to;
  const done = () => {
    if (wrong) return;
    onDone(filter);
    onClose();
  };
  return (
    <Panel
      title={`Filters: ${listNames[list]}`}
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={done} {...(wrong && { why: wrong })}>
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          <Button onPress={() => setFilter({ ...usual, order: filter.order })}>As usual</Button>
        </>
      }
    >
      <Fields>
        {list !== "asap" && (
          <>
            <DateField
              label="Date From"
              value={filter.from}
              hint={filter.from ? undefined : "All dates"}
              onChange={(from, fault) => {
                setFaults({ ...faults, from: fault });
                if (!fault) change({ from });
              }}
            />
            <DateField
              label="Date To"
              value={filter.to}
              hint={filter.to ? undefined : "All dates"}
              onChange={(to, fault) => {
                setFaults({ ...faults, to: fault });
                if (!fault) change({ to });
              }}
            />
          </>
        )}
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
              ...clinics.rows(filter.clinic).map((one) => ({
                value: one.ClinicNum,
                text: one.Description,
                short: one.Abbr,
                isHidden: one.IsHidden,
              })),
            ]}
            onChange={(clinic) => change({ clinic })}
          />
        )}
        {lists && !on("EasyHidePublicHealth") && lists.Sites.length > 0 && (
          <PickField
            label="Site"
            none="All"
            canBeNone
            value={filter.site}
            choices={lists.Sites.map((one) => ({ value: one.SiteNum, text: one.Description }))}
            onChange={(site) => change({ site })}
          />
        )}
        <TextField
          label="Code from"
          value={filter.codeFrom}
          maxLength={15}
          onChange={(codeFrom) => change({ codeFrom })}
        />
        <TextField
          label="Code to"
          hint="Empty: the one code alone."
          value={filter.codeTo}
          maxLength={15}
          onChange={(codeTo) => change({ codeTo })}
        />
        <ChoiceField
          label="Order by"
          value={filter.order}
          choices={[
            { value: "Status" as const, text: "Unsched. status" },
            { value: "Name" as const, text: "Alphabetical" },
            { value: "Date" as const, text: "Date" },
          ]}
          onChange={(order) => change({ order })}
        />
        {list === "asap" && (
          <>
            <PickManyField<Status>
              label="Appointment status"
              things="statuses"
              none="All"
              values={new Set(filter.statuses)}
              choices={(Object.keys(statusNames) as Status[]).map((value) => ({ value, text: statusNames[value] }))}
              onChange={(statuses) => change({ statuses: [...statuses] })}
            />
            <ChoiceField
              label="Show"
              value={filter.hygiene}
              choices={[
                { value: "all" as const, text: "All" },
                { value: "not" as const, text: "Non-hygiene" },
                { value: "only" as const, text: "Hygiene" },
              ]}
              onChange={(hygiene) => change({ hygiene })}
            />
          </>
        )}
      </Fields>
      {list === "unscheduled" && (
        <>
          <CheckField
            label="Include broken appointments"
            checked={filter.hasBroken}
            onChange={(hasBroken) => change({ hasBroken })}
          />
          <CheckField
            label="Only those that never had a time"
            checked={filter.isUndated}
            onChange={(isUndated) => change({ isUndated })}
          />
        </>
      )}
      {list === "planned" && (
        <CheckField label="Released" checked={filter.isReleased} onChange={(isReleased) => change({ isReleased })} />
      )}
    </Panel>
  );
}
