// SPDX-License-Identifier: AGPL-3.0-or-later
// Tasks Preferences (FormTaskPreferences.cs), and beside them which list is whose inbox (FormTaskInboxSetup.cs).
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Card } from "../../../ui/Card";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import styles from "../Setup.module.css";
import { PreferencePage } from "./PreferencePage";
import { tasksPage } from "./pages";

export const Tasks = () => (
  <PreferencePage page={tasksPage} where="Setup > Manage > Tasks">
    <Inboxes />
  </PreferencePage>
);

function Inboxes() {
  const { lists, error } = useLists("Userods");
  const tree = useApi("getTaskListTree", {}, { old: { types: ["tasklist.*"] } });
  const { missing } = useRights();
  const { save, isSaving } = useSave("setUserodInboxes");
  const again = useListsAgain();
  const said = useSaid();
  const allowed = missing("Setup");
  const wrong = error ?? tree.error;
  const all = tree.data?.data.Items ?? [];
  // Lists of the first row only, without those of a day and those that come again and again.
  const offered = all.filter((one) => !one.Parent && !one.DateTL && !one.IsRepeating && !one.IsArchived);
  const choicesFor = (now: number | null) =>
    [...offered, ...all.filter((one) => one.TaskListNum === now && !offered.includes(one))].map((one) => ({
      value: one.TaskListNum,
      text: one.Descript || `List ${one.TaskListNum}`,
    }));
  const change = async (UserNum: number, TaskListInBoxOld: number | null, TaskListInBox: number | null) => {
    if (TaskListInBox === TaskListInBoxOld) return;
    said(await save({ Body: { Items: [{ UserNum, TaskListInBox, TaskListInBoxOld }] } }), "The inbox is saved.");
    again("Userods");
    void tree.refetch();
  };
  return (
    <Card title="Task Inbox Setup">
      <p className={styles.quiet}>One list for each user. Each is saved when you choose it.</p>
      {lists && tree.data ? (
        <EditList
          label="Inboxes"
          rows={lists.Userods.filter(({ IsHidden }) => !IsHidden).toSorted((one, other) =>
            one.UserName.localeCompare(other.UserName, "en-US"),
          )}
          rowKey={({ UserNum }) => UserNum}
          nameOf={({ UserName }) => UserName}
          columns={[
            { id: "user", head: "User", width: "40%", kind: "show", show: ({ UserName }) => UserName },
            {
              id: "inbox",
              head: "Inbox",
              kind: "show",
              show: ({ UserNum, UserName, TaskListInBox }) => {
                const now = TaskListInBox || null;
                return (
                  <PickField
                    label={`Inbox of ${UserName}`}
                    labelHidden
                    value={now}
                    canBeNone
                    none="none"
                    readOnly={Boolean(allowed.needs || allowed.why) || isSaving}
                    choices={choicesFor(now)}
                    onChange={(next) => void change(UserNum, now, next)}
                  />
                );
              },
            },
          ]}
        />
      ) : wrong ? (
        <p role="alert">{faultText(wrong)}</p>
      ) : (
        <Loading />
      )}
    </Card>
  );
}
