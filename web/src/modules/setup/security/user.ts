// SPDX-License-Identifier: AGPL-3.0-or-later
// A user while they are edited (FormUserEdit.cs): what stands in the panel, what is refused, and what of it is sent.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";

export type Whole = Schemas["UserodWhole"];
export type SaveRequest = Schemas["UserodSaveRequest"];
type User = ListRows["Userods"];

/** In the lists of clinics for alerts. */
export const allClinics = -1;
export const noClinic = 0;

export interface Draft {
  name: string;
  /** The name of the Windows account alone. */
  account: string;
  employee: number | null;
  provider: number | null;
  /** A new number. The one that is stored is never told. */
  badge: string;
  logOff: string;
  groups: readonly number[];
  isHidden: boolean;
  /** `null` is every clinic. */
  clinic: number | null;
  /** The only clinics that the user may use. None: all of them. */
  clinics: readonly number[];
  /** By the number of the clinic, "0" for those without one of their own. */
  erx: Readonly<Record<string, string>>;
  alerts: readonly number[];
  alertClinics: readonly number[];
}

export const accountOf = (domainUser: string | undefined): string =>
  (domainUser ?? "").slice((domainUser ?? "").lastIndexOf("\\") + 1).trim();
/** The domain is stored before the name, by its identifier. */
export const domainUserOf = (account: string, domain: string): string =>
  account.trim() ? (domain ? `${domain}\\${account.trim()}` : account.trim()) : "";
export const domainOf = (domainUser: string | undefined): string =>
  domainUser?.includes("\\") ? domainUser.slice(0, domainUser.lastIndexOf("\\")) : "";

const erxOf = (ids: Whole["ErxUserIds"]): Record<string, string> =>
  Object.fromEntries(ids.map(({ ClinicNum, ValueString }) => [String(ClinicNum ?? 0), ValueString]));

export function draftOf(whole: Whole | undefined, defaultGroup: number): Draft {
  const user = whole?.Userod;
  return {
    name: user?.UserName ?? "",
    account: accountOf(user?.DomainUser),
    employee: user?.EmployeeNum || null,
    provider: user?.ProvNum || null,
    badge: "",
    logOff: whole?.LogOffAfterMinutes === null || whole === undefined ? "" : String(whole.LogOffAfterMinutes),
    groups: whole ? [...whole.UserGroupNums] : defaultGroup ? [defaultGroup] : [],
    isHidden: user?.IsHidden ?? false,
    clinic: user?.ClinicNum || null,
    clinics: whole?.ClinicIsRestricted ? [...whole.ClinicNums] : [],
    erx: erxOf(whole?.ErxUserIds ?? []),
    alerts: [...(whole?.AlertCategoryNums ?? [])],
    alertClinics: [...(whole?.AlertClinicNums ?? [])],
  };
}

export interface Rules {
  isNew: boolean;
  hasClinics: boolean;
  /** Who adds the user may only add, and only to the practice's own first group. */
  isAdmin: boolean;
  defaultGroup: number;
  /** Who adds the user is restricted to clinics themself. */
  isRestricted?: boolean;
}

export function faultOf(
  draft: Draft,
  { isNew, hasClinics, isAdmin, defaultGroup, isRestricted }: Rules,
): string | null {
  if (!draft.name) return "Please enter a username.";
  if (isNew && draft.name !== draft.name.trimEnd()) return "User Name cannot end with white space.";
  if (draft.groups.length === 0)
    return "Users must have at least one user group associated. Please select a user group to continue.";
  if (!isAdmin && (draft.groups.length !== 1 || draft.groups[0] !== defaultGroup))
    return "This user must be assigned to the default user group.";
  if (!isAdmin && draft.provider) return "Only a user with Security Admin can choose a provider for a new user.";
  if (draft.logOff.trim() && !/^\d{1,6}$/.test(draft.logOff.trim()))
    return "Invalid 'Automatic logoff time in minutes'. Must be blank, 0, or a positive integer.";
  if (hasClinics && draft.clinics.length > 0 && !draft.clinic)
    return "This user does not have a User Default Clinic set. Please choose one to continue.";
  if (hasClinics && draft.clinics.length > 0 && !draft.clinics.includes(draft.clinic ?? 0))
    return "User cannot have a default clinic that they are not restricted to.";
  if (hasClinics && isNew && !isAdmin && isRestricted && draft.clinics.length === 0)
    return "You are restricted to clinics. Choose a default clinic and the restricted clinics among your own: only a user with Security Admin can give a new user other clinics, or All.";
  return null;
}

