// SPDX-License-Identifier: AGPL-3.0-or-later
// What each of the three parts can be narrowed by. It counts with OK.
import { useState } from "react";
import { useClinics } from "../../../app/clinics";
import { defsOf, isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { CheckField, ChoiceField, Fields } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField, PickManyField } from "../../../ui/PickField";
import { providerChoices } from "../providers";
import { type Filter, orders, type Part } from "./rows";

const counts = [0, 1, 2, 3, 4, 5, 6].map((value) => ({ value, text: value === 6 ? "6+" : String(value) }));

export function RecallFilters({
  part,
  filter: first,
  usual,
  prefs,
  onDone,
  onClose,
}: {
  part: Part;
  filter: Filter;
  usual: Filter;
  prefs: Lists<"Prefs">["Prefs"];
  onDone: (filter: Filter) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState(first);
  const [faults, setFaults] = useState<Partial<Record<"from" | "to", string | null>>>({});
  const { lists } = useLists("Providers", "Clinics", "Sites", "RecallTypes", "Defs", "Prefs");
  const clinics = useClinics(lists);
  const change = (next: Partial<Filter>) => setFilter({ ...filter, ...next });
  const wrong = faults.from ?? faults.to;
  const showing = new Set(prefOf(prefs, "RecallTypesShowingInList").split(",").filter(Boolean).map(Number));
  const day = (name: "from" | "to", label: string) => (
    <DateField
      label={label}
      value={filter[name]}
      hint={filter[name] ? undefined : "All dates"}
      onChange={(value, fault) => {
        setFaults({ ...faults, [name]: fault });
        if (!fault) change({ [name]: value });
      }}
    />
  );
  const isDue = part === "due";
  return (
    <Panel
      title="Filters: Recall"
      onClose={onClose}
      buttons={
        <>
          <Button
            kind="primary"
            onPress={() => {
              onDone(filter);
              onClose();
            }}
            {...(wrong && { why: wrong })}
          >
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          <Button onPress={() => setFilter(usual)}>As usual</Button>
        </>
      }
    >
      <Fields>
        {day("from", part === "reactivation" ? "Last seen from" : "Date From")}
        {day("to", part === "reactivation" ? "Last seen before" : "Date To")}
        {part !== "reminded" && (
          <>
            <PickField
              label="Provider"
              none="All"
              canBeNone
              value={filter.provider}
              choices={providerChoices(lists?.Providers ?? [])}
              onChange={(provider) => change({ provider })}
            />
            <ChoiceField
              label={isDue ? "Show Reminders" : "Times contacted"}
              value={filter.count ?? -1}
              choices={[{ value: -1, text: "All" }, ...counts]}
              onChange={(count) => change({ count: count < 0 ? null : count })}
            />
            <ChoiceField
              label="Sort"
              value={filter.order}
              choices={orders[isDue ? "due" : "reactivation"]}
              onChange={(order) => change({ order })}
            />
          </>
        )}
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
        {lists && part !== "reminded" && !isPrefOn(prefs, "EasyHidePublicHealth") && lists.Sites.length > 0 && (
          <PickField
            label="Site"
            none="All"
            canBeNone
            value={filter.site}
            choices={lists.Sites.map((one) => ({ value: one.SiteNum, text: one.Description }))}
            onChange={(site) => change({ site })}
          />
        )}
        {isDue && (
          <PickManyField
            label="Recall Types"
            things="types"
            none="All"
            values={new Set(filter.types)}
            choices={(lists?.RecallTypes ?? [])
              .filter((one) => showing.size === 0 || showing.has(one.RecallTypeNum))
              .map((one) => ({ value: one.RecallTypeNum, text: one.Description }))}
            onChange={(types) => change({ types: [...types] })}
          />
        )}
        {part === "reactivation" && (
          <PickField
            label="Billing Type"
            none="All"
            canBeNone
            value={filter.billing}
            choices={defsOf(lists?.Defs ?? [], "BillingTypes").map((one) => ({
              value: one.DefNum,
              text: one.ItemName,
            }))}
            onChange={(billing) => change({ billing })}
          />
        )}
      </Fields>
      {part !== "reminded" && (
        <>
          <CheckField
            label="Group Families"
            checked={filter.isGrouped}
            onChange={(isGrouped) => change({ isGrouped })}
          />
          <CheckField
            label={isDue ? "Show Reminded" : "Show Do Not Contact"}
            checked={filter.hasMore}
            onChange={(hasMore) => change({ hasMore })}
          />
        </>
      )}
      {isDue && (
        <CheckField
          label="Show Conflicting Types"
          checked={filter.isConflicting}
          onChange={(isConflicting) => change({ isConflicting })}
        />
      )}
      {part === "reactivation" && (
        <CheckField
          label="Show Inactive"
          checked={filter.hasInactive}
          onChange={(hasInactive) => change({ hasInactive })}
        />
      )}
    </Panel>
  );
}
