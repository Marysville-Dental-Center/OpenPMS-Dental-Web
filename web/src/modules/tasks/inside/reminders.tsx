// SPDX-License-Identifier: AGPL-3.0-or-later
// For the page of the appointment book: one's own reminders up to today, as in the tab Reminders beside the schedule of the Windows app
// (ControlAppt.RefreshReminders).

import { useClinicHere } from "../../../app/clinicHere";
import { useNow, useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useOpenPanel } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { MenuButton } from "../../../ui/Menu";
import { Failed, Loading } from "../../../ui/States";
import type { Practice } from "../answers";
import { useDoes } from "../does";
import { markReadFault, mayFinish } from "../menu";
import { mineAsked, remindersUntil } from "../mine";
import { taskWords } from "../rowsOf";
import styles from "../Tasks.module.css";
import { howOf, useMe, usePractice } from "../use";

declare module "../../../app/Inside" {
  interface InsideInputs {
    reminders: Record<never, never>;
  }
}

export default function Reminders() {
  const { lists, error, refetch } = usePractice();
  if (lists) return <Mine practice={lists} />;
  return error ? <Failed title={troubleOf(error).title} onRetry={refetch} /> : <Loading />;
}

function Mine({ practice }: { practice: Practice }) {
  const { isByUser, usesRepeating } = howOf(practice);
  const me = useMe(practice);
  const { missing } = useRights();
  const { day, minutes } = useNow();
  const now = useTimeAt()(day, minutes);
  const openPanel = useOpenPanel();
  const clinic = useClinicHere();
  const asked = mineAsked(clinic);
  const does = useDoes([{ name: "getMyTasks", inputs: asked }]);
  const { data, error, refetch } = useApi("getMyTasks", asked, { isOn: clinic !== undefined });
  const mine = data?.data;
  if (!mine) return error ? <Failed title={troubleOf(error).title} onRetry={() => void refetch()} /> : <Loading />;
  const rows = remindersUntil(mine.Items, { usesRepeating, day });
  if (rows.length === 0) return <p className={styles.quiet}>None up to today.</p>;
  return (
    <ul className={styles.reminders}>
      {rows.map((one) => {
        const { Task, TaskETag, IsUnread, About = null } = one;
        const TaskNum = Task.TaskNum ?? 0;
        const words = taskWords(
          {
            ...one,
            About,
            TaskListDescript: null,
            TaskListPath: [],
            HasAttachments: false,
            Attachments: [],
            Notes: [],
            NoteCount: 0,
          },
          "Reminders",
          practice,
          mine.References ?? [],
          { today: day, isOpen: false },
        );
        const known = { Task, TaskETag, About };
        const inbox = practice.Userods.find((user) => user.TaskListInBox && user.TaskListInBox === Task.TaskListNum);
        const fault = markReadFault(one, {
          tab: "Reminders",
          inboxUserNum: inbox?.UserNum ?? null,
          me,
          isByUser,
          now,
        });
        return (
          <li key={TaskNum} style={words.color ? { borderLeftColor: words.color } : undefined}>
            <button type="button" onClick={() => void openPanel("task", { TaskNum })}>
              {words.isNew && <strong className={styles.isNew}>New</strong>}
              <span className={styles.some}>{words.text}</span>
              <small>{[words.dated || words.exact, words.about].filter(Boolean).join(" · ")}</small>
            </button>
            <MenuButton
              kind="subtle"
              icon="more"
              iconOnly
              label={`More for the reminder ${words.text.slice(0, 40)}`}
              entries={[
                {
                  text: "Done (affects all users)",
                  icon: "check",
                  ...(!mayFinish(Task, me, !missing("EditReadOnlyTasks").needs) && { why: "This task is read only." }),
                  onSelect: () => void does.setDone(known, true),
                },
                {
                  text: "Go To",
                  ...((!Task.ObjectType || Task.ObjectType === "None") && { why: "This task is about no patient." }),
                  onSelect: () => void does.go(known),
                },
                {
                  text: "Mark as Read",
                  ...(fault ? { why: fault } : !(isByUser ? IsUnread : words.isNew) && { why: "It is read." }),
                  onSelect: () => void does.markRead(Task),
                },
              ]}
            >
              More
            </MenuButton>
          </li>
        );
      })}
    </ul>
  );
}