/** With no clinic chosen any more the user sees every clinic. */
export const opensClinics = (draft: Draft, whole: Whole | undefined): boolean =>
  Boolean(whole?.ClinicIsRestricted && whole.ClinicNums.length > 0) && draft.clinics.length === 0;

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
const sorted = (numbers: readonly number[]) => [...numbers].sort((one, other) => one - other);

/** Of a user who is there only what was changed. `domain`: the identifier before the account's name. */
export function requestOf(
  draft: Draft,
  first: Draft,
  whole: Whole | undefined,
  { hasClinics, domain }: { hasClinics: boolean; domain: string },
): SaveRequest {
  const isNew = whole === undefined;
  const has = (...names: (keyof Draft)[]) => isNew || names.some((name) => !isSame(draft[name], first[name]));
  const clinicsOfAlerts = draft.alertClinics.includes(allClinics) ? [allClinics] : sorted(draft.alertClinics);
  const erx = Object.entries(draft.erx)
    .filter(([clinic, text]) => text.trim() || first.erx[clinic])
    .map(([clinic, text]) => ({ ClinicNum: Number(clinic) || null, ValueString: text.trim() }));
  return {
    ...(!isNew && { UserNum: whole.Userod.UserNum ?? null }),
    ...(has("name") && { UserName: draft.name }),
    ...(has("account") && { DomainUser: domainUserOf(draft.account, domain) }),
    ...(has("employee") && { EmployeeNum: draft.employee }),
    ...(has("provider") && { ProvNum: draft.provider }),
    ...(has("isHidden") && { IsHidden: draft.isHidden }),
    ...(has("groups") && { UserGroupNums: sorted(draft.groups) }),
    ...(has("logOff") && { LogOffAfterMinutes: draft.logOff.trim() ? Number(draft.logOff) : null }),
    ...(draft.badge.trim() && { BadgeId: draft.badge.trim() }),
    ...(hasClinics && has("clinic") && { ClinicNum: draft.clinic }),
    ...(hasClinics &&
      has("clinics") && { ClinicIsRestricted: draft.clinics.length > 0, ClinicNums: sorted(draft.clinics) }),
    ...(has("erx") && erx.length > 0 && { ErxUserIds: erx }),
    ...(has("alerts", "alertClinics") && {
      AlertCategoryNums: sorted(draft.alerts),
      ...(hasClinics && { AlertClinicNums: clinicsOfAlerts }),
    }),
  };
}

/** A card that is swiped types its eight digits into the box; they take the place of what was there. */
export function swiped(before: string, after: string): string {
  const typed = after.startsWith(before) ? after.slice(before.length) : after;
  return /^\d{8}$/.test(typed) ? typed : after;
}

export type Filter = "all" | "providers" | "employees" | "students" | "instructors" | "other";

export interface People {
  Employees: readonly ListRows["Employees"][];
  Providers: readonly ListRows["Providers"][];
}
export const employeeName = ({ Employees }: Pick<People, "Employees">, number: number | null): string => {
  const one = Employees.find(({ EmployeeNum }) => EmployeeNum === number);
  return one ? `${one.FName} ${one.LName}`.trim() : "";
};
export const providerName = ({ Providers }: Pick<People, "Providers">, number: number | null): string => {
  const one = Providers.find(({ ProvNum }) => ProvNum === number);
  return one
    ? `${one.Abbr} - ${[one.LName, one.FName].filter(Boolean).join(", ")}${one.IsHidden ? " (hidden)" : ""}`
    : "";
};

export interface Sieve {
  typed: string;
  filter: Filter;
  group: number;
  clinic: number;
  withHidden: boolean;
}

