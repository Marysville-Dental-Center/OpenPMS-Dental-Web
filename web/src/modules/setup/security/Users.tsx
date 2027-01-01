// SPDX-License-Identifier: AGPL-3.0-or-later
// Security: all users with their groups (UserControlSecurityUserGroup.cs, tab Users).
import { useState } from "react";
import { type Lists, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Loading } from "../../../ui/States";
import { faultText } from "../asking";
import styles from "./Security.module.css";
import { UserPanel } from "./UserPanel";
import { copyName, employeeName, type Filter, providerName, type Sieve, usersShown } from "./user";

export const userLists = [
  "Userods",
  "UserGroups",
  "UserGroupAttaches",
  "GroupPermissions",
  "Employees",
  "Providers",
  "Clinics",
  "Prefs",
  "AlertCategories",
] as const;
export type UserLists = Lists<(typeof userLists)[number]>;
type User = UserLists["Userods"][number];

const filters: readonly { value: Filter; text: string; isOfSchool?: boolean }[] = [
  { value: "all", text: "All Users" },
  { value: "providers", text: "Providers" },
  { value: "employees", text: "Employees" },
  { value: "students", text: "Students", isOfSchool: true },
  { value: "instructors", text: "Instructors", isOfSchool: true },
  { value: "other", text: "Other" },
];
const typedWords: Record<Filter, string> = {
  all: "Username",
  other: "Username",
  employees: "Employee Name",
  providers: "Provider Name",
  students: "Provider Name",
  instructors: "Provider Name",
};
const start: Sieve = { typed: "", filter: "all", group: 0, clinic: 0, withHidden: false };

export function Users() {
  const { lists } = useLists(...userLists);
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const [sieve, setSieve] = useState(start);
  const [chosen, setChosen] = useState<number | null>(null);
  const copy = useSave("copyUserod");
  const tell = useTell();
  if (!lists) return <Loading />;
  const admin = missing("SecurityAdmin");
  const isAdmin = !admin.needs && !admin.why;
  // Whoever may only add users adds one, and nothing else.
  const defaultGroup = Number(prefOf(lists.Prefs, "DefaultUserGroup"));
  const isAdminGroup = lists.GroupPermissions.some(
    ({ PermType, UserGroupNum }) => PermType === "SecurityAdmin" && UserGroupNum === defaultGroup,
  );
  const noGroup = !defaultGroup
    ? "The default user group is not set. A user with Security Admin sets it in Global Security Settings."
    : isAdminGroup
      ? "The default user group for new users has Security Admin, so only a user with Security Admin can add a user now. Ask one to choose another default group in Global Security Settings."
      : undefined;
  const mayAdd = isAdmin ? {} : { ...(noGroup && { why: noGroup }), ...missing("AddNewUser") };
  const hasClinics = prefOf(lists.Prefs, "EasyNoClinics") === "0";
  const hasSchool = prefOf(lists.Prefs, "EasyHideDentalSchools") === "0";
  const set = (change: Partial<Sieve>) => setSieve({ ...sieve, ...change });
  const edit = (user?: User) =>
    (user === undefined || isAdmin) &&
    void open(<UserPanel key={user?.UserNum ?? 0} user={user} lists={lists} isAdmin={isAdmin} onClose={close} />);
  const copied = async (user: User) => {
    const UserName = copyName(user.UserName, lists.Userods);
    const saved = await copy.save({ Path: { UserNum: user.UserNum }, Body: { UserName } });
    tell(
      saved.ok
        ? { kind: "done", text: `${UserName} is there, with the groups and clinics of ${user.UserName}.` }
        : { kind: "danger", text: faultText(saved.error) },
    );
  };
  const groupsOf = (user: User) =>
    lists.UserGroups.filter((group) =>
      lists.UserGroupAttaches.some((one) => one.UserNum === user.UserNum && one.UserGroupNum === group.UserGroupNum),
    )
      .map(({ Description }) => Description)
      .join(", ");
  const columns: readonly Column<User>[] = [
    {
      id: "name",
      head: "Username",
      width: 130,
      isFixed: true,
      text: (user) => user.UserName,
      look: () => ({ isBold: true }),
    },
    { id: "employee", head: "Employee", width: 130, text: (user) => employeeName(lists, user.EmployeeNum) },
    { id: "provider", head: "Provider", width: 170, text: (user) => providerName(lists, user.ProvNum) },
    ...(hasClinics
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 110,
            text: (user: User) => lists.Clinics.find(({ ClinicNum }) => ClinicNum === user.ClinicNum)?.Abbr ?? "All",
          },
          {
            id: "restricted",
            head: "Clinic Restr",
            width: 90,
            align: "center" as const,
            text: (user: User) => (user.ClinicIsRestricted ? "X" : ""),
          },
        ]
      : []),
    { id: "groups", head: "User Groups", width: 200, grow: 1, text: groupsOf },
  ];
  const rows = usersShown(lists.Userods, lists.UserGroupAttaches, lists, sieve);
  const now = rows.find(({ UserNum }) => UserNum === chosen);
  return (
    <Card
      title="Users"
      actions={
        <>
          <Button
            {...admin}
            {...(isAdmin && !now && { why: "Please select a user." })}
            busy={copy.isSaving}
            onPress={() => now && void copied(now)}
          >
            Copy User
          </Button>
          <Button kind="primary" icon="add" {...mayAdd} onPress={() => edit()}>
            Add User
          </Button>
        </>
      }
    >
      <div className={styles.sieve}>
        <TextField
          label={typedWords[sieve.filter]}
          type="search"
          letters={16}
          value={sieve.typed}
          onChange={(typed) => set({ typed })}
        />
        <ChoiceField
          label="User Group"
          value={sieve.group}
          choices={[
            { value: 0, text: "All Groups" },
            ...lists.UserGroups.filter(({ IsFromCentralManager }) => !IsFromCentralManager).map((one) => ({
              value: one.UserGroupNum,
              text: one.Description,
            })),
          ]}
          onChange={(group) => set({ group })}
        />
        {hasClinics && (
          <ChoiceField
            label="Clinic"
            value={sieve.clinic}
            choices={[
              { value: 0, text: "All Clinics" },
              // every clinic: as in the window Security.
              ...lists.Clinics.filter(({ IsHidden }) => !IsHidden).map((one) => ({
                value: one.ClinicNum,
                text: one.Abbr,
              })),
            ]}
            onChange={(clinic) => set({ clinic })}
          />
        )}
        <ChoiceField
          label="Show"
          value={sieve.filter}
          choices={filters.filter(({ isOfSchool }) => hasSchool || !isOfSchool)}
          onChange={(filter) => set({ filter, typed: "" })}
        />
        <CheckField label="Show hidden" checked={sieve.withHidden} onChange={(withHidden) => set({ withHidden })} />
      </div>
      <Grid
        label="Users"
        rows={rows}
        columns={columns}
        rowKey={({ UserNum }) => UserNum}
        selected={new Set(chosen === null ? [] : [chosen])}
        onSelect={(next) => setChosen(Number([...next][0]) || null)}
        onOpen={edit}
        rowLook={(user) => (user.IsHidden ? { ink: "#5f6b85" } : undefined)}
        menu={([user]) =>
          user
            ? [
                { text: "Edit", icon: "edit", ...admin, onSelect: () => edit(user) },
                { text: "Copy User", ...admin, onSelect: () => void copied(user) },
              ]
            : []
        }
        empty="No user is like this."
      />
    </Card>
  );
}
