// SPDX-License-Identifier: AGPL-3.0-or-later
// The lists of the EHR that don't come with the practice's lists: each is read by itself, and again after a save.
import { useQueryClient } from "@tanstack/react-query";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { type Table, useTable } from "../table";

export const most = { Query: { Limit: 1_000 } };

/** `save` and `remove` as `useTable` has them; afterwards the list `read` is read again. */
export function useOwnTable<Key extends string, Row extends { [Name in Key]?: number }>(
  table: Table<Key>,
  read: string,
) {
  const memory = useQueryClient();
  const { save, remove, isSaving } = useTable<Key, Row>(table);
  const then = async (saving: Promise<string | null>) => {
    const fault = await saving;
    void memory.invalidateQueries({ queryKey: [read] });
    return fault;
  };
  return {
    isSaving,
    save: (row: Row | undefined, body: object) => then(save(row, body)),
    remove: (row: Row) => then(remove(row)),
  };
}

export const triggers: Table<"EhrTriggerNum"> = {
  lists: [],
  key: "EhrTriggerNum",
  get: "getEhrTrigger",
  create: "createEhrTrigger",
  update: "updateEhrTrigger",
  remove: "deleteEhrTrigger",
};
export const reminders: Table<"ReminderRuleNum"> = {
  lists: [],
  key: "ReminderRuleNum",
  get: "getReminderRule",
  create: "createReminderRule",
  update: "updateReminderRule",
  remove: "deleteReminderRule",
};
export const resources: Table<"EduResourceNum"> = {
  lists: [],
  key: "EduResourceNum",
  get: "getEduResource",
  create: "createEduResource",
  update: "updateEduResource",
  remove: "deleteEduResource",
};
export const providerKeys: Table<"EhrProvKeyNum"> = {
  lists: [],
  key: "EhrProvKeyNum",
  get: "getEhrProvKey",
  create: "createEhrProvKey",
  update: "updateEhrProvKey",
  remove: "deleteEhrProvKey",
};

export const useTriggers = () => useApi("listEhrTriggers", most, { old: { types: ["ehrtrigger.*"] } });
export const useReminders = () => useApi("listReminderRules", most, { old: { types: ["reminderrule.*"] } });
export const useResources = () => useApi("listEduResources", most, { old: { types: ["eduresource.*"] } });
export const useProviderKeys = () => useApi("listEhrProvKeys", most, { old: { types: ["ehrprovkey.*"] } });
export const useCdsUsers = () => useApi("listCDSPermissions", most, { old: { types: ["cdspermission.*"] } });
export const useIds = () => useApi("listOIDInternals", most, { old: { types: ["oidinternal.*"] } });
/** With the hidden ones, which a rule may name. */
export const useAllergies = () => useApi("listAllergyDefs", most, { old: { types: ["allergydef.*"] } });

export type CdsUser = Schemas["CDSPermission"];
