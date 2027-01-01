// SPDX-License-Identifier: AGPL-3.0-or-later
// After a save of an appointment: what is on the screen and shall be right, and the version by which it can be taken back.
import type { QueryClient } from "@tanstack/react-query";
import type { Answer } from "../../api/client";
import type { Schemas } from "../../api/types";
import type { Screen } from "../../app/saving";
import type { Period } from "./book/answers";

const isOfPins = ({ name, inputs }: Screen): boolean =>
  name === "getAppointmentPeriod" &&
  (inputs as { Query?: { PinnedAptNums?: unknown } }).Query?.PinnedAptNums !== undefined;

/** The day that is on the screen comes with the answer of a save. The appointment in the panel is read again. */
export const screensOf = (memory: QueryClient): Screen[] =>
  (["getAppointmentPeriod", "getAppointmentEdit"] as const).flatMap((operation) =>
    memory
      .getQueryCache()
      .findAll({ queryKey: [operation], type: "active" })
      .map(({ queryKey }) => ({ name: operation, inputs: queryKey[1] }) as Screen)
      // The first one comes with the answer: the book, and not the pinboard beside it.
      .sort((one, other) => Number(isOfPins(one)) - Number(isOfPins(other))),
  );

/**
 * The version of an appointment after one's own save. The answer itself has none, but the day that came with it has one for each appointment.
 * Null when that isn't there, or when somebody else has changed the appointment in between: then there is no way back.
 */
export function versionAfter(memory: QueryClient, saved: Schemas["Appointment"] | null): string | null {
  const days = memory.getQueriesData<Answer<Period>>({ queryKey: ["getAppointmentPeriod"], type: "active" });
  for (const [, answer] of days) {
    const row = answer?.data.Appointments?.find((one) => one.AptNum === saved?.AptNum);
    if (!saved || !row) continue;
    const isSame = Object.entries(saved).every(
      ([name, value]) =>
        !(name in row) || JSON.stringify(value) === JSON.stringify((row as unknown as Record<string, unknown>)[name]),
    );
    return isSame ? row.ETag : null;
  }
  return null;
}
