// SPDX-License-Identifier: AGPL-3.0-or-later
// Who can have hours, by the lists of the practice: providers and employees of a clinic, and what they are called.
import { useMemo } from "react";
import { currentSession } from "../../api/client";
import { clinicsOf } from "../../app/clinics";
import { isPrefOn, type Lists, useLists } from "../../app/lists";
import { worksIn } from "../../app/providers";
import { fromArgb } from "../../ui/colors";

const wanted = [
  "Prefs",
  "Providers",
  "Employees",
  "Operatories",
  "Clinics",
  "ProviderClinicLinks",
  "Userods",
  "UserClinics",
] as const;
type Practice = Lists<(typeof wanted)[number]>;

export interface Person {
  num: number;
  name: string;
  /** The provider's, #rrggbb. */
  color?: string | undefined;
}
export interface Names {
  provider: (ProvNum: number) => Person;
  employee: (EmployeeNum: number) => Person;
  operatory: (OperatoryNum: number) => string;
  /** Empty for the practice as a whole. */
  clinic: (ClinicNum: number | null) => string;
  /** Where somebody stands among the others of their kind. */
  place: (ProvNum: number | null, EmployeeNum: number | null) => number;
}
export interface People {
  lists: Practice;
  names: Names;
  hasClinics: boolean;
  /** Those to choose from: all that aren't hidden, or their own ones for a user who is kept to some. */
  clinics: readonly { value: number; text: string }[];
  /** The box for the clinic: `0` is all of them together. */
  toChoose: readonly { value: number; text: string }[];
  /** Who is kept to some clinics can't choose all of them, or the practice as a whole. */
  hasAllClinics: boolean;
  /** The one that was asked for, or the first of their own where it isn't theirs. */
  clinicFor: (ClinicNum: number | undefined) => number;
  /** Who isn't hidden and works in the clinic; `0`: without a clinic everybody. */
  providersIn: (ClinicNum: number) => readonly Person[];
  employeesIn: (ClinicNum: number) => readonly Person[];
}

/** An employee belongs to the clinics that one of their users is kept to. One without a user stands in no clinic (Employees.GetEmpsForClinic). */
export function employeeWorksIn(
  ClinicNum: number,
  EmployeeNum: number,
  lists: Lists<"Userods" | "UserClinics">,
): boolean {
  return lists.Userods.filter((one) => one.EmployeeNum === EmployeeNum && one.ClinicNum).some(({ UserNum }) => {
    const own = lists.UserClinics.filter((one) => one.UserNum === UserNum);
    return own.length === 0 || own.some((one) => one.ClinicNum === ClinicNum);
  });
}

/**
 * Whose calendar it is, when it is that of one person: a provider, an employee, or one who is both by first and last name. The day then begins
 * with what is theirs, by the provider's name first (FormSchedule.gridMain_CellDoubleClick).
 */
export function oneOf(
  { ProvNums, EmployeeNums }: { ProvNums: readonly number[]; EmployeeNums: readonly number[] },
  { lists, names }: Pick<People, "names"> & { lists: Lists<"Providers" | "Employees"> },
): string | undefined {
  const [ProvNum, ...providers] = ProvNums;
  const [EmployeeNum, ...employees] = EmployeeNums;
  if (providers.length + employees.length > 0) return undefined;
  if (!ProvNum) return EmployeeNum ? names.employee(EmployeeNum).name : undefined;
  if (EmployeeNum) {
    const provider = lists.Providers.find((one) => one.ProvNum === ProvNum);
    const employee = lists.Employees.find((one) => one.EmployeeNum === EmployeeNum);
    if (provider?.FName !== employee?.FName || provider?.LName !== employee?.LName) return undefined;
  }
  return names.provider(ProvNum).name;
}

