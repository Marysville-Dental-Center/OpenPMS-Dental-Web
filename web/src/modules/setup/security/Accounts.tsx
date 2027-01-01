// SPDX-License-Identifier: AGPL-3.0-or-later
// Security: which user belongs to which Windows account (FormWindowsAccounts.cs). What the domain itself knows of an account (switched off,
// the same name) only a computer in the domain can ask; that stays in the Windows app.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Loading, Locked } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { RecordPanel } from "../RecordPanel";
import styles from "./Security.module.css";
import { accountOf, domainUserOf, employeeName, toLookAt } from "./users";

type User = Required<Schemas["Userod"]>;

export function Accounts() {
  const { missing } = useRights();
  const admin = missing("SecurityAdmin");
  const isOn = !admin.needs && !admin.why;
  const inputs = { Query: { Limit: 1000 } };
  const users = useApi("listUserods", inputs, { isOn, old: { types: ["userod.*"] } });
  const { lists } = useLists("Employees", "Providers", "Prefs", "GroupPermissions", "UserGroupAttaches");
  const { open, close } = useSidePanel();
  const { save } = useSave("saveUserod");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const [isShort, setShort] = useState(false);
  if (!isOn) return <Locked {...admin} />;
  if (!users.data || !lists) return users.error ? <p role="alert">{faultText(users.error)}</p> : <Loading />;
  const domain = prefOf(lists.Prefs, "DomainObjectGuid");
  const rows = (users.data.data.Items as User[])
    .filter((user) => !user.IsHidden || accountOf(user.DomainUser))
    .sort((one, other) => one.UserName.localeCompare(other.UserName, "en-US"));
  const admins = new Set(
    lists.GroupPermissions.filter(({ PermType }) => PermType === "SecurityAdmin").map(
      ({ UserGroupNum }) => UserGroupNum,
    ),
  );
  const isAdmin = (user: User) =>
    lists.UserGroupAttaches.some((one) => one.UserNum === user.UserNum && admins.has(one.UserGroupNum));
  const nameOf = (user: User) => {
    const provider = lists.Providers.find(({ ProvNum }) => ProvNum === user.ProvNum);
    return employeeName(lists, user.EmployeeNum) || (provider ? `${provider.FName} ${provider.LName}`.trim() : "");
  };
  const look = (user: User) => toLookAt(user, rows, domain);
  const marked = rows.filter((user) => look(user).length > 0);

  /** Nothing when it went well. */
  const link = async (user: User, account: string): Promise<string | null> => {
    try {
      const { data, etag } = await read("getUserodWhole", { Path: { UserNum: user.UserNum } });
      if ((data.Userod.DomainUser ?? "") !== user.DomainUser)
        return "Someone else has changed this just now. Close it, look at it, and change it again.";
      const Body = { UserNum: user.UserNum, DomainUser: domainUserOf(account, domain) };
      const saved = await save({ Body }, { etag, screens: [{ name: "listUserods", inputs }] });
      if (!saved.ok) return faultText(saved.error);
      again("Userods");
      return null;
    } catch (error) {
      return faultText(error);
    }
  };
  const remove = async (user: User) => {
    const others = rows.filter((one) => one !== user && !one.IsHidden && isAdmin(one) && accountOf(one.DomainUser));
    const isLast = isAdmin(user) && others.length === 0;
    const text = `${user.UserName}: ${accountOf(user.DomainUser)}. Nobody can sign in as them with Windows then.${isLast ? " This is the last administrator with a Windows account: nobody could manage the users any more." : ""}`;
    const yes = "Remove Link";
    if (
      !(await ask({
        title: "Take the Windows account away from this user?",
        text,
        yes,
        isDanger: isLast,
        isCareful: true,
      }))
    )
      return;
    const fault = await link(user, "");
    if (fault) tell({ kind: "danger", text: fault });
  };
  const choose = (user: User) =>
    void open(
      <RecordPanel
        key={user.UserNum}
        title="Choose Account"
        about={user.UserName}
        first={{ account: accountOf(user.DomainUser) }}
        fields={() => [
          {
            kind: "text",
            name: "account",
            label: "Windows Account",
            hint: "The name with which they sign in to Windows, without the domain",
          },
        ]}
        faultOf={({ account }) =>
          /[\\/@"]/.test(account) ? "Only the name of the account, without the domain." : null
        }
        onSave={async ({ account }) => {
          if (!account.trim()) return "Remove Link, in the menu of the row, takes an account away.";
          const same = rows.filter(
            (one) => one !== user && accountOf(one.DomainUser).toLowerCase() === account.trim().toLowerCase(),
          );
          const names = same.map(({ UserName }) => UserName).join(", ");
          const text = `${account} is linked to another user too: ${names}. Whoever uses this account can choose between these users when the program starts. Link it all the same?`;
          if (same.length > 0 && !(await ask({ title: "Two users?", text, yes: "Link it", isCareful: true })))
            return undefined;
          return link(user, account);
        }}
        onClose={close}
      />,
    );
  const columns: readonly Column<User>[] = [
    {
      id: "user",
      head: "User",
      width: 120,
      isFixed: true,
      text: (user) => user.UserName,
      look: () => ({ isBold: true }),
    },
    { id: "name", head: "Name", width: 150, text: nameOf },
    { id: "admin", head: "Admin", width: 60, align: "center", text: (user) => (isAdmin(user) ? "X" : "") },
    { id: "account", head: "Windows Account", width: 150, text: (user) => accountOf(user.DomainUser) },
    {
      id: "last",
      head: "Last Signed In",
      width: 120,
      text: (user) => shortDate(user.DateTLastLogin?.slice(0, 10) ?? null),
      sortBy: (user) => user.DateTLastLogin ?? "",
    },
    { id: "look", head: "To Look At", width: 240, grow: 1, isWrapped: true, text: (user) => look(user).join(". ") },
  ];
  return (
    <Card title="Windows Accounts">
      <div className={styles.sieve}>
        <p role="status">{`${rows.length} users, ${marked.length} to look at`}</p>
        <CheckField label="Only what needs a look" checked={isShort} onChange={setShort} />
      </div>
      <p className={styles.hint}>
        Whether an account is switched off in Windows, and accounts with the same name, the Windows app shows: it can
        ask the domain.
      </p>
      <Grid
        label="Windows Accounts"
        rows={isShort ? marked : rows}
        columns={columns}
        rowKey={({ UserNum }) => UserNum}
        onOpen={choose}
        menu={([user]) =>
          user
            ? [
                { text: "Choose Account", onSelect: () => choose(user) },
                {
                  text: "Remove Link",
                  ...(!accountOf(user.DomainUser) && { why: "No account is linked." }),
                  onSelect: () => void remove(user),
                },
              ]
            : []
        }
        empty="Every user has an account, and nothing needs a look."
      />
    </Card>
  );
}
