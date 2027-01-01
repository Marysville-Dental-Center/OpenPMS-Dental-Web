// SPDX-License-Identifier: AGPL-3.0-or-later
// The task lists as a tree: to choose whom or where a task goes (FormTaskListSelect.cs), and whose pop-ups are blocked (FormTaskListBlock.cs).
import type { Operations, Schemas } from "../../api/types";
import { isSame, type Practice, type TreeList } from "./answers";

const byName = (one: TreeList, other: TreeList): number =>
  one.Descript.localeCompare(other.Descript, "en-US", { sensitivity: "base" });

/** The lists above it, from the top. It ends also where lists are each other's parent. */
export function above(lists: readonly TreeList[], list: TreeList): readonly TreeList[] {
  const path: TreeList[] = [];
  let parent = lists.find(({ TaskListNum }) => TaskListNum === list.Parent);
  while (parent && parent !== list && !path.includes(parent)) {
    path.unshift(parent);
    const next: number | null = parent.Parent;
    parent = lists.find(({ TaskListNum }) => TaskListNum === next);
  }
  return path;
}

export interface Choice {
  number: number;
  name: string;
  path: string;
}

/** The lists that are the inbox of somebody who still works here. */
function inboxes(lists: readonly TreeList[], users: Practice["Userods"]): readonly TreeList[] {
  const numbers = new Set(users.filter(({ IsHidden }) => !IsHidden).map(({ TaskListInBox }) => TaskListInBox));
  return lists.filter(({ TaskListNum }) => numbers.has(TaskListNum));
}

export type About = Schemas["TaskObjectType"];

/**
 * What a task of this kind is usually sent to: about a patient the lists for patients, about an appointment those for appointments and the
 * inboxes, about nothing the inboxes. With `hasAll` every list that isn't a dated one.
 */
function offered(lists: readonly TreeList[], users: Practice["Userods"], about: About, hasAll: boolean) {
  const active = lists.filter(({ IsArchived }) => !IsArchived);
  if (hasAll) return active.filter(({ DateType }) => DateType === "None");
  if (about === "None") return inboxes(active, users);
  const fitting = active.filter(({ ObjectType }) => ObjectType === about);
  if (about === "Patient") return fitting;
  return [...fitting, ...inboxes(active, users).filter(({ ObjectType }) => ObjectType !== "Appointment")];
}

/** A repeating list leaves copies of the same name; only the repeating one itself is offered. */
const isCopyOfRepeating = (one: TreeList, lists: readonly TreeList[]): boolean =>
  lists.some(
    (other) =>
      other !== one &&
      other.IsRepeating &&
      other.DateType === one.DateType &&
      other.Descript === one.Descript &&
      other.TaskListStatus === one.TaskListStatus,
  );

export function choicesFor(
  lists: readonly TreeList[],
  users: Practice["Userods"],
  { about, hasAll, typed, inbox }: { about: About; hasAll: boolean; typed: string; inbox: number | null },
): readonly Choice[] {
  const all = offered(lists, users, about, hasAll);
  const sought = typed.trim().toLowerCase();
  const rows = all
    .filter((one) => !isCopyOfRepeating(one, all))
    .sort(byName)
    .map((one) => ({
      number: one.TaskListNum,
      name: one.Descript,
      path: above(lists, one)
        .map(({ Descript }) => Descript)
        .join(" > "),
    }));
  /** The smaller, the earlier: the name begins with it, has it, is in a list that has it. */
  const rank = ({ name, path }: Choice): number => {
    const [own, over] = [name.trim().toLowerCase(), path.toLowerCase()];
    return own.startsWith(sought) ? 0 : own.includes(sought) ? 1 : over.includes(sought) ? 2 : 3;
  };
  const found = rows.filter((one) => rank(one) < 3).sort((one, other) => rank(one) - rank(other));
  const mine = lists.find(({ TaskListNum, IsArchived }) => TaskListNum === inbox && !IsArchived);
  if (!mine) return found;
  const own = { number: mine.TaskListNum, name: `My Inbox: ${mine.Descript}`, path: "" };
  const isFitting = own.name.toLowerCase().includes(sought) || found.some(({ number }) => number === own.number);
  return isFitting ? [own, ...found.filter(({ number }) => number !== own.number)] : found;
}

export const notChosen = (about: About): string =>
  about === "None" ? "Please select a user first." : "Please select a task list first.";
export const onlyWithInbox = "If a user is not in the list, then their inbox has not been set up yet.";

export interface Branch {
  list: TreeList;
  children: readonly Branch[];
}

/** By name on each level. A list whose parent isn't there stands at the top, and so one sees it. */
export function branches(lists: readonly TreeList[], sort = byName): readonly Branch[] {
  const numbers = new Set(lists.map(({ TaskListNum }) => TaskListNum));
  const seen = new Set<TreeList>();
  const grow = (one: TreeList): Branch => {
    seen.add(one);
    const below = lists.filter((child) => isSame(child.Parent, one.TaskListNum) && !seen.has(child)).sort(sort);
    return { list: one, children: below.map(grow) };
  };
  const tops = lists.filter(({ Parent }) => !Parent || !numbers.has(Parent));
  return [...tops].sort(sort).map(grow);
}

/** The lists whose pop-ups can be blocked: those that one subscribes to, all below them, and what stands above them, to find them by. */
export function blockable(lists: readonly TreeList[]): readonly Branch[] {
  const active = lists.filter(({ IsArchived }) => !IsArchived);
  const shown = new Set<TreeList>();
  for (const one of active) if (one.IsSubscribed) for (const over of [...above(active, one), one]) shown.add(over);
  const followed = new Set(active.filter(({ IsSubscribed }) => IsSubscribed));
  for (const one of followed) for (const child of active) if (child.Parent === one.TaskListNum) followed.add(child);
  return branches([...new Set([...shown, ...followed])]);
}

const numbersIn = ({ list, children }: Branch): readonly number[] => [list.TaskListNum, ...children.flatMap(numbersIn)];

/** The ticks: each list without others in it by itself, and one with others when all of them are ticked. */
export function ticked(trees: readonly Branch[], blocked: ReadonlySet<number>): ReadonlySet<number> {
  const result = new Set<number>();
  const look = ({ list, children }: Branch): boolean => {
    const below = children.map(look);
    const isOn = below.length > 0 ? below.every(Boolean) : blocked.has(list.TaskListNum);
    if (isOn) result.add(list.TaskListNum);
    return isOn;
  };
  for (const one of trees) look(one);
  return result;
}

/** A list with others in it takes them along. */
export function tick(
  trees: readonly Branch[],
  blocked: ReadonlySet<number>,
  branch: Branch,
  isOn: boolean,
): ReadonlySet<number> {
  const next = new Set(blocked);
  for (const number of numbersIn(branch))
    if (isOn) next.add(number);
    else next.delete(number);
  return ticked(trees, next);
}

export const allIn = (trees: readonly Branch[]): readonly number[] => trees.flatMap(numbersIn);

/** A row for each list that was shown, also for those without a tick. */
export const blocksBody = (
  trees: readonly Branch[],
  blocked: ReadonlySet<number>,
): Operations["setUserOdPrefs"]["Body"] => ({
  Items: allIn(trees).map((Fkey) => ({
    FkeyType: "TaskListBlock",
    Fkey,
    ValueString: blocked.has(Fkey) ? "1" : "0",
  })),
});
