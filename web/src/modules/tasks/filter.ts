// SPDX-License-Identifier: AGPL-3.0-or-later
// The Task List Filter: by clinic or region, in a list also by patient and date (FrmTaskFilter, SetFiltersToDefault).
import { clinicsOf } from "../../app/clinics";
import { defsOf, prefOf } from "../../app/lists";
import { addDays, type Day, shortDate } from "../../ui/dates";
import type { FilterType, Practice, ViewQuery } from "./answers";

export interface Filter {
  by: "None" | "Clinic" | "Region";
  /** 0 is "Unassigned": tasks without a clinic. */
  clinics: readonly number[];
  regions: readonly number[];
  patient: number | null;
  from: Day | null;
  to: Day | null;
}

export const noFilter: Filter = { by: "None", clinics: [], regions: [], patient: null, from: null, to: null };

/** The order in which the program numbers them. */
const types: readonly FilterType[] = ["Disabled", "Default", "None", "Clinic", "Region"];
export const practiceFilter = (prefs: Practice["Prefs"]): FilterType =>
  types[Number(prefOf(prefs, "TasksGlobalFilterType") || 0)] ?? "Disabled";

export const regionsOf = (defs: Practice["Defs"]) => defsOf(defs, "Regions");

/** What a list or a practice says, as far as it can be: without clinics or regions there is nothing to filter by. */
function possible(
  type: FilterType,
  practice: Pick<Practice, "Prefs" | "Clinics" | "Defs">,
): "None" | "Clinic" | "Region" {
  const { isOn } = clinicsOf(practice);
  if (type === "Clinic" && isOn) return "Clinic";
  if (type === "Region" && isOn && regionsOf(practice.Defs).length > 0) return "Region";
  return "None";
}

/**
 * The filter that applies as long as nobody has chosen another: the open list's own, otherwise the practice's. The API uses the same one
 * by itself; this is to show it.
 */
export function usualFilter(
  listsOwn: FilterType | undefined,
  ClinicNum: number | null,
  practice: Pick<Practice, "Prefs" | "Clinics" | "Defs">,
): Filter {
  const general = practiceFilter(practice.Prefs);
  if (!ClinicNum || general === "Disabled") return noFilter;
  const by = possible(!listsOwn || listsOwn === "Default" ? general : listsOwn, practice);
  const region = practice.Clinics.find((one) => one.ClinicNum === ClinicNum)?.Region;
  return {
    ...noFilter,
    by,
    clinics: by === "Clinic" ? [ClinicNum] : [],
    regions: by === "Region" && region ? [region] : [],
  };
}

/** Without clinics or regions chosen it is none of them. Patient and dates count only in a list. */
export function filterQuery(
  { by, clinics, regions, patient, from, to }: Filter,
  isInList: boolean,
): Partial<ViewQuery> {
  const byClinic = by === "Clinic" && clinics.length > 0;
  const byRegion = by === "Region" && regions.length > 0;
  return {
    Filter: byClinic || byRegion ? (by as "Clinic" | "Region") : "None",
    ...(byClinic && { FilterClinicNums: [...clinics] }),
    ...(byRegion && { FilterRegions: [...regions] }),
    ...(isInList && patient && { FilterPatNum: patient }),
    ...(isInList && from && { FilterDateFrom: from }),
    ...(isInList && to && { FilterDateTo: to }),
  };
}

export const isFiltered = (filter: Filter | null, isInList: boolean): boolean =>
  filter !== null && Object.keys(filterQuery(filter, isInList)).some((name) => name !== "Filter");

/** The buttons beside the dates. */
export const dateChoices = (today: Day): readonly { name: string; from: Day | null; to: Day | null }[] => [
  { name: "Today", from: today, to: today },
  { name: "Tomorrow", from: addDays(today, 1), to: addDays(today, 1) },
  { name: "Next 7 Days", from: today, to: addDays(today, 6) },
  { name: "All Dates", from: null, to: null },
];

/** One of them only: who chooses a region takes back the clinics. */
export const byClinics = (filter: Filter, clinics: readonly number[]): Filter => ({
  ...filter,
  by: clinics.length > 0 ? "Clinic" : "None",
  clinics,
  regions: [],
});
export const byRegions = (filter: Filter, regions: readonly number[]): Filter => ({
  ...filter,
  by: regions.length > 0 ? "Region" : "None",
  clinics: [],
  regions,
});

export const filterFault = ({ from, to }: Pick<Filter, "from" | "to">): string | null =>
  from && to && to < from ? "End Date cannot be before Start Date." : null;

/** In one line, for the mark above the list: "Main Street, Ines Demo, from 1/12/2027". */
export function filterText(
  { by, clinics, regions, patient, from, to }: Filter,
  { Clinics, Defs }: Pick<Practice, "Clinics" | "Defs">,
  patientName: string,
): string {
  const names =
    by === "Clinic"
      ? clinics.map((one) => (one ? Clinics.find(({ ClinicNum }) => ClinicNum === one)?.Abbr : "Unassigned"))
      : by === "Region"
        ? regions.map((one) => regionsOf(Defs).find(({ DefNum }) => DefNum === one)?.ItemName)
        : [];
  const dates =
    from && to
      ? from === to
        ? shortDate(from)
        : `${shortDate(from)} to ${shortDate(to)}`
      : from
        ? `from ${shortDate(from)}`
        : to && `to ${shortDate(to)}`;
  return [...names, patient && patientName, dates].filter(Boolean).join(", ");
}
