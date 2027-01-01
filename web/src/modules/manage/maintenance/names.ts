// SPDX-License-Identifier: AGPL-3.0-or-later
// The names of those who do the work, and of what they look after.
import type { Schemas } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { assigneeOf, type Item } from "./schedule";

type Equipment = Pick<Schemas["Equipment"], "EquipmentNum" | "Description" | "SerialNumber">;

export const equipmentText = ({ Description, SerialNumber }: Equipment): string =>
  SerialNumber ? `${Description} (${SerialNumber})` : (Description ?? "");

/** Empty where the item names none. */
export function equipmentOf({ EquipmentNum }: Item, all: readonly Equipment[]): string {
  if (!EquipmentNum) return "";
  const one = all.find((each) => each.EquipmentNum === EquipmentNum);
  return one ? equipmentText(one) : "(not in the Equipment list)";
}

export function useStaff() {
  const { lists } = useLists("Userods", "UserGroups");
  const users = lists?.Userods ?? [];
  const groups = lists?.UserGroups ?? [];
  const userName = (num: number | null | undefined): string =>
    users.find(({ UserNum }) => UserNum === num)?.UserName ?? "";
  const groupName = (num: number | null | undefined): string =>
    groups.find(({ UserGroupNum }) => UserGroupNum === num)?.Description ?? "?";
  return {
    users,
    groups,
    userName,
    /** "U12" and "G3" in words. */
    assigneeText: (assignee: string): string => {
      const num = Number(assignee.slice(1));
      if (assignee.startsWith("U")) return userName(num) || "?";
      return assignee.startsWith("G") ? `Group: ${groupName(num)}` : "";
    },
    assignedTo(item: Item): string {
      return this.assigneeText(assigneeOf(item));
    },
  };
}
