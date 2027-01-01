// SPDX-License-Identifier: AGPL-3.0-or-later
// Whose clock it is, and where one can clock in.
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { type ListRows, type Lists, useLists } from "../../../app/lists";

export type Employee = ListRows["Employees"];
type Practice = Lists<"Employees" | "Prefs" | "Clinics">;

/** As the time clock lists them: first name first (Employees.GetNameFL). */
export const employeeName = (one: Pick<Employee, "FName" | "MiddleI" | "LName">): string =>
  [one.FName, one.MiddleI, one.LName].filter(Boolean).join(" ");

const byName = (one: Employee, other: Employee) =>
  one.FName.localeCompare(other.FName) || one.LName.localeCompare(other.LName);

/** Those who aren't hidden, by first name. */
export const shownEmployees = (employees: readonly Employee[]): readonly Employee[] =>
  employees.filter((one) => !one.IsHidden).sort(byName);

/** The supervisors to offer: not hidden, and somebody who is shown reports to them (EmployeeReportsTo.GetSupervisors). */
export function supervisorsOf(shown: readonly Employee[], all: readonly Employee[]): readonly Employee[] {
  const numbers = new Set(shown.filter((one) => one.ReportsTo !== one.EmployeeNum).map((one) => one.ReportsTo));
  return shownEmployees(all).filter((one) => numbers.has(one.EmployeeNum));
}

/** Filter by Name: the beginning of the first name, as in the Windows app. */
export const fits = (one: Employee, typed: string, supervisor: number | null): boolean =>
  one.FName.toLowerCase().startsWith(typed.trim().toLowerCase()) &&
  (supervisor === null || one.ReportsTo === supervisor);

/** The schedule of these employees, and of the providers that their users are (ControlManage.butViewSched_Click). */
export function scheduleOf(EmployeeNums: readonly number[], users: Lists<"Userods">["Userods"]): string {
  if (EmployeeNums.length === 0) return "/appointments/schedules";
  const theirs = users.filter((one) => one.EmployeeNum && EmployeeNums.includes(one.EmployeeNum) && one.ProvNum);
  const ProvNums = [...new Set(theirs.map((one) => one.ProvNum))];
  return `/appointments/schedules?employees=${EmployeeNums.join(",")}&providers=${ProvNums.join(",")}`;
}

/** Where this person can clock in. Empty in a practice without clinics. */
export function placesOf(
  me: Schemas["AuthMe"]["Clinics"],
  clinics: Practice["Clinics"],
): readonly { value: number; text: string }[] {
  if (!me.Enabled) return [];
  const own = clinics
    .filter((one) => !one.IsHidden && (!me.IsRestricted || me.ClinicNums.includes(one.ClinicNum)))
    .map((one) => ({ value: one.ClinicNum, text: one.Abbr || one.Description }));
  // Who is limited to clinics can't be at the headquarters.
  return me.IsRestricted ? own : [{ value: 0, text: "Headquarters" }, ...own];
}

/** All that the clock needs, `undefined` until it is there. */
export function useClockPractice() {
  const { lists, error, refetch } = useLists("Employees", "Prefs", "Clinics", "Userods");
  const me = useApi("getAuthMe", {});
  const wrong = error ?? me.error;
  const answer = me.data?.data;
  return {
    practice: lists && answer ? { lists, me: answer } : undefined,
    error: lists && answer ? null : wrong,
    retry: () => {
      refetch();
      if (me.error) void me.refetch();
    },
  };
}
