// SPDX-License-Identifier: AGPL-3.0-or-later
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ask } from "../api/client";
import type { PatientRow } from "./patient";
import type { Wanted } from "./patient-search";

/** The value as it was when it last stood still for a moment: no request for each letter of somebody who types fast. */
export function useSettled<T>(value: T, milliseconds = 200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), milliseconds);
    return () => clearTimeout(timer);
  }, [value, milliseconds]);
  return settled;
}

export interface PatientsFound {
  rows: readonly PatientRow[];
  hasMore: boolean;
}

/** Asks several searches at once and puts who was found together, each patient once, those of the first search first. */
export function usePatientSearch(searches: readonly Wanted[], limit: number) {
  return useQuery({
    queryKey: ["patient search", searches, limit],
    enabled: searches.length > 0,
    // What was found may be old by the time somebody types the same again.
    staleTime: 10_000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }): Promise<PatientsFound> => {
      const answers = await Promise.all(
        searches.map((search) => ask("searchPatients", { Body: { ...search, Limit: limit } }, { signal })),
      );
      const rows = new Map<number, PatientRow>();
      for (const { data } of answers)
        for (const row of data.Items) if (!rows.has(row.PatNum)) rows.set(row.PatNum, row);
      return { rows: [...rows.values()], hasMore: answers.some(({ data }) => data.HasMore) };
    },
  });
}
