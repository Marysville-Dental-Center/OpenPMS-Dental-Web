// SPDX-License-Identifier: AGPL-3.0-or-later
// A group's name (FrmUserGroupEdit.xaml.cs).

import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { faultText, useListsAgain } from "../asking";
import { RecordPanel } from "../RecordPanel";
import { type Table, useTable } from "../table";
import type { GroupLists } from "./Groups";

const table: Table<"UserGroupNum"> = {
  lists: ["UserGroups", "GroupPermissions", "UserGroupAttaches"],
  key: "UserGroupNum",
  get: "getUserGroup",
  create: "createUserGroup",
  update: "updateUserGroup",
  remove: "deleteUserGroup",
};
type Group = GroupLists["UserGroups"][number];

export function GroupPanel({
  group,
  defaultGroup,
  onAdded,
  onClose,
}: {
  group: Group | undefined;
  defaultGroup: number;
  onAdded: (number: number) => void;
  onClose: () => void;
}) {
  const { save, remove, isSaving } = useTable<"UserGroupNum", Group>(table);
  const create = useSave("createUserGroup");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const erase = async () => {
    if (!group) return;
    if (group.UserGroupNum === defaultGroup)
      return tell({ kind: "danger", text: "Cannot delete user group that is set as the default user group." });
    const text = "Its permissions are deleted with it.";
    if (!(await ask({ title: `Delete ${group.Description}?`, text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(group);
    if (fault) tell({ kind: "danger", text: fault });
    else onClose();
  };
  return (
    <RecordPanel
      title={group ? "User Group Edit" : "Add Group"}
      first={{ Description: group?.Description ?? "" }}
      fields={() => [{ kind: "text", name: "Description", label: "Description", required: true }]}
      faultOf={({ Description }) => (Description ? null : "Please enter a description.")}
      isSaving={isSaving || create.isSaving}
      onSave={async ({ Description }) => {
        if (group) return Description === group.Description ? null : save(group, { Description });
        const made = await create.save({ Body: { Description } });
        if (!made.ok) return faultText(made.error);
        again("UserGroups");
        if (made.data.UserGroupNum) onAdded(made.data.UserGroupNum);
        return null;
      }}
      onClose={onClose}
      buttons={() =>
        group && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
    />
  );
}