/** `me`: who is signed in. */
export function peopleOf(lists: Practice, me?: number): People {
  const hasClinics = !isPrefOn(lists.Prefs, "EasyNoClinics");
  const providers = new Map(
    lists.Providers.map(({ ProvNum, Abbr, ProvColor }) => [
      ProvNum,
      { num: ProvNum, name: Abbr, color: fromArgb(ProvColor) } satisfies Person,
    ]),
  );
  const inOrder = [...lists.Employees].sort(
    (one, other) => one.FName.localeCompare(other.FName, "en") || one.LName.localeCompare(other.LName, "en"),
  );
  /** Two with the same first name are told apart by the last one. */
  const isTwice = new Set(
    inOrder.filter((one) => inOrder.some((each) => each !== one && each.FName === one.FName)).map((one) => one.FName),
  );
  const employees = new Map(
    inOrder.map(({ EmployeeNum, FName, LName }) => [
      EmployeeNum,
      { num: EmployeeNum, name: isTwice.has(FName) || !FName ? `${FName} ${LName}`.trim() : FName } satisfies Person,
    ]),
  );
  const places = new Map<string, number>([
    ...[...lists.Providers]
      .sort((a, b) => a.ItemOrder - b.ItemOrder)
      .map((one, at) => [`p${one.ProvNum}`, at] as const),
    ...inOrder.map((one, at) => [`e${one.EmployeeNum}`, at] as const),
  ]);
  const last = places.size;
  const names: Names = {
    provider: (num) => providers.get(num) ?? { num, name: `Provider ${num}` },
    employee: (num) => employees.get(num) ?? { num, name: `Employee ${num}` },
    operatory: (num) => lists.Operatories.find((one) => one.OperatoryNum === num)?.Abbrev ?? `#${num}`,
    clinic: (num) => (num ? (lists.Clinics.find((one) => one.ClinicNum === num)?.Abbr ?? `Clinic ${num}`) : ""),
    place: (ProvNum, EmployeeNum) => places.get(ProvNum ? `p${ProvNum}` : `e${EmployeeNum}`) ?? last,
  };
  const byPlace = (kind: "p" | "e") => (one: Person, other: Person) =>
    (places.get(`${kind}${one.num}`) ?? last) - (places.get(`${kind}${other.num}`) ?? last);
  const hasAllClinics = !lists.Userods.some((one) => one.UserNum === me && one.ClinicIsRestricted);
  const ClinicNums = lists.UserClinics.filter((one) => one.UserNum === me).map((one) => one.ClinicNum ?? 0);
  const clinics = clinicsOf(lists, { IsRestricted: !hasAllClinics, ClinicNums }).shown.map(({ ClinicNum, Abbr }) => ({
    value: ClinicNum,
    text: Abbr,
  }));
  return {
    lists,
    names,
    hasClinics,
    clinics,
    toChoose: [...(hasAllClinics ? [{ value: 0, text: "All" }] : []), ...clinics],
    hasAllClinics,
    clinicFor: (ClinicNum = 0) => {
      if (!hasClinics) return 0;
      if (hasAllClinics || clinics.some(({ value }) => value === ClinicNum)) return ClinicNum;
      return clinics[0]?.value ?? 0;
    },
    providersIn: (ClinicNum) =>
      lists.Providers.filter(
        (one) => !one.IsHidden && (!hasClinics || !ClinicNum || worksIn(ClinicNum, one.ProvNum, lists)),
      )
        .map((one) => names.provider(one.ProvNum))
        .sort(byPlace("p")),
    employeesIn: (ClinicNum) =>
      lists.Employees.filter(
        (one) => !one.IsHidden && (!hasClinics || !ClinicNum || employeeWorksIn(ClinicNum, one.EmployeeNum, lists)),
      )
        .map((one) => names.employee(one.EmployeeNum))
        .sort(byPlace("e")),
  };
}

export function usePeople(): { people: People | undefined; error: unknown; refetch: () => void } {
  const { lists, error, refetch } = useLists(...wanted);
  const me = currentSession()?.User.UserNum;
  const people = useMemo(() => (lists ? peopleOf(lists, me) : undefined), [lists, me]);
  return { people, error, refetch };
}
