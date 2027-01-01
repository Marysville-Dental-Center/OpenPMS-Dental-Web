// SPDX-License-Identifier: AGPL-3.0-or-later
// One task list: its name, for what it is, and which filter it has (FormTaskListEdit.cs).

import { useState } from "react";
import { clinicsOf } from "../../app/clinics";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { type Screen, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { DateField } from "../../ui/DateField";
import { CheckField, ChoiceField, Fields, TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import type { DateType, FilterType, Practice, TaskList } from "./answers";
import { practiceFilter, regionsOf } from "./filter";
import type { About } from "./listsOf";
import { howOf, usePractice } from "./use";

/** A new list, and where it goes. */
export interface NewList {
  parent: number | null;
  isRepeating: boolean;
}

export function ListPanel({
  of,
  screens,
  onClose,
}: {
  of: { TaskListNum: number } | NewList;
  screens: readonly Screen[];
  onClose: () => void;
}) {
  const TaskListNum = "TaskListNum" in of ? of.TaskListNum : 0;
  const answer = useApi("getTaskList", { Path: { TaskListNum } }, { isOn: TaskListNum > 0 });
  const { lists, error, refetch } = usePractice();
  const list: TaskList | undefined =
    "TaskListNum" in of ? answer.data?.data : { Parent: of.parent, IsRepeating: of.isRepeating };
  const wrong = list ? error : answer.error;
  if (!list || !lists) {
    const trouble = wrong ? troubleOf(wrong) : null;
    return (
      <Panel title="Task List" onClose={onClose}>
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
      </Panel>
    );
  }
  return <Fill {...{ list, screens, onClose }} etag={answer.data?.etag ?? null} practice={lists} />;
}

const abouts: readonly { value: About; text: string }[] = [
  { value: "None", text: "None" },
  { value: "Patient", text: "Patient" },
  { value: "Appointment", text: "Appointment" },
];
const dateTypes: readonly { value: DateType; text: string }[] = [
  { value: "None", text: "None" },
  { value: "Day", text: "Day" },
  { value: "Week", text: "Week" },
  { value: "Month", text: "Month" },
];
const filterNames: Record<FilterType, string> = {
  Disabled: "Disabled",
  Default: "Default",
  None: "None",
  Clinic: "Clinic",
  Region: "Region",
};

function Fill({
  list,
  etag,
  practice,
  screens,
  onClose,
}: {
  list: TaskList;
  etag: string | null;
  practice: Practice;
  screens: readonly Screen[];
  onClose: () => void;
}) {
  const { TaskListNum = 0, Parent = null, IsRepeating = false } = list;
  // The version that was there when one began. Somebody else's change is not written over.
  const [start] = useState({ list, etag });
  const [name, setName] = useState(list.Descript ?? "");
  const [about, setAbout] = useState<About>(list.ObjectType ?? "None");
  const [date, setDate] = useState(list.DateTL ?? null);
  const [dateFault, setDateFault] = useState<string | null>(null);
  const [dateType, setDateType] = useState<DateType>(list.DateType ?? "None");
  const [isFromRepeating, setFromRepeating] = useState(Boolean(list.FromNum));
  const { usesRepeating } = howOf(practice);
  const hasClinics = clinicsOf(practice).isOn;
  const filters: readonly FilterType[] = [
    "Default",
    "None",
    ...(hasClinics ? (["Clinic"] as const) : []),
    ...(hasClinics && regionsOf(practice.Defs).length > 0 ? (["Region"] as const) : []),
  ];
  const before = list.GlobalTaskFilterType ?? "Default";
  const [filter, setFilter] = useState<FilterType>(filters.includes(before) ? before : "Default");
  const isFiltering = practiceFilter(practice.Prefs) !== "Disabled";
  const create = useSave("createTaskList");
  const update = useSave("updateTaskList");
  const tell = useTell();
  const [fault, setFault] = useState<string | null>(null);

  const body = {
    ...(name !== (start.list.Descript ?? "") && { Descript: name }),
    ...(about !== (start.list.ObjectType ?? "None") && { ObjectType: about }),
    ...(isFiltering && filter !== before && { GlobalTaskFilterType: filter }),
    ...(usesRepeating && date !== (start.list.DateTL ?? null) && { DateTL: date }),
    ...(usesRepeating && dateType !== (start.list.DateType ?? "None") && { DateType: dateType }),
    ...(start.list.FromNum && !isFromRepeating && { FromNum: null }),
  };
  const isChanged = Object.keys(body).length > 0;
  useUnsaved(isChanged);

  const save = async () => {
    if (dateFault) {
      setFault("Please fix data entry errors first.");
      return false;
    }
    if (!name.trim()) {
      setFault("Please enter a description.");
      return false;
    }
    const saved = TaskListNum
      ? await update.save({ Path: { TaskListNum }, Body: body }, { etag: start.etag, screens })
      : await create.save({ Body: { ...body, Descript: name, Parent, IsRepeating } }, { screens });
    if (saved.ok) {
      tell({ kind: "done", text: TaskListNum ? "The task list is saved." : `The task list ${name} is there now.` });
      onClose();
      return true;
    }
    const { title, text } = troubleOf(saved.error);
    setFault(`${title}. ${text}`);
    return false;
  };
  return (
    <Panel
      title={TaskListNum ? "Task List" : "New Task List"}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onSave={save}
      isSaving={create.isSaving || update.isSaving}
      isUnsaved={isChanged}
      onClose={onClose}
    >
      <Fields>
        <TextField label="Description" value={name} maxLength={255} required onChange={setName} />
        {!IsRepeating && <ChoiceField label="Object Type" value={about} choices={abouts} onChange={setAbout} />}
        {isFiltering && (
          <ChoiceField
            label="Filter"
            value={filter}
            choices={filters.map((value) => ({ value, text: filterNames[value] }))}
            hint={
              filters.includes(before)
                ? undefined
                : `Previous selection "${filterNames[before]}" is no longer available. Saving will overwrite previous setting.`
            }
            onChange={setFilter}
          />
        )}
        {usesRepeating && !IsRepeating && (
          <DateField
            label="Date"
            value={date}
            hint="Leave the date blank unless you want this list to show on a dated list."
            onChange={(next, wrong) => {
              setDate(next);
              setDateFault(wrong);
            }}
          />
        )}
        {usesRepeating && <ChoiceField label="Date Type" value={dateType} choices={dateTypes} onChange={setDateType} />}
      </Fields>
      {usesRepeating && Boolean(start.list.FromNum) && (
        <CheckField label="Is From Repeating" checked={isFromRepeating} onChange={setFromRepeating} />
      )}
    </Panel>
  );
}
