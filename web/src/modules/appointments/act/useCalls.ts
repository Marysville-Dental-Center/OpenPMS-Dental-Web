// SPDX-License-Identifier: AGPL-3.0-or-later
// Call Home Phone, Call Work Phone and Call Wireless Phone in the menu of an appointment and of the rows of the lists, each where the patient has such a
// number.
import { useCallback } from "react";
import { ask as read } from "../../../api/client";
import { toDial, useCall } from "../../../app/call";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { nameOf } from "../../../app/patient";
import { useChoose } from "../../../ui/Dialog";
import type { MenuEntry } from "../../../ui/Menu";
import type { Patient } from "../book/answers";

const phones = [
  ["HmPhone", "Call Home Phone"],
  ["WkPhone", "Call Work Phone"],
  ["WirelessPhone", "Call Wireless Phone"],
] as const;
export type Called = Parameters<typeof nameOf>[0] & Partial<Pick<Patient, (typeof phones)[number][0]>>;

export function useCalls(): (patient: Called | undefined) => readonly MenuEntry[] {
  const call = useCall();
  return useCallback(
    (patient) =>
      phones.flatMap(([field, text]) => {
        const dial = toDial(patient?.[field]);
        return dial && patient
          ? [{ text, note: dial.number, onSelect: () => call(patient[field], nameOf(patient)) }]
          : [];
      }),
    [call],
  );
}

/** Where a list has no numbers in its rows: they are looked up when somebody wants to call, and of several one is chosen. */
export function useCallPatient(): (PatNum: number) => Promise<void> {
  const call = useCall();
  const choose = useChoose();
  const tell = useTell();
  return async (PatNum) => {
    try {
      const Body = { PatNums: [PatNum], IncludeInactive: true, IncludeArchived: true, AllClinics: true };
      const { data } = await read("searchPatients", { Body });
      const [patient] = data.Items;
      const all = phones.flatMap(([field, text]) => {
        const dial = toDial(patient?.[field]);
        return dial ? [{ value: field, label: `${text}: ${dial.number}` }] : [];
      });
      if (!patient || all.length === 0) {
        tell({ kind: "info", text: "There is no number to call." });
        return;
      }
      const title = `Call ${nameOf(patient)}`;
      const field = all.length === 1 ? all[0]?.value : await choose({ title, text: "Which number?", choices: all });
      const chosen = phones.find(([name]) => name === field)?.[0];
      if (chosen) call(patient[chosen], nameOf(patient));
    } catch (error) {
      tell({ kind: "danger", text: wordsFor(error) });
    }
  };
}
