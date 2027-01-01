// SPDX-License-Identifier: AGPL-3.0-or-later
// Before the last administrator who gets in is taken away (WindowsAccountList.cs): the accounts as the server has them at that moment.
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { type Lists, prefOf } from "../../../app/lists";
import { adminsWhoGetIn } from "./user";

type Known = Lists<"GroupPermissions" | "UserGroupAttaches" | "Prefs">;
type User = Required<Schemas["Userod"]>;

async function adminsNow({ GroupPermissions, UserGroupAttaches, Prefs }: Known) {
  const { data } = await read("listUserods", { Query: { Limit: 1000 } });
  const groups = new Set(
    GroupPermissions.filter(({ PermType }) => PermType === "SecurityAdmin").map(({ UserGroupNum }) => UserGroupNum),
  );
  const groupsOf = ({ UserNum }: User) =>
    UserGroupAttaches.filter((one) => one.UserNum === UserNum && groups.has(one.UserGroupNum)).map(
      ({ UserGroupNum }) => UserGroupNum,
    );
  const users = data.Items as User[];
  return {
    groupsOf,
    admins: adminsWhoGetIn(users, (one) => groupsOf(one).length > 0, prefOf(Prefs, "DomainObjectGuid")),
  };
}

export async function isLastAdmin(known: Known, UserNum: number): Promise<boolean> {
  const { admins } = await adminsNow(known);
  return admins.length === 1 && admins[0]?.UserNum === UserNum;
}

/** Nobody is left if this group loses Security Admin, while there is somebody now. */
export async function isGroupOfLastAdmins(known: Known, UserGroupNum: number): Promise<boolean> {
  const { admins, groupsOf } = await adminsNow(known);
  return admins.length > 0 && admins.every((one) => groupsOf(one).every((group) => group === UserGroupNum));
}