/** What is typed is the name of what one looks for: of the user, the employee or the provider. */
export function usersShown(
  users: readonly User[],
  members: readonly ListRows["UserGroupAttaches"][],
  people: People,
  { typed, filter, group, clinic, withHidden }: Sieve,
): readonly User[] {
  const providers = new Map(people.Providers.map((one) => [one.ProvNum, one]));
  const sought = typed.trim().toLowerCase();
  const nameOf = (user: User) =>
    filter === "employees"
      ? employeeName(people, user.EmployeeNum)
      : filter === "all" || filter === "other"
        ? user.UserName
        : providerName(people, user.ProvNum);
  const isOf: Record<Filter, (user: User) => boolean> = {
    all: () => true,
    employees: (user) => Boolean(user.EmployeeNum),
    providers: (user) => Boolean(user.ProvNum),
    students: (user) => providers.get(user.ProvNum ?? 0)?.IsInstructor === false && hasClass(user),
    instructors: (user) => providers.get(user.ProvNum ?? 0)?.IsInstructor === true,
    other: (user) => !user.EmployeeNum && !user.ProvNum,
  };
  const hasClass = (user: User) => Boolean(providers.get(user.ProvNum ?? 0));
  return users
    .filter(
      (user) =>
        // Those of the Central Manager stand in its own tool.
        !user.IsFromCentralManager &&
        (withHidden || !user.IsHidden) &&
        isOf[filter](user) &&
        (clinic === 0 || user.ClinicNum === clinic) &&
        (group === 0 || members.some((one) => one.UserNum === user.UserNum && one.UserGroupNum === group)) &&
        nameOf(user).toLowerCase().includes(sought),
    )
    .sort((one, other) => one.UserName.localeCompare(other.UserName, "en-US"));
}

/** "fdesk(Copy)", and with a number behind it where that one is there already. */
export function copyName(name: string, users: readonly Pick<User, "UserName">[]): string {
  const taken = new Set(users.map(({ UserName }) => UserName.toLowerCase()));
  const first = `${name}(Copy)`;
  for (let count = 1; ; count += 1) {
    const next = count === 1 ? first : `${first}(${count})`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

type Linked = Pick<Schemas["Userod"], "UserNum" | "UserName" | "DomainUser" | "IsHidden" | "DateTLastLogin">;

/** What needs a look at the link of a user with a Windows account, as far as the server knows it. */
export function toLookAt(user: Linked, users: readonly Linked[], domain: string): readonly string[] {
  const own = accountOf(user.DomainUser);
  if (!own) return ["No Windows account is linked"];
  const others = users.filter(
    (one) => one.UserNum !== user.UserNum && one.DomainUser?.toLowerCase() === user.DomainUser?.toLowerCase(),
  );
  const ofOther = domain !== "" && domainOf(user.DomainUser).toLowerCase() !== domain.toLowerCase();
  return [
    ...(user.IsHidden ? ["This user is hidden, but still linked"] : []),
    ...(ofOther ? ["Linked to an account of another domain"] : []),
    ...(others.length > 0 ? [`Also linked to ${others.map(({ UserName }) => UserName).join(", ")}`] : []),
    ...(user.DateTLastLogin ? [] : ["Linked, but never signed in"]),
  ];
}

/** Who can let people in: administrators with an account of the practice's domain. Whether the domain has switched one off, it alone knows. */
export function adminsWhoGetIn<User extends Linked>(
  users: readonly User[],
  isAdmin: (user: User) => boolean,
  domain: string,
): readonly User[] {
  const isOfOther = ({ DomainUser }: User) =>
    domain !== "" && domainOf(DomainUser).toLowerCase() !== domain.toLowerCase();
  return users.filter((one) => !one.IsHidden && accountOf(one.DomainUser) && !isOfOther(one) && isAdmin(one));
}
export const lastAdminWords =
  "This is the only administrator who can sign in with a Windows account. After this change nobody can let people in any more, and only the practice's server can help. First link another administrator to a Windows account, in Security, Windows Accounts.";
export const lastGroupWords =
  "Only administrators of this user group can sign in with a Windows account. Without this permission of the group nobody can let people in any more, and only the practice's server can help. First link an administrator of another group to a Windows account, in Security, Windows Accounts.";
