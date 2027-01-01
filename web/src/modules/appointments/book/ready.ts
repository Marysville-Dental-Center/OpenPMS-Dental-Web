// SPDX-License-Identifier: AGPL-3.0-or-later
// On the card of an appointment: this patient has before and afters that are ready and that nobody has shared yet (docs/pages/before-and-after.md).
// The part comes with a later version of the server and is not in the specification yet; without the feature it isn't asked for.
import { createContext, use } from "react";
import { useApi } from "../../../app/data";
import { hasFeature } from "../../../app/picking/server";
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
  const count = period?.ReadyComparisons?.find((one) => one.PatNum === PatNum)?.Count ?? 0;
  return count > 0 ? `Before and after: ${count} ready` : null;
}
