// SPDX-License-Identifier: AGPL-3.0-or-later
// One contact as the page has it, and how anything of it is saved.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useApi } from "../../app/data";

/** What a save changes on this page. The specification doesn't say it for these operations. */
const ofContact = { types: ["comm.contact.*", "comm.inboxitem.*"] } as const;
const ofHistory = {
  types: ["comm.contact.*", "comm.call.*", "comm.note.*", "comm.text.*", "comm.voicemail.*"],
} as const;
export const historyPage = 50;

export const useContact = (ContactNum: number) =>
  useApi("getCommContact", { Path: { ContactNum } }, { old: ofContact });

export const useHistory = (ContactNum: number, page: number) =>
  useApi(
    "listCommContactTimeline",
    { Path: { ContactNum }, Query: { Offset: page * historyPage, Limit: historyPage } },
    { old: ofHistory, keepsLast: true },
  );

export const useTexts = (ContactNum: number, isOn: boolean) =>
  useApi("listCommTexts", { Query: { ContactNum, Limit: 100 } }, { isOn, old: { types: ["comm.text.*"] } });

const ofPage = new Set(["getCommContact", "listCommContactTimeline", "listCommTexts", "checkCommTextable"]);

/** Reads again what the page shows, after a save. */
export function useReread(): () => Promise<void> {
  const memory = useQueryClient();
  return useCallback(
    () => memory.invalidateQueries({ predicate: ({ queryKey }) => ofPage.has(String(queryKey[0])) }),
    [memory],
  );
}
