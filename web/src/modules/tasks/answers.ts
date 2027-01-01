// SPDX-License-Identifier: AGPL-3.0-or-later
// The shapes of the API that this module works with, by short names, and the lists of the practice that it needs.

import type { Operations, Schemas } from "../../api/types";
import type { Lists } from "../../app/lists";

export type Task = Schemas["Task"];
export type TaskList = Schemas["TaskList"];
export type Note = Schemas["TaskNote"];
export type View = Schemas["TaskView"];
export type ListRow = Schemas["TaskViewList"];
export type TaskRow = Schemas["TaskViewTask"];
export type Editing = Schemas["TaskEditData"];
export type Tree = Schemas["TaskListTree"]["Items"];
export type TreeList = Tree[number];
export type Mine = Schemas["MyTaskList"];
export type MyTask = Schemas["MyTask"];
export type Reference = Schemas["RecordReference"];
export type Version = Schemas["TaskHist"];
export type Tab = Schemas["TaskViewTab"];
export type DateType = Schemas["TaskDateType"];
export type FilterType = Schemas["EnumTaskFilterType"];
export type ViewQuery = Operations["getTaskView"]["Query"];

export const listNames = ["Prefs", "Defs", "Userods", "Clinics"] as const;
export type Practice = Lists<(typeof listNames)[number]>;

/** The API writes "nothing" as null or as 0, depending on the field. */
export const isSame = (one: number | null | undefined, other: number | null | undefined): boolean =>
  (one || null) === (other || null);

export const userName = (users: Practice["Userods"], number: number | null | undefined): string =>
  users.find(({ UserNum }) => UserNum === number)?.UserName ?? "";
