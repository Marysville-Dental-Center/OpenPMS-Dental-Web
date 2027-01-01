// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is at work here, and how the practice has its tasks.
import { isPrefOn, prefOf, useLists } from "../../app/lists";
import { useSession } from "../../app/session";
import { listNames, type Practice, userName } from "./answers";
import type { How } from "./edit";
import type { Me } from "./menu";

export const usePractice = () => useLists(...listNames);

export const howOf = ({ Prefs }: Pick<Practice, "Prefs">): How => ({
  isByUser: isPrefOn(Prefs, "TasksNewTrackedByUser"),
  usesRepeating: isPrefOn(Prefs, "TasksUseRepeating"),
});

export const allowsMultiple = ({ Prefs }: Pick<Practice, "Prefs">): boolean =>
  isPrefOn(Prefs, "TasksForApptAllowMultiple");

/** Where documents of tasks are kept; 0 when the practice has chosen none, and then nothing can be attached. */
export const attachmentCategory = ({ Prefs }: Pick<Practice, "Prefs">): number =>
  Number(prefOf(Prefs, "TaskAttachmentCategory")) || 0;

export function useMe({ Userods }: Pick<Practice, "Userods">): Me & { name: string } {
  const { UserNum } = useSession().session.User;
  const inbox = Userods.find((one) => one.UserNum === UserNum)?.TaskListInBox || null;
  return { UserNum, inbox, name: userName(Userods, UserNum) };
}

/** The inbox of somebody, or null without one. */
export const inboxOf = ({ Userods }: Pick<Practice, "Userods">, user: number): number | null =>
  Userods.find(({ UserNum }) => UserNum === user)?.TaskListInBox || null;
