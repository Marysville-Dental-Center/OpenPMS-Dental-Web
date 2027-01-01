// SPDX-License-Identifier: AGPL-3.0-or-later
// On the card and in the panel of an appointment: this patient has before and afters that are ready and that nobody has shared yet (docs/pages/before-and-after.md).
// The part comes with a later version of the server and is not in the specification yet; without the feature it isn't asked for.
import { useQueryClient } from "@tanstack/react-query";
import { createContext, use } from "react";
import type { Answer } from "../../../api/client";
import { useApi } from "../../../app/data";
import { hasFeature } from "../../../app/picking/server";
import { useToday } from "../../../ui/dates";
import type { Period } from "./answers";

const none: readonly never[] = [];
/** So named for the types until the specification has the part. */
const part = ["ReadyComparisons" as "Appointments"] as const;

/** What is asked for along with the others. */
export function useReadyPart(): readonly "Appointments"[] {
  const parts = useApi("getCapabilities", {}).data?.data.Parts;
  return parts && hasFeature(parts, "/imageshares", "ImageShares") ? part : none;
}

type Ready = Period & { ReadyComparisons?: readonly { PatNum: number; Count: number }[] };
/** Around the book: the answer that it shows. */
export const ReadyPeriod = createContext<Period | undefined>(undefined);
/** "Before and after: 3 ready", or nothing. */
export function useReadyLine(PatNum: number | null): string | null {
  const period = use(ReadyPeriod) as Ready | undefined;
  const count = countIn(period, PatNum);
  return count > 0 ? `Before and after: ${count} ready` : null;
}
const countIn = (period: Ready | undefined, PatNum: number | null): number =>
  period?.ReadyComparisons?.find((one) => one.PatNum === PatNum)?.Count ?? 0;

/**
 * For the panel of an appointment, which opens beside other pages too: how many are ready. The book's own answer says it where one is here; elsewhere
 * it is asked for with this appointment alone.
 */
export function useReadyCount(PatNum: number | null, AptNum: number): number {
  const memory = useQueryClient();
  const today = useToday();
  const part = useReadyPart();
  const days = memory.getQueriesData<Answer<Ready>>({ queryKey: ["getAppointmentPeriod"] });
  const here = days.flatMap(([, day]) =>
    day?.data.ReadyComparisons && day.data.Patients?.some((one) => one.PatNum === PatNum) ? [day.data] : [],
  )[0];
  const { data } = useApi(
    "getAppointmentPeriod",
    { Query: { DateFrom: today, DateTo: today, PinnedAptNums: [AptNum], Parts: ["Appointments", ...part] } },
    // Whose it is stands in the appointment, which comes a moment later.
    { isOn: part.length > 0 && PatNum !== null && here === undefined },
  );
  return part.length > 0 ? countIn(here ?? data?.data, PatNum) : 0;
}
