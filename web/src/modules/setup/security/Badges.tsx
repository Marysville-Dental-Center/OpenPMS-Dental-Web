// SPDX-License-Identifier: AGPL-3.0-or-later
// Security Badges (FrmBadgeEdit.xaml.cs): the number of a user's badge. The server tells nobody the number that is stored.
import { useState } from "react";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { faultText } from "../asking";
import { type EditColumn, EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import styles from "./Security.module.css";
import { employeeName, swiped } from "./users";

export function Badges() {
  const { lists } = useLists("Userods", "Employees", "GroupPermissions", "UserGroupAttaches");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save } = useSave("setUserodBadgeId");
  const ask = useAsk();
  const tell = useTell();
  const [typed, setTyped] = useState("");
  if (!lists) return <Loading />;
  type User = (typeof lists.Userods)[number];
  const allowed = missing("BadgeIdEdit");
  const mayNot = Boolean(allowed.needs || allowed.why);
  const admin = missing("SecurityAdmin");
  const admins = new Set(
    lists.GroupPermissions.filter(({ PermType }) => PermType === "SecurityAdmin").map(
      ({ UserGroupNum }) => UserGroupNum,
    ),
  );
  const isAdmin = ({ UserNum }: User) =>
    lists.UserGroupAttaches.some((one) => one.UserNum === UserNum && admins.has(one.UserGroupNum));
  const edit = (user: User) => {
    if (mayNot) return;
    if ((admin.needs || admin.why) && isAdmin(user)) {
      const text = "This user has Security Admin. Only a user with Security Admin can change their badge.";
      return tell({ kind: "danger", text });
    }
    void open(
      <RecordPanel
        key={user.UserNum}
        title="Edit Badge ID"
        about={user.UserName}
        first={{ badge: "" }}
        faultOf={() => null}
        onClose={close}
        onSave={async ({ badge }) => {
          const BadgeId = badge.trim().replace(/^0+$/, "") || null;
          const text = `The number of a badge is not shown here, and none was entered. Take the badge away from ${user.UserName}?`;
          if (!BadgeId && !(await ask({ title: "No badge?", text, yes: "Take it away", isCareful: true })))
            return undefined;
          const saved = await save({ Path: { UserNum: user.UserNum }, Body: { BadgeId } });
          if (!saved.ok) return faultText(saved.error);
          tell({ kind: "done", text: BadgeId ? "The badge is saved." : "The user has no badge any more." });
          return null;
        }}
        fields={(draft) => [
          {
            kind: "own",
            label: "badge",
            show: (_, set) => (
              <TextField
                label="Badge ID"
                value={draft.badge}
                hint="Swipe the card, or type its number. The number that is stored isn't shown; saved blank, it goes."
                onChange={(badge) => set({ badge: swiped(draft.badge, badge) })}
              />
            ),
          },
        ]}
      />,
    );
  };
  const columns: readonly EditColumn<User>[] = [
    { id: "name", head: "Username", kind: "show", show: (user) => user.UserName },
    { id: "employee", head: "Employee", kind: "show", show: (user) => employeeName(lists, user.EmployeeNum) },
  ];
  const rows = lists.Userods.filter(
    (user) =>
      !user.IsHidden &&
      `${user.UserName} ${employeeName(lists, user.EmployeeNum)}`.toLowerCase().includes(typed.trim().toLowerCase()),
  ).sort((one, other) => one.UserName.localeCompare(other.UserName, "en-US"));
  return (
    <Card title="Security Badges">
      <p className={styles.hint}>
        {mayNot
          ? "You may look at it only: it needs the permission Badge ID Edit."
          : "A click on a user gives them a badge, or takes it away."}
      </p>
      <TextField label="Find a user" type="search" letters={18} value={typed} onChange={setTyped} />
      <EditList
        label="Security Badges"
        rows={rows}
        columns={columns}
        rowKey={(user) => user.UserNum}
        nameOf={(user) => user.UserName}
        onOpen={edit}
      />
    </Card>
  );
}
