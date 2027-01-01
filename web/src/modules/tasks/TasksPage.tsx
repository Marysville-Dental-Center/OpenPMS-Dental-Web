// SPDX-License-Identifier: AGPL-3.0-or-later
// Tasks: one's lists at the left, what is in the open one in the middle, one task beside it (UserControlTasks.cs).
import { useEffect, useRef, useState } from "react";
import { useAddress } from "../../app/address";
import { useClinicHere } from "../../app/clinicHere";
import { useApi } from "../../app/data";
import { useSidePanel } from "../../app/panel";
import { nameOf, usePatient, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { upright, useMedia } from "../../app/useMedia";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useToday } from "../../ui/dates";
import { Mark } from "../../ui/Mark";
import { MenuButton, type MenuEntries, type MenuEntry } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Failed, Loading } from "../../ui/States";
import type { ListRow, Practice, TaskList, TaskRow, Tree, TreeList } from "./answers";
import { useDoes } from "./does";
import { prioritiesOf } from "./edit";
import { type Filter, filterText, isFiltered, usualFilter } from "./filter";
import { useHeld } from "./held";
import { ListPanel, type NewList } from "./ListPanel";
import { Lists } from "./Lists";
import { useListDoes } from "./listDoes";
import {
  addListBlocked,
  addTaskBlocked,
  listMenu,
  markReadFault,
  mayFinish,
  pasteBlocked,
  type Situation,
  taskMenu,
} from "./menu";
import { NewTask, type Start } from "./NewTask";
import { BlocksPanel, OptionsPanel, useChosen } from "./OptionsPanel";
import {
  addressOf,
  atTop,
  hasLists,
  inList,
  isDated,
  type OwnTab,
  type Place,
  placeIn,
  questionOf,
  type Showing,
  showingAtFirst,
  tabsOf,
} from "./question";
import type { Hit } from "./Rows";
import { SearchPage } from "./SearchPage";
import { Shown } from "./Shown";
import { TaskPanel } from "./TaskPanel";
import styles from "./Tasks.module.css";
import { howOf, useMe, usePractice } from "./use";

/** What is chosen for showing belongs to one place: another list begins as it is usual. */
interface Chosen {
  key: string;
  showing: Showing;
  filter: Filter | null;
}
const keyOf = ({ tab, list }: Place) => `${tab} ${list ?? ""}`;

/** "For me" opens one's inbox, or the first list that one follows. The lists themselves stand at the left. */
function opened(place: Place, tree: Tree, inbox: number | null): Place {
  if (place.tab !== "User" || place.list) return place;
  const mine = tree.filter(({ IsSubscribed, IsArchived }) => IsSubscribed && !IsArchived);
  const first = mine.find(({ TaskListNum }) => TaskListNum === inbox) ?? mine[0];
  return first ? inList(place, first.TaskListNum) : place;
}

