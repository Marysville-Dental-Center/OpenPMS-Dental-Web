// SPDX-License-Identifier: AGPL-3.0-or-later
// Call Home Phone, Call Work Phone and Call Wireless Phone in the menu of an appointment, each where the patient has such a number.
import { useCallback } from "react";
import { toDial, useCall } from "../../../app/call";
import { nameOf } from "../../../app/patient";
import type { MenuEntry } from "../../../ui/Menu";
import type { Patient } from "../book/answers";

const phones = [
  ["HmPhone", "Call Home Phone"],
  ["WkPhone", "Call Work Phone"],
  ["WirelessPhone", "Call Wireless Phone"],
] as const;
type Called = Parameters<typeof nameOf>[0] & Partial<Pick<Patient, (typeof phones)[number][0]>>;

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
