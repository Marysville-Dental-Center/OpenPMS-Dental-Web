// SPDX-License-Identifier: AGPL-3.0-or-later
// Which fees a column shows: the schedule, and of whom, in a menu below it.
import type { ListRows } from "../../../app/lists";
import { ChoiceField } from "../../../ui/Field";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { type FeeSched, type Group, schedName } from "./fees";
import type { Chosen } from "./ProcedureCodes";
import styles from "./ProcedureCodes.module.css";

export function FeeChoice({
  label,
  canBeNone,
  value,
  scheds,
  groups,
  clinics,
  hasDefault,
  providers,
  onChange,
}: {
  label: string;
  canBeNone: boolean;
  value: Chosen;
  scheds: readonly FeeSched[];
  /** Where the practice has them. */
  groups: readonly Group[];
  /** Null where the practice has none. */
  clinics: readonly ListRows["Clinics"][] | null;
  /** The fees of no clinic can be chosen. */
  hasDefault: boolean;
  providers: readonly ListRows["Providers"][];
  onChange: (value: Chosen) => void;
}) {
  const sched = scheds.find(({ FeeSchedNum }) => FeeSchedNum === value.sched);
  const own = groups.filter((group) => group.sched === value.sched);
  const group = own.find(({ key }) => key === value.group);
  const clinic = clinics?.find(({ ClinicNum }) => ClinicNum === value.clinic)?.Abbr ?? "Default";
  const provider = providers.find(({ ProvNum }) => ProvNum === value.provider)?.Abbr ?? "None";
  const entry = (text: string, isChecked: boolean, change: Partial<Chosen>) => ({
    text,
    isChecked,
    onSelect: () => onChange({ ...value, ...change }),
  });
  const ofProviders: MenuEntries = [
    entry("None", value.provider === 0, { provider: 0 }),
    ...providers
      .filter(({ IsHidden, ProvNum }) => !IsHidden || ProvNum === value.provider)
      .map(({ ProvNum, Abbr }) => entry(Abbr, value.provider === ProvNum, { provider: ProvNum })),
  ];
  const ofClinics: MenuEntries = [
    ...(hasDefault ? [entry("Default", !group && value.clinic === 0, { clinic: 0, group: 0 })] : []),
    ...(clinics ?? []).map(({ ClinicNum, Abbr }) =>
      entry(Abbr, !group && value.clinic === ClinicNum, { clinic: ClinicNum, group: 0 }),
    ),
  ];
  const where = clinics ? (group ? `Group: ${group.name}` : `Clinic: ${clinic}`) : "";
  const words = [where, `Provider: ${provider}`].filter(Boolean).join(" · ");
  return (
    <div className={styles.choice}>
      <ChoiceField
        label={label}
        value={value.sched}
        choices={[
          ...(canBeNone || scheds.length === 0 ? [{ value: 0, text: "None" }] : []),
          ...scheds.map((one) => ({ value: one.FeeSchedNum, text: schedName(one) })),
        ]}
        onChange={(next) => onChange({ ...value, sched: next })}
      />
      {sched?.IsGlobal ? (
        <p className={styles.quiet}>The same for all</p>
      ) : sched ? (
        <MenuButton
          kind="link"
          label={`${label}, ${words}`}
          entries={[
            ...(clinics ? [{ text: "Clinic", note: group ? "" : clinic, entries: ofClinics }] : []),
            ...(own.length > 0
              ? [
                  {
                    text: "Fee Schedule Group",
                    note: group?.name ?? "",
                    entries: own.map(({ key, name }) => entry(name, group?.key === key, { group: key, clinic: 0 })),
                  },
                ]
              : []),
            { text: "Provider", note: provider, entries: ofProviders },
          ]}
        >
          {words}
        </MenuButton>
      ) : null}
    </div>
  );
}