export function TasksPage() {
  const { lists, error, refetch } = usePractice();
  const answer = useApi("getTaskListTree", {});
  const [{ show }] = useAddress();
  if (lists && answer.data) {
    if (show === "search") return <SearchPage practice={lists} />;
    return <Area practice={lists} tree={answer.data.data.Items} />;
  }
  const wrong = lists ? answer.error : error;
  const trouble = wrong ? troubleOf(wrong) : null;
  return (
    <div className={styles.page}>
      <PageHead title="Tasks" />
      {trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            refetch();
            void answer.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}

function Area({ practice, tree }: { practice: Practice; tree: Tree }) {
  const today = useToday();
  const me = useMe(practice);
  const { PatNum } = usePatient();
  const { rows } = usePatients(PatNum === null ? [] : [PatNum]);
  const patient = rows?.[0];
  const how = howOf(practice);
  const tabs = tabsOf(practice.Prefs);
  const [address, setAddress] = useAddress();
  const place = opened(placeIn(address, tabs, today), tree, me.inbox);
  const { panel, open, close } = useSidePanel();

  const first = showingAtFirst(practice.Prefs);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const now = chosen?.key === keyOf(place) ? chosen : null;
  const showing = now?.showing ?? first;
  const filter = now?.filter ?? null;
  const clinic = useClinicHere();
  const Query = questionOf(place, showing, filter, { PatNum, ClinicNum: clinic || null });
  const answer = useApi("getTaskView", { Query }, { keepsLast: true });
  const isNobody = place.tab === "User" && !place.list;
  const view = answer.data?.data;
  const screens: readonly Screen[] = [{ name: "getTaskView", inputs: { Query } }];

  useCopies(place, screens);
  const go = (next: Place) => setAddress(addressOf(next, today));
  const show = (tab: OwnTab) => go(atTop(tab, today));
  const openTask = (TaskNum: number) =>
    void open(<TaskPanel TaskNum={TaskNum} screens={screens} onClose={close} />, {
      name: `task ${TaskNum}`,
    }).then((isOpen) => isOpen && setTaskNum(TaskNum));
  const [taskNum, setTaskNum] = useState<number | null>(null);
  const addTask = (start: Partial<Start> = {}) =>
    void open(
      <NewTask
        start={{
          list: isNobody || place.tab === "New" || !hasLists(place.tab) ? undefined : place.list,
          isRepeating: place.tab === "Repeating",
          isReminder: place.tab === "Reminders",
          patient: place.tab === "Patient" ? PatNum : null,
          ...start,
        }}
        screens={screens}
        onClose={close}
      />,
    );
  const { missing, may } = useRights();
  const openList = (of: { TaskListNum: number } | NewList) =>
    void open(<ListPanel of={of} screens={[...screens, treeScreen]} onClose={close} />);
  const openBlocks = () => void open(<BlocksPanel onClose={close} />, { name: "blocks" });

  const held = useHeld({ practice, tree, place, screens, isFiltered: isFiltered(filter, place.list !== null) });
  const here: Situation = { tab: place.tab, list: place.list, me, missing, may, held: held.held };
  const does = useDoes(screens);
  const listDoes = useListDoes(screens);
  const prefs = useChosen();

  const own = tree.find(({ TaskListNum }) => TaskListNum === place.list)?.GlobalTaskFilterType;
  const applied = filter ?? usualFilter(own, null, practice);
  const filteredRow = usePatients(applied.patient ? [applied.patient] : []).rows?.[0];
  const filtered = filteredRow ? nameOf(filteredRow) : "one patient";
  const openOptions = () =>
    void open(
      <OptionsPanel
        practice={practice}
        showing={showing}
        filter={applied}
        isInList={place.list !== null}
        onApply={(next, by) => setChosen({ key: keyOf(place), showing: next, filter: by })}
        onBlocks={openBlocks}
        onClose={close}
      />,
      { name: "task options" },
    );

  const pasteEntry: MenuEntry = { text: "Paste", ...pasteBlocked(here), onSelect: () => void held.paste() };
  const menuOfList = (row: Pick<ListRow, "TaskList">, tab: OwnTab, etag?: string): MenuEntries => {
    const list = row.TaskList;
    const at = { ...here, tab };
    const actions = listMenu(row, at);
    const TaskListNum = list.TaskListNum ?? 0;
    const isArchived = list.TaskListStatus === "Archived";
    return [
      { text: "Edit Properties", icon: "edit", ...actions.edit, onSelect: () => openList({ TaskListNum }) },
      "line",
      { text: "Cut", ...actions.cut, onSelect: () => held.hold({ list, etag: etag ?? "" }) },
      pasteEntry,
      {
        text: "Delete",
        icon: "remove",
        isDanger: true,
        ...actions.delete,
        onSelect: () => void listDoes.remove(list, etag),
      },
      "line",
      { text: "Subscribe", ...actions.subscribe, onSelect: () => void listDoes.subscribe(TaskListNum) },
      {
        text: "Unsubscribe",
        ...actions.unsubscribe,
        onSelect: () => void listDoes.unsubscribe(TaskListNum, me.UserNum),
      },
      isArchived
        ? { text: "Unarchive", ...actions.unarchive, onSelect: () => void listDoes.unarchive(TaskListNum, etag) }
        : { text: "Archive", ...actions.archive, onSelect: () => void listDoes.archive(TaskListNum, etag) },
    ];
  };
  const priorities = prioritiesOf(practice.Defs);
  const inboxUserNum = view?.Path.findLast((one) => one.InboxUserNum)?.InboxUserNum ?? null;
  const menuOfTask = (row: TaskRow): MenuEntries => {
    const { Task } = row;
    const actions = taskMenu(row, priorities.length > 0, here);
    const inbox = me.inbox ?? 0;
    return [
      {
        text: "Done (affects all users)",
        icon: "check",
        ...actions.done,
        onSelect: () => void does.setDone(row, true),
      },
      { text: "Edit Properties", icon: "edit", onSelect: () => openTask(Task.TaskNum ?? 0) },
      ...priorities.map(({ DefNum, ItemName }) => ({
        text: `Priority: ${ItemName}`,
        isChecked: DefNum === Task.PriorityDefNum,
        ...actions.priority,
        onSelect: () => void does.setPriority(row, DefNum),
      })),
      "line",
      // newest: nothing is typed for it, the row is what one sees
      { text: "Cut", ...actions.cut, onSelect: () => held.hold({ task: Task, etag: row.TaskETag, isCut: true }) },
      { text: "Copy", ...actions.copy, onSelect: () => held.hold({ task: Task, etag: row.TaskETag, isCut: false }) },
      pasteEntry,
      {
        text: "Delete",
        icon: "remove",
        isDanger: true,
        ...actions.delete,
        onSelect: () => void does.remove(row, { hasDocuments: row.Attachments.some(({ DocNum }) => DocNum) }),
      },
      "line",
      {
        text: "Send to Me",
        ...actions.toMe,
        onSelect: () => void does.toMe(row, inbox).then((isDone) => isDone && openTask(Task.TaskNum ?? 0)),
      },
      { text: "Send to Me and Go To", ...actions.toMeAndGo, onSelect: () => void does.toMeAndGo(row, inbox) },
      { text: "Go To", ...actions.go, onSelect: () => void does.go(row) },
      {
        text: "Mark as Read",
        why:
          markReadFault(row, {
            tab: place.tab,
            inboxUserNum,
            me,
            isByUser: how.isByUser,
            now: view?.ServerDateTime ?? "",
          }) ?? undefined,
        onSelect: () => void does.markRead(Task),
      },
    ];
  };
  const onOpen = (hit: Hit) =>
    "list" in hit ? go(inList(place, hit.list.TaskList.TaskListNum ?? 0)) : openTask(hit.task.Task.TaskNum ?? 0);

  const segments = [
    { value: "User" as OwnTab, text: "For me" },
    { value: "New" as OwnTab, text: "New" },
    ...(tabs.includes("Open") ? [{ value: "Open" as OwnTab, text: withCount("Open", view?.Counts.Open) }] : []),
    ...(patient ? [{ value: "Patient" as OwnTab, text: withCount(nameOf(patient), view?.Counts.Patient) }] : []),
    ...(tabs.includes("Reminders") ? [{ value: "Reminders" as OwnTab, text: "Reminders" }] : []),
  ];
  const isBeside = panel !== null;
  const isUpright = useMedia(upright);
  const isSingle = isBeside || isUpright;
  const lists = (
    <Lists
      {...{ tree, place, today }}
      inbox={me.inbox}
      usesRepeating={how.usesRepeating}
      menu={(list: TreeList, tab) => menuOfList({ TaskList: list as TaskList }, tab)}
    />
  );
  return (
    <div className={styles.page}>
      <PageHead
        title="Tasks"
        actions={
          <>
            <Button icon="search" onPress={() => setAddress({ show: "search", list: undefined, top: undefined })}>
              Search
            </Button>
            <Button kind="primary" icon="add" {...addTaskBlocked(place.tab)} onPress={() => addTask()}>
              Add Task
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              iconAfter={undefined}
              entries={[
                {
                  text: "Add Task List",
                  icon: "add",
                  ...addListBlocked({ tab: place.tab, list: isNobody ? null : place.list, missing }),
                  onSelect: () => openList({ parent: place.list, isRepeating: place.tab === "Repeating" }),
                },
                ...(tabs.includes("Reminders")
                  ? [{ text: "Add Reminder", icon: "clock" as const, onSelect: () => addTask({ isReminder: true }) }]
                  : []),
                pasteEntry,
                "line",
                { text: "Options and filter", icon: "settings", onSelect: openOptions },
                { text: "Manage Blocks", icon: "popup", onSelect: openBlocks },
              ]}
            >
              More for tasks
            </MenuButton>
          </>
        }
      >
        <Segments label="Which tasks" value={place.tab} segments={segments} onChange={show} />
        {isDated(place.tab) && !place.list && (
          <DateField
            label="Date"
            labelHidden
            value={place.day}
            onChange={() => {}}
            onDone={(day) => day && go({ ...place, day })}
          />
        )}
      </PageHead>
      <div className={`${styles.parts} ${isSingle ? styles.single : ""}`}>
        {isSingle ? (
          <details className={styles.above}>
            <summary>Task lists</summary>
            {lists}
          </details>
        ) : (
          lists
        )}
        <div className={styles.main}>
          {isNobody ? (
            <Empty title="You follow no task list yet">
              <p>Right-click a list at the left, or press its menu key, and choose Subscribe.</p>
            </Empty>
          ) : (
            <Shown
              view={view}
              error={answer.error}
              isOld={answer.isPlaceholderData}
              place={place}
              query={Query}
              practice={practice}
              onRetry={() => void answer.refetch()}
              onGo={go}
              filter={
                isFiltered(applied, place.list !== null) && (
                  <Mark kind="attention">{`Filter: ${filterText(applied, practice, applied.patient ? filtered : "")}`}</Mark>
                )
              }
              today={today}
              isCollapsed={prefs.isCollapsed}
              openTask={isBeside ? taskNum : null}
              onOpen={onOpen}
              isFinishAllowed={(row) => mayFinish(row.Task, me, may("EditReadOnlyTasks"))}
              onDone={(row, isDone) => void does.setDone(row, isDone)}
              menu={(hit) =>
                "list" in hit ? menuOfList(hit.list, place.tab, hit.list.TaskListETag) : menuOfTask(hit.task)
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}

const treeScreen: Screen = { name: "getTaskListTree", inputs: {} };
const withCount = (name: string, count: number | null | undefined) => (count ? `${name} ${count}` : name);

/** The older lists of a day, a week or a month: repeating tasks are copied into them once, when one comes to the period. */
function useCopies({ tab, list, day }: Place, screens: readonly Screen[]): void {
  const { save } = useSave("refreshDatedTasks");
  const last = useRef({ save, screens });
  last.current = { save, screens };
  useEffect(() => {
    if (!isDated(tab) || list || !day) return;
    void last.current.save({ Body: { Date: day, DateType: tab } }, { screens: last.current.screens });
  }, [tab, list, day]);
}
